"""Crystal Customs - cosmetic items (cabinet skins first) with server-side ownership.

Cosmetics are visual only. They never change RNG, reel strips, paytables, payouts, RTP,
XP, bonuses or any other game rule, and give no gameplay advantage. They have no cash or
real-world value, cannot be traded, gifted, sold back or cashed out, and are never random:
every item is either free, bought at a fixed coin price shown up front, or granted for a
named achievement / season reward. There are no loot boxes, timers or limited-time pressure.

Virtual coins remain the only currency. No new Google Play Billing SKU is added for
cosmetics (a direct Play SKU could be added later; it would have to go through
play_billing.py verification like coin packs).

Rarity is tied to how an item unlocks:
  common    - free starter designs (always owned)
  rare      - virtual coin shop (fixed price, server catalog)
  epic      - achievement rewards (trophy unlock)
  legendary - seasonal challenges (season pass reward)
  mythic    - major milestone rewards (big trophy milestones)

The catalog is generic over item types (cabinet, roulette_wheel, card_deck, chips,
table_felt, dealer) so further cosmetics are data, not code.

Purchases: one transaction, player row lock (+ BEGIN IMMEDIATE on SQLite), a per-player
idempotency key (unique in cosmetic_purchases and on the ledger), and a unique
(player_id, item_id) ownership row. Prices always come from CATALOG, never the client.
Ledger kind: cosmetic_purchase (coins debited; amount stored positive like other debits).

Grants (achievements, season) are idempotent: unique ownership row + unique grant_key.
Hot paths (trophy unlocks, season claims) never run DDL; they only check that the tables
exist (to_regclass on Postgres), copying the leagues deadlock-safe pattern (31196bf).

Schema is additive and applied only when prefs.schema_migrate_allowed() is true.
See docs/migrations/2026-12-12-cosmetics.md.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any

import prefs

ITEM_TYPES = ("cabinet", "roulette_wheel", "card_deck", "chips", "table_felt", "dealer")
# Item types the client can render today. The rest are reserved for future data-only drops.
RENDERED_TYPES = ("cabinet", "table_felt")

RARITIES = (
    {"id": "common", "label": "Common", "color": "#9ca3af", "unlock": "Free starter design"},
    {"id": "rare", "label": "Rare", "color": "#3b82f6", "unlock": "Coin shop"},
    {"id": "epic", "label": "Epic", "color": "#a855f7", "unlock": "Achievement reward"},
    {"id": "legendary", "label": "Legendary", "color": "#f5b301", "unlock": "Seasonal challenge"},
    {"id": "mythic", "label": "Mythic", "color": "#ef4444", "unlock": "Major milestone reward"},
)
_RARITY_BY_ID = {r["id"]: r for r in RARITIES}
# Rarity -> the only unlock kind it may use. Enforced by tests.
RARITY_UNLOCK = {"common": "free", "rare": "shop", "epic": "achievement", "legendary": "season", "mythic": "milestone"}

# Prices are virtual coins (Crystal Customs V29.3 catalog). None = not for sale.
CATALOG: tuple[dict[str, Any], ...] = (
    {"id": "classic", "type": "cabinet", "name": "Classic Crystal", "rarity": "common", "price": 0,
     "accent": "#a56bff", "dark": "#211338", "preview": "/assets/customs/classic.webp",
     "unlock": {"kind": "free"}, "how": "Free starter cabinet. Always yours."},
    {"id": "royal", "type": "cabinet", "name": "Royal Gold", "rarity": "rare", "price": 50_000,
     "accent": "#d5ad56", "dark": "#292116", "preview": "/assets/customs/royal.webp",
     "unlock": {"kind": "shop"}, "how": "Buy in the Customs shop for 50,000 coins."},
    {"id": "vintage", "type": "cabinet", "name": "Vintage Vegas", "rarity": "rare", "price": 75_000,
     "accent": "#f3a34a", "dark": "#382018", "preview": "/assets/customs/vintage.webp",
     "unlock": {"kind": "shop"}, "how": "Buy in the Customs shop for 75,000 coins."},
    {"id": "cyber", "type": "cabinet", "name": "Cyber Casino", "rarity": "rare", "price": 100_000,
     "accent": "#00c8ee", "dark": "#082734", "preview": "/assets/customs/cyber.webp",
     "unlock": {"kind": "shop"}, "how": "Buy in the Customs shop for 100,000 coins."},
    {"id": "dragon", "type": "cabinet", "name": "Imperial Dragon", "rarity": "rare", "price": 150_000,
     "accent": "#ed5555", "dark": "#390d12", "preview": "/assets/customs/dragon.webp",
     "unlock": {"kind": "shop"}, "how": "Buy in the Customs shop for 150,000 coins."},
    {"id": "diamond", "type": "cabinet", "name": "Diamond Palace", "rarity": "epic", "price": None,
     "accent": "#9edfff", "dark": "#14283d", "preview": "/assets/customs/diamond.webp",
     "unlock": {"kind": "achievement", "trophy": "level_25"},
     "how": "Achievement: reach level 25 (Level 25 trophy). Not for sale."},
    {"id": "felt_classic", "type": "table_felt", "name": "Casino Green", "rarity": "common", "price": 0,
     "accent": "#2f9e5b", "dark": "#0d3b28", "preview": None,
     "unlock": {"kind": "free"}, "how": "Free starter table felt. Always yours."},
    {"id": "felt_aurora", "type": "table_felt", "name": "Aurora Felt", "rarity": "legendary", "price": None,
     "accent": "#f5b301", "dark": "#14324a", "preview": None,
     "unlock": {"kind": "season", "tier": 30},
     "how": "Seasonal challenge: claim the final free tier (30) of any season pass. Not for sale."},
    {"id": "felt_inferno", "type": "table_felt", "name": "Inferno Felt", "rarity": "mythic", "price": None,
     "accent": "#ef4444", "dark": "#3a0b0f", "preview": None,
     "unlock": {"kind": "milestone", "trophy": "vip_diamond"},
     "how": "Major milestone: reach VIP Diamond (level 35). Not for sale."},
)
_BY_ID = {c["id"]: c for c in CATALOG}
DEFAULTS = {t: next((c["id"] for c in CATALOG if c["type"] == t and c["rarity"] == "common"), None) for t in ITEM_TYPES}
# Trophy id -> item ids granted when that trophy unlocks (achievement + milestone items).
TROPHY_GRANTS: dict[str, list[str]] = {}
for _c in CATALOG:
    _t = (_c.get("unlock") or {}).get("trophy")
    if _t:
        TROPHY_GRANTS.setdefault(_t, []).append(_c["id"])
SEASON_FINAL_GRANTS = [c["id"] for c in CATALOG if c["unlock"]["kind"] == "season"]

LEGAL = (
    "Customs are cosmetic only: they change how a cabinet or table looks, never the odds, "
    "payouts or rewards. They cost virtual coins or are earned by playing, have no cash or "
    "real-world value, and cannot be traded, transferred, sold back or cashed out. Nothing is random."
)
KEY_RE = re.compile(r"^[A-Za-z0-9_:\-]{8,80}$")


class CustomsError(ValueError):
    def __init__(self, message: str, code: str = "bad_request", status: int = 400):
        super().__init__(message)
        self.code = code
        self.status = status


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def item(item_id: str) -> dict[str, Any] | None:
    return _BY_ID.get(str(item_id or ""))


def is_free(spec: dict[str, Any]) -> bool:
    return spec["unlock"]["kind"] == "free"


def is_for_sale(spec: dict[str, Any]) -> bool:
    return spec["unlock"]["kind"] == "shop" and isinstance(spec.get("price"), int) and spec["price"] > 0


# ---------------------------------------------------------------- schema

_PG_OBJECTS = (
    "cosmetic_owned", "cosmetic_owned_grant_key", "cosmetic_equipped",
    "cosmetic_purchases", "ledger_cosmetic_purchase_once",
)


def _pg_schema_present(conn: Any) -> bool:
    values = ", ".join("('%s')" % name for name in _PG_OBJECTS)  # server constants, not input
    row = conn.execute(
        "SELECT COUNT(*) AS n FROM (VALUES " + values + ") AS v(name) WHERE to_regclass(v.name) IS NOT NULL"
    ).fetchone()
    return int(row["n"]) == len(_PG_OBJECTS)


def ensure_schema(conn: Any) -> None:
    if not prefs.schema_migrate_allowed():
        return
    if getattr(conn, "postgres", False) and _pg_schema_present(conn):
        return
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS cosmetic_owned (
            player_id TEXT NOT NULL,
            item_id TEXT NOT NULL,
            item_type TEXT NOT NULL,
            source TEXT NOT NULL,
            grant_key TEXT NOT NULL,
            created_at TEXT NOT NULL,
            PRIMARY KEY (player_id, item_id)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS cosmetic_owned_grant_key ON cosmetic_owned(grant_key);
        CREATE TABLE IF NOT EXISTS cosmetic_equipped (
            player_id TEXT NOT NULL,
            item_type TEXT NOT NULL,
            item_id TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (player_id, item_type)
        );
        CREATE TABLE IF NOT EXISTS cosmetic_purchases (
            purchase_key TEXT PRIMARY KEY,
            player_id TEXT NOT NULL,
            item_id TEXT NOT NULL,
            price INTEGER NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS ledger_cosmetic_purchase_once
            ON ledger_entries(stripe_session_id) WHERE kind = 'cosmetic_purchase'
        """
    )


def ready(conn: Any) -> bool:
    """True when the tables exist. Takes no table locks and never raises inside a transaction."""
    if not prefs.schema_migrate_allowed():
        return False
    if getattr(conn, "postgres", False):
        return _pg_schema_present(conn)
    row = conn.execute(
        "SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('cosmetic_owned', 'cosmetic_equipped', 'cosmetic_purchases')"
    ).fetchone()
    return int(row["n"]) == 3


def delete_rows(conn: Any, player_id: str) -> None:
    """Account deletion / guest merge cleanup."""
    if not ready(conn):
        return
    conn.execute("DELETE FROM cosmetic_owned WHERE player_id = ?", (player_id,))
    conn.execute("DELETE FROM cosmetic_equipped WHERE player_id = ?", (player_id,))
    # cosmetic_purchases rows hold no personal data beyond the player id; drop them too.
    conn.execute("DELETE FROM cosmetic_purchases WHERE player_id = ?", (player_id,))


def merge_rows(conn, guest_player_id: str, dest_player_id: str) -> None:
    """Guest -> account merge: the account keeps every item the guest bought or earned."""
    if not ready(conn):
        return
    rows = conn.execute(
        "SELECT item_id, item_type, source FROM cosmetic_owned WHERE player_id = ?", (guest_player_id,)
    ).fetchall()
    for r in rows:
        conn.execute(
            """
            INSERT INTO cosmetic_owned (player_id, item_id, item_type, source, grant_key, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT DO NOTHING
            """,
            (dest_player_id, r["item_id"], r["item_type"], ("merge:" + str(r["source"]))[:80],
             grant_key(dest_player_id, r["item_id"]), _utc_iso()),
        )


# ---------------------------------------------------------------- grants (hot-path safe)

def grant_key(player_id: str, item_id: str) -> str:
    return f"cosmetic:{player_id}:{item_id}"


def grant(conn: Any, player_id: str, item_id: str, source: str) -> bool:
    """Grant an item inside the caller's transaction. Idempotent; True only the first time."""
    spec = item(item_id)
    if not spec or is_free(spec) or not ready(conn):
        return False
    cur = conn.execute(
        """
        INSERT INTO cosmetic_owned (player_id, item_id, item_type, source, grant_key, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT DO NOTHING
        """,
        (player_id, item_id, spec["type"], str(source)[:80], grant_key(player_id, item_id), _utc_iso()),
    )
    return int(getattr(cur, "rowcount", 0) or 0) > 0


def on_trophies(conn: Any, player_id: str, trophy_ids: list[str]) -> list[str]:
    """Called by prizes._unlock_many for newly unlocked trophies. Returns newly granted item ids."""
    wanted = [i for t in trophy_ids for i in TROPHY_GRANTS.get(t, [])]
    if not wanted:
        return []
    return [i for i in wanted if grant(conn, player_id, i, f"trophy:{_BY_ID[i]['unlock']['trophy']}")]


def on_season_claim(conn: Any, player_id: str, season_id: str, tier: int, tier_count: int) -> list[str]:
    """Called by season.claim_tier after a new free-tier claim. Final tier grants the season items."""
    if int(tier) != int(tier_count):
        return []
    return [i for i in SEASON_FINAL_GRANTS if grant(conn, player_id, i, f"season:{season_id}:tier:{int(tier)}")]


def _reconcile(conn: Any, player_id: str) -> None:
    """Grant achievement/milestone items for trophies unlocked before Customs existed."""
    rows = conn.execute("SELECT trophy_id FROM trophies WHERE player_id = ?", (player_id,)).fetchall()
    have = {r["trophy_id"] for r in rows}
    on_trophies(conn, player_id, [t for t in TROPHY_GRANTS if t in have])


# ---------------------------------------------------------------- reads

def _owned(conn: Any, player_id: str) -> set[str]:
    rows = conn.execute("SELECT item_id FROM cosmetic_owned WHERE player_id = ?", (player_id,)).fetchall()
    return {r["item_id"] for r in rows if r["item_id"] in _BY_ID} | {c["id"] for c in CATALOG if is_free(c)}


def _equipped(conn: Any, player_id: str, owned: set[str]) -> dict[str, str]:
    out = {t: d for t, d in DEFAULTS.items() if d}
    for r in conn.execute("SELECT item_type, item_id FROM cosmetic_equipped WHERE player_id = ?", (player_id,)).fetchall():
        spec = item(r["item_id"])
        if spec and spec["type"] == r["item_type"] and r["item_id"] in owned:
            out[r["item_type"]] = r["item_id"]
    return out


def _public_item(spec: dict[str, Any], owned: set[str], equipped: dict[str, str], coins: int) -> dict[str, Any]:
    rar = _RARITY_BY_ID[spec["rarity"]]
    mine = spec["id"] in owned
    sale = is_for_sale(spec)
    return {
        "id": spec["id"], "type": spec["type"], "name": spec["name"],
        "rarity": spec["rarity"], "rarity_label": rar["label"], "rarity_color": rar["color"],
        "unlock": spec["unlock"]["kind"], "price": spec["price"] if sale else None,
        "accent": spec["accent"], "preview": spec["preview"], "how": spec["how"],
        "owned": mine, "equipped": equipped.get(spec["type"]) == spec["id"],
        "for_sale": sale and not mine, "affordable": bool(sale and not mine and coins >= int(spec["price"])),
        "locked": not mine,
    }


def state(player_id: str) -> dict[str, Any]:
    import ledger

    ledger.ensure_player(player_id)
    available = prefs.schema_migrate_allowed()
    if available:
        with ledger.transaction() as conn:
            ensure_schema(conn)
            if ready(conn):
                _reconcile(conn, player_id)
    conn = ledger.get_conn()
    coins = ledger._coin_balance(conn, player_id)
    owned = _owned(conn, player_id) if available and ready(conn) else {c["id"] for c in CATALOG if is_free(c)}
    equipped = _equipped(conn, player_id, owned) if available and ready(conn) else {t: d for t, d in DEFAULTS.items() if d}
    return {
        "available": bool(available),
        "coins": coins,
        "rarities": [dict(r) for r in RARITIES],
        "types": list(ITEM_TYPES),
        "rendered_types": list(RENDERED_TYPES),
        "items": [_public_item(c, owned, equipped, coins) for c in CATALOG],
        "equipped": equipped,
        "legal": LEGAL,
    }


# ---------------------------------------------------------------- writes

def buy(player_id: str, item_id: str, key: str) -> dict[str, Any]:
    """Buy a shop item for its server price. Atomic and idempotent on (player, key).

    Any price the client sends is ignored: the debit is CATALOG[item]["price"].
    """
    import ledger
    import playtime
    from game import COIN_ASSET

    spec = item(item_id)
    if not spec:
        raise CustomsError("That item was not found", "not_found", 404)
    if not is_for_sale(spec):
        raise CustomsError("This item can't be bought. " + spec["how"], "not_for_sale")
    key = str(key or "").strip()
    if not KEY_RE.match(key):
        raise CustomsError("Invalid idempotency key", "bad_key")
    if not prefs.schema_migrate_allowed():
        raise CustomsError("Customs are not available on this database yet", "unavailable", 503)
    ledger.ensure_player(player_id)
    price = int(spec["price"])
    pkey = f"cosmetic-buy:{player_id}:{key}"
    replayed = False
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player_id)
        playtime.check_break(conn, player_id, lock=True)  # cool-off: no coin spending on a break
        prior = conn.execute(
            "SELECT item_id, price FROM cosmetic_purchases WHERE purchase_key = ?", (pkey,)
        ).fetchone()
        if prior:
            if prior["item_id"] != spec["id"]:
                raise CustomsError("That purchase key was already used for another item", "key_reused", 409)
            replayed = True
        else:
            if spec["id"] in _owned(conn, player_id):
                raise CustomsError("You already own " + spec["name"], "already_owned", 409)
            if ledger._coin_balance(conn, player_id) < price:
                raise CustomsError("Not enough coins for " + spec["name"], "insufficient_coins", 402)
            ins = conn.execute(
                """
                INSERT INTO cosmetic_purchases (purchase_key, player_id, item_id, price, created_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (purchase_key) DO NOTHING
                """,
                (pkey, player_id, spec["id"], price, _utc_iso()),
            )
            if int(getattr(ins, "rowcount", 0) or 0) == 0:
                replayed = True
            else:
                try:
                    ledger._debit(conn, player_id, COIN_ASSET, price)
                except ValueError:
                    raise CustomsError("Not enough coins for " + spec["name"], "insufficient_coins", 402)
                conn.execute(
                    """
                    INSERT INTO cosmetic_owned (player_id, item_id, item_type, source, grant_key, created_at)
                    VALUES (?, ?, ?, 'shop', ?, ?)
                    """,
                    (player_id, spec["id"], spec["type"], grant_key(player_id, spec["id"]), _utc_iso()),
                )
                conn.execute(
                    """
                    INSERT INTO ledger_entries
                        (player_id, kind, asset, amount, stripe_session_id, note, created_at)
                    VALUES (?, 'cosmetic_purchase', ?, ?, ?, ?, ?)
                    """,
                    (player_id, COIN_ASSET, price, pkey,
                     f"Customs {spec['type']} {spec['id']} - cosmetic only, virtual coins, no cash value", _utc_iso()),
                )
    out = state(player_id)
    out["bought"] = spec["id"]
    out["price"] = price
    out["replayed"] = replayed
    out["snapshot"] = ledger.snapshot(player_id)
    return out


def equip(player_id: str, item_id: str) -> dict[str, Any]:
    import ledger

    spec = item(item_id)
    if not spec:
        raise CustomsError("That item was not found", "not_found", 404)
    if not prefs.schema_migrate_allowed():
        raise CustomsError("Customs are not available on this database yet", "unavailable", 503)
    ledger.ensure_player(player_id)
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player_id)
        _reconcile(conn, player_id)
        if spec["id"] not in _owned(conn, player_id):
            raise CustomsError(spec["name"] + " is locked. " + spec["how"], "not_owned", 403)
        conn.execute(
            """
            INSERT INTO cosmetic_equipped (player_id, item_type, item_id, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (player_id, item_type) DO UPDATE SET item_id = excluded.item_id, updated_at = excluded.updated_at
            """,
            (player_id, spec["type"], spec["id"], _utc_iso()),
        )
    return state(player_id)
