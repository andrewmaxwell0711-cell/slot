"""Weekly Club Leagues - coins-only team competition between clubs.

Each Perth week (Monday 00:00 Australia/Perth, the same clock as club weeks,
missions and the daily chest) every *active* club is placed in a small league of
up to LEAGUE_MAX clubs in its tier: Bronze, Silver, Gold or Crystal. At the end
of the week the top clubs of a league move up a tier and the bottom clubs move
down. Members claim a free-coin reward and may earn a badge for their club's
finish.

League points reward *playing*, never *spending or staking*:

* ROUND_POINTS for each settled round with a stake (flat, whatever the bet size),
  up to ROUND_CAP rounds per player per week;
* MISSION_POINTS for each season mission the player completes (play-driven);
* ACTIVE_DAY_POINTS for each different Perth day the player plays (max 7 days).

Coins wagered, coins won and purchases (Stripe, Google Play) are never read.
The per-player weekly cap (MAX_PLAYER_POINTS) means no single member can carry a
club, and a heavy bettor earns exactly what a minimum-bet player earns.

Rewards are house-issued virtual coins with no cash value. They are not taken
from the game house pool and never touch RTP. A claim is atomic and idempotent
(player row lock + unique claim key + unique ledger key), is refused during a
Take-a-break cool-off like every other free-coin claim, and is written to the
ledger as kind ``league_reward`` (free coins, like ``club_reward``/``gift_free``).

Placement and settlement are lazy (no cron on the free Render plan): the first
qualifying play or league view in a new week settles every finished week and
places clubs, serialised by a row lock on ``league_weeks``.

Schema is additive and applied only when prefs.schema_migrate_allowed() is true.
See docs/migrations/2026-12-07-club-leagues.md. Do not run against production
Postgres without Andrew's sign-off.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta
from typing import Any, Callable

import prefs

# ---------------------------------------------------------------- rules

LEAGUE_TIERS = (
    {"index": 0, "id": "bronze", "label": "Bronze", "base_coins": 500},
    {"index": 1, "id": "silver", "label": "Silver", "base_coins": 1_000},
    {"index": 2, "id": "gold", "label": "Gold", "base_coins": 2_000},
    {"index": 3, "id": "crystal", "label": "Crystal", "base_coins": 4_000},
)
LEAGUE_MIN = 10          # a league below this size accepts clubs from any size band
LEAGUE_MAX = 15
SIZE_BANDS = ((1, 9), (10, 19), (20, 30))   # members; clubs of similar size share a league

ROUND_POINTS = 10        # per settled staked round, independent of the stake
ROUND_CAP = 150          # rounds that score per player per week
MISSION_POINTS = 100     # per completed season mission
MISSION_CAP = 15         # missions that score per player per week
ACTIVE_DAY_POINTS = 100  # per different Perth day played
MAX_PLAYER_POINTS = ROUND_POINTS * ROUND_CAP + MISSION_POINTS * MISSION_CAP + ACTIVE_DAY_POINTS * 7

MEMBER_MIN_POINTS = 50   # a member needs at least this to claim (5 rounds, or equivalent)
CLUB_MIN_POINTS = 200    # a club needs this to be rewarded or promoted
PODIUM_MIN_CLUBS = 4     # rank multipliers above x1 only in leagues of at least this many clubs

LEGAL = (
    "League rewards are virtual coins issued by the house for entertainment only. "
    "Coins have no cash value, cannot be redeemed, and cannot be transferred between players. "
    "League points come from playing, not from how much you bet or buy."
)
BREAK_NOTE = "Rewards can't be claimed during a break."

# Tests patch this to move time. Returns an aware Australia/Perth datetime.
def _default_now() -> datetime:
    from prizes import perth_now
    return perth_now()


now_fn: Callable[[], datetime] = _default_now


class LeagueError(ValueError):
    """User-facing league error."""


# ---------------------------------------------------------------- clock

def week_id(when: datetime | None = None) -> str:
    from prizes import perth_week
    return perth_week(when or now_fn())


def previous_week_id(when: datetime | None = None) -> str:
    from prizes import perth_week
    dt = when or now_fn()
    monday = dt.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=dt.weekday())
    return perth_week(monday - timedelta(days=7))


def week_ends_at(when: datetime | None = None) -> str:
    import clubs
    return clubs.week_ends_at(when or now_fn())


def _week_dates(when: datetime) -> list[str]:
    monday = when - timedelta(days=when.weekday())
    return [(monday + timedelta(days=i)).date().isoformat() for i in range(7)]


def _utc_iso() -> str:
    from datetime import timezone
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------- schema

# Every league table and index ensure_schema creates. On Postgres, CREATE ... IF NOT EXISTS still takes a
# table lock (CREATE INDEX: SHARE on ledger_entries) before it sees the object exists. Running that inside
# the per-spin / per-claim transactions serialised ledger_entries writes and deadlocked concurrent claims on
# Postgres (found in release 1.0.1 QA). Boot (ledger.init_db) creates the schema; hot paths only check the
# catalogue, which takes no table locks.
_PG_OBJECTS = (
    "league_weeks", "league_leagues", "league_leagues_week_tier", "league_entries", "league_entries_league",
    "league_entries_club", "league_member_points", "league_points_player", "league_claims",
    "league_claims_player_week", "ledger_league_reward_once",
)


def _pg_schema_present(conn: Any) -> bool:
    values = ", ".join("('%s')" % name for name in _PG_OBJECTS)  # server constants, not input
    row = conn.execute(
        "SELECT COUNT(*) AS n FROM (VALUES " + values + ") AS v(name) WHERE to_regclass(v.name) IS NOT NULL"
    ).fetchone()
    return int(row["n"]) == len(_PG_OBJECTS)


def ensure_schema(conn: Any) -> None:
    if not prefs.schema_migrate_allowed():
        return
    if getattr(conn, "postgres", False) and _pg_schema_present(conn):
        return
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS league_weeks (
            week_id TEXT PRIMARY KEY,
            created_at TEXT NOT NULL,
            settled_at TEXT
        );
        CREATE TABLE IF NOT EXISTS league_leagues (
            id TEXT PRIMARY KEY,
            week_id TEXT NOT NULL,
            tier INTEGER NOT NULL,
            number INTEGER NOT NULL,
            size_band INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS league_leagues_week_tier
            ON league_leagues(week_id, tier);
        CREATE TABLE IF NOT EXISTS league_entries (
            week_id TEXT NOT NULL,
            club_id TEXT NOT NULL,
            league_id TEXT NOT NULL,
            tier INTEGER NOT NULL,
            size_at_entry INTEGER NOT NULL DEFAULT 1,
            placed_at TEXT NOT NULL,
            final_rank INTEGER,
            final_points INTEGER,
            league_size INTEGER,
            result TEXT,
            next_tier INTEGER,
            settled_at TEXT,
            PRIMARY KEY (week_id, club_id)
        );
        CREATE INDEX IF NOT EXISTS league_entries_league ON league_entries(league_id);
        CREATE INDEX IF NOT EXISTS league_entries_club ON league_entries(club_id, week_id);
        CREATE TABLE IF NOT EXISTS league_member_points (
            week_id TEXT NOT NULL,
            club_id TEXT NOT NULL,
            player_id TEXT NOT NULL,
            rounds INTEGER NOT NULL DEFAULT 0,
            mission_points INTEGER NOT NULL DEFAULT 0,
            active_days TEXT NOT NULL DEFAULT '',
            points INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (week_id, club_id, player_id)
        );
        CREATE INDEX IF NOT EXISTS league_points_player ON league_member_points(player_id, week_id);
        CREATE TABLE IF NOT EXISTS league_claims (
            claim_key TEXT PRIMARY KEY,
            week_id TEXT NOT NULL,
            club_id TEXT NOT NULL,
            player_id TEXT NOT NULL,
            tier INTEGER NOT NULL,
            rank INTEGER NOT NULL,
            amount INTEGER NOT NULL,
            badge_id TEXT,
            created_at TEXT NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS league_claims_player_week
            ON league_claims(player_id, week_id);
        CREATE UNIQUE INDEX IF NOT EXISTS ledger_league_reward_once
            ON ledger_entries(stripe_session_id) WHERE kind = 'league_reward'
        """
    )


def delete_rows(conn: Any, player_id: str) -> None:
    """Called when a player's data is deleted (account deletion / guest merge)."""
    if not prefs.schema_migrate_allowed():
        return
    try:
        conn.execute("DELETE FROM league_member_points WHERE player_id = ?", (player_id,))
        conn.execute("DELETE FROM league_claims WHERE player_id = ?", (player_id,))
    except Exception:
        # Tables not created yet on this database: nothing to delete.
        return


def claim_key(player_id: str, week: str) -> str:
    return f"league-week:{week}:player:{player_id}"


def tier_info(index: int) -> dict[str, Any]:
    i = max(0, min(len(LEAGUE_TIERS) - 1, int(index)))
    return dict(LEAGUE_TIERS[i])


def _band(size: int) -> int:
    for i, (lo, hi) in enumerate(SIZE_BANDS):
        if size <= hi:
            return i
    return len(SIZE_BANDS) - 1


# ---------------------------------------------------------------- standings / zones

def zone_counts(n: int) -> tuple[int, int]:
    """(promote, demote) places for a league of n clubs."""
    if n < 2:
        return 0, 0
    promote = min(3, max(1, n // 5))
    demote = 0 if n < 5 else min(3, n // 5)
    return promote, demote


def _standings(conn: Any, league_id: str, week: str) -> list[dict[str, Any]]:
    entries = conn.execute(
        """
        SELECT e.club_id, e.placed_at, c.name, c.emblem
        FROM league_entries e JOIN clubs c ON c.id = e.club_id
        WHERE e.league_id = ? AND e.week_id = ?
        """,
        (league_id, week),
    ).fetchall()
    pts = {
        r["club_id"]: int(r["pts"])
        for r in conn.execute(
            """
            SELECT p.club_id, COALESCE(SUM(p.points), 0) AS pts
            FROM league_member_points p
            JOIN league_entries e ON e.club_id = p.club_id AND e.week_id = p.week_id
            WHERE e.league_id = ? AND p.week_id = ?
            GROUP BY p.club_id
            """,
            (league_id, week),
        ).fetchall()
    }
    rows = [
        {
            "club_id": r["club_id"], "name": r["name"], "emblem": r["emblem"],
            "points": pts.get(r["club_id"], 0), "placed_at": r["placed_at"],
        }
        for r in entries
    ]
    rows.sort(key=lambda x: (-x["points"], x["placed_at"], x["club_id"]))
    for i, r in enumerate(rows, 1):
        r["rank"] = i
    return rows


def _outcomes(rows: list[dict[str, Any]], tier: int) -> dict[str, str]:
    """promoted / demoted / stayed for each club of a finished league."""
    n = len(rows)
    promote_n, demote_n = zone_counts(n)
    out = {r["club_id"]: "stayed" for r in rows}
    if tier < len(LEAGUE_TIERS) - 1:
        for r in rows[:promote_n]:
            if r["points"] >= CLUB_MIN_POINTS:
                out[r["club_id"]] = "promoted"
    if tier > 0 and demote_n:
        for r in rows[max(0, n - demote_n):]:
            if out[r["club_id"]] == "stayed":
                out[r["club_id"]] = "demoted"
    return out


def reward_multiplier(rank: int, n: int) -> float:
    if n >= PODIUM_MIN_CLUBS:
        if rank == 1:
            return 3.0
        if rank == 2:
            return 2.0
        if rank == 3:
            return 1.5
    return 1.0 if rank <= math.ceil(n / 2) else 0.5


def reward_for(tier: int, rank: int, n: int) -> int:
    return int(tier_info(tier)["base_coins"] * reward_multiplier(rank, n))


def badge_for(tier: int, rank: int, n: int) -> str | None:
    if n < PODIUM_MIN_CLUBS:
        return None
    slug = tier_info(tier)["id"]
    if rank == 1:
        return f"league-{slug}-champion"
    if rank <= 3:
        return f"league-{slug}-podium"
    return None


def badge_label(badge_id: str | None) -> str | None:
    if not badge_id:
        return None
    parts = str(badge_id).split("-")
    if len(parts) != 3:
        return None
    tier = next((t["label"] for t in LEAGUE_TIERS if t["id"] == parts[1]), None)
    kind = {"champion": "Champion", "podium": "Podium"}.get(parts[2])
    return f"{tier} League {kind}" if tier and kind else None


# ---------------------------------------------------------------- week machinery (write)

def _lock_week(conn: Any, week: str) -> dict[str, Any]:
    conn.execute(
        "INSERT INTO league_weeks (week_id, created_at) VALUES (?, ?) ON CONFLICT (week_id) DO NOTHING",
        (week, _utc_iso()),
    )
    return dict(conn.execute("SELECT * FROM league_weeks WHERE week_id = ? FOR UPDATE", (week,)).fetchone())


def _settle_finished_weeks(conn: Any, current: str) -> None:
    """Settle every finished week that has entries. Caller holds the current week's row lock."""
    weeks = [
        r["week_id"]
        for r in conn.execute(
            "SELECT DISTINCT week_id FROM league_entries WHERE settled_at IS NULL AND week_id < ? ORDER BY week_id",
            (current,),
        ).fetchall()
    ]
    for w in weeks:
        _settle_week(conn, w)


def _settle_week(conn: Any, week: str) -> None:
    now = _utc_iso()
    leagues = conn.execute(
        "SELECT id, tier FROM league_leagues WHERE week_id = ? ORDER BY tier, number", (week,)
    ).fetchall()
    for lg in leagues:
        rows = _standings(conn, lg["id"], week)
        outcome = _outcomes(rows, int(lg["tier"]))
        n = len(rows)
        for r in rows:
            res = outcome[r["club_id"]]
            nxt = int(lg["tier"]) + (1 if res == "promoted" else -1 if res == "demoted" else 0)
            conn.execute(
                """
                UPDATE league_entries
                SET final_rank = ?, final_points = ?, league_size = ?, result = ?, next_tier = ?, settled_at = ?
                WHERE week_id = ? AND club_id = ? AND settled_at IS NULL
                """,
                (r["rank"], r["points"], n, res, max(0, min(len(LEAGUE_TIERS) - 1, nxt)), now, week, r["club_id"]),
            )
    conn.execute("UPDATE league_weeks SET settled_at = ? WHERE week_id = ? AND settled_at IS NULL", (now, week))


def _club_tier(conn: Any, club_id: str, week: str) -> int:
    row = conn.execute(
        """
        SELECT next_tier FROM league_entries
        WHERE club_id = ? AND week_id < ? AND settled_at IS NOT NULL
        ORDER BY week_id DESC LIMIT 1
        """,
        (club_id, week),
    ).fetchone()
    return int(row["next_tier"]) if row and row["next_tier"] is not None else 0


def _entry(conn: Any, club_id: str, week: str) -> Any:
    return conn.execute(
        "SELECT * FROM league_entries WHERE club_id = ? AND week_id = ?", (club_id, week)
    ).fetchone()


def _place_club(conn: Any, club_id: str, week: str, size: int) -> Any:
    """Place a club in this week's league for its tier. Caller holds the week lock."""
    existing = _entry(conn, club_id, week)
    if existing:
        return existing
    tier = _club_tier(conn, club_id, week)
    band = _band(size)
    cands = conn.execute(
        """
        SELECT l.id, l.size_band, l.number,
               (SELECT COUNT(*) FROM league_entries e WHERE e.league_id = l.id) AS n
        FROM league_leagues l
        WHERE l.week_id = ? AND l.tier = ?
        ORDER BY l.number
        """,
        (week, tier),
    ).fetchall()
    open_ = [c for c in cands if int(c["n"]) < LEAGUE_MAX]
    pick = next((c for c in open_ if int(c["size_band"]) == band), None)
    if pick is None:
        small = [c for c in open_ if int(c["n"]) < LEAGUE_MIN]
        if small:
            pick = min(small, key=lambda c: (abs(int(c["size_band"]) - band), int(c["number"])))
    if pick is None:
        number = 1 + max([int(c["number"]) for c in cands] or [0])
        lid = f"lg_{week}_{tier}_{number}"
        conn.execute(
            "INSERT INTO league_leagues (id, week_id, tier, number, size_band, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (lid, week, tier, number, band, _utc_iso()),
        )
    else:
        lid = pick["id"]
    conn.execute(
        """
        INSERT INTO league_entries (week_id, club_id, league_id, tier, size_at_entry, placed_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (week_id, club_id) DO NOTHING
        """,
        (week, club_id, lid, tier, int(size), _utc_iso()),
    )
    return _entry(conn, club_id, week)


def _completed_missions(conn: Any, player_id: str, now: datetime) -> int:
    """Season missions completed this week. Stake-based ("bet N coins") missions never count."""
    periods = _week_dates(now) + [week_id(now)]
    marks = ", ".join("?" for _ in periods)
    try:
        import season
        rows = conn.execute(
            f"SELECT mission_id FROM season_missions WHERE player_id = ? AND completed = 1 "
            f"AND xp_granted = 1 AND period IN ({marks})",
            (player_id, *periods),
        ).fetchall()
    except Exception:
        return 0
    n = 0
    for r in rows:
        spec = season._spec_by_id(r["mission_id"])
        # Unknown ids still count (play-driven); only wager-driven missions are excluded.
        if spec is not None and spec.get("type") == "bet":
            continue
        n += 1
    return n


def record_play(player_id: str, bet_coins: int) -> dict[str, Any]:
    """Credit league points for one settled round. Never reads win size or purchases."""
    import ledger
    import clubs

    out = {"points": 0}
    if not prefs.schema_migrate_allowed() or int(bet_coins or 0) <= 0:
        return out
    conn = ledger.get_conn()
    mem = conn.execute(
        "SELECT m.club_id, c.disbanded_at FROM club_members m JOIN clubs c ON c.id = m.club_id "
        "WHERE m.player_id = ?",
        (player_id,),
    ).fetchone()
    if not mem or mem["disbanded_at"]:
        return out
    now = now_fn()
    week = week_id(now)
    today = now.date().isoformat()
    with ledger.transaction() as c:
        ensure_schema(c)
        _lock_week(c, week)
        _settle_finished_weeks(c, week)
        mem = c.execute(
            "SELECT m.club_id, c.disbanded_at FROM club_members m JOIN clubs c ON c.id = m.club_id "
            "WHERE m.player_id = ?",
            (player_id,),
        ).fetchone()
        if not mem or mem["disbanded_at"]:
            return out
        cid = mem["club_id"]
        size = int(c.execute("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ?", (cid,)).fetchone()["n"])
        _place_club(c, cid, week, size)
        mine = c.execute(
            "SELECT club_id, rounds, mission_points, active_days, points FROM league_member_points "
            "WHERE week_id = ? AND player_id = ?",
            (week, player_id),
        ).fetchall()
        rounds_total = sum(int(r["rounds"]) for r in mine)
        credited_missions = sum(int(r["mission_points"]) for r in mine)
        days_seen = {d for r in mine for d in str(r["active_days"] or "").split(",") if d}
        total_now = sum(int(r["points"]) for r in mine)
        add_rounds = 1 if rounds_total < ROUND_CAP else 0
        add_day = today not in days_seen
        missions_pts = min(MISSION_CAP, _completed_missions(c, player_id, now)) * MISSION_POINTS
        add_mission = max(0, missions_pts - credited_missions)
        gain = add_rounds * ROUND_POINTS + (ACTIVE_DAY_POINTS if add_day else 0) + add_mission
        gain = max(0, min(gain, MAX_PLAYER_POINTS - total_now))
        row = next((r for r in mine if r["club_id"] == cid), None)
        days_val = ",".join(sorted(days_seen | {today})) if add_day else None
        if row is None:
            c.execute(
                """
                INSERT INTO league_member_points
                    (week_id, club_id, player_id, rounds, mission_points, active_days, points)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (week_id, club_id, player_id) DO NOTHING
                """,
                (week, cid, player_id, 0, 0, "", 0),
            )
            row = {"rounds": 0, "mission_points": 0, "active_days": "", "points": 0}
        if gain or add_rounds:
            c.execute(
                """
                UPDATE league_member_points
                SET rounds = rounds + ?, mission_points = mission_points + ?,
                    active_days = ?, points = points + ?
                WHERE week_id = ? AND club_id = ? AND player_id = ?
                """,
                (
                    add_rounds, add_mission,
                    days_val if days_val is not None else row["active_days"],
                    gain, week, cid, player_id,
                ),
            )
        out["points"] = gain
    return out


def on_play(player_id: str, game: str, bet_coins: int, win_coins: int, meta: dict[str, Any] | None = None, **_kw: Any) -> None:
    """events.on_play subscriber. Never raises into the game path."""
    try:
        record_play(player_id, int(bet_coins or 0))
    except Exception:
        return


# ---------------------------------------------------------------- claim

def _my_contribution(conn: Any, player_id: str, week: str) -> Any:
    return conn.execute(
        """
        SELECT club_id, SUM(points) AS pts FROM league_member_points
        WHERE week_id = ? AND player_id = ?
        GROUP BY club_id ORDER BY pts DESC LIMIT 1
        """,
        (week, player_id),
    ).fetchone()


def claim_reward(player_id: str) -> dict[str, Any]:
    """Pay last week's league reward once. Atomic, idempotent, blocked on a break."""
    import ledger
    import playtime
    from game import COIN_ASSET

    ledger.ensure_player(player_id)
    if not prefs.schema_migrate_allowed():
        raise LeagueError("Leagues are not available on this database yet")
    now = now_fn()
    cur, week = week_id(now), previous_week_id(now)
    key = claim_key(player_id, week)
    awarded, already = 0, False
    with ledger.transaction() as conn:
        ensure_schema(conn)
        ledger.lock_player(conn, player_id)
        playtime.check_break(conn, player_id, lock=True)  # cool-off: free-coin claim
        _lock_week(conn, cur)
        _settle_finished_weeks(conn, cur)
        if conn.execute(
            "SELECT claim_key FROM league_claims WHERE player_id = ? AND week_id = ?", (player_id, week)
        ).fetchone():
            already = True
        else:
            contrib = _my_contribution(conn, player_id, week)
            if not contrib or int(contrib["pts"] or 0) < MEMBER_MIN_POINTS:
                raise LeagueError("Play a few rounds with a club in a league week to earn a reward")
            ent = _entry(conn, contrib["club_id"], week)
            if not ent or ent["settled_at"] is None:
                raise LeagueError("Last week's league results are not ready yet")
            rank, n, tier = int(ent["final_rank"]), int(ent["league_size"]), int(ent["tier"])
            if int(ent["final_points"] or 0) < CLUB_MIN_POINTS:
                raise LeagueError("Your club did not reach the minimum league score last week")
            awarded = reward_for(tier, rank, n)
            badge = badge_for(tier, rank, n)
            ins = conn.execute(
                """
                INSERT INTO league_claims
                    (claim_key, week_id, club_id, player_id, tier, rank, amount, badge_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (claim_key) DO NOTHING
                """,
                (key, week, contrib["club_id"], player_id, tier, rank, awarded, badge, _utc_iso()),
            )
            if int(getattr(ins, "rowcount", 0) or 0) == 0:
                already, awarded = True, 0
            else:
                ledger._credit(conn, player_id, COIN_ASSET, awarded)
                conn.execute(
                    """
                    INSERT INTO ledger_entries
                        (player_id, kind, asset, amount, stripe_session_id, note, created_at)
                    VALUES (?, 'league_reward', ?, ?, ?, ?, ?)
                    """,
                    (
                        player_id, COIN_ASSET, awarded, key,
                        f"Club league {week} {tier_info(tier)['label']} rank {rank}/{n} - virtual coins, no cash value",
                        _utc_iso(),
                    ),
                )
    out = league_state(player_id)
    out["snapshot"] = ledger.snapshot(player_id)
    out["awarded"] = 0 if already else awarded
    out["already_claimed"] = already
    if already:
        out["error"] = "Already claimed last week's league reward"
    return out


# ---------------------------------------------------------------- public state (read)

def catalogue() -> dict[str, Any]:
    return {
        "tiers": [dict(t) for t in LEAGUE_TIERS],
        "league_size": {"min": LEAGUE_MIN, "max": LEAGUE_MAX},
        "points": {
            "round": ROUND_POINTS, "round_cap": ROUND_CAP,
            "mission": MISSION_POINTS, "mission_cap": MISSION_CAP,
            "active_day": ACTIVE_DAY_POINTS, "player_max": MAX_PLAYER_POINTS,
        },
        "legal": LEGAL,
    }


def _view_entry(club: dict[str, Any], me: str | None, promote_n: int, demote_n: int, n: int, tier: int, final: bool) -> dict[str, Any]:
    from clubs import EMBLEMS
    rank = club["rank"]
    zone = "safe"
    if tier < len(LEAGUE_TIERS) - 1 and rank <= promote_n and club["points"] >= CLUB_MIN_POINTS:
        zone = "promote"
    elif tier > 0 and demote_n and rank > n - demote_n:
        zone = "demote"
    return {
        "rank": rank, "name": club["name"], "emblem": club["emblem"],
        "emblem_src": next((e["src"] for e in EMBLEMS if e["id"] == club["emblem"]), EMBLEMS[0]["src"]),
        "points": club["points"], "is_me": club["club_id"] == me, "zone": zone,
    }


def _last_week(conn: Any, player_id: str, club_id: str | None, now: datetime) -> dict[str, Any] | None:
    week = previous_week_id(now)
    claim = conn.execute(
        "SELECT club_id, tier, rank, amount, badge_id FROM league_claims WHERE player_id = ? AND week_id = ?",
        (player_id, week),
    ).fetchone()
    contrib = _my_contribution(conn, player_id, week)
    club = (claim["club_id"] if claim else None) or (contrib["club_id"] if contrib else None)
    if not club:
        return None
    ent = _entry(conn, club, week)
    if not ent:
        return None
    settled = ent["settled_at"] is not None
    if not settled:
        # Finished but not yet settled by anyone this week: show it as pending.
        return {"week_id": week, "ready": False, "claimable": False, "claimed": bool(claim)}
    tier, rank, n = int(ent["tier"]), int(ent["final_rank"]), int(ent["league_size"])
    pts = int(contrib["pts"]) if contrib else 0
    eligible = pts >= MEMBER_MIN_POINTS and int(ent["final_points"] or 0) >= CLUB_MIN_POINTS
    reward = reward_for(tier, rank, n) if eligible else 0
    return {
        "week_id": week, "ready": True, "tier": tier, "tier_label": tier_info(tier)["label"],
        "rank": rank, "league_size": n, "club_points": int(ent["final_points"] or 0),
        "my_points": pts, "result": ent["result"], "next_tier_label": tier_info(int(ent["next_tier"] or tier))["label"],
        "claimed": bool(claim), "claimed_amount": int(claim["amount"]) if claim else 0,
        "badge": badge_label(claim["badge_id"]) if claim else badge_label(badge_for(tier, rank, n) if eligible else None),
        "claimable": bool(eligible and not claim and reward > 0),
        "reward_coins": reward,
        "min_note": None if eligible else (
            f"You need {MEMBER_MIN_POINTS} league points and your club {CLUB_MIN_POINTS} to earn a reward."
        ),
    }


def _maybe_settle(conn: Any, current: str) -> None:
    """Settle finished weeks on first sight in a new week (write only when needed)."""
    import ledger
    pending = conn.execute(
        "SELECT 1 FROM league_entries WHERE settled_at IS NULL AND week_id < ? LIMIT 1", (current,)
    ).fetchone()
    if not pending:
        return
    with ledger.transaction() as c:
        _lock_week(c, current)
        _settle_finished_weeks(c, current)


def league_state(player_id: str) -> dict[str, Any]:
    """View for the Clubs screen (writes only to settle a finished week). Fails open."""
    import ledger
    now = now_fn()
    out: dict[str, Any] = {
        "available": False, "catalog": catalogue(), "week_id": week_id(now),
        "week_ends_at": week_ends_at(now), "in_club": False, "placed": False,
    }
    if not prefs.schema_migrate_allowed():
        return out
    try:
        conn = ledger.get_conn()
        ensure_schema(conn)
        _maybe_settle(conn, out["week_id"])
        out["available"] = True
        mem = conn.execute(
            "SELECT m.club_id, c.disbanded_at FROM club_members m JOIN clubs c ON c.id = m.club_id "
            "WHERE m.player_id = ?",
            (player_id,),
        ).fetchone()
        week = out["week_id"]
        club_id = mem["club_id"] if mem and not mem["disbanded_at"] else None
        out["last_week"] = _last_week(conn, player_id, club_id, now)
        if not club_id:
            return out
        out["in_club"] = True
        ent = _entry(conn, club_id, week)
        mine = conn.execute(
            "SELECT rounds, mission_points, active_days, points FROM league_member_points "
            "WHERE week_id = ? AND player_id = ?",
            (week, player_id),
        ).fetchall()
        rounds = sum(int(r["rounds"]) for r in mine)
        days = {d for r in mine for d in str(r["active_days"] or "").split(",") if d}
        out["me"] = {
            "points": sum(int(r["points"]) for r in mine),
            "rounds": rounds,
            "round_points": min(rounds, ROUND_CAP) * ROUND_POINTS,
            "mission_points": sum(int(r["mission_points"]) for r in mine),
            "active_days": len(days),
            "active_day_points": len(days) * ACTIVE_DAY_POINTS,
        }
        if not ent:
            nxt = _club_tier(conn, club_id, week)
            out["next_tier"] = tier_info(nxt)
            return out
        tier = int(ent["tier"])
        rows = _standings(conn, ent["league_id"], week)
        n = len(rows)
        promote_n, demote_n = zone_counts(n)
        if tier >= len(LEAGUE_TIERS) - 1:
            promote_n = 0       # nowhere above Crystal
        if tier <= 0:
            demote_n = 0        # nowhere below Bronze
        me_row = next((r for r in rows if r["club_id"] == club_id), None)
        lg = conn.execute("SELECT number FROM league_leagues WHERE id = ?", (ent["league_id"],)).fetchone()
        out["placed"] = True
        out["tier"] = tier_info(tier)
        out["league"] = {
            "number": int(lg["number"]) if lg else 1,
            "size": n, "promote_places": promote_n, "demote_places": demote_n,
            "min_points": CLUB_MIN_POINTS,
            "standings": [_view_entry(r, club_id, promote_n, demote_n, n, tier, False) for r in rows],
            "my_rank": me_row["rank"] if me_row else None,
            "my_club_points": me_row["points"] if me_row else 0,
        }
        out["rewards"] = [
            {"label": lab, "coins": coins}
            for lab, coins in (
                ("1st", reward_for(tier, 1, max(n, PODIUM_MIN_CLUBS))),
                ("2nd", reward_for(tier, 2, max(n, PODIUM_MIN_CLUBS))),
                ("3rd", reward_for(tier, 3, max(n, PODIUM_MIN_CLUBS))),
                ("Top half", reward_for(tier, 4, 8)),
                ("Other places", reward_for(tier, 8, 8)),
            )
        ]
        return out
    except Exception:
        out["available"] = False
        return out


import season as _season  # noqa: E402,F401  (subscribe after the season pass so missions are current)
import events as _events  # noqa: E402
_events.register(on_play)
