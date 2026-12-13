"""Card Albums - collect themed cards for free coins (Coin Master / Slotomania style, coins only).

Each 28-day season (the same clock as the season pass) players fill three albums. Every album has
three sets of six cards in three rarities. Cards come from:

* playing: each settled round with a stake rolls a 1-in-PLAY_DROP_ONE_IN chance for one card, up to
  PLAY_DROP_DAILY_CAP cards per Perth day. The roll ignores the bet size and the win, so betting
  more never earns more cards;
* the free daily card drop: DAILY_DROP_CARDS cards once per Perth day;
* swaps with clubmates (duplicates only, like-for-like rarity, free).

Every draw uses the secrets module on the server. The client never decides a drop, a rarity or a card.

Completing a set or a whole album unlocks a FREE coin reward. A claim is atomic and idempotent
(player row lock + unique reward row per player/season/reward + unique ledger key), refused during a
Take-a-break cool-off like every other free-coin claim, and written to the ledger as kind
'album_reward' (house-issued free coins, never purchased).

Compliance: cards are never sold. There is no way to buy cards, packs or drops with money or coins,
no loot box, no gifting outside like-for-like clubmate swaps, and cards and coins have no cash value
and cannot be redeemed. Drop odds are published in the UI (catalogue()["odds"]).

Schema is additive (new tables plus one partial unique index on ledger_entries) and applied only when
prefs.schema_migrate_allowed() is true, at boot through ledger.init_db. On Postgres hot paths only
check the catalogue with to_regclass (no DDL locks; see the 1.0.1 league deadlock fix in leagues.py).
See docs/migrations/2026-12-12-card-albums.md. Do not run against production Postgres without
Andrew's sign-off.
"""

from __future__ import annotations

import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import prefs

# ---------------------------------------------------------------- economy (server-side only)

PLAY_DROP_ONE_IN = 12        # chance of a card per settled staked round (about 8.3%)
PLAY_DROP_DAILY_CAP = 12     # cards from play per player per Perth day
DAILY_DROP_CARDS = 2         # free daily card drop, once per Perth day
RARITY_WEIGHTS = (("common", 70), ("rare", 25), ("epic", 5))   # percent, per card drawn
SET_REWARD_COINS = 5_000     # free coins for completing a set (9 sets per season)
ALBUM_REWARD_COINS = 25_000  # free coins for completing a whole album (3 per season)

SWAP_OPEN_MAX = 3            # open offers per player
SWAP_OFFERS_DAILY_CAP = 10   # offers a player can post per Perth day
SWAP_DAILY_CAP = 5           # completed swaps per player per Perth day (as offerer or accepter)
SWAP_EXPIRY_HOURS = 48
OFFER_RATE = (10, 60.0)      # requests per window, per player
ACCEPT_RATE = (20, 60.0)
CLAIM_RATE = (30, 60.0)

REWARD_KIND = "album_reward"  # ledger_entries.kind: free coins issued by the house

LEGAL = (
    "Album cards are free collectibles for entertainment only. Cards cannot be bought, sold, "
    "or exchanged for coins, money or prizes, and have no cash value. Album rewards are free virtual "
    "coins issued by the house. Coins have no cash value and cannot be redeemed."
)
BREAK_NOTE = "Album rewards and swaps are paused during a break."

RARITY_LABEL = {"common": "Common", "rare": "Rare", "epic": "Epic"}

# Album -> sets -> cards (id, name, rarity, art, tint). Art reuses shipped symbol/chip/card images;
# tint is a CSS hue-rotate in degrees so one image can make several cards.
ALBUMS: tuple[dict[str, Any], ...] = (
    {
        "id": "crystals", "name": "Crystals", "icon": "/assets/symbols/shard-128.webp",
        "sets": (
            {"id": "crystals-cavern", "name": "Cavern Glow", "cards": (
                ("cavern-quartz", "Quartz Point", "common", "/assets/symbols/quartz-128.webp", 0),
                ("cavern-shard", "Shard Cluster", "common", "/assets/symbols/shard-128.webp", 0),
                ("cavern-smoky", "Blue Lace Quartz", "common", "/assets/symbols/quartz-128.webp", 200),
                ("cavern-citrine", "Citrine Geode", "rare", "/assets/symbols/citrine-128.webp", 0),
                ("cavern-topaz", "Topaz Spire", "rare", "/assets/symbols/topaz-128.webp", 0),
                ("cavern-heart", "Heart of the Cavern", "epic", "/assets/symbols/scatter-128.webp", 0),
            )},
            {"id": "crystals-prism", "name": "Prism Lights", "cards": (
                ("prism-clear", "Clear Prism", "common", "/assets/symbols/shard-128.webp", 40),
                ("prism-rose", "Rose Shard", "common", "/assets/symbols/shard-128.webp", 300),
                ("prism-ice", "Ice Crystal", "common", "/assets/symbols/quartz-128.webp", 160),
                ("prism-amethyst", "Amethyst Bloom", "rare", "/assets/symbols/amethyst-128.webp", 0),
                ("prism-aurora", "Aurora Shard", "rare", "/assets/symbols/shard-128.webp", 120),
                ("prism-crown", "Prism Crown", "epic", "/assets/symbols/wild-128.webp", 0),
            )},
            {"id": "crystals-vault", "name": "Deep Vault", "cards": (
                ("vault-pearl", "Sunset Quartz", "common", "/assets/symbols/quartz-128.webp", 60),
                ("vault-moon", "Moon Shard", "common", "/assets/symbols/shard-128.webp", 220),
                ("vault-dusk", "Dusk Quartz", "common", "/assets/symbols/quartz-128.webp", 260),
                ("vault-citrine", "Vault Citrine", "rare", "/assets/symbols/citrine-128.webp", 330),
                ("vault-topaz", "Deep Topaz", "rare", "/assets/symbols/topaz-128.webp", 190),
                ("vault-core", "Crystal Core", "epic", "/assets/symbols/scatter-128.webp", 180),
            )},
        ),
    },
    {
        "id": "gems", "name": "Gems", "icon": "/assets/symbols/ruby-128.webp",
        "sets": (
            {"id": "gems-ruby", "name": "Ruby Row", "cards": (
                ("ruby-chip", "Ruby Chip", "common", "/assets/symbols/ruby-128.webp", 0),
                ("ruby-garnet", "Garnet", "common", "/assets/symbols/ruby-128.webp", 340),
                ("ruby-spinel", "Red Spinel", "common", "/assets/symbols/ruby-128.webp", 15),
                ("ruby-pigeon", "Pigeon Blood Ruby", "rare", "/assets/symbols/ruby-128.webp", 350),
                ("ruby-star", "Star Ruby", "rare", "/assets/symbols/ruby-128.webp", 10),
                ("ruby-crown", "Ruby Crown", "epic", "/assets/symbols/wild-128.webp", 300),
            )},
            {"id": "gems-emerald", "name": "Emerald Isle", "cards": (
                ("emerald-chip", "Emerald Chip", "common", "/assets/symbols/emerald-128.webp", 0),
                ("emerald-peridot", "Peridot", "common", "/assets/symbols/emerald-128.webp", 330),
                ("emerald-jade", "Jade", "common", "/assets/symbols/emerald-128.webp", 20),
                ("emerald-colombian", "Colombian Emerald", "rare", "/assets/symbols/emerald-128.webp", 350),
                ("emerald-tsavorite", "Tsavorite", "rare", "/assets/symbols/emerald-128.webp", 340),
                ("emerald-tea", "Green Tea Jewel", "epic", "/assets/symbols/greentea-128.webp", 0),
            )},
            {"id": "gems-sapphire", "name": "Sapphire Sea", "cards": (
                ("sapphire-chip", "Sapphire Chip", "common", "/assets/symbols/sapphire-128.webp", 0),
                ("sapphire-aqua", "Aquamarine", "common", "/assets/symbols/sapphire-128.webp", 330),
                ("sapphire-iolite", "Iolite", "common", "/assets/symbols/sapphire-128.webp", 30),
                ("sapphire-ceylon", "Ceylon Sapphire", "rare", "/assets/symbols/sapphire-128.webp", 345),
                ("sapphire-twilight", "Twilight Sapphire", "rare", "/assets/symbols/amethyst-128.webp", 330),
                ("sapphire-star", "Star Sapphire", "epic", "/assets/symbols/wild-128.webp", 200),
            )},
        ),
    },
    {
        "id": "tables", "name": "Table Games", "icon": "/assets/chips/chip-1000-128.webp",
        "sets": (
            {"id": "tables-cards", "name": "Card Room", "cards": (
                ("cards-back", "Crystal Card Back", "common", "/assets/cards/back-sm.webp", 0),
                ("cards-jack", "The Jack", "common", "/assets/cards/royal-J.webp", 0),
                ("cards-queen", "The Queen", "common", "/assets/cards/royal-Q.webp", 0),
                ("cards-king", "The King", "rare", "/assets/cards/royal-K.webp", 0),
                ("cards-ace", "The Ace", "rare", "/assets/cards/royal-A.webp", 0),
                ("cards-royal", "Royal Crystal", "epic", "/assets/cards/royal-A.webp", 200),
            )},
            {"id": "tables-chips", "name": "Chip Rack", "cards": (
                ("chips-100", "100 Chip", "common", "/assets/chips/chip-100-128.webp", 0),
                ("chips-500", "500 Chip", "common", "/assets/chips/chip-500-128.webp", 0),
                ("chips-1000", "1K Chip", "common", "/assets/chips/chip-1000-128.webp", 0),
                ("chips-5000", "5K Chip", "rare", "/assets/chips/chip-5000-128.webp", 0),
                ("chips-10000", "10K Chip", "rare", "/assets/chips/chip-10000-128.webp", 0),
                ("chips-crystal", "Crystal Chip", "epic", "/assets/chips/chip-50000-128.webp", 0),
            )},
            {"id": "tables-wheel", "name": "Wheel Room", "cards": (
                ("wheel-red", "Red Pocket", "common", "/assets/chips/chip-500-128.webp", 330),
                ("wheel-black", "Black Pocket", "common", "/assets/chips/chip-25000-128.webp", 0),
                ("wheel-dozen", "The Dozen", "common", "/assets/chips/chip-100-128.webp", 120),
                ("wheel-straight", "Straight Up", "rare", "/assets/chips/chip-5000-128.webp", 200),
                ("wheel-split", "The Split", "rare", "/assets/chips/chip-10000-128.webp", 100),
                ("wheel-zero", "Green Zero", "epic", "/assets/chips/chip-50000-128.webp", 100),
            )},
        ),
    },
)

CARDS: dict[str, dict[str, Any]] = {}
SETS: dict[str, dict[str, Any]] = {}
for _album in ALBUMS:
    for _set in _album["sets"]:
        SETS[_set["id"]] = {"album": _album["id"], "cards": [c[0] for c in _set["cards"]], "name": _set["name"]}
        for _cid, _name, _rarity, _art, _tint in _set["cards"]:
            CARDS[_cid] = {"id": _cid, "name": _name, "rarity": _rarity, "art": _art, "tint": _tint,
                           "set": _set["id"], "album": _album["id"]}
BY_RARITY: dict[str, list[str]] = {r: sorted(c for c, v in CARDS.items() if v["rarity"] == r) for r, _w in RARITY_WEIGHTS}
_KEY_RE = re.compile(r"^[A-Za-z0-9_.-]{8,64}$")
_SWAP_RE = re.compile(r"^sw_[0-9a-f]{20}$")


def reward_ids() -> list[str]:
    out = ["set:" + s for s in SETS]
    out += ["album:" + a["id"] for a in ALBUMS]
    return out


def reward_amount(reward_id: str) -> int:
    kind, _, ref = str(reward_id).partition(":")
    if kind == "set" and ref in SETS:
        return SET_REWARD_COINS
    if kind == "album" and any(a["id"] == ref for a in ALBUMS):
        return ALBUM_REWARD_COINS
    raise AlbumError("Unknown album reward")


class AlbumError(ValueError):
    """User-facing album error. code is machine-readable; status is HTTP."""

    def __init__(self, message: str, code: str = "invalid", status: int = 400):
        super().__init__(message)
        self.code = code
        self.status = status


# ---------------------------------------------------------------- clock (tests patch now_fn)

def _default_now() -> datetime:
    from prizes import perth_now
    return perth_now()


now_fn: Callable[[], datetime] = _default_now


def _now() -> datetime:
    from prizes import PERTH
    dt = now_fn()
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=PERTH)
    return dt.astimezone(PERTH)


def season_info(when: datetime | None = None) -> dict[str, Any]:
    import season
    s = season.current_season(when or _now())
    return {"id": s["id"], "title": s["title"], "ends_at": s["ends_at"], "ends_at_label": s["ends_at_label"]}


def day_id(when: datetime | None = None) -> str:
    return (when or _now()).date().isoformat()


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat(timespec="microseconds")


def _parse(ts: str) -> datetime:
    dt = datetime.fromisoformat(str(ts))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# ---------------------------------------------------------------- schema

_PG_OBJECTS = (
    "album_cards", "album_drops", "album_drops_player_seen", "album_days", "album_rewards",
    "album_swaps", "album_swaps_club_status", "album_swaps_offer_key", "album_swaps_one_open_per_card",
    "ledger_album_reward_once",
)
_ready = False


def _pg_schema_present(conn: Any) -> bool:
    values = ", ".join("('%s')" % name for name in _PG_OBJECTS)  # server constants, not input
    row = conn.execute(
        "SELECT COUNT(*) AS n FROM (VALUES " + values + ") AS v(name) WHERE to_regclass(v.name) IS NOT NULL"
    ).fetchone()
    return int(row["n"]) == len(_PG_OBJECTS)


def ensure_schema(conn: Any) -> None:
    global _ready
    if not prefs.schema_migrate_allowed():
        return
    if getattr(conn, "postgres", False) and _pg_schema_present(conn):
        _ready = True
        return
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS album_cards (
            player_id TEXT NOT NULL,
            season_id TEXT NOT NULL,
            card_id TEXT NOT NULL,
            count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
            first_at TEXT NOT NULL,
            PRIMARY KEY (player_id, season_id, card_id)
        );
        CREATE TABLE IF NOT EXISTS album_drops (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            player_id TEXT NOT NULL,
            season_id TEXT NOT NULL,
            card_id TEXT NOT NULL,
            source TEXT NOT NULL,
            is_new INTEGER NOT NULL DEFAULT 0,
            seen INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS album_drops_player_seen ON album_drops(player_id, seen);
        CREATE TABLE IF NOT EXISTS album_days (
            player_id TEXT NOT NULL,
            day_id TEXT NOT NULL,
            play_drops INTEGER NOT NULL DEFAULT 0,
            daily_claimed INTEGER NOT NULL DEFAULT 0,
            offers INTEGER NOT NULL DEFAULT 0,
            swaps INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (player_id, day_id)
        );
        CREATE TABLE IF NOT EXISTS album_rewards (
            claim_key TEXT PRIMARY KEY,
            player_id TEXT NOT NULL,
            season_id TEXT NOT NULL,
            reward_id TEXT NOT NULL,
            amount INTEGER NOT NULL CHECK (amount > 0),
            created_at TEXT NOT NULL,
            UNIQUE (player_id, season_id, reward_id)
        );
        CREATE TABLE IF NOT EXISTS album_swaps (
            id TEXT PRIMARY KEY,
            club_id TEXT NOT NULL,
            season_id TEXT NOT NULL,
            from_player TEXT NOT NULL,
            to_player TEXT,
            give_card TEXT NOT NULL,
            want_card TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open',
            offer_key TEXT,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            resolved_at TEXT
        );
        CREATE INDEX IF NOT EXISTS album_swaps_club_status ON album_swaps(club_id, status);
        CREATE UNIQUE INDEX IF NOT EXISTS album_swaps_offer_key
            ON album_swaps(from_player, offer_key) WHERE offer_key IS NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS album_swaps_one_open_per_card
            ON album_swaps(from_player, give_card) WHERE status = 'open';
        CREATE UNIQUE INDEX IF NOT EXISTS ledger_album_reward_once
            ON ledger_entries(stripe_session_id) WHERE kind = 'album_reward'
        """
    )
    _ready = True


def available() -> bool:
    return prefs.schema_migrate_allowed()


def _require_available() -> None:
    if not available():
        raise AlbumError("Card albums are not available on this database yet", "unavailable", 503)


def delete_rows(conn: Any, player_id: str) -> None:
    """Account deletion / guest merge. Open offers by the player are removed with the rest."""
    if not prefs.schema_migrate_allowed():
        return
    if getattr(conn, "postgres", False):
        if not _pg_schema_present(conn):  # never let a missing table abort the caller's transaction
            return
    else:
        ensure_schema(conn)
    for sql in (
        "DELETE FROM album_cards WHERE player_id = ?",
        "DELETE FROM album_drops WHERE player_id = ?",
        "DELETE FROM album_days WHERE player_id = ?",
        "DELETE FROM album_rewards WHERE player_id = ?",
        "DELETE FROM album_swaps WHERE from_player = ?",
    ):
        conn.execute(sql, (player_id,))
    conn.execute("UPDATE album_swaps SET to_player = NULL WHERE to_player = ?", (player_id,))


# ---------------------------------------------------------------- secure draws

def roll_play_drop() -> bool:
    return secrets.randbelow(PLAY_DROP_ONE_IN) == 0


def draw_card() -> str:
    total = sum(w for _r, w in RARITY_WEIGHTS)
    pick = secrets.randbelow(total)
    for rarity, weight in RARITY_WEIGHTS:
        if pick < weight:
            return secrets.choice(BY_RARITY[rarity])
        pick -= weight
    return secrets.choice(BY_RARITY[RARITY_WEIGHTS[0][0]])  # unreachable


# ---------------------------------------------------------------- write helpers (inside a transaction)

def _day_row(conn: Any, player_id: str, day: str) -> Any:
    conn.execute(
        "INSERT INTO album_days (player_id, day_id) VALUES (?, ?) ON CONFLICT (player_id, day_id) DO NOTHING",
        (player_id, day),
    )
    return conn.execute(
        "SELECT * FROM album_days WHERE player_id = ? AND day_id = ? FOR UPDATE", (player_id, day)
    ).fetchone()


def _count(conn: Any, player_id: str, season_id: str, card_id: str) -> int:
    row = conn.execute(
        "SELECT count FROM album_cards WHERE player_id = ? AND season_id = ? AND card_id = ?",
        (player_id, season_id, card_id),
    ).fetchone()
    return int(row["count"]) if row else 0


def _add_card(conn: Any, player_id: str, season_id: str, card_id: str, source: str, now: datetime) -> dict[str, Any]:
    before = _count(conn, player_id, season_id, card_id)
    conn.execute(
        """
        INSERT INTO album_cards (player_id, season_id, card_id, count, first_at) VALUES (?, ?, ?, 1, ?)
        ON CONFLICT (player_id, season_id, card_id) DO UPDATE SET count = album_cards.count + 1
        """,
        (player_id, season_id, card_id, _iso(now)),
    )
    conn.execute(
        "INSERT INTO album_drops (player_id, season_id, card_id, source, is_new, seen, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
        (player_id, season_id, card_id, source, 1 if before == 0 else 0, _iso(now)),
    )
    return {"card_id": card_id, "new": before == 0}


def _take_card(conn: Any, player_id: str, season_id: str, card_id: str) -> None:
    cur = conn.execute(
        "UPDATE album_cards SET count = count - 1 WHERE player_id = ? AND season_id = ? AND card_id = ? AND count >= 2",
        (player_id, season_id, card_id),
    )
    if int(getattr(cur, "rowcount", 0) or 0) != 1:
        raise AlbumError("That spare card is no longer available", "no_spare", 409)


def _check_rate(player_id: str, bucket: str, rate: tuple[int, float]) -> None:
    import errors
    if not errors.allow_report(f"album:{bucket}:{player_id}", limit=rate[0], window=rate[1]):
        raise AlbumError("Please slow down and try again in a moment", "rate_limited", 429)


def _clean_key(key: Any) -> str | None:
    if key is None or key == "":
        return None
    key = str(key)
    if not _KEY_RE.match(key):
        raise AlbumError("Invalid idempotency key", "bad_key")
    return key


def _membership(conn: Any, player_id: str) -> Any:
    row = conn.execute(
        "SELECT m.club_id, c.disbanded_at FROM club_members m JOIN clubs c ON c.id = m.club_id WHERE m.player_id = ?",
        (player_id,),
    ).fetchone()
    if not row or row["disbanded_at"]:
        return None
    return row


# ---------------------------------------------------------------- drops

def record_play(player_id: str, bet_coins: int) -> dict[str, Any] | None:
    """Maybe drop one card for a settled staked round. Bet size and win never change the odds."""
    import ledger
    if not available() or int(bet_coins or 0) <= 0:
        return None
    if not roll_play_drop():
        return None  # most rounds: no database write at all
    now = _now()
    sid, day = season_info(now)["id"], day_id(now)
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player_id)
        row = _day_row(conn, player_id, day)
        if int(row["play_drops"]) >= PLAY_DROP_DAILY_CAP:
            return None
        conn.execute(
            "UPDATE album_days SET play_drops = play_drops + 1 WHERE player_id = ? AND day_id = ?",
            (player_id, day),
        )
        return _add_card(conn, player_id, sid, draw_card(), "play", now)


def on_play(player_id: str, game: str, bet_coins: int, win_coins: int, meta: dict[str, Any] | None = None, **_kw: Any) -> None:
    """events.on_play subscriber. Never raises into the game path."""
    try:
        record_play(player_id, int(bet_coins or 0))
    except Exception:
        return


def claim_daily(player_id: str) -> dict[str, Any]:
    """Free daily card drop: DAILY_DROP_CARDS cards once per Perth day. Idempotent per day."""
    import ledger
    import playtime
    _require_available()
    ledger.ensure_player(player_id)
    _check_rate(player_id, "claim", CLAIM_RATE)
    now = _now()
    sid, day = season_info(now)["id"], day_id(now)
    cards: list[dict[str, Any]] = []
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player_id)
        playtime.check_break(conn, player_id, lock=True)
        _day_row(conn, player_id, day)
        cur = conn.execute(
            "UPDATE album_days SET daily_claimed = 1 WHERE player_id = ? AND day_id = ? AND daily_claimed = 0",
            (player_id, day),
        )
        if int(getattr(cur, "rowcount", 0) or 0) == 1:
            for _ in range(DAILY_DROP_CARDS):
                cards.append(_add_card(conn, player_id, sid, draw_card(), "daily", now))
    out = album_state(player_id)
    out["granted"] = cards
    out["already_claimed"] = not cards
    return out


def mark_seen(player_id: str, upto: int | None = None) -> dict[str, Any]:
    import ledger
    _require_available()
    with ledger.transaction() as conn:
        ensure_schema(conn)
        if upto:
            conn.execute("UPDATE album_drops SET seen = 1 WHERE player_id = ? AND seen = 0 AND id <= ?", (player_id, int(upto)))
        else:
            conn.execute("UPDATE album_drops SET seen = 1 WHERE player_id = ? AND seen = 0", (player_id,))
    return badge(player_id)


# ---------------------------------------------------------------- rewards

def claim_key(player_id: str, season_id: str, reward_id: str) -> str:
    return f"album:{season_id}:{reward_id}:player:{player_id}"


def _owned(conn: Any, player_id: str, season_id: str) -> dict[str, int]:
    rows = conn.execute(
        "SELECT card_id, count FROM album_cards WHERE player_id = ? AND season_id = ?", (player_id, season_id)
    ).fetchall()
    return {r["card_id"]: int(r["count"]) for r in rows if int(r["count"]) > 0}


def _complete(owned: dict[str, int], reward_id: str) -> bool:
    kind, _, ref = reward_id.partition(":")
    if kind == "set":
        return all(owned.get(c, 0) > 0 for c in SETS[ref]["cards"])
    album = next(a for a in ALBUMS if a["id"] == ref)
    return all(owned.get(c[0], 0) > 0 for s in album["sets"] for c in s["cards"])


def claim_reward(player_id: str, reward_id: str) -> dict[str, Any]:
    """Pay a completed set/album once per player per season. Atomic, idempotent, blocked on a break."""
    import ledger
    import playtime
    from game import COIN_ASSET
    _require_available()
    reward_id = str(reward_id or "")
    amount = reward_amount(reward_id)  # validates the id
    ledger.ensure_player(player_id)
    _check_rate(player_id, "claim", CLAIM_RATE)
    now = _now()
    s = season_info(now)
    key = claim_key(player_id, s["id"], reward_id)
    awarded, already = 0, False
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player_id)
        playtime.check_break(conn, player_id, lock=True)
        if conn.execute("SELECT claim_key FROM album_rewards WHERE claim_key = ?", (key,)).fetchone():
            already = True
        else:
            if not _complete(_owned(conn, player_id, s["id"]), reward_id):
                raise AlbumError("Collect every card first", "incomplete", 409)
            ins = conn.execute(
                """
                INSERT INTO album_rewards (claim_key, player_id, season_id, reward_id, amount, created_at)
                VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
                """,
                (key, player_id, s["id"], reward_id, amount, _iso(now)),
            )
            if int(getattr(ins, "rowcount", 0) or 0) == 0:
                already = True
            else:
                ledger._credit(conn, player_id, COIN_ASSET, amount)
                conn.execute(
                    """
                    INSERT INTO ledger_entries (player_id, kind, asset, amount, stripe_session_id, note, created_at)
                    VALUES (?, 'album_reward', ?, ?, ?, ?, ?)
                    """,
                    (player_id, COIN_ASSET, amount, key,
                     f"free: card album {reward_id} {s['id']} - house-issued virtual coins, no cash value", _iso(now)),
                )
                awarded = amount
    out = album_state(player_id)
    out["snapshot"] = ledger.snapshot(player_id)
    out["awarded"] = awarded
    out["already_claimed"] = already
    return out


# ---------------------------------------------------------------- swaps (clubmates, duplicates, like-for-like)

def _expire(conn: Any, club_id: str, now: datetime) -> None:
    conn.execute(
        "UPDATE album_swaps SET status = 'expired', resolved_at = ? WHERE club_id = ? AND status = 'open' AND expires_at <= ?",
        (_iso(now), club_id, _iso(now)),
    )


def offer_swap(player_id: str, give_card: str, want_card: str, key: str | None = None) -> dict[str, Any]:
    import ledger
    import playtime
    _require_available()
    _check_rate(player_id, "offer", OFFER_RATE)
    key = _clean_key(key)
    give_card, want_card = str(give_card or ""), str(want_card or "")
    if give_card not in CARDS or want_card not in CARDS:
        raise AlbumError("Unknown card")
    if give_card == want_card:
        raise AlbumError("Pick a different card to ask for")
    if CARDS[give_card]["rarity"] != CARDS[want_card]["rarity"]:
        raise AlbumError("Swaps are like-for-like: both cards must have the same rarity", "rarity")
    ledger.ensure_player(player_id)
    now = _now()
    sid, day = season_info(now)["id"], day_id(now)
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player_id)
        playtime.check_break(conn, player_id, lock=True)
        if key:
            prev = conn.execute(
                "SELECT * FROM album_swaps WHERE from_player = ? AND offer_key = ?", (player_id, key)
            ).fetchone()
            if prev:
                out = album_state(player_id)
                out["replayed"] = True
                out["swap_id"] = prev["id"]
                return out
        mem = _membership(conn, player_id)
        if not mem:
            raise AlbumError("Join a club to swap cards with clubmates", "no_club", 409)
        _expire(conn, mem["club_id"], now)
        if _count(conn, player_id, sid, give_card) < 2:
            raise AlbumError("You can only offer a spare (duplicate) card", "no_spare", 409)
        open_n = int(conn.execute(
            "SELECT COUNT(*) AS n FROM album_swaps WHERE from_player = ? AND status = 'open'", (player_id,)
        ).fetchone()["n"])
        if open_n >= SWAP_OPEN_MAX:
            raise AlbumError(f"You can have up to {SWAP_OPEN_MAX} open offers", "open_cap", 409)
        if conn.execute(
            "SELECT id FROM album_swaps WHERE from_player = ? AND give_card = ? AND status = 'open'", (player_id, give_card)
        ).fetchone():
            raise AlbumError("You already offered that spare", "duplicate_offer", 409)
        drow = _day_row(conn, player_id, day)
        if int(drow["offers"]) >= SWAP_OFFERS_DAILY_CAP:
            raise AlbumError("Daily swap-offer limit reached. Resets at midnight Perth time", "offer_cap", 409)
        swap_id = "sw_" + secrets.token_hex(10)
        conn.execute(
            """
            INSERT INTO album_swaps (id, club_id, season_id, from_player, give_card, want_card, status, offer_key, created_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)
            """,
            (swap_id, mem["club_id"], sid, player_id, give_card, want_card, key, _iso(now),
             _iso(now + timedelta(hours=SWAP_EXPIRY_HOURS))),
        )
        conn.execute("UPDATE album_days SET offers = offers + 1 WHERE player_id = ? AND day_id = ?", (player_id, day))
    out = album_state(player_id)
    out["swap_id"] = swap_id
    out["replayed"] = False
    return out


def _clean_swap_id(swap_id: Any) -> str:
    swap_id = str(swap_id or "")
    if not _SWAP_RE.match(swap_id):
        raise AlbumError("Unknown swap offer", "not_found", 404)
    return swap_id


def accept_swap(player_id: str, swap_id: str) -> dict[str, Any]:
    """Both sides move in one transaction under sorted player locks, then the swap row lock."""
    import ledger
    import playtime
    _require_available()
    _check_rate(player_id, "accept", ACCEPT_RATE)
    swap_id = _clean_swap_id(swap_id)
    ledger.ensure_player(player_id)
    conn0 = ledger.get_conn()
    head = conn0.execute("SELECT from_player FROM album_swaps WHERE id = ?", (swap_id,)).fetchone()
    if not head:
        raise AlbumError("Unknown swap offer", "not_found", 404)
    offerer = head["from_player"]
    if offerer == player_id:
        raise AlbumError("You can't accept your own offer", "own_offer", 409)
    now = _now()
    sid, day = season_info(now)["id"], day_id(now)
    with ledger.transaction() as conn:
        ensure_schema(conn)
        for pid in sorted({player_id, offerer}):  # sorted: two members swapping both ways cannot deadlock
            ledger.lock_player(conn, pid)
        playtime.check_break(conn, player_id, lock=True)
        result = _accept_locked(conn, player_id, offerer, swap_id, sid, day, now)
    if result[0] == "closed":
        # The offer was expired/cancelled as a side effect; that status change is committed above.
        raise AlbumError(result[1], result[2], 409)
    out = album_state(player_id)
    out["replayed"] = result[0] == "replayed"
    out["accepted"] = True
    return out


def _accept_locked(conn: Any, player_id: str, offerer: str, swap_id: str, sid: str, day: str,
                   now: datetime) -> tuple[str, ...]:
    sw = conn.execute("SELECT * FROM album_swaps WHERE id = ? FOR UPDATE", (swap_id,)).fetchone()
    if not sw:
        raise AlbumError("Unknown swap offer", "not_found", 404)
    if sw["status"] == "accepted" and sw["to_player"] == player_id:
        return ("replayed",)
    if sw["status"] != "open":
        raise AlbumError("That offer is no longer open", "closed", 409)
    if _parse(sw["expires_at"]) <= now or sw["season_id"] != sid:
        conn.execute("UPDATE album_swaps SET status = 'expired', resolved_at = ? WHERE id = ?", (_iso(now), swap_id))
        return ("closed", "That offer has expired", "expired")
    me, them = _membership(conn, player_id), _membership(conn, offerer)
    if not me or not them or me["club_id"] != them["club_id"] or me["club_id"] != sw["club_id"]:
        raise AlbumError("Swaps are only between members of the same club", "not_clubmates", 409)
    give, want = sw["give_card"], sw["want_card"]
    if _count(conn, offerer, sid, give) < 2:
        conn.execute("UPDATE album_swaps SET status = 'cancelled', resolved_at = ? WHERE id = ?", (_iso(now), swap_id))
        return ("closed", "That clubmate no longer has the spare card", "no_spare")
    if _count(conn, player_id, sid, want) < 2:
        raise AlbumError("You need a spare of the card they asked for", "no_spare", 409)
    for pid in (player_id, offerer):
        if int(_day_row(conn, pid, day)["swaps"]) >= SWAP_DAILY_CAP:
            if pid == player_id:
                raise AlbumError(f"You have reached today's limit of {SWAP_DAILY_CAP} swaps", "swap_cap", 409)
            raise AlbumError(f"Your clubmate has reached today's limit of {SWAP_DAILY_CAP} swaps", "swap_cap", 409)
    _take_card(conn, offerer, sid, give)
    _take_card(conn, player_id, sid, want)
    _add_card(conn, offerer, sid, want, "swap", now)
    _add_card(conn, player_id, sid, give, "swap", now)
    cur = conn.execute(
        "UPDATE album_swaps SET status = 'accepted', to_player = ?, resolved_at = ? WHERE id = ? AND status = 'open'",
        (player_id, _iso(now), swap_id),
    )
    if int(getattr(cur, "rowcount", 0) or 0) != 1:
        raise AlbumError("That offer is no longer open", "closed", 409)
    for pid in (player_id, offerer):
        conn.execute("UPDATE album_days SET swaps = swaps + 1 WHERE player_id = ? AND day_id = ?", (pid, day))
    return ("ok",)


def cancel_swap(player_id: str, swap_id: str) -> dict[str, Any]:
    import ledger
    _require_available()
    swap_id = _clean_swap_id(swap_id)
    now = _now()
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player_id)
        sw = conn.execute("SELECT * FROM album_swaps WHERE id = ? FOR UPDATE", (swap_id,)).fetchone()
        if not sw or sw["from_player"] != player_id:
            raise AlbumError("Unknown swap offer", "not_found", 404)
        if sw["status"] == "open":
            conn.execute(
                "UPDATE album_swaps SET status = 'cancelled', resolved_at = ? WHERE id = ? AND status = 'open'",
                (_iso(now), swap_id),
            )
    out = album_state(player_id)
    out["cancelled"] = True
    return out


# ---------------------------------------------------------------- read

def odds() -> dict[str, Any]:
    total = sum(w for _r, w in RARITY_WEIGHTS)
    per = []
    for rarity, weight in RARITY_WEIGHTS:
        n = len(BY_RARITY[rarity])
        per.append({
            "rarity": rarity, "label": RARITY_LABEL[rarity], "percent": round(100.0 * weight / total, 2),
            "cards": n, "per_card_percent": round(100.0 * weight / total / n, 3),
        })
    return {
        "play_drop_one_in": PLAY_DROP_ONE_IN,
        "play_drop_percent": round(100.0 / PLAY_DROP_ONE_IN, 2),
        "play_daily_cap": PLAY_DROP_DAILY_CAP,
        "daily_cards": DAILY_DROP_CARDS,
        "rarities": per,
        "note": ("Each settled round with a bet has a 1 in %d chance to drop a card, whatever the bet size or result, "
                 "up to %d cards a day. The free daily drop gives %d cards. Every card is drawn on the server.")
                % (PLAY_DROP_ONE_IN, PLAY_DROP_DAILY_CAP, DAILY_DROP_CARDS),
    }


def catalogue() -> dict[str, Any]:
    return {
        "albums": [
            {"id": a["id"], "name": a["name"], "icon": a["icon"], "reward": ALBUM_REWARD_COINS,
             "sets": [{"id": s["id"], "name": s["name"], "reward": SET_REWARD_COINS,
                       "cards": [dict(CARDS[c[0]], label=RARITY_LABEL[c[2]]) for c in s["cards"]]} for s in a["sets"]]}
            for a in ALBUMS
        ],
        "odds": odds(),
        "swaps": {"open_max": SWAP_OPEN_MAX, "daily_cap": SWAP_DAILY_CAP, "offers_daily_cap": SWAP_OFFERS_DAILY_CAP,
                  "expiry_hours": SWAP_EXPIRY_HOURS, "rule": "Spare cards only, same rarity, clubmates only, free."},
        "legal": LEGAL,
        "break_note": BREAK_NOTE,
    }


def badge(player_id: str) -> dict[str, Any]:
    """Tiny summary for the wallet snapshot: unseen cards and whether the daily drop is waiting."""
    if not available() or not _ready:
        return {"unseen": 0, "daily": False}
    import ledger
    conn = ledger.get_conn()
    n = conn.execute("SELECT COUNT(*) AS n FROM album_drops WHERE player_id = ? AND seen = 0", (player_id,)).fetchone()
    d = conn.execute(
        "SELECT daily_claimed FROM album_days WHERE player_id = ? AND day_id = ?", (player_id, day_id())
    ).fetchone()
    return {"unseen": int(n["n"]), "daily": not (d and int(d["daily_claimed"]))}


def _nick(conn: Any, player_id: str) -> str:
    from prizes import default_nickname
    row = conn.execute("SELECT nickname FROM players WHERE id = ?", (player_id,)).fetchone()
    return row["nickname"] if row and row["nickname"] else default_nickname(player_id)


def _swap_view(conn: Any, row: Any, me: str, owned: dict[str, int]) -> dict[str, Any]:
    mine = row["from_player"] == me
    out = {
        "id": row["id"], "give": row["give_card"], "want": row["want_card"], "status": row["status"],
        "expires_at": row["expires_at"], "mine": mine,
    }
    if not mine:
        out["from"] = _nick(conn, row["from_player"])
        out["can_accept"] = owned.get(row["want_card"], 0) >= 2
        out["need_it"] = owned.get(row["give_card"], 0) == 0
    return out


def album_state(player_id: str) -> dict[str, Any]:
    import ledger
    out: dict[str, Any] = {"available": available(), "catalog": catalogue()}
    if not available():
        return out
    now = _now()
    s = season_info(now)
    conn = ledger.get_conn()
    if not getattr(conn, "postgres", False):
        ensure_schema(conn)
    owned = _owned(conn, player_id, s["id"])
    claimed = {
        r["reward_id"] for r in conn.execute(
            "SELECT reward_id FROM album_rewards WHERE player_id = ? AND season_id = ?", (player_id, s["id"])
        ).fetchall()
    }
    rewards = {rid: {"complete": _complete(owned, rid), "claimed": rid in claimed, "amount": reward_amount(rid)}
               for rid in reward_ids()}
    day = conn.execute("SELECT * FROM album_days WHERE player_id = ? AND day_id = ?", (player_id, day_id(now))).fetchone()
    unseen = [
        {"id": int(r["id"]), "card_id": r["card_id"], "source": r["source"], "new": bool(r["is_new"])}
        for r in conn.execute(
            "SELECT id, card_id, source, is_new FROM album_drops WHERE player_id = ? AND seen = 0 AND season_id = ? ORDER BY id LIMIT 30",
            (player_id, s["id"]),
        ).fetchall()
    ]
    mem = _membership(conn, player_id)
    swaps: dict[str, Any] = {"in_club": bool(mem), "club": [], "mine": [], "swaps_today": int(day["swaps"]) if day else 0}
    if mem:
        rows = conn.execute(
            """
            SELECT * FROM album_swaps WHERE club_id = ? AND status = 'open' AND season_id = ? AND expires_at > ?
            ORDER BY created_at DESC LIMIT 60
            """,
            (mem["club_id"], s["id"], _iso(now)),
        ).fetchall()
        for r in rows:
            v = _swap_view(conn, r, player_id, owned)
            (swaps["mine"] if v["mine"] else swaps["club"]).append(v)
    total = len(CARDS)
    out.update({
        "season": s,
        "owned": owned,
        "collected": len(owned),
        "total": total,
        "spares": {c: n - 1 for c, n in owned.items() if n > 1},
        "rewards": rewards,
        "daily": {"available": not (day and int(day["daily_claimed"])), "cards": DAILY_DROP_CARDS},
        "play_drops_today": int(day["play_drops"]) if day else 0,
        "unseen": unseen,
        "swaps": swaps,
    })
    return out


import events as _events  # noqa: E402

_events.register(on_play)
