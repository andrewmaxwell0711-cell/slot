"""Public account-deletion page support (Google Play Data safety deletion URL).

- Signed-in players delete from /delete-account using the existing auth.delete_account().
- Anyone can submit a deletion request (player ID or username + contact email), stored in
  account_deletion_requests and reviewed by the operator.
- Purchase records (Google Play purchases, Stripe processed sessions) are kept for tax,
  accounting and refund disputes, but detached from the deleted player: the player id is
  replaced by a random "deleted:<uuid>" reference that points at no player row.

Schema: account_deletion_requests is additive and created only through the existing
ALLOW_SCHEMA_MIGRATE gate (local SQLite / tests automatically; hosted DATABASE_URL only
with ALLOW_SCHEMA_MIGRATE=1). See docs/migrations/2026-12-12-account-deletion-requests.md.
"""

from __future__ import annotations

import hashlib
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any

import ledger
from prefs import schema_migrate_allowed

REQUEST_RETENTION_DAYS = 90  # closed requests are purged after this
PURCHASE_RETENTION_YEARS = 7
PROCESS_DAYS = 30
DELETED_PREFIX = "deleted:"

FORM_CSRF_COOKIE = "cc_del_csrf"

_EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$")

# simple in-process rate limit (same approach as client error reports)
_hits: dict[str, list[float]] = {}
_lock = Lock()


def allow(key: str, limit: int, window: float) -> bool:
    import time

    now = time.time()
    with _lock:
        q = [t for t in _hits.get(key, []) if now - t < window]
        if len(q) >= limit:
            _hits[key] = q
            return False
        q.append(now)
        _hits[key] = q
        return True


def reset_limits() -> None:
    with _lock:
        _hits.clear()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def ensure_schema(conn: Any) -> None:
    if not schema_migrate_allowed():
        return
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS account_deletion_requests (
            id TEXT PRIMARY KEY,
            reference TEXT NOT NULL UNIQUE,
            identifier TEXT NOT NULL,
            contact_email TEXT NOT NULL,
            note TEXT,
            matched_player_id TEXT,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            closed_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_deletion_requests_status ON account_deletion_requests (status, created_at);

        -- Purchase records kept after account deletion, detached from the player (no FK).
        CREATE TABLE IF NOT EXISTS retained_purchase_records (
            id TEXT PRIMARY KEY,
            deleted_ref TEXT NOT NULL,
            source TEXT NOT NULL,
            external_id TEXT NOT NULL,
            order_id TEXT,
            product_id TEXT,
            pack_id TEXT,
            coins INTEGER NOT NULL,
            status TEXT NOT NULL,
            purchased_at TEXT,
            retained_at TEXT NOT NULL,
            UNIQUE (source, external_id)
        );
        """
    )


def table_ready(conn: Any) -> bool:
    try:
        return bool(_columns(conn, "account_deletion_requests"))
    except Exception:
        return False


def _columns(conn: Any, table: str) -> set[str]:
    import db as dbmod

    return dbmod.table_columns(conn, table)


def _table_exists(conn: Any, table: str) -> bool:
    try:
        return bool(_columns(conn, table))
    except Exception:
        return False


# ------------------------------------------------------------------ purchase retention


def detach_purchase_records(conn: Any, player_id: str) -> int:
    """Copy purchase records into retained_purchase_records under a random deleted reference,
    then remove the originals so the player row can go. Runs inside the delete transaction.

    If the player has Google Play purchases but the retention table is not there yet (hosted DB
    before the migration), this raises and the whole deletion rolls back: nothing is half-deleted.
    """
    ref = DELETED_PREFIX + str(uuid.uuid4())
    now = _now().isoformat()
    moved = 0
    have_retained = _table_exists(conn, "retained_purchase_records")
    if _table_exists(conn, "play_purchases"):
        rows = conn.execute(
            "SELECT purchase_token, order_id, product_id, pack_id, coins, status, created_at "
            "FROM play_purchases WHERE player_id = ?",
            (player_id,),
        ).fetchall()
        if rows and not have_retained:
            raise RuntimeError("purchase retention table missing")
        for r in rows:
            conn.execute(
                """
                INSERT INTO retained_purchase_records
                    (id, deleted_ref, source, external_id, order_id, product_id, pack_id, coins, status,
                     purchased_at, retained_at)
                VALUES (?, ?, 'google_play', ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (source, external_id) DO NOTHING
                """,
                (str(uuid.uuid4()), ref, r["purchase_token"], r["order_id"], r["product_id"], r["pack_id"],
                 int(r["coins"]), r["status"], r["created_at"], now),
            )
            moved += 1
        if rows:
            conn.execute("DELETE FROM play_purchases WHERE player_id = ?", (player_id,))
    rows = conn.execute(
        "SELECT session_id, asset, amount, created_at FROM processed_sessions WHERE player_id = ?",
        (player_id,),
    ).fetchall()
    if rows and have_retained:
        for r in rows:
            conn.execute(
                """
                INSERT INTO retained_purchase_records
                    (id, deleted_ref, source, external_id, order_id, product_id, pack_id, coins, status,
                     purchased_at, retained_at)
                VALUES (?, ?, 'stripe', ?, NULL, NULL, NULL, ?, 'credited', ?, ?)
                ON CONFLICT (source, external_id) DO NOTHING
                """,
                (str(uuid.uuid4()), ref, r["session_id"], int(float(r["amount"])), r["created_at"], now),
            )
            moved += 1
    if rows and not have_retained:
        # No retention table yet: processed_sessions has no foreign key, so keep the rows but
        # replace the player id with the deleted reference.
        conn.execute("UPDATE processed_sessions SET player_id = ? WHERE player_id = ?", (ref, player_id))
    return moved


def purge_retained(conn: Any, years: int = PURCHASE_RETENTION_YEARS) -> int:
    if not _table_exists(conn, "retained_purchase_records"):
        return 0
    cutoff = (_now() - timedelta(days=365 * years)).isoformat()
    cur = conn.execute("DELETE FROM retained_purchase_records WHERE retained_at < ?", (cutoff,))
    return max(0, int(getattr(cur, "rowcount", 0) or 0))


# ------------------------------------------------------------------ deletion requests


def _clean(value: Any, limit: int) -> str:
    text = str(value or "").strip()
    text = "".join(ch for ch in text if ch.isprintable())
    return text[:limit]


def validate_request(identifier: Any, email: Any, note: Any) -> tuple[dict | None, str | None]:
    ident = _clean(identifier, 120)
    mail = _clean(email, 200).lower()
    extra = _clean(note, 500)
    if len(ident) < 2:
        return None, "Enter your player ID or username."
    if not _EMAIL_RE.match(mail):
        return None, "Enter a valid contact email address."
    return {"identifier": ident, "email": mail, "note": extra}, None


def match_player(conn: Any, identifier: str) -> str | None:
    """Best-effort match for the operator: exact player id, else a unique nickname."""
    try:
        row = conn.execute("SELECT id FROM players WHERE id = ?", (identifier,)).fetchone()
        if row:
            return row["id"]
        rows = conn.execute(
            "SELECT id FROM players WHERE LOWER(nickname) = LOWER(?) LIMIT 2", (identifier,)
        ).fetchall()
        if len(rows) == 1:
            return rows[0]["id"]
    except Exception:
        return None
    return None


def create_request(identifier: str, email: str, note: str) -> tuple[str, bool]:
    """Store a request. Returns (reference, created). A repeat of the same open request
    returns the existing reference instead of a duplicate row."""
    conn = ledger.get_conn()
    if not table_ready(conn):
        raise RuntimeError("deletion requests are not available")
    with ledger.transaction() as c:
        dup = c.execute(
            "SELECT reference FROM account_deletion_requests WHERE LOWER(identifier) = LOWER(?) "
            "AND contact_email = ? AND status = 'pending' ORDER BY created_at LIMIT 1",
            (identifier, email),
        ).fetchone()
        if dup:
            return dup["reference"], False
        rid = str(uuid.uuid4())
        ref = "DEL-" + secrets.token_hex(4).upper()
        now = _now().isoformat()
        c.execute(
            """
            INSERT INTO account_deletion_requests
                (id, reference, identifier, contact_email, note, matched_player_id, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)
            """,
            (rid, ref, identifier, email, note or None, match_player(c, identifier), now, now),
        )
        # opportunistic clean-up of old closed requests
        cutoff = (_now() - timedelta(days=REQUEST_RETENTION_DAYS)).isoformat()
        c.execute(
            "DELETE FROM account_deletion_requests WHERE closed_at IS NOT NULL AND closed_at < ?", (cutoff,)
        )
    return ref, True


def new_form_token() -> str:
    return secrets.token_urlsafe(32)


def token_ok(cookie_value: str | None, form_value: str | None) -> bool:
    if not cookie_value or not form_value:
        return False
    return secrets.compare_digest(str(cookie_value), str(form_value))


def email_fingerprint(email: str) -> str:
    return hashlib.sha256(email.lower().encode()).hexdigest()[:16]
