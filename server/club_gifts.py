"""Daily free-coin gifts between club members.

Design (see docs/migrations/2026-12-05-club-gifts.md):

* A gift is a *house-issued* free-coin grant that happens to name a sender.
  Nothing is ever debited from the sender, and coins are never moved between
  players, so no value can be traded. The amount is fixed here (GIFT_COINS);
  the client cannot choose it.
* One gift per (sender, recipient, Australia/Perth calendar day), enforced by
  a unique index. A recipient can receive at most DAILY_RECEIVE_CAP gifts per
  Perth day, counted under a row lock on the recipient.
* The recipient claims a pending gift; the claim credits the single coin
  balance and writes one immutable ledger_entries row of kind ``gift_free``.
  A partial unique index on ledger_entries.stripe_session_id (kind gift_free)
  makes a double credit impossible at the database level.
* Gifts expire EXPIRY_DAYS after they are sent. An expired gift is never paid.
* Leaving a club does NOT cancel gifts already sent: pending gifts stay
  claimable until they expire, and claiming does not require club membership.
  Sending always requires both people to be in the same club right now.
* Send and claim take an optional client idempotency key; replays return the
  original result and never create or pay a second gift.
* Public member handles (``ref``) are used instead of raw player ids.

Schema is additive and applied only when prefs.schema_migrate_allowed().
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import prefs
from clubs import ClubError

# ---- Config (server-side only; never read from a request) -----------------
GIFT_COINS = 1_000            # free coins minted per gift
DAILY_RECEIVE_CAP = 25        # max gifts one player can receive per Perth day
EXPIRY_DAYS = 7               # pending gifts expire this long after sending
SEND_RATE = (20, 60.0)        # requests per window, per player
CLAIM_RATE = (30, 60.0)
GIFT_KIND = "gift_free"       # ledger_entries.kind (immutable)

_KEY_RE = re.compile(r"^[A-Za-z0-9_.-]{8,64}$")

LEGAL = (
    "Club gifts are free virtual coins issued by the house for entertainment only. "
    "Sending a gift costs you nothing and does not change your balance. "
    "Coins have no cash value and cannot be transferred, withdrawn or redeemed."
)


class GiftError(ClubError):
    """User-facing gift error. ``code`` is machine-readable; ``status`` is HTTP."""

    def __init__(self, message: str, code: str = "invalid", status: int = 400):
        super().__init__(message)
        self.code = code
        self.status = status


# ---- Time helpers (overridable in tests) -----------------------------------
def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat(timespec="microseconds")


def day_id(when: datetime | None = None) -> str:
    """Gift day = Australia/Perth calendar date (same clock as the daily chest,
    missions and club weeks). Midnight AWST is 16:00 UTC."""
    from prizes import PERTH
    return (when or _utcnow()).astimezone(PERTH).date().isoformat()


def day_resets_at(when: datetime | None = None) -> str:
    from prizes import PERTH
    local = (when or _utcnow()).astimezone(PERTH)
    nxt = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return nxt.isoformat()


# ---- Public member handles --------------------------------------------------
_secret_override: bytes | None = None
_fallback_secret = secrets.token_bytes(32)


def set_ref_secret(value: str | bytes) -> None:
    global _secret_override
    _secret_override = value.encode() if isinstance(value, str) else bytes(value)


def _ref_secret() -> bytes:
    if _secret_override:
        return _secret_override
    env = (os.environ.get("FLASK_SECRET_KEY") or "").strip()
    if env:
        return env.encode()
    path = Path(__file__).resolve().parent / ".flask_secret"
    try:
        if path.exists():
            return path.read_text().strip().encode()
    except OSError:
        pass
    return _fallback_secret


def member_ref(player_id: str) -> str:
    """Stable opaque handle for a player. Not reversible, not usable as a
    cookie or an API credential."""
    mac = hmac.new(_ref_secret(), b"club-gift-ref:" + str(player_id).encode(), hashlib.sha256)
    return mac.hexdigest()[:20]


# ---- Schema ----------------------------------------------------------------
def ensure_schema(conn: Any) -> None:
    if not prefs.schema_migrate_allowed():
        return
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS club_gifts (
            id TEXT PRIMARY KEY,
            club_id TEXT NOT NULL,
            sender_id TEXT NOT NULL,
            recipient_id TEXT NOT NULL,
            day_id TEXT NOT NULL,
            amount INTEGER NOT NULL CHECK (amount > 0),
            status TEXT NOT NULL DEFAULT 'pending',
            send_key TEXT,
            claim_batch TEXT,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            claimed_at TEXT
        );
        CREATE UNIQUE INDEX IF NOT EXISTS club_gifts_pair_day
            ON club_gifts(sender_id, recipient_id, day_id);
        CREATE UNIQUE INDEX IF NOT EXISTS club_gifts_send_key
            ON club_gifts(sender_id, send_key) WHERE send_key IS NOT NULL;
        CREATE INDEX IF NOT EXISTS club_gifts_inbox
            ON club_gifts(recipient_id, status, expires_at);
        CREATE INDEX IF NOT EXISTS club_gifts_recv_day
            ON club_gifts(recipient_id, day_id);
        CREATE UNIQUE INDEX IF NOT EXISTS ledger_gift_free_once
            ON ledger_entries(stripe_session_id) WHERE kind = 'gift_free'
        """
    )
    _ensure_immutable_ledger(conn)


def _ensure_immutable_ledger(conn: Any) -> None:
    """gift_free ledger rows can be inserted but never updated or deleted.

    SQLite: enforced with triggers here. Postgres: the equivalent plpgsql
    trigger is in the migration doc and must be applied by the operator
    (not exercised by the local test-suite).
    """
    if getattr(conn, "postgres", False):
        return
    conn.execute(
        """
        CREATE TRIGGER IF NOT EXISTS ledger_gift_free_no_update
        BEFORE UPDATE ON ledger_entries
        WHEN OLD.kind = 'gift_free'
        BEGIN SELECT RAISE(ABORT, 'gift_free ledger entries are immutable'); END
        """
    )
    conn.execute(
        """
        CREATE TRIGGER IF NOT EXISTS ledger_gift_free_no_delete
        BEFORE DELETE ON ledger_entries
        WHEN OLD.kind = 'gift_free'
        BEGIN SELECT RAISE(ABORT, 'gift_free ledger entries are immutable'); END
        """
    )


# ---- Validation / helpers --------------------------------------------------
def _clean_key(key: Any) -> str | None:
    if key is None or key == "":
        return None
    key = str(key)
    if not _KEY_RE.match(key):
        raise GiftError("Invalid idempotency key", "bad_key")
    return key


def _check_rate(player_id: str, bucket: str, rate: tuple[int, float]) -> None:
    import errors
    if not errors.allow_report(f"gift:{bucket}:{player_id}", limit=rate[0], window=rate[1]):
        raise GiftError("Please slow down and try again in a moment", "rate_limited", 429)


def _require_available() -> None:
    if not prefs.schema_migrate_allowed():
        raise GiftError("Club gifts are not available on this database yet", "unavailable", 503)


def _nick(conn: Any, player_id: str) -> str:
    from prizes import default_nickname
    row = conn.execute("SELECT nickname FROM players WHERE id = ?", (player_id,)).fetchone()
    return row["nickname"] if row and row["nickname"] else default_nickname(player_id)


def _membership(conn: Any, player_id: str) -> Any:
    row = conn.execute(
        """
        SELECT m.club_id, c.disbanded_at FROM club_members m
        JOIN clubs c ON c.id = m.club_id WHERE m.player_id = ?
        """,
        (player_id,),
    ).fetchone()
    if not row or row["disbanded_at"]:
        return None
    return row


def _club_member_ids(conn: Any, club_id: str) -> list[str]:
    rows = conn.execute(
        "SELECT player_id FROM club_members WHERE club_id = ? ORDER BY joined_at, player_id",
        (club_id,),
    ).fetchall()
    return [r["player_id"] for r in rows]


def _lock_players(conn: Any, *ids: str) -> None:
    # Sorted order so two members gifting each other cannot deadlock on Postgres.
    import ledger
    for pid in sorted(set(ids)):
        ledger.lock_player(conn, pid)


def _gift_view(row: Any, sender_nick: str | None = None) -> dict[str, Any]:
    out = {
        "id": row["id"],
        "amount": int(row["amount"]),
        "status": row["status"],
        "day_id": row["day_id"],
        "created_at": row["created_at"],
        "expires_at": row["expires_at"],
    }
    if sender_nick is not None:
        out["from"] = sender_nick
    return out


# ---- Send ------------------------------------------------------------------
def _send_one(conn: Any, sender: str, recipient: str, club_id: str, key: str | None,
              now: datetime) -> dict[str, Any]:
    """Create one gift inside an open transaction. Raises GiftError."""
    today = day_id(now)
    send_key = f"{key}|{recipient}" if key else None
    if send_key:
        prev = conn.execute(
            "SELECT * FROM club_gifts WHERE sender_id = ? AND send_key = ?",
            (sender, send_key),
        ).fetchone()
        if prev:
            return {"replayed": True, "gift": _gift_view(prev), "recipient_id": recipient}
    dup = conn.execute(
        "SELECT id FROM club_gifts WHERE sender_id = ? AND recipient_id = ? AND day_id = ?",
        (sender, recipient, today),
    ).fetchone()
    if dup:
        raise GiftError("You already sent this member a gift today", "already_sent", 409)
    got = conn.execute(
        "SELECT COUNT(*) AS n FROM club_gifts WHERE recipient_id = ? AND day_id = ?",
        (recipient, today),
    ).fetchone()
    if int(got["n"]) >= DAILY_RECEIVE_CAP:
        raise GiftError("This member has reached today's gift limit", "recipient_cap", 409)
    gid = "g_" + secrets.token_hex(10)
    ins = conn.execute(
        """
        INSERT INTO club_gifts
            (id, club_id, sender_id, recipient_id, day_id, amount, status,
             send_key, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
        ON CONFLICT DO NOTHING
        """,
        (gid, club_id, sender, recipient, today, GIFT_COINS, send_key,
         _iso(now), _iso(now + timedelta(days=EXPIRY_DAYS))),
    )
    if int(getattr(ins, "rowcount", 0) or 0) == 0:
        raise GiftError("You already sent this member a gift today", "already_sent", 409)
    row = conn.execute("SELECT * FROM club_gifts WHERE id = ?", (gid,)).fetchone()
    return {"replayed": False, "gift": _gift_view(row), "recipient_id": recipient}


def _resolve_recipient(conn: Any, club_id: str, ref: str) -> str | None:
    ref = str(ref or "")
    for pid in _club_member_ids(conn, club_id):
        if hmac.compare_digest(member_ref(pid), ref):
            return pid
    return None


def send_gift(sender: str, recipient_ref: str, key: str | None = None) -> dict[str, Any]:
    """Send one fixed free-coin gift to a fellow club member."""
    import ledger
    _require_available()
    key = _clean_key(key)
    _check_rate(sender, "send", SEND_RATE)
    ledger.ensure_player(sender)
    now = _utcnow()
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, sender)
        mem = _membership(conn, sender)
        if not mem:
            raise GiftError("Join a club to send gifts", "no_club", 403)
        club_id = mem["club_id"]
        recipient = _resolve_recipient(conn, club_id, recipient_ref)
        if recipient is None:
            raise GiftError("That player is not in your club", "not_member", 403)
        if recipient == sender:
            raise GiftError("You can't send a gift to yourself", "self", 400)
        _lock_players(conn, sender, recipient)
        # Re-check membership now that both rows are locked.
        mem = _membership(conn, sender)
        rmem = _membership(conn, recipient)
        if not mem or not rmem or mem["club_id"] != club_id or rmem["club_id"] != club_id:
            raise GiftError("That player is not in your club", "not_member", 403)
        res = _send_one(conn, sender, recipient, club_id, key, now)
    res.pop("recipient_id", None)
    res["amount"] = GIFT_COINS
    res["state"] = gift_state(sender)
    return res


def send_to_all(sender: str, key: str | None = None) -> dict[str, Any]:
    """Send a gift to every other member who has not had one from you today.
    Members who are capped or already gifted are skipped, not errors."""
    import ledger
    _require_available()
    key = _clean_key(key)
    _check_rate(sender, "send", SEND_RATE)
    ledger.ensure_player(sender)
    sent = skipped_already = skipped_cap = replayed = 0
    mem = _membership(ledger.get_conn(), sender)
    if not mem:
        raise GiftError("Join a club to send gifts", "no_club", 403)
    club_id = mem["club_id"]
    members = [p for p in _club_member_ids(ledger.get_conn(), club_id) if p != sender]
    if not members:
        raise GiftError("There is nobody else in your club yet", "no_members", 400)
    for rid in members:
        now = _utcnow()
        try:
            with ledger.transaction() as conn:
                ensure_schema(conn)
                _lock_players(conn, sender, rid)
                m1, m2 = _membership(conn, sender), _membership(conn, rid)
                if not m1 or not m2 or m1["club_id"] != club_id or m2["club_id"] != club_id:
                    continue
                r = _send_one(conn, sender, rid, club_id, key, now)
            if r["replayed"]:
                replayed += 1
            else:
                sent += 1
        except GiftError as exc:
            if exc.code == "already_sent":
                skipped_already += 1
            elif exc.code == "recipient_cap":
                skipped_cap += 1
            else:
                raise
    return {
        "sent": sent,
        "replayed": replayed,
        "skipped_already_sent": skipped_already,
        "skipped_recipient_cap": skipped_cap,
        "amount": GIFT_COINS,
        "state": gift_state(sender),
    }


# ---- Claim -----------------------------------------------------------------
def _credit_gift(conn: Any, row: Any, player: str, now: datetime, batch: str | None) -> int:
    """Flip one pending gift to claimed and credit it. Caller holds the player lock."""
    import ledger
    from game import COIN_ASSET
    upd = conn.execute(
        """
        UPDATE club_gifts SET status = 'claimed', claimed_at = ?, claim_batch = ?
        WHERE id = ? AND recipient_id = ? AND status = 'pending'
        """,
        (_iso(now), batch, row["id"], player),
    )
    if int(getattr(upd, "rowcount", 0) or 0) != 1:
        return 0
    amount = int(row["amount"])
    ledger._credit(conn, player, COIN_ASSET, amount)
    conn.execute(
        """
        INSERT INTO ledger_entries
            (player_id, kind, asset, amount, stripe_session_id, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            player, GIFT_KIND, COIN_ASSET, amount, f"gift:{row['id']}",
            f"Club gift from {_nick(conn, row['sender_id'])} — free virtual coins, no cash value",
            _iso(now),
        ),
    )
    return amount


def _expire_due(conn: Any, player: str, now: datetime) -> None:
    conn.execute(
        "UPDATE club_gifts SET status = 'expired' WHERE recipient_id = ? AND status = 'pending' AND expires_at <= ?",
        (player, _iso(now)),
    )


def claim_gift(player: str, gift_id: str, key: str | None = None) -> dict[str, Any]:
    import ledger
    _require_available()
    key = _clean_key(key)
    _check_rate(player, "claim", CLAIM_RATE)
    ledger.ensure_player(player)
    now = _utcnow()
    awarded = 0
    outcome = "paid"          # paid | replayed | already | expired
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player)
        import playtime
        playtime.check_break(conn, player, lock=True)  # cool-off: gift claims are free-coin claims
        row = conn.execute(
            "SELECT * FROM club_gifts WHERE id = ? AND recipient_id = ? FOR UPDATE",
            (str(gift_id or ""), player),
        ).fetchone()
        if not row:
            raise GiftError("That gift was not found", "not_found", 404)
        if row["status"] == "claimed":
            if key and row["claim_batch"] == key:
                awarded, outcome = int(row["amount"]), "replayed"
            else:
                outcome = "already"
        elif row["status"] == "expired" or row["expires_at"] <= _iso(now):
            conn.execute(
                "UPDATE club_gifts SET status = 'expired' WHERE id = ? AND status = 'pending'",
                (row["id"],),
            )
            outcome = "expired"
        else:
            awarded = _credit_gift(conn, row, player, now, key)
            if awarded == 0:
                outcome = "already"
    if outcome == "expired":
        raise GiftError("This gift has expired", "expired", 410)
    return _claim_result(
        player, awarded, 1 if outcome in ("paid", "replayed") else 0,
        outcome == "replayed", outcome == "already",
    )


def claim_all(player: str, key: str | None = None) -> dict[str, Any]:
    import ledger
    _require_available()
    key = _clean_key(key)
    _check_rate(player, "claim", CLAIM_RATE)
    ledger.ensure_player(player)
    now = _utcnow()
    total = count = 0
    replayed = False
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player)
        import playtime
        playtime.check_break(conn, player, lock=True)  # cool-off: gift claims are free-coin claims
        if key:
            done = conn.execute(
                "SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS amt FROM club_gifts "
                "WHERE recipient_id = ? AND claim_batch = ? AND status = 'claimed'",
                (player, key),
            ).fetchone()
            if int(done["n"]) > 0:
                total, count, replayed = int(done["amt"]), int(done["n"]), True
        if not replayed:
            _expire_due(conn, player, now)
            rows = conn.execute(
                "SELECT * FROM club_gifts WHERE recipient_id = ? AND status = 'pending' "
                "AND expires_at > ? ORDER BY created_at, id FOR UPDATE",
                (player, _iso(now)),
            ).fetchall()
            for row in rows:
                paid = _credit_gift(conn, row, player, now, key)
                if paid:
                    total += paid
                    count += 1
    return _claim_result(player, total, count, replayed, False)


def _claim_result(player: str, awarded: int, count: int, replayed: bool, already: bool) -> dict[str, Any]:
    import ledger
    return {
        "awarded": awarded,
        "claimed": count,
        "replayed": replayed,
        "already_claimed": already,
        "snapshot": ledger.snapshot(player),
        "state": gift_state(player),
    }


# ---- Read model ------------------------------------------------------------
def gift_state(player: str) -> dict[str, Any]:
    """Everything the club screen needs. Read-only."""
    import ledger
    out: dict[str, Any] = {
        "available": prefs.schema_migrate_allowed(),
        "amount": GIFT_COINS,
        "receive_cap": DAILY_RECEIVE_CAP,
        "expiry_days": EXPIRY_DAYS,
        "day_id": day_id(),
        "resets_at": day_resets_at(),
        "me": member_ref(player),
        "inbox": [],
        "pending_total": 0,
        "sent_today": [],
        "legal": LEGAL,
    }
    if not out["available"]:
        return out
    try:
        conn = ledger.get_conn()
        ensure_schema(conn)
        now = _utcnow()
        rows = conn.execute(
            "SELECT * FROM club_gifts WHERE recipient_id = ? AND status = 'pending' "
            "AND expires_at > ? ORDER BY created_at DESC, id LIMIT 100",
            (player, _iso(now)),
        ).fetchall()
        inbox = [_gift_view(r, _nick(conn, r["sender_id"])) for r in rows]
        out["inbox"] = inbox
        out["pending_total"] = sum(g["amount"] for g in inbox)
        today = day_id(now)
        sent = conn.execute(
            "SELECT recipient_id FROM club_gifts WHERE sender_id = ? AND day_id = ?",
            (player, today),
        ).fetchall()
        out["sent_today"] = [member_ref(r["recipient_id"]) for r in sent]
    except Exception:
        out["available"] = False
    return out
