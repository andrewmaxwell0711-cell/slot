# Additive migration: Club gifts (daily free-coin gifts between club members)

**Status:** applied automatically on local SQLite and in unit tests. **Not applied** when a hosted `DATABASE_URL` is set, unless `ALLOW_SCHEMA_MIGRATE=1` (same gate as clubs, prefs, season). The gift API answers `503 unavailable` when the gate is closed.

**Branch:** `feature/club-gifts`. Not merged to `main`, not deployed. Do not run against the production Render Postgres without Andrew's sign-off. Never set `ALLOW_SCHEMA_MIGRATE=1` on production.

## What it does

A club member can send each *other* member of the same club one gift per day. A gift is a **house-issued free-coin grant** that names a sender:

- The amount is a server constant (`club_gifts.GIFT_COINS = 1000`). The client cannot choose or influence it.
- **Nothing is debited from the sender**, and nothing is moved between players, so no value can be traded. The sender's balance and purchased coins are never read or written. Gifts do not touch the game house pool (so RTP is unaffected), exactly like club weekly rewards.
- The recipient must **claim** a gift. Claiming credits the single coin balance and writes one `ledger_entries` row with `kind = 'gift_free'`.
- Coins still have no cash value and no cash-out exists.

## Rules and where each is enforced

| Rule | Value | Enforced by |
|---|---|---|
| One gift per sender → recipient per day | Day = **Australia/Perth calendar date** (midnight AWST = 16:00 UTC), same clock as the daily chest, missions and club weeks | `UNIQUE (sender_id, recipient_id, day_id)` plus a pre-check |
| Same club only, no self gifts | both people in the same, non-disbanded club **at send time** | membership re-checked after both player rows are locked |
| Recipient daily cap | 25 gifts received per Perth day (`DAILY_RECEIVE_CAP`) | count taken under a row lock on the recipient |
| Expiry | 7 days after sending (`EXPIRY_DAYS`) | `expires_at` checked on claim; swept lazily to `status = 'expired'` |
| Send idempotency | optional `Idempotency-Key` header or `key` body field (8–64 chars `[A-Za-z0-9_.-]`) | `UNIQUE (sender_id, send_key) WHERE send_key IS NOT NULL` |
| Claim idempotency | same key, stored as `claim_batch` | status flip `pending → claimed` is a conditional UPDATE under the recipient row lock |
| No double credit | one ledger row per gift | `UNIQUE (stripe_session_id) WHERE kind = 'gift_free'` (`gift:<gift id>`) |
| Immutable ledger rows | `gift_free` entries cannot be updated or deleted | SQLite triggers (below). **Postgres: apply the trigger below manually; not exercised by the local suite.** |
| Rate limit | 20 send requests / 60 s and 30 claim requests / 60 s per player | in-process limiter (`errors.allow_report`); per gunicorn worker, so the database constraints above remain the real guard |

### Decisions

- **Day = Perth, not UTC.** Players are in Australia and every other daily mechanic already resets at Perth midnight. A gift sent just before midnight can be followed by another to the same person right after.
- **Leaving a club does not break pending claims.** Gifts already sent stay claimable until they expire; claiming does not require club membership. Sending requires current membership of both people. Leaving and re-joining another club does not reset the per-pair daily limit (the unique key is per pair and day, not per club).
- **Public handles.** The API never accepts or returns raw player ids. Members are addressed by `ref = HMAC-SHA256(server secret, player id)[:20]`. (The guest cookie is the raw player id, so showing it to other players would let them impersonate each other. The club payload previously exposed `player_id` and `leader_id`; they are now replaced by `ref`, `is_me` and `leader_ref`.)
- **Neutral by design.** No streaks, no "send one back" prompts, no reminders or notifications, no sender rankings. The inbox is passive.

## SQL (additive, safe)

```sql
CREATE TABLE IF NOT EXISTS club_gifts (
    id TEXT PRIMARY KEY,
    club_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    day_id TEXT NOT NULL,                 -- Perth date, YYYY-MM-DD
    amount INTEGER NOT NULL CHECK (amount > 0),
    status TEXT NOT NULL DEFAULT 'pending',   -- pending | claimed | expired
    send_key TEXT,
    claim_batch TEXT,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    claimed_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS club_gifts_pair_day ON club_gifts(sender_id, recipient_id, day_id);
CREATE UNIQUE INDEX IF NOT EXISTS club_gifts_send_key ON club_gifts(sender_id, send_key) WHERE send_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS club_gifts_inbox ON club_gifts(recipient_id, status, expires_at);
CREATE INDEX IF NOT EXISTS club_gifts_recv_day ON club_gifts(recipient_id, day_id);
CREATE UNIQUE INDEX IF NOT EXISTS ledger_gift_free_once ON ledger_entries(stripe_session_id) WHERE kind = 'gift_free';
```

Immutable ledger rows, SQLite (applied automatically):

```sql
CREATE TRIGGER IF NOT EXISTS ledger_gift_free_no_update BEFORE UPDATE ON ledger_entries
WHEN OLD.kind = 'gift_free'
BEGIN SELECT RAISE(ABORT, 'gift_free ledger entries are immutable'); END;
CREATE TRIGGER IF NOT EXISTS ledger_gift_free_no_delete BEFORE DELETE ON ledger_entries
WHEN OLD.kind = 'gift_free'
BEGIN SELECT RAISE(ABORT, 'gift_free ledger entries are immutable'); END;
```

Immutable ledger rows, Postgres (**manual, untested here**):

```sql
CREATE OR REPLACE FUNCTION ledger_gift_free_immutable() RETURNS trigger AS $$
BEGIN
  IF OLD.kind = 'gift_free' THEN
    RAISE EXCEPTION 'gift_free ledger entries are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS ledger_gift_free_guard ON ledger_entries;
CREATE TRIGGER ledger_gift_free_guard BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_gift_free_immutable();
```

- No existing tables or columns are altered or dropped.
- Applied from `ledger.init_db()` via `club_gifts.ensure_schema(conn)` only when `prefs.schema_migrate_allowed()`.

## API

All under `/api/clubs/gifts`, all `POST` bodies optional JSON, all responses are the full club payload (`gifts` key) plus the result fields.

| Route | Body | Result fields |
|---|---|---|
| `GET /api/clubs/gifts` | – | gift state: `amount`, `receive_cap`, `expiry_days`, `inbox[]`, `pending_total`, `sent_today[]` (refs), `me`, `resets_at`, `legal` |
| `POST /send` | `{ref, key?}` | `amount`, `replayed` |
| `POST /send-all` | `{key?}` | `sent`, `replayed`, `skipped_already_sent`, `skipped_recipient_cap` |
| `POST /claim` | `{gift_id, key?}` | `awarded`, `already_claimed`, `replayed`, `coins` |
| `POST /claim-all` | `{key?}` | `awarded`, `claimed`, `replayed`, `coins` |

Errors carry `error` and a machine `code`: `already_sent` 409, `recipient_cap` 409, `not_member` 403, `no_club` 403, `self` 400, `bad_key` 400, `not_found` 404, `expired` 410, `rate_limited` 429, `unavailable` 503.

## Rollback

```sql
DROP INDEX IF EXISTS ledger_gift_free_once;
DROP TRIGGER IF EXISTS ledger_gift_free_no_update;
DROP TRIGGER IF EXISTS ledger_gift_free_no_delete;
DROP TABLE IF EXISTS club_gifts;
```

Coins already credited stay in balances. `gift_free` rows in `ledger_entries` are immutable by design; drop the triggers first only if a deliberate correction is ever needed, and never reverse them as part of a schema rollback. (Drop the unique index only if the table is going away too.)
