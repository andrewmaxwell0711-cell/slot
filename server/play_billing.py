"""Google Play Billing for the Android app: verify, credit once, acknowledge, handle voids.

Coins are virtual only (no cash value, no cash-out). Purchases are one-time in-app
products (consumables) whose IDs live in game.COIN_PACKS[*]["play_product_id"].

Credentials: a Google Cloud service account linked in Play Console, supplied via
GOOGLE_PLAY_SERVICE_ACCOUNT_JSON (the JSON text) or GOOGLE_PLAY_SERVICE_ACCOUNT_FILE
(a path). Never hardcoded, committed or logged.

Flow (see docs/android-capacitor.md):
  client purchase (not auto-acknowledged) -> POST /api/play/verify -> purchases.products.get
  -> credit coins in one transaction (unique purchase_token + idempotency_key)
  -> server acknowledge (best effort) -> client consumePurchase -> POST /api/play/consumed
Voids/refunds: sync_voided() polls the Voided Purchases API (run on a schedule,
`python play_billing.py sync-voided`) and claws back up to the coins still held.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote

import game
import ledger
from prefs import schema_migrate_allowed

PACKAGE_NAME = (os.environ.get("PLAY_PACKAGE_NAME") or "com.crystalcasino.game").strip()
API_ROOT = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications"
SCOPE = "https://www.googleapis.com/auth/androidpublisher"
_ACCOUNT_NS = uuid.UUID("6f1d3c3e-2b7a-5b8e-9a51-0c9a7e2f4d10")

# Google ProductPurchase.purchaseState
PURCHASED, CANCELED, PENDING = 0, 1, 2


class PlayApiError(Exception):
    """Google unreachable / 5xx / auth failure. Never credit; the client may retry."""


class PlayInvalidPurchase(Exception):
    """Google says the token/product is not valid for this app (4xx)."""


def ensure_schema(conn: Any) -> None:
    if not schema_migrate_allowed():
        return
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS play_purchases (
            purchase_token TEXT PRIMARY KEY,
            idempotency_key TEXT NOT NULL UNIQUE,
            order_id TEXT UNIQUE,
            player_id TEXT NOT NULL,
            product_id TEXT NOT NULL,
            pack_id TEXT NOT NULL,
            coins INTEGER NOT NULL,
            status TEXT NOT NULL,
            acknowledged INTEGER NOT NULL DEFAULT 0,
            consumed INTEGER NOT NULL DEFAULT 0,
            clawback_coins INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            voided_at TEXT,
            FOREIGN KEY (player_id) REFERENCES players(id)
        );
        CREATE INDEX IF NOT EXISTS idx_play_purchases_player ON play_purchases (player_id);
        """
    )


# ---------------------------------------------------------------------------
# Google Play Developer API client (replaceable in tests via set_client)
# ---------------------------------------------------------------------------


def _service_account_info() -> dict | None:
    raw = (os.environ.get("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON") or "").strip()
    path = (os.environ.get("GOOGLE_PLAY_SERVICE_ACCOUNT_FILE") or "").strip()
    try:
        if raw:
            return json.loads(raw)
        if path and os.path.isfile(path):
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
    except (ValueError, OSError):
        print("Play billing: service account JSON could not be parsed", file=sys.stderr)
    return None


class GooglePlayClient:
    def __init__(self, info: dict, timeout: float = 15.0):
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2 import service_account

        creds = service_account.Credentials.from_service_account_info(info, scopes=[SCOPE])
        self._session = AuthorizedSession(creds)
        self._timeout = timeout

    def _call(self, method: str, url: str, **kw) -> dict:
        try:
            res = self._session.request(method, url, timeout=self._timeout, **kw)
        except Exception as exc:  # network, token refresh, DNS
            raise PlayApiError(type(exc).__name__) from None
        if res.status_code in (400, 404, 410):
            raise PlayInvalidPurchase(f"Google Play rejected the purchase ({res.status_code})")
        if res.status_code >= 300:
            raise PlayApiError(f"Google Play API error {res.status_code}")
        if not res.content:
            return {}
        try:
            return res.json()
        except ValueError:
            raise PlayApiError("Google Play API returned invalid JSON") from None

    def _product_url(self, product_id: str, token: str) -> str:
        return (f"{API_ROOT}/{quote(PACKAGE_NAME, safe='')}/purchases/products/"
                f"{quote(product_id, safe='')}/tokens/{quote(token, safe='')}")

    def get_product_purchase(self, product_id: str, token: str) -> dict:
        return self._call("GET", self._product_url(product_id, token))

    def acknowledge(self, product_id: str, token: str) -> None:
        self._call("POST", self._product_url(product_id, token) + ":acknowledge", json={})

    def list_voided(self, start_ms: int, page_token: str | None = None) -> dict:
        params = {"startTime": str(start_ms), "type": "0", "maxResults": "1000"}
        if page_token:
            params["token"] = page_token
        return self._call("GET", f"{API_ROOT}/{quote(PACKAGE_NAME, safe='')}/purchases/voidedpurchases",
                          params=params)


_client: Any = None
_client_lock = threading.Lock()


def set_client(client: Any) -> None:
    """Tests inject a fake client; None resets to the env-configured one."""
    global _client
    _client = client


def enabled() -> bool:
    return _client is not None or _service_account_info() is not None


def get_client() -> Any:
    global _client
    with _client_lock:
        if _client is None:
            info = _service_account_info()
            if not info:
                return None
            _client = GooglePlayClient(info)
        return _client


# ---------------------------------------------------------------------------
# Catalogue / identity
# ---------------------------------------------------------------------------


def products() -> list[dict]:
    return [
        {"product_id": p["play_product_id"], "pack_id": p["id"], "label": p["label"],
         "coins": p["coins"], "tag": p["tag"]}
        for p in game.COIN_PACKS if p.get("play_product_id")
    ]


def account_token(player_id: str) -> str:
    """Stable UUID for Play's obfuscatedAccountId: binds a purchase to the buyer without PII."""
    return str(uuid.uuid5(_ACCOUNT_NS, "crystal-casino:" + player_id))


def _token_key(token: str) -> str:
    return "token:" + hashlib.sha256(token.encode("utf-8")).hexdigest()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _row(conn: Any, token: str) -> dict | None:
    r = conn.execute("SELECT * FROM play_purchases WHERE purchase_token = ?", (token,)).fetchone()
    return dict(r) if r else None


def _result(row: dict, credited_now: bool) -> dict:
    return {
        "status": row["status"],
        "credited_now": credited_now,
        "coins": int(row["coins"]),
        "product_id": row["product_id"],
        "order_id": row.get("order_id"),
        # Client must consume so the consumable can be bought again (consume also acknowledges).
        "consume": row["status"] == "credited" and not int(row.get("consumed") or 0),
    }


# ---------------------------------------------------------------------------
# Verify + credit
# ---------------------------------------------------------------------------


def verify_and_credit(player_id: str, product_id: str, purchase_token: str,
                      order_id: str | None = None, package_name: str | None = None) -> tuple[int, dict]:
    """Returns (http_status, body). Never credits unless Google confirms purchaseState=0."""
    product_id = str(product_id or "").strip()
    token = str(purchase_token or "").strip()
    order_id = (str(order_id).strip() or None) if order_id else None
    if package_name and package_name != PACKAGE_NAME:
        return 400, {"error": "Wrong package name"}
    pack = game.pack_by_play_product(product_id)
    if not pack:
        return 400, {"error": "Unknown product"}
    if not token or len(token) > 4096:
        return 400, {"error": "Missing purchase token"}

    conn = ledger.get_conn()
    existing = _row(conn, token)
    if existing:  # duplicate: same answer, no Google call, no second credit
        if existing["player_id"] != player_id:
            return 409, {"error": "This purchase belongs to another player"}
        if existing["product_id"] != product_id:
            return 400, {"error": "Product does not match this purchase"}
        return (200 if existing["status"] == "credited" else 410), _result(existing, False)

    client = get_client()
    if client is None:
        return 503, {"error": "Google Play billing is not configured on this server"}
    try:
        gp = client.get_product_purchase(product_id, token)
    except PlayInvalidPurchase as exc:
        return 400, {"error": str(exc)}
    except PlayApiError:
        return 502, {"error": "Could not reach Google Play to verify the purchase. Try again shortly."}

    if gp.get("productId") and gp["productId"] != product_id:
        return 400, {"error": "Product does not match this purchase"}
    state = int(gp.get("purchaseState", -1))
    if state == PENDING:
        return 202, {"status": "pending", "credited_now": False, "coins": 0, "product_id": product_id,
                     "consume": False}
    if state != PURCHASED:
        return 400, {"error": "Purchase was cancelled", "status": "cancelled"}
    gp_order = gp.get("orderId")
    if order_id and gp_order and order_id != gp_order:
        return 400, {"error": "Order does not match this purchase"}
    bound = gp.get("obfuscatedExternalAccountId")
    if bound != account_token(player_id):
        return 409, {"error": "This purchase belongs to another player"}
    if int(gp.get("consumptionState", -1)) != 0:
        return 400, {"error": "Purchase already consumed or invalid consumption state"}
    if int(gp.get("quantity") or 1) != 1:
        return 400, {"error": "Only single-pack purchases are supported"}
    coins = int(pack["coins"])
    # Never use a client-supplied order ID as a ledger identity.
    gp_order = gp.get("orderId")
    idem = ("order:" + gp_order) if gp_order else _token_key(token)

    credited_now, row = _credit_once(player_id, token, idem, gp_order, product_id, pack["id"], coins)
    if row["player_id"] != player_id:
        return 409, {"error": "This purchase belongs to another player"}

    if row["status"] == "credited" and not int(row["acknowledged"] or 0):
        already_done = int(gp.get("acknowledgementState") or 0) == 1 or int(gp.get("consumptionState") or 0) == 1
        try:
            if not already_done:
                client.acknowledge(product_id, token)
            conn.execute("UPDATE play_purchases SET acknowledged = 1, updated_at = ? WHERE purchase_token = ?",
                         (_now(), token))
            row["acknowledged"] = 1
        except (PlayApiError, PlayInvalidPurchase):
            pass  # client consume also acknowledges; credit stands either way
    if int(gp.get("consumptionState") or 0) == 1 and not int(row.get("consumed") or 0):
        mark_consumed(player_id, token)
        row["consumed"] = 1
    return 200, _result(row, credited_now)


def _credit_once(player_id: str, token: str, idem: str, order_id: str | None, product_id: str,
                 pack_id: str, coins: int) -> tuple[bool, dict]:
    ledger.ensure_player(player_id)
    with ledger.transaction() as conn:
        ledger.lock_player(conn, player_id)
        ledger.lock_balance(conn, player_id)
        now = _now()
        ins = conn.execute(
            """
            INSERT INTO play_purchases (purchase_token, idempotency_key, order_id, player_id, product_id,
                                        pack_id, coins, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'credited', ?, ?)
            ON CONFLICT DO NOTHING
            """,
            (token, idem, order_id, player_id, product_id, pack_id, coins, now, now),
        )
        if int(getattr(ins, "rowcount", 0) or 0) == 0:
            row = _row(conn, token) or dict(conn.execute(
                "SELECT * FROM play_purchases WHERE idempotency_key = ?", (idem,)).fetchone() or {})
            return False, row
        ledger._credit(conn, player_id, game.COIN_ASSET, coins)
        conn.execute(
            """
            INSERT INTO ledger_entries (player_id, kind, asset, amount, stripe_session_id, note, created_at)
            VALUES (?, 'purchased', ?, ?, NULL, ?, ?)
            """,
            (player_id, game.COIN_ASSET, coins,
             f"purchased: Google Play {product_id} order {order_id or '-'} — virtual coins, no cash value", now),
        )
        return True, _row(conn, token)


def mark_consumed(player_id: str, purchase_token: str) -> bool:
    token = str(purchase_token or "").strip()
    with ledger.transaction() as conn:
        cur = conn.execute(
            "UPDATE play_purchases SET consumed = 1, acknowledged = 1, updated_at = ? "
            "WHERE purchase_token = ? AND player_id = ? AND status = 'credited'",
            (_now(), token, player_id),
        )
        return int(getattr(cur, "rowcount", 0) or 0) > 0


# ---------------------------------------------------------------------------
# Refunds / voided purchases
# ---------------------------------------------------------------------------


def void_purchase(purchase_token: str, reason: str = "voided") -> dict | None:
    """Mark a credited purchase voided and claw back up to the coins the player still holds."""
    with ledger.transaction() as conn:
        row = conn.execute("SELECT * FROM play_purchases WHERE purchase_token = ? FOR UPDATE",
                           (purchase_token,)).fetchone()
        if not row or row["status"] != "credited":
            return None
        row = dict(row)
        pid = row["player_id"]
        ledger.lock_player(conn, pid)
        bal = conn.execute("SELECT amount FROM balances WHERE player_id = ? AND asset = ? FOR UPDATE",
                           (pid, game.COIN_ASSET)).fetchone()
        held = int(float(bal["amount"])) if bal else 0
        take = max(0, min(int(row["coins"]), held))
        now = _now()
        if take:
            conn.execute("UPDATE balances SET amount = amount - ? WHERE player_id = ? AND asset = ?",
                         (take, pid, game.COIN_ASSET))
        conn.execute(
            "INSERT INTO ledger_entries (player_id, kind, asset, amount, stripe_session_id, note, created_at) "
            "VALUES (?, 'purchase_voided', ?, ?, NULL, ?, ?)",
            (pid, game.COIN_ASSET, -take, f"Google Play {reason}: {row['product_id']} order {row.get('order_id') or '-'}", now),
        )
        conn.execute("UPDATE play_purchases SET status = 'voided', clawback_coins = ?, voided_at = ?, updated_at = ? "
                     "WHERE purchase_token = ?", (take, now, now, purchase_token))
        row.update(status="voided", clawback_coins=take)
        return row


def sync_voided(days: int = 30) -> dict:
    client = get_client()
    if client is None:
        raise PlayApiError("Google Play billing is not configured")
    start_ms = int((time.time() - days * 86400) * 1000)
    seen = voided = 0
    page = None
    while True:
        data = client.list_voided(start_ms, page)
        for v in data.get("voidedPurchases") or []:
            seen += 1
            if v.get("purchaseToken") and void_purchase(v["purchaseToken"], "refund/void"):
                voided += 1
        page = (data.get("tokenPagination") or {}).get("nextPageToken")
        if not page:
            break
    return {"seen": seen, "voided": voided}


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "sync-voided":
        ledger.init_db()
        days = int(sys.argv[2]) if len(sys.argv) > 2 else 30
        print(json.dumps(sync_voided(days)))
    else:
        print("usage: python play_billing.py sync-voided [days]")
