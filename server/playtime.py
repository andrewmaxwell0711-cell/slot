"""Responsible-play tools: session reminders and a cool-off ("Take a break").

Everything here is server-side and per player (guest or signed-in):

* Session reminder - an optional check-in after N minutes of play (30 / 60 / 120
  or off, default 60). A "session" is a run of play where no gap between game
  actions reaches SESSION_GAP_SECONDS. The session coin win/loss is summed from
  the ledger (bets vs. wins since the session started); grants, bonuses and
  coin purchases are not part of it.
* Cool-off - a 24 hour or 7 day break. While it runs, game / bet endpoints, the
  coin shop and free-bonus claims refuse (see app.BREAK_BLOCKED_RULES, plus the
  ledger-level guard in ledger._take_stake / _take_coins / claim_*). It cannot
  be cancelled early. Picking a break while one is running can only move the
  end later (end = max(current end, now + duration)).

The player_playtime table is additive (CREATE TABLE IF NOT EXISTS). Like
player_prefs it is applied automatically on local SQLite and in tests, and is
NOT applied against a hosted DATABASE_URL unless ALLOW_SCHEMA_MIGRATE=1. See
docs/migrations/2026-12-05-playtime-cooloff.md. Until the table exists every
read fails open (no reminder, no break) and every write answers 503.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import db as dbmod
import prefs

REMINDER_OPTIONS = (0, 30, 60, 120)  # minutes; 0 = off
DEFAULT_REMINDER_MINUTES = 60
BREAK_OPTIONS = {"24h": 24 * 3600, "7d": 7 * 24 * 3600}
BREAK_LABELS = {"24h": "24 hours", "7d": "7 days"}
SESSION_GAP_SECONDS = 30 * 60  # this long without a game action ends a session

BET_KINDS = ("spin_bet", "gamble_bet", "side_bet")
WIN_KINDS = ("spin_win", "gamble_win", "side_win")

BREAK_MESSAGE = (
    "You're on a break, so games, the coin shop and free bonuses are paused "
    "until it ends. Your coins are safe. The end time is in Settings."
)
UNAVAILABLE_MESSAGE = "Responsible-play settings are not available yet."

# Tests patch this to move time.
now_fn: Callable[[], datetime] = lambda: datetime.now(timezone.utc)

_ready: bool | None = None


class OnBreak(Exception):
    """Raised when a player on a break tries to play, buy coins or claim a bonus."""

    def __init__(self, until: datetime):
        super().__init__(BREAK_MESSAGE)
        self.until = until

    def payload(self) -> dict[str, Any]:
        return {"error": BREAK_MESSAGE, "on_break": True, "break_until": iso(self.until)}


class Unavailable(Exception):
    pass


class BadRequest(ValueError):
    pass


def now() -> datetime:
    return now_fn()


def iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


# ---------------------------------------------------------------- schema

def ensure_schema(conn: Any) -> None:
    global _ready
    _ready = None
    if prefs.schema_migrate_allowed():
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS player_playtime (
                player_id TEXT PRIMARY KEY,
                reminder_minutes INTEGER NOT NULL DEFAULT 60,
                session_start TEXT,
                session_ledger_id BIGINT NOT NULL DEFAULT 0,
                last_activity TEXT,
                next_reminder_at TEXT,
                break_until TEXT,
                break_started_at TEXT,
                updated_at TEXT NOT NULL
            );
            """
        )
        _ready = True
    else:
        _ready = bool(dbmod.table_columns(conn, "player_playtime"))


def is_ready(conn: Any | None = None) -> bool:
    global _ready
    if _ready is None:
        import ledger

        c = conn or ledger.get_conn()
        try:
            _ready = bool(dbmod.table_columns(c, "player_playtime"))
        except Exception:
            _ready = False
    return bool(_ready)


def delete_rows(conn: Any, player_id: str) -> None:
    """Called when a player's data is deleted (account deletion)."""
    if is_ready(conn):
        conn.execute("DELETE FROM player_playtime WHERE player_id = ?", (player_id,))


# ---------------------------------------------------------------- row helpers

def _row(conn: Any, player_id: str, lock: bool = False) -> dict[str, Any] | None:
    sql = "SELECT * FROM player_playtime WHERE player_id = ?"
    if lock:
        sql += " FOR UPDATE"
    r = conn.execute(sql, (player_id,)).fetchone()
    return dict(r) if r else None


def _ensure_row(conn: Any, player_id: str) -> dict[str, Any]:
    r = _row(conn, player_id, lock=True)
    if r:
        return r
    conn.execute(
        "INSERT INTO player_playtime (player_id, reminder_minutes, updated_at) VALUES (?, ?, ?) "
        "ON CONFLICT (player_id) DO NOTHING",
        (player_id, DEFAULT_REMINDER_MINUTES, iso(now())),
    )
    return _row(conn, player_id, lock=True) or {}


def _update(conn: Any, player_id: str, **fields: Any) -> None:
    fields["updated_at"] = iso(now())
    cols = ", ".join(f"{k} = ?" for k in fields)
    conn.execute(f"UPDATE player_playtime SET {cols} WHERE player_id = ?", (*fields.values(), player_id))


def _break_end(row: dict[str, Any] | None, at: datetime) -> datetime | None:
    """The end of a running break, or None. A break ends exactly at break_until."""
    until = parse((row or {}).get("break_until"))
    return until if until is not None and at < until else None


def _reminder_minutes(row: dict[str, Any] | None) -> int:
    if not row:
        return DEFAULT_REMINDER_MINUTES
    try:
        m = int(row.get("reminder_minutes"))
    except (TypeError, ValueError):
        return DEFAULT_REMINDER_MINUTES
    return m if m in REMINDER_OPTIONS else DEFAULT_REMINDER_MINUTES


# ---------------------------------------------------------------- cool-off guard

def check_break(conn: Any, player_id: str, *, lock: bool = False) -> None:
    """Raise OnBreak if the player is on a break. No-op until the table exists."""
    if not is_ready(conn):
        return
    until = _break_end(_row(conn, player_id, lock=lock), now())
    if until is not None:
        raise OnBreak(until)


# ---------------------------------------------------------------- session

def session_net_coins(conn: Any, player_id: str, since_id: int) -> int:
    """Wins minus bets from the ledger since the session started (grants/purchases excluded)."""
    def total(kinds: tuple[str, ...]) -> int:
        marks = ", ".join("?" for _ in kinds)
        r = conn.execute(
            f"SELECT COALESCE(SUM(amount), 0) AS t FROM ledger_entries "
            f"WHERE player_id = ? AND id > ? AND kind IN ({marks})",
            (player_id, int(since_id or 0), *kinds),
        ).fetchone()
        return int(round(float(r["t"] or 0)))

    return total(WIN_KINDS) - total(BET_KINDS)


def _session_view(row: dict[str, Any] | None, at: datetime) -> dict[str, Any] | None:
    """Session timing only (no ledger access). None when no session is running."""
    if not row:
        return None
    start, last = parse(row.get("session_start")), parse(row.get("last_activity"))
    if start is None or last is None or (at - last).total_seconds() >= SESSION_GAP_SECONDS:
        return None
    return {"start": start, "elapsed": max(0, int((at - start).total_seconds()))}


def _reminder_due(row: dict[str, Any] | None, at: datetime) -> bool:
    minutes = _reminder_minutes(row)
    sess = _session_view(row, at)
    if not minutes or not sess or _break_end(row, at) is not None:
        return False
    if sess["elapsed"] < minutes * 60:
        return False
    nxt = parse((row or {}).get("next_reminder_at"))
    return nxt is None or at >= nxt


def touch(player_id: str) -> None:
    """Record a game action: starts a new session after an idle gap, else refreshes activity."""
    import ledger

    if not is_ready():
        return
    at = now()
    with ledger.transaction() as conn:
        ledger.lock_player(conn, player_id)
        row = _ensure_row(conn, player_id)
        last = parse(row.get("last_activity"))
        idle = (at - last).total_seconds() if last else None
        if idle is None or idle >= SESSION_GAP_SECONDS:
            r = conn.execute(
                "SELECT COALESCE(MAX(id), 0) AS m FROM ledger_entries WHERE player_id = ?", (player_id,)
            ).fetchone()
            _update(
                conn, player_id,
                session_start=iso(at), session_ledger_id=int(r["m"] or 0),
                last_activity=iso(at), next_reminder_at=None,
            )
        else:
            _update(conn, player_id, last_activity=iso(at))


# ---------------------------------------------------------------- public state

def status(player_id: str) -> dict[str, Any]:
    import ledger

    conn = ledger.get_conn()
    at = now()
    base = {
        "available": False,
        "reminder_minutes": DEFAULT_REMINDER_MINUTES,
        "reminder_options": list(REMINDER_OPTIONS),
        "break_options": [{"id": k, "label": BREAK_LABELS[k], "seconds": s} for k, s in BREAK_OPTIONS.items()],
        "on_break": False,
        "break_until": None,
        "break_remaining_seconds": 0,
        "session": None,
        "reminder_due": False,
        "server_time": iso(at),
    }
    if not is_ready(conn):
        return base
    row = _row(conn, player_id)
    base["available"] = True
    base["reminder_minutes"] = _reminder_minutes(row)
    until = _break_end(row, at)
    if until is not None:
        base["on_break"] = True
        base["break_until"] = iso(until)
        base["break_remaining_seconds"] = max(0, int((until - at).total_seconds()))
        base["break_started_at"] = (row or {}).get("break_started_at")
    sess = _session_view(row, at)
    if sess:
        base["session"] = {
            "started_at": iso(sess["start"]),
            "minutes": sess["elapsed"] // 60,
            "seconds": sess["elapsed"],
            "net_coins": session_net_coins(conn, player_id, int((row or {}).get("session_ledger_id") or 0)),
        }
    base["reminder_due"] = _reminder_due(row, at)
    return base


# ---------------------------------------------------------------- changes

def _require_ready() -> None:
    if not is_ready():
        raise Unavailable(UNAVAILABLE_MESSAGE)


def set_reminder_minutes(player_id: str, minutes: Any) -> dict[str, Any]:
    import ledger

    _require_ready()
    try:
        value = int(minutes)
    except (TypeError, ValueError):
        raise BadRequest("Choose 30, 60 or 120 minutes, or off.")
    if isinstance(minutes, bool) or value not in REMINDER_OPTIONS:
        raise BadRequest("Choose 30, 60 or 120 minutes, or off.")
    ledger.ensure_player(player_id)
    with ledger.transaction() as conn:
        ledger.lock_player(conn, player_id)
        _ensure_row(conn, player_id)
        _update(conn, player_id, reminder_minutes=value, next_reminder_at=None)
    return status(player_id)


def acknowledge_reminder(player_id: str, action: str) -> dict[str, Any]:
    """Keep playing / Take a break both dismiss the check-in; the next one is N minutes later."""
    import ledger

    _require_ready()
    if action not in ("continue", "break"):
        raise BadRequest("Unknown action.")
    ledger.ensure_player(player_id)
    with ledger.transaction() as conn:
        ledger.lock_player(conn, player_id)
        row = _ensure_row(conn, player_id)
        minutes = _reminder_minutes(row)
        if minutes:
            _update(conn, player_id, next_reminder_at=iso(now() + timedelta(minutes=minutes)))
    return status(player_id)


def start_break(player_id: str, duration: Any, confirmed: Any) -> dict[str, Any]:
    """Start or extend a break. Never shortens one, and there is no cancel."""
    import ledger

    _require_ready()
    if duration not in BREAK_OPTIONS:
        raise BadRequest("Choose a break of 24 hours or 7 days.")
    if confirmed is not True:
        raise BadRequest("Please confirm that you want to start this break.")
    ledger.ensure_player(player_id)
    with ledger.transaction() as conn:
        ledger.lock_player(conn, player_id)
        row = _ensure_row(conn, player_id)
        at = now()
        proposed = at + timedelta(seconds=BREAK_OPTIONS[duration])
        current = _break_end(row, at)
        if current is None:
            _update(conn, player_id, break_until=iso(proposed), break_started_at=iso(at))
        elif proposed > current:
            _update(conn, player_id, break_until=iso(proposed))
    return status(player_id)


def break_end_for(player_id: str) -> datetime | None:
    import ledger

    conn = ledger.get_conn()
    if not is_ready(conn):
        return None
    return _break_end(_row(conn, player_id), now())


def carry_break(player_id: str, until: datetime | None) -> None:
    """Make sure `player_id` is on a break at least until `until` (sign-in, sign-out, merge).

    Stops a break from being shaken off by switching between a guest and an account.
    """
    import ledger

    if until is None or not is_ready():
        return
    at = now()
    if until <= at:
        return
    ledger.ensure_player(player_id)
    with ledger.transaction() as conn:
        ledger.lock_player(conn, player_id)
        row = _ensure_row(conn, player_id)
        current = _break_end(row, at)
        if current is None or until > current:
            _update(conn, player_id, break_until=iso(until),
                    break_started_at=(row.get("break_started_at") if current else iso(at)))
