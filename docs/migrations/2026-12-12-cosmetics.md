# 2026-12-12 Crystal Customs (cosmetics): additive schema

Branch: `feature/cabinet-skins`. **Not merged, not deployed.** Merging to `main` is a live schema change
(Render boots with `ALLOW_SCHEMA_MIGRATE=1`, so `ledger.init_db()` creates these on the next deploy) and needs
Andrew's sign-off.

## Tables (all new, additive; nothing existing is altered)

| Object | Purpose |
|---|---|
| `cosmetic_owned` (PK player_id, item_id) | One row per owned non-free item. `source` = shop / trophy:<id> / season:<id>:tier:30 / merge:<src>. |
| `cosmetic_owned_grant_key` (unique index on grant_key) | `cosmetic:<player>:<item>`, a second idempotency guard on every grant. |
| `cosmetic_equipped` (PK player_id, item_type) | The equipped item per item type. Free (Common) items are the default when no row exists. |
| `cosmetic_purchases` (PK purchase_key) | `cosmetic-buy:<player>:<client key>`; the idempotency record for coin purchases. |
| `ledger_cosmetic_purchase_once` (partial unique index on ledger_entries.stripe_session_id WHERE kind = 'cosmetic_purchase') | The immutable ledger can hold each purchase key once. |

Ledger: a purchase writes `kind = 'cosmetic_purchase'`, `amount = price` (positive, like other debits),
`stripe_session_id = purchase_key`. Grants write no coin ledger row (no coins move); `cosmetic_owned` is the record.
`playtime.session_net_coins` ignores this kind (it only sums bet/win kinds).

Postgres hot paths (trophy unlock, season claim) never run DDL: `customs.ready()` checks `to_regclass`, the
same deadlock-safe pattern as leagues (31196bf). `ensure_schema` skips DDL once every object exists.

Account deletion removes the player's rows; guest -> account merge copies owned items to the account.

## Rollback

Feature off: revert the merge. The tables can stay (nothing else reads them). To drop them after a revert:

```sql
DROP INDEX IF EXISTS ledger_cosmetic_purchase_once;
DROP TABLE IF EXISTS cosmetic_purchases, cosmetic_equipped, cosmetic_owned;
```

Coins spent on cosmetics stay spent (ledger rows remain); refunding would need a separate, deliberate grant.

## Catalog, rarity and how each item is unlocked

Rarity is tied to how an item unlocks (enforced by `test_customs.py`):
Common = free starter, Rare = coin shop, Epic = achievement, Legendary = seasonal challenge, Mythic = major milestone.
UI colours: Common grey #9ca3af, Rare blue #3b82f6, Epic purple #a855f7, Legendary gold #f5b301, Mythic red #ef4444.

| Item | Type | Rarity | How |
|---|---|---|---|
| classic (Classic Crystal) | cabinet | Common | Free, always owned (today's look) |
| royal (Royal Gold) | cabinet | Rare | 50,000 coins |
| vintage (Vintage Vegas) | cabinet | Rare | 75,000 coins |
| cyber (Cyber Casino) | cabinet | Rare | 100,000 coins |
| dragon (Imperial Dragon) | cabinet | Rare | 150,000 coins |
| diamond (Diamond Palace) | cabinet | Epic | Achievement: Level 25 trophy (reach level 25). Not for sale |
| felt_classic (Casino Green) | table_felt | Common | Free, always owned (today's felt) |
| felt_aurora (Aurora Felt) | table_felt | Legendary | Claim the final free tier (30) of a season pass. Not for sale |
| felt_inferno (Inferno Felt) | table_felt | Mythic | VIP Diamond trophy (level 35). Not for sale |

Players who already hold the trophy get the item the next time they open Customs (idempotent reconcile).

Item types supported by the data model: cabinet, roulette_wheel, card_deck, chips, table_felt, dealer.
Rendered today: cabinet, table_felt. New items of any type are catalog rows in `server/customs.py`
plus CSS keyed on `html[data-<type>]` (e.g. a roulette wheel or card back), no schema change.

## Compliance

- Cosmetic only: no effect on RNG, reels, paytables, payouts, RTP, XP or rewards. `customs.py` imports only
  `COIN_ASSET` from `game` (tested).
- No real-world value, no trading, gifting, selling back or cash-out. Nothing is random (no loot boxes).
- Prices come only from the server catalog; a client-supplied price is ignored (tested).
- Purchase needs a confirm step showing price and balance after. No timers, no limited-time offers.
- Coins remain the only currency. No new Google Play Billing SKU. A direct Play SKU for a skin could be added later;
  it would have to go through `play_billing.py` server-side verification like coin packs, and would be a new
  Play Console product (Data safety / IARC unaffected, still in-app purchases).
- Buying is blocked during a Take-a-break cool-off (`/api/customs/buy` is in BREAK_BLOCKED_RULES); equipping is allowed.
- Age gate and disclaimer untouched.

## Client

- `assets/customs/customs.js` (Customs screen opened from the lobby's Customs button), `customs.css`, `skins.css`
  (adapted from the V29.3 pack). Preview WebPs are lazy-loaded and only shown in the Customs screen; a preview never
  grants anything.
- Chrome 83 WebView: no CSS `inset`, no top-level await, `color-mix()` only inside `@supports` with a plain
  rgba fallback declared first.
- Graphics "Low": no glow (flat border). All skin styles are static (no animation), so no frame cost.
- Service worker cache bumped to `crystal-graphics-v14`.
