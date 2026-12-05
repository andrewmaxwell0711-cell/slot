# Additive migration: `player_playtime` (session reminders + cool-off)

**Status:** applied automatically on local SQLite and in unit tests. **Not applied** when a hosted `DATABASE_URL` is set, unless `ALLOW_SCHEMA_MIGRATE=1` (same rule as `player_prefs`, see `2026-11-28-player-prefs.md`).

**Do not run this branch (`feature/playtime-cooloff`) against the production Render Postgres** (`crystal-casino-db`) and do not merge it to `main` (which auto-deploys) until Andrew signs off. L1: a live schema change needs explicit sign-off.

## Purpose

Server-side storage for the responsible-play tools:

- the player's session-reminder choice (30 / 60 / 120 minutes, or 0 = off; default 60),
- the current play session (start time, last game action, ledger id at the start, next reminder time),
- an optional cool-off ("Take a break") end time.

## SQL (additive, safe)

```sql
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
```

- No existing table or column is altered or dropped. The table is empty until a player changes a setting, plays, or starts a break (rows are created lazily).
- Timestamps are ISO-8601 UTC strings. A deliberate choice: no foreign key to `players`, so account deletion cannot be blocked by this table (`auth._delete_player_rows` removes the row through `playtime.delete_rows`).
- Session win/loss is derived from the existing `ledger_entries` (kinds `spin_bet`, `gamble_bet`, `side_bet` vs `spin_win`, `gamble_win`, `side_win`); no ledger change.

## How it is applied

`playtime.ensure_schema(conn)` runs from `ledger.init_db()` when `ALLOW_SCHEMA_MIGRATE=1` or `DATABASE_URL` is unset. Otherwise it only checks whether the table already exists.

## Behaviour on a database that has NOT been migrated

The feature fails **open** and loudly where it must:

- `GET /api/playtime` reports `available: false`; the Settings section is hidden by the client.
- No reminder is ever due, and **no break is enforced** (there is nothing to read).
- Writes (`/api/playtime/settings|ack|break`) answer HTTP 503 "not available yet".
- Games, shop and bonuses behave exactly as before. Merging this code to `main` before the table exists therefore changes nothing for players, and cannot lock anyone out.

So the order for a release is: back up, apply the migration (SQL above, or `ALLOW_SCHEMA_MIGRATE=1` for one start), then deploy / verify.

## Rollback

`DROP TABLE IF EXISTS player_playtime;` - balances, purchases and game maths are unaffected, and the app falls back to the unmigrated behaviour above.
