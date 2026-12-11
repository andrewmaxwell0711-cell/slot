# Additive migration: Weekly Club Leagues (6 tables + 1 partial index)

**Branch:** `feature/club-leagues` (from `main` 46c3b6a). Not merged, not deployed. **Needs Andrew's explicit sign-off before it reaches the live database** (L1: live schema change).

**IMPORTANT - how this reaches production:** `leagues.ensure_schema()` runs from `ledger.init_db()` whenever `ALLOW_SCHEMA_MIGRATE=1` (already set on the Render service) or `DATABASE_URL` is unset. So merging this branch to `main` and letting Render auto-deploy **creates these tables on the first boot**. Merge = schema change. With the gate closed every league read fails open (`available: false`) and every write is refused.

## What it does

Each Perth week (Monday 00:00 Australia/Perth - the same clock as club weeks, missions and the daily chest) an *active* club (one whose member played a staked round) is placed in a league of 10-15 clubs in its tier (Bronze, Silver, Gold, Crystal), grouped by club size (1-9, 10-19, 20-30 members; a league under 10 clubs accepts any size). At week end the top clubs move up, the bottom clubs move down (top/bottom `n // 5`, max 3; no demotion below Bronze, no promotion above Crystal, a club needs 200 points to promote). Members claim a free-coin reward for last week and may earn a Champion/Podium badge.

**League points come from play only:** 10 per settled staked round (flat, whatever the stake; max 150 rounds a week), 100 per completed season mission (not the "bet N coins" ones; max 15), 100 per different day played (max 7). Bet size, win size and purchases are never read. Per-player weekly maximum 3,700.

**Rewards:** `base x multiplier` of free coins; base 500 / 1,000 / 2,000 / 4,000 by tier; rank 1 x3, 2 x2, 3 x1.5, top half x1, others x0.5 (multipliers above x1 only in leagues of 4+ clubs). A member needs 50 points and the club 200. Written to the ledger as kind `league_reward` (free coins, like `club_reward` and `gift_free`). Not taken from the house pool, no RTP effect. No cash value, no cash-out, nothing for sale.

## SQL (additive, no existing table altered)

```sql
CREATE TABLE IF NOT EXISTS league_weeks (week_id TEXT PRIMARY KEY, created_at TEXT NOT NULL, settled_at TEXT);
CREATE TABLE IF NOT EXISTS league_leagues (
    id TEXT PRIMARY KEY, week_id TEXT NOT NULL, tier INTEGER NOT NULL, number INTEGER NOT NULL,
    size_band INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS league_leagues_week_tier ON league_leagues(week_id, tier);
CREATE TABLE IF NOT EXISTS league_entries (
    week_id TEXT NOT NULL, club_id TEXT NOT NULL, league_id TEXT NOT NULL, tier INTEGER NOT NULL,
    size_at_entry INTEGER NOT NULL DEFAULT 1, placed_at TEXT NOT NULL,
    final_rank INTEGER, final_points INTEGER, league_size INTEGER, result TEXT, next_tier INTEGER, settled_at TEXT,
    PRIMARY KEY (week_id, club_id));
CREATE INDEX IF NOT EXISTS league_entries_league ON league_entries(league_id);
CREATE INDEX IF NOT EXISTS league_entries_club ON league_entries(club_id, week_id);
CREATE TABLE IF NOT EXISTS league_member_points (
    week_id TEXT NOT NULL, club_id TEXT NOT NULL, player_id TEXT NOT NULL,
    rounds INTEGER NOT NULL DEFAULT 0, mission_points INTEGER NOT NULL DEFAULT 0,
    active_days TEXT NOT NULL DEFAULT '', points INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (week_id, club_id, player_id));
CREATE INDEX IF NOT EXISTS league_points_player ON league_member_points(player_id, week_id);
CREATE TABLE IF NOT EXISTS league_claims (
    claim_key TEXT PRIMARY KEY, week_id TEXT NOT NULL, club_id TEXT NOT NULL, player_id TEXT NOT NULL,
    tier INTEGER NOT NULL, rank INTEGER NOT NULL, amount INTEGER NOT NULL, badge_id TEXT, created_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS league_claims_player_week ON league_claims(player_id, week_id);
CREATE UNIQUE INDEX IF NOT EXISTS ledger_league_reward_once
    ON ledger_entries(stripe_session_id) WHERE kind = 'league_reward';
```

The last statement adds one **partial unique index on the existing `ledger_entries` table** (same pattern as `ledger_gift_free_once`). It is additive but is the only change touching a hot table; it only indexes rows of the new kind, so existing rows are unaffected and creation is fast.

No foreign keys, so account deletion is never blocked (`auth._delete_player_rows` calls `leagues.delete_rows`, which removes the player's points and claim rows).

## Concurrency and idempotency

- **Placement / settlement:** serialised by `SELECT ... FOR UPDATE` on the current week's `league_weeks` row. Lazy: the first staked play or league view in a new week settles all finished weeks and places clubs (there is no cron on the free plan). Settlement only writes rows where `settled_at IS NULL`.
- **Claim:** one transaction = player row lock + cool-off check (`playtime.check_break(..., lock=True)`) + week lock + `INSERT ... ON CONFLICT (claim_key) DO NOTHING` (claim key `league-week:<week>:player:<id>`, also unique per player+week) + balance credit + ledger row with the same key (unique index). A second or racing claim changes nothing.
- **Cool-off:** `/api/clubs/league/claim` is in `BREAK_BLOCKED_RULES` and the check is repeated inside the transaction. Play is already blocked during a break, so no points accrue either.

## Rollback

Code: revert the merge. Data: the six tables are self-contained and can be dropped (`DROP TABLE league_claims, league_member_points, league_entries, league_leagues, league_weeks; DROP INDEX ledger_league_reward_once;`). Already-paid `league_reward` coins stay in players' balances and the ledger (immutable history); decide first whether to leave them.
