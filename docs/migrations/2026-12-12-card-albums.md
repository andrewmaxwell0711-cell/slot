# Card Albums schema (2026-12-12)

Branch: feature/card-albums. **Not applied to production.** Applying it needs Andrew's sign-off (L1).

## What boot creates

When ALLOW_SCHEMA_MIGRATE=1 (already set on the Render web service), ledger.init_db -> albums.ensure_schema creates:

| Object | Kind | Purpose |
|---|---|---|
| album_cards | table, PK (player_id, season_id, card_id) | card counts per player per season (CHECK count >= 0) |
| album_drops | table | every card received (play / daily / swap), seen flag drives the reveal |
| album_drops_player_seen | index | unseen badge lookup |
| album_days | table, PK (player_id, day_id) | per Perth day: play drops, daily drop claimed, offers posted, swaps done |
| album_rewards | table, PK claim_key, UNIQUE (player_id, season_id, reward_id) | set/album payouts, once per player per season |
| album_swaps | table | clubmate swap offers (open / accepted / cancelled / expired) |
| album_swaps_club_status | index | club swap board |
| album_swaps_offer_key | partial unique index | idempotent offer posts |
| album_swaps_one_open_per_card | partial unique index | one open offer per spare card |
| ledger_album_reward_once | partial unique index on ledger_entries(stripe_session_id) WHERE kind = 'album_reward' | second guard against a double payout |

Additive only: no existing column is changed or dropped and no column is added to an existing table. Rehearsed on local
Postgres 17 (schema created by origin/main first, then this branch booted twice): 5 new tables, 0 changed columns,
11 new indexes including the PKs.

## Postgres locking

CREATE ... IF NOT EXISTS takes table locks even when the object exists (the CREATE INDEX on ledger_entries takes SHARE),
which deadlocked concurrent league claims in 1.0.1 QA. albums.ensure_schema uses the same _pg_schema_present /
to_regclass guard as leagues (31196bf): once every object exists, hot paths run no DDL. delete_rows also checks the
catalogue first so a missing table can't abort an account-deletion transaction on Postgres.

Lock order everywhere: player rows (sorted by id) -> album_days / album_swaps rows. Swap accept locks both players in
sorted order, then the swap row FOR UPDATE.

## Ledger

Payouts are written as ledger_entries.kind = 'album_reward' (house-issued free coins, note starts with "free:"),
stripe_session_id = album:{season}:{reward}:player:{player}. Nothing in this feature debits coins.

## Rollback

The feature is inert without its routes. To remove the data (only with sign-off): DROP TABLE album_swaps, album_rewards,
album_days, album_drops, album_cards; DROP INDEX ledger_album_reward_once. album_reward ledger rows stay as history.
