# Additive migration: `account_deletion_requests` and `retained_purchase_records`

**LIVE SCHEMA CHANGE WHEN MERGED.** Branch `feature/account-deletion-page` only. Do not merge to `main` (auto-deploys) without Andrew's explicit sign-off.

**Status:** created automatically on local SQLite and in tests. **Not created** when a hosted `DATABASE_URL` is set unless `ALLOW_SCHEMA_MIGRATE=1` (same gate as the other additive tables, `account_deletion.ensure_schema()` from `ledger.init_db()`).

## SQL (additive only; no existing table or column is altered or dropped)

```sql
CREATE TABLE IF NOT EXISTS account_deletion_requests (
    id TEXT PRIMARY KEY,
    reference TEXT NOT NULL UNIQUE,
    identifier TEXT NOT NULL,          -- player ID or username as typed by the requester
    contact_email TEXT NOT NULL,
    note TEXT,
    matched_player_id TEXT,            -- best-effort match for the operator
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    closed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_deletion_requests_status ON account_deletion_requests (status, created_at);

CREATE TABLE IF NOT EXISTS retained_purchase_records (
    id TEXT PRIMARY KEY,
    deleted_ref TEXT NOT NULL,         -- random "deleted:<uuid>", not linked to any player row
    source TEXT NOT NULL,              -- google_play | stripe
    external_id TEXT NOT NULL,         -- purchase token or Checkout session id
    order_id TEXT,
    product_id TEXT,
    pack_id TEXT,
    coins INTEGER NOT NULL,
    status TEXT NOT NULL,
    purchased_at TEXT,
    retained_at TEXT NOT NULL,
    UNIQUE (source, external_id)
);
```

## Behaviour before the migration is applied on the hosted DB

- `/delete-account` still works for signed-in deletion; the request form shows "not available right now" (no crash).
- Account deletion for a player **with Google Play purchases** fails safely (transaction rolls back, nothing half-deleted) until `retained_purchase_records` exists. Players without Play purchases delete normally; their Stripe session records are kept but unlinked in `processed_sessions`.

## Deploy steps after sign-off

1. Merge, then set `ALLOW_SCHEMA_MIGRATE=1` on the Render service for one restart (or run the SQL above once), then remove the flag.
2. Check `/delete-account` shows the request form.

## Rollback

`DROP TABLE IF EXISTS account_deletion_requests; DROP TABLE IF EXISTS retained_purchase_records;` (export first if requests or retained records exist).
