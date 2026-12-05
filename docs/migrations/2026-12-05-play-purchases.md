# Additive migration: `play_purchases` (Google Play Billing)

**Status:** applied automatically on local SQLite and in unit tests. **Not applied** when a hosted `DATABASE_URL` is set, unless `ALLOW_SCHEMA_MIGRATE=1`.
Branch `android/capacitor` only. **Do not run against the production Render Postgres** without sign-off.

## SQL (additive, safe)

```sql
CREATE TABLE IF NOT EXISTS play_purchases (
    purchase_token TEXT PRIMARY KEY,           -- unique: one credit per Google purchase token
    idempotency_key TEXT NOT NULL UNIQUE,      -- "order:<GPA...>" or "token:<sha256>"
    order_id TEXT UNIQUE,
    player_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    pack_id TEXT NOT NULL,
    coins INTEGER NOT NULL,
    status TEXT NOT NULL,                      -- credited | voided
    acknowledged INTEGER NOT NULL DEFAULT 0,
    consumed INTEGER NOT NULL DEFAULT 0,
    clawback_coins INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    voided_at TEXT,
    FOREIGN KEY (player_id) REFERENCES players(id)
);
CREATE INDEX IF NOT EXISTS idx_play_purchases_player ON play_purchases (player_id);
```

- No existing tables or columns are altered. Pending purchases are never stored (nothing credited until Google says purchased).
- Coin credits also write `ledger_entries` rows with `kind = 'purchased'`; voids write `kind = 'purchase_voided'` (negative amount, never below a zero balance).

## How it is applied

`play_billing.ensure_schema(conn)` from `ledger.init_db()`, gated like the other additive migrations (`ALLOW_SCHEMA_MIGRATE=1` or no `DATABASE_URL`).

## Rollback

`DROP TABLE IF EXISTS play_purchases;` (only before any real purchase exists; afterwards keep it as the purchase record).
