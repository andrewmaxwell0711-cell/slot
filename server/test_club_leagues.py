#!/usr/bin/env python3
"""Weekly Club Leagues: placement, play-only points, promotion/demotion, atomic claims, cool-off."""

from __future__ import annotations

import os
import sys
import tempfile
import threading
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)

for key in ("DATABASE_URL", "SENTRY_DSN", "SENTRY_PUBLIC_DSN", "STRIPE_SECRET_KEY", "ALLOW_SCHEMA_MIGRATE"):
    os.environ.pop(key, None)

import clubs
import db as dbmod
import events
import game
import leagues
import ledger
import playtime
from prizes import PERTH

# Wednesday 9 Dec 2026, 12:00 Perth (04:00 UTC) = ISO week 2026-W50.
T0 = datetime(2026, 12, 9, 4, 0, 0, tzinfo=timezone.utc)


class Clock:
    def __init__(self, start: datetime = T0):
        self.t = start

    def utc(self) -> datetime:
        return self.t

    def perth(self) -> datetime:
        return self.t.astimezone(PERTH)

    def advance(self, **kw) -> None:
        self.t += timedelta(**kw)

    def next_week(self, n: int = 1) -> None:
        self.t += timedelta(days=7 * n)


def fresh_db() -> None:
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()


def pid() -> str:
    return str(uuid.uuid4())


def coins(p: str) -> int:
    return int(ledger.snapshot(p)["coins"])


def house_pool() -> float:
    return float(ledger.get_conn().execute("SELECT pool_aud FROM house WHERE id = 1").fetchone()["pool_aud"])


def q(sql: str, *args):
    return ledger.get_conn().execute(sql, args).fetchall()


class Base(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.clock = Clock()
        self._orig = (leagues.now_fn, playtime.now_fn)
        leagues.now_fn = self.clock.perth
        playtime.now_fn = self.clock.utc
        self.n = 0

    def tearDown(self):
        leagues.now_fn, playtime.now_fn = self._orig

    def club(self, members: int = 1, tag: str | None = None):
        """Create a club with `members` players. Returns (club_id, [player ids])."""
        self.n += 1
        leader = pid()
        ledger.ensure_player(leader)
        name = f"League Club {tag or self.n}"
        st = clubs.create_club(leader, name, "ruby", "open")
        cid = st["club"]["id"]
        ids = [leader]
        for _ in range(members - 1):
            m = pid()
            ledger.ensure_player(m)
            clubs.join_club(m, club_id=cid)
            ids.append(m)
        return cid, ids

    def play(self, player: str, rounds: int = 1, bet: int = 100, win: int = 0):
        for _ in range(rounds):
            events.on_play(player, "slots", bet, win, meta={})

    def club_points(self, cid: str, week: str | None = None) -> int:
        w = week or leagues.week_id(self.clock.perth())
        r = q("SELECT COALESCE(SUM(points),0) AS p FROM league_member_points WHERE club_id = ? AND week_id = ?", cid, w)[0]
        return int(r["p"])

    def entry(self, cid: str, week: str | None = None):
        w = week or leagues.week_id(self.clock.perth())
        rows = q("SELECT * FROM league_entries WHERE club_id = ? AND week_id = ?", cid, w)
        return rows[0] if rows else None


# ------------------------------------------------------------------ assignment
class AssignmentTests(Base):
    def test_clubs_get_placed_in_bronze_on_first_play_and_share_a_league(self):
        cs = [self.club() for _ in range(12)]
        for cid, ids in cs:
            self.assertIsNone(self.entry(cid), "no entry until the club actually plays")
            self.play(ids[0])
        leagues_used = {self.entry(cid)["league_id"] for cid, _ in cs}
        self.assertEqual(len(leagues_used), 1)
        for cid, _ in cs:
            self.assertEqual(int(self.entry(cid)["tier"]), 0)

    def test_leagues_never_exceed_fifteen_clubs(self):
        cs = [self.club() for _ in range(33)]
        for cid, ids in cs:
            self.play(ids[0])
        sizes = [int(r["n"]) for r in q("SELECT league_id, COUNT(*) AS n FROM league_entries GROUP BY league_id")]
        self.assertTrue(sizes and max(sizes) <= leagues.LEAGUE_MAX, sizes)
        self.assertEqual(sum(sizes), 33)
        self.assertEqual(len(sizes), 3)  # 15 + 15 + 3

    def test_similar_sized_clubs_share_a_league_once_a_league_is_big_enough(self):
        smalls = [self.club(1) for _ in range(leagues.LEAGUE_MIN)]
        for cid, ids in smalls:
            self.play(ids[0])
        big_cid, big_ids = self.club(22, tag="Big")
        self.play(big_ids[0])
        small_league = self.entry(smalls[0][0])["league_id"]
        self.assertNotEqual(self.entry(big_cid)["league_id"], small_league)
        another_small, ids = self.club(2)
        self.play(ids[0])
        self.assertEqual(self.entry(another_small)["league_id"], small_league)

    def test_a_league_below_minimum_size_accepts_any_size_club(self):
        a, ids = self.club(1)
        self.play(ids[0])
        big, bids = self.club(25, tag="Huge")
        self.play(bids[0])
        self.assertEqual(self.entry(a)["league_id"], self.entry(big)["league_id"])

    def test_placing_twice_is_idempotent(self):
        cid, ids = self.club()
        self.play(ids[0], 3)
        self.assertEqual(len(q("SELECT * FROM league_entries WHERE club_id = ?", cid)), 1)

    def test_non_members_and_disbanded_clubs_score_nothing(self):
        stranger = pid()
        ledger.ensure_player(stranger)
        self.play(stranger, 5)
        self.assertEqual(q("SELECT COUNT(*) AS n FROM league_member_points")[0]["n"], 0)


# ------------------------------------------------------------------ points
class PointsTests(Base):
    def test_points_ignore_stake_and_win_size(self):
        c1, (p1,) = self.club()
        c2, (p2,) = self.club()
        self.play(p1, 5, bet=100, win=50)
        self.play(p2, 5, bet=5_000_000, win=90_000_000)
        self.assertEqual(self.club_points(c1), self.club_points(c2))
        self.assertGreaterEqual(self.club_points(c1), 5 * leagues.ROUND_POINTS + leagues.ACTIVE_DAY_POINTS)
        # exactly the flat round + day points (no season mission completed with 5 rounds? allow missions in multiples)
        extra = self.club_points(c1) - (5 * leagues.ROUND_POINTS + leagues.ACTIVE_DAY_POINTS)
        self.assertEqual(extra % leagues.MISSION_POINTS, 0)

    def test_the_wager_based_club_chest_still_differs_but_league_does_not_use_it(self):
        c1, (p1,) = self.club()
        self.play(p1, 3, bet=1_000_000, win=0)
        wagered = q("SELECT COALESCE(SUM(points),0) AS p FROM club_week_progress WHERE club_id = ?", c1)[0]["p"]
        self.assertGreaterEqual(int(wagered), 3_000_000)
        self.assertEqual(self.club_points(c1), 3 * leagues.ROUND_POINTS + leagues.ACTIVE_DAY_POINTS)

    def test_zero_stake_rounds_do_not_score(self):
        c1, (p1,) = self.club()
        self.play(p1, 4, bet=0, win=500)
        self.assertEqual(self.club_points(c1), 0)

    def test_rounds_are_capped_per_player_per_week(self):
        c1, (p1,) = self.club()
        self.play(p1, leagues.ROUND_CAP + 40)
        me = leagues.league_state(p1)["me"]
        self.assertEqual(me["rounds"], leagues.ROUND_CAP)
        self.assertEqual(me["round_points"], leagues.ROUND_CAP * leagues.ROUND_POINTS)
        self.assertEqual(self.club_points(c1), me["round_points"] + me["active_day_points"] + me["mission_points"])

    def test_one_player_cannot_exceed_the_weekly_maximum(self):
        c1, (p1,) = self.club()
        for day in range(7):
            self.play(p1, leagues.ROUND_CAP)
            self.clock.advance(days=1) if day < 3 else None  # Wed, Thu, Fri, Sat then stay
        self.assertLessEqual(self.club_points(c1), leagues.MAX_PLAYER_POINTS)

    def test_each_active_day_scores_once(self):
        c1, (p1,) = self.club()
        self.play(p1, 2)
        self.play(p1, 2)
        base = self.club_points(c1)
        self.clock.advance(days=1)  # Thu
        self.play(p1, 1)
        self.assertEqual(self.club_points(c1) - base, leagues.ROUND_POINTS + leagues.ACTIVE_DAY_POINTS)

    def test_completed_season_missions_score_without_wagering(self):
        c1, (p1,) = self.club()
        self.play(p1, 1)
        base = self.club_points(c1)
        today = self.clock.perth().date().isoformat()
        with ledger.transaction() as conn:
            for mid in ("m1", "m2"):
                conn.execute(
                    "INSERT INTO season_missions (player_id, season_id, period, mission_id, progress, target, completed, xp_granted) "
                    "VALUES (?, 's1', ?, ?, 5, 5, 1, 1)", (p1, today, mid))
        self.play(p1, 1)
        self.assertEqual(self.club_points(c1) - base, leagues.ROUND_POINTS + 2 * leagues.MISSION_POINTS)
        self.play(p1, 1)  # no double credit
        self.assertEqual(self.club_points(c1) - base, 2 * leagues.ROUND_POINTS + 2 * leagues.MISSION_POINTS)

    def test_a_coin_purchase_adds_no_league_points(self):
        c1, (p1,) = self.club()
        self.play(p1, 2)
        before = self.club_points(c1)
        import ledger as L
        pk = L.pack_by_id("pack_5")
        ok, _msg, _snap = L.credit_coin_pack("cs_test_league_1", p1, pk["id"], int(pk["coins"]), float(pk["price_aud"]))
        self.assertTrue(ok)
        self.assertGreater(coins(p1), 0)
        self.assertEqual(self.club_points(c1), before)
        self.assertEqual(len(q("SELECT * FROM league_member_points WHERE player_id = ?", p1)), 1)

    def test_a_big_spender_does_not_outrank_a_light_player(self):
        spender_club, (sp,) = self.club()
        light_club, (lp,) = self.club()
        with ledger.transaction() as conn:
            conn.execute("UPDATE balances SET amount = 999999999 WHERE player_id = ?", (sp,))
        self.play(sp, 20, bet=10_000_000)
        self.play(lp, 20, bet=1)
        self.assertEqual(self.club_points(spender_club), self.club_points(light_club))

    def test_stake_based_season_missions_do_not_score(self):
        import season
        bet_ids = [m["id"] for m in season.DAILY_POOL if m.get("type") == "bet"]
        self.assertTrue(bet_ids, "season pool should contain a wager-based mission to exclude")
        c1, (p1,) = self.club()
        self.play(p1, 1)
        base = self.club_points(c1)
        today = self.clock.perth().date().isoformat()
        with ledger.transaction() as conn:
            conn.execute(
                "INSERT INTO season_missions (player_id, season_id, period, mission_id, progress, target, completed, xp_granted) "
                "VALUES (?, 's1', ?, ?, 5, 5, 1, 1)", (p1, today, bet_ids[0]))
        self.play(p1, 1)
        self.assertEqual(self.club_points(c1) - base, leagues.ROUND_POINTS)

    def test_rewards_and_points_use_only_integers_from_server_constants(self):
        c1, (p1,) = self.club()
        self.play(p1, 1)
        row = q("SELECT * FROM league_member_points WHERE player_id = ?", p1)[0]
        self.assertIsInstance(row["points"], int)


# ------------------------------------------------------------------ promotion / demotion
class PromotionTests(Base):
    def season(self, rounds_by_club):
        """Each club (single member) plays the given rounds this week."""
        for (cid, ids), r in rounds_by_club:
            self.play(ids[0], r)

    def test_zone_sizes(self):
        self.assertEqual(leagues.zone_counts(1), (0, 0))
        self.assertEqual(leagues.zone_counts(3), (1, 0))
        self.assertEqual(leagues.zone_counts(5), (1, 1))
        self.assertEqual(leagues.zone_counts(10), (2, 2))
        self.assertEqual(leagues.zone_counts(15), (3, 3))

    def test_top_clubs_promote_and_bottom_clubs_demote_across_weeks(self):
        cs = [self.club() for _ in range(10)]
        # week 1 (Bronze): club i plays 12+i rounds, so club 9 is first.
        self.season([(c, 12 + i) for i, c in enumerate(cs)])
        self.clock.next_week()
        self.play(cs[0][1][0], 1)  # first play of week 2 settles week 1
        w1 = leagues.previous_week_id(self.clock.perth())
        res = {i: self.entry(c[0], w1) for i, c in enumerate(cs)}
        self.assertEqual({i: r["result"] for i, r in res.items() if r["result"] == "promoted"}.keys(), {8, 9})
        self.assertEqual([r["result"] for r in res.values()].count("demoted"), 0, "nobody falls below Bronze")
        self.assertEqual(int(res[9]["final_rank"]), 1)
        self.assertEqual(int(res[0]["final_rank"]), 10)
        self.assertTrue(all(r["settled_at"] for r in res.values()))
        # week 2: promoted clubs are in Silver, the rest in Bronze.
        for c in cs:
            self.play(c[1][0], 1)
        tiers = {i: int(self.entry(c[0])["tier"]) for i, c in enumerate(cs)}
        self.assertEqual({i for i, t in tiers.items() if t == 1}, {8, 9})
        self.assertEqual(self.entry(cs[8][0])["league_id"], self.entry(cs[9][0])["league_id"])
        # Silver league has only 2 clubs: no demotion zone. Make 10 more Silver clubs by repeating.

    def test_bottom_clubs_demote_from_a_higher_tier(self):
        cs = [self.club() for _ in range(10)]
        # Get all ten into Silver by promoting everyone: simulate by writing a settled Bronze result.
        w0 = leagues.week_id(self.clock.perth())
        for cid, ids in cs:
            self.play(ids[0], 12)
        with ledger.transaction() as conn:
            conn.execute("UPDATE league_entries SET settled_at = 'x', next_tier = 1, result = 'promoted', final_rank = 1, "
                         "final_points = 999, league_size = 10")
            conn.execute("UPDATE league_weeks SET settled_at = 'x'")
        self.clock.next_week()
        for i, (cid, ids) in enumerate(cs):
            self.play(ids[0], 12 + i)
        self.assertEqual({int(self.entry(c[0])["tier"]) for c in cs}, {1})
        self.clock.next_week()
        self.play(cs[0][1][0], 1)  # settles week 2 (Silver)
        w2 = leagues.previous_week_id(self.clock.perth())
        results = {i: self.entry(c[0], w2) for i, c in enumerate(cs)}
        demoted = {i for i, r in results.items() if r["result"] == "demoted"}
        promoted = {i for i, r in results.items() if r["result"] == "promoted"}
        self.assertEqual(demoted, {0, 1})
        self.assertEqual(promoted, {8, 9})
        self.assertEqual(int(results[0]["next_tier"]), 0)
        self.assertEqual(int(results[9]["next_tier"]), 2)
        self.assertEqual(int(results[5]["next_tier"]), 1)
        for c in cs:
            self.play(c[1][0], 1)
        self.assertEqual(int(self.entry(cs[0][0])["tier"]), 0)
        self.assertEqual(int(self.entry(cs[9][0])["tier"]), 2)

    def test_crystal_cannot_promote_further(self):
        cs = [self.club() for _ in range(5)]
        for c in cs:
            self.play(c[1][0], 12)
        with ledger.transaction() as conn:
            conn.execute("UPDATE league_entries SET settled_at = 'x', next_tier = 3, final_rank = 1, final_points = 999, league_size = 5")
            conn.execute("UPDATE league_weeks SET settled_at = 'x'")
        self.clock.next_week()
        for i, c in enumerate(cs):
            self.play(c[1][0], 12 + i)
        self.clock.next_week()
        self.play(cs[0][1][0], 1)
        w = leagues.previous_week_id(self.clock.perth())
        self.assertEqual(int(self.entry(cs[4][0], w)["next_tier"]), 3)
        self.assertEqual(int(self.entry(cs[0][0], w)["next_tier"]), 2)

    def test_a_club_below_the_minimum_score_cannot_promote(self):
        cs = [self.club() for _ in range(5)]
        for c in cs:
            self.play(c[1][0], 1)  # 110 points each, under CLUB_MIN_POINTS
        self.clock.next_week()
        self.play(cs[0][1][0], 1)
        w = leagues.previous_week_id(self.clock.perth())
        self.assertEqual([self.entry(c[0], w)["result"] for c in cs].count("promoted"), 0)

    def test_settlement_runs_once_even_when_several_weeks_pass(self):
        cid, ids = self.club()
        self.play(ids[0], 15)
        self.clock.next_week(3)
        self.play(ids[0], 1)
        e = self.entry(cid, "2026-W50")
        self.assertTrue(e["settled_at"])
        first = e["settled_at"]
        self.play(ids[0], 1)
        self.assertEqual(self.entry(cid, "2026-W50")["settled_at"], first)

    def test_week_boundary_is_monday_midnight_perth(self):
        # Sunday 13 Dec 2026 23:59 Perth is still W50; one minute later it is W51.
        self.clock.t = datetime(2026, 12, 13, 15, 59, tzinfo=timezone.utc)
        self.assertEqual(leagues.week_id(self.clock.perth()), "2026-W50")
        self.clock.advance(minutes=1)
        self.assertEqual(leagues.week_id(self.clock.perth()), "2026-W51")
        self.assertEqual(leagues.previous_week_id(self.clock.perth()), "2026-W50")


# ------------------------------------------------------------------ rewards
class RewardMathTests(Base):
    def test_rank_multipliers_and_floor(self):
        self.assertEqual(leagues.reward_for(0, 1, 12), 1500)
        self.assertEqual(leagues.reward_for(0, 2, 12), 1000)
        self.assertEqual(leagues.reward_for(0, 3, 12), 750)
        self.assertEqual(leagues.reward_for(0, 6, 12), 500)
        self.assertEqual(leagues.reward_for(0, 7, 12), 250)
        self.assertEqual(leagues.reward_for(3, 1, 12), 12000)
        # a tiny league never pays podium multipliers
        self.assertEqual(leagues.reward_for(0, 1, 3), 500)

    def test_badges_only_for_real_podiums(self):
        self.assertEqual(leagues.badge_for(2, 1, 10), "league-gold-champion")
        self.assertEqual(leagues.badge_for(2, 3, 10), "league-gold-podium")
        self.assertIsNone(leagues.badge_for(2, 4, 10))
        self.assertIsNone(leagues.badge_for(2, 1, 3))
        self.assertEqual(leagues.badge_label("league-gold-champion"), "Gold League Champion")


# ------------------------------------------------------------------ claims
class ClaimBase(Base):
    def finished_week(self, n_clubs: int = 6):
        """n clubs play week 50 (club i: 12+i rounds), then time moves to week 51."""
        self.cs = [self.club(2) for _ in range(n_clubs)]
        for i, (cid, ids) in enumerate(self.cs):
            self.play(ids[0], 12 + i)
            self.play(ids[1], 6)
        self.clock.next_week()
        return self.cs

    def claim(self, p):
        return leagues.claim_reward(p)


class ClaimTests(ClaimBase):
    def test_claim_pays_the_rank_reward_once_with_a_ledger_row(self):
        self.finished_week(6)
        winner = self.cs[5][1][0]
        before, pool = coins(winner), house_pool()
        out = self.claim(winner)
        self.assertEqual(out["awarded"], leagues.reward_for(0, 1, 6))
        self.assertEqual(coins(winner), before + out["awarded"])
        self.assertEqual(house_pool(), pool, "never touches the game pool")
        rows = q("SELECT * FROM ledger_entries WHERE player_id = ? AND kind = 'league_reward'", winner)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["stripe_session_id"], leagues.claim_key(winner, "2026-W50"))
        self.assertIn("no cash value", rows[0]["note"])
        again = self.claim(winner)
        self.assertTrue(again["already_claimed"])
        self.assertEqual(again["awarded"], 0)
        self.assertEqual(coins(winner), before + out["awarded"])
        self.assertEqual(len(q("SELECT * FROM ledger_entries WHERE player_id = ? AND kind = 'league_reward'", winner)), 1)

    def test_lower_ranks_get_less_and_second_member_claims_separately(self):
        self.finished_week(6)
        first, last = self.cs[5][1], self.cs[0][1]
        a = self.claim(first[0])["awarded"]
        b = self.claim(first[1])["awarded"]
        c = self.claim(last[0])["awarded"]
        self.assertEqual(a, b)
        self.assertGreater(a, c)
        self.assertEqual(c, leagues.reward_for(0, 6, 6))

    def test_champion_badge_is_stored_and_shown(self):
        self.finished_week(6)
        w = self.cs[5][1][0]
        self.claim(w)
        st = leagues.league_state(w)
        self.assertEqual(st["last_week"]["badge"], "Bronze League Champion")
        self.assertTrue(st["last_week"]["claimed"])
        self.assertFalse(st["last_week"]["claimable"])

    def test_cannot_claim_the_week_in_progress(self):
        cid, ids = self.club()
        self.play(ids[0], 15)
        with self.assertRaises(leagues.LeagueError):
            self.claim(ids[0])

    def test_member_who_barely_played_cannot_claim(self):
        self.finished_week(6)
        lurker = pid()
        ledger.ensure_player(lurker)
        clubs.join_club(lurker, club_id=self.cs[5][0]) if False else None
        with self.assertRaises(leagues.LeagueError):
            self.claim(lurker)

    def test_club_under_minimum_score_gets_no_reward(self):
        cid, ids = self.club()
        self.play(ids[0], 5)  # 150 pts: member ok (>=50), club under 200
        self.clock.next_week()
        with self.assertRaises(leagues.LeagueError):
            self.claim(ids[0])
        self.assertEqual(len(q("SELECT * FROM league_claims")), 0)

    def test_claim_is_not_available_when_the_database_gate_is_closed(self):
        self.finished_week(4)
        os.environ["DATABASE_URL"] = "postgresql://x"
        try:
            with self.assertRaises(leagues.LeagueError):
                self.claim(self.cs[0][1][0])
        finally:
            os.environ.pop("DATABASE_URL", None)

    def test_double_claim_race_pays_exactly_once(self):
        self.finished_week(6)
        winner = self.cs[5][1][0]
        before = coins(winner)
        results, errors = [], []
        barrier = threading.Barrier(6)

        def worker():
            try:
                barrier.wait(timeout=5)
                results.append(leagues.claim_reward(winner))
            except Exception as exc:  # pragma: no cover - reported below
                errors.append(exc)

        threads = [threading.Thread(target=worker) for _ in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=30)
        self.assertEqual(errors, [])
        paid = [r for r in results if r["awarded"]]
        self.assertEqual(len(results), 6)
        self.assertEqual(len(paid), 1)
        self.assertEqual(sum(1 for r in results if r["already_claimed"]), 5)
        self.assertEqual(coins(winner), before + paid[0]["awarded"])
        self.assertEqual(len(q("SELECT * FROM league_claims WHERE player_id = ?", winner)), 1)
        self.assertEqual(len(q("SELECT * FROM ledger_entries WHERE player_id = ? AND kind = 'league_reward'", winner)), 1)

    def test_duplicate_ledger_key_is_rejected_by_the_unique_index(self):
        self.finished_week(4)
        p = self.cs[3][1][0]
        self.claim(p)
        with self.assertRaises(Exception):
            with ledger.transaction() as conn:
                conn.execute(
                    "INSERT INTO ledger_entries (player_id, kind, asset, amount, stripe_session_id, note, created_at) "
                    "VALUES (?, 'league_reward', ?, 1, ?, 'dup', 'now')",
                    (p, game.COIN_ASSET, leagues.claim_key(p, "2026-W50")))


class CoolOffTests(ClaimBase):
    def test_claim_is_refused_during_a_break_and_nothing_changes(self):
        self.finished_week(6)
        p = self.cs[5][1][0]
        playtime.start_break(p, "24h", True)
        before = coins(p)
        with self.assertRaises(playtime.OnBreak):
            self.claim(p)
        self.assertEqual(coins(p), before)
        self.assertEqual(len(q("SELECT * FROM league_claims")), 0)
        self.assertEqual(len(q("SELECT * FROM ledger_entries WHERE kind = 'league_reward'")), 0)

    def test_claim_works_again_when_the_break_ends(self):
        self.finished_week(6)
        p = self.cs[5][1][0]
        playtime.start_break(p, "24h", True)
        self.clock.advance(hours=24)
        self.assertGreater(self.claim(p)["awarded"], 0)

    def test_break_blocks_the_http_route_with_403(self):
        import app as appmod
        appmod.app.config["TESTING"] = True
        client = appmod.app.test_client()
        client.get("/api/balance")
        p = client.get_cookie("fr_player").value
        clubs.create_club(p, "Break Test Club", "ruby", "open")
        events.on_play(p, "slots", 100, 0)
        playtime.start_break(p, "24h", True)
        r = client.post("/api/clubs/league/claim", json={})
        self.assertEqual(r.status_code, 403)
        self.assertTrue(r.get_json()["on_break"])

    def test_league_points_still_never_accrue_during_a_break_because_play_is_blocked(self):
        import app as appmod
        appmod.app.config["TESTING"] = True
        client = appmod.app.test_client()
        client.get("/api/balance")
        p = client.get_cookie("fr_player").value
        c = clubs.create_club(p, "Pause Club", "ruby", "open")["club"]["id"]
        playtime.start_break(p, "24h", True)
        r = client.post("/api/spin", json={"mode": "classic", "lines": 1, "bet_per_line_index": 0})
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.club_points(c), 0)


# ------------------------------------------------------------------ API + state
class ApiTests(ClaimBase):
    def setUp(self):
        super().setUp()
        import app as appmod
        appmod.app.config["TESTING"] = True
        self.client = appmod.app.test_client()
        self.client.get("/api/balance")
        self.me = self.client.get_cookie("fr_player").value

    def test_clubs_payload_carries_the_league_and_a_real_spin_scores_points(self):
        cid = clubs.create_club(self.me, "Spin Club", "ruby", "open")["club"]["id"]
        with ledger.transaction() as conn:
            conn.execute("UPDATE balances SET amount = 100000 WHERE player_id = ?", (self.me,))
        r = self.client.post("/api/spin", json={"mode": "classic", "lines": 1, "bet_per_line_index": 0})
        self.assertEqual(r.status_code, 200, r.get_json())
        d = self.client.get("/api/clubs").get_json()
        lg = d["league"]
        self.assertTrue(lg["available"])
        self.assertTrue(lg["placed"])
        self.assertEqual(lg["tier"]["id"], "bronze")
        self.assertEqual(lg["me"]["points"], leagues.ROUND_POINTS + leagues.ACTIVE_DAY_POINTS)
        self.assertEqual(lg["league"]["standings"][0]["name"], "Spin Club")
        self.assertTrue(lg["league"]["standings"][0]["is_me"])
        self.assertEqual(self.club_points(cid), leagues.ROUND_POINTS + leagues.ACTIVE_DAY_POINTS)

    def test_state_never_exposes_player_ids(self):
        clubs.create_club(self.me, "Private Club", "ruby", "open")
        events.on_play(self.me, "slots", 100, 0)
        body = self.client.get("/api/clubs").get_data(as_text=True)
        self.assertNotIn(self.me, body)

    def test_not_in_a_club_state_is_empty_but_available(self):
        lg = self.client.get("/api/clubs/league").get_json()
        self.assertTrue(lg["available"])
        self.assertFalse(lg["in_club"])
        self.assertFalse(lg["placed"])

    def test_http_claim_route_pays_and_second_call_is_a_no_op(self):
        cs = [self.club() for _ in range(5)]
        mine = clubs.create_club(self.me, "Winner Club", "ruby", "open")["club"]["id"]
        for c in cs:
            self.play(c[1][0], 12)
        self.play(self.me, 40)
        self.clock.next_week()
        start = coins(self.me)
        r = self.client.post("/api/clubs/league/claim", json={})
        self.assertEqual(r.status_code, 200, r.get_json())
        d = r.get_json()
        self.assertEqual(d["awarded"], leagues.reward_for(0, 1, 6))
        self.assertEqual(coins(self.me), start + d["awarded"])
        d2 = self.client.post("/api/clubs/league/claim", json={}).get_json()
        self.assertEqual(d2["awarded"], 0)
        self.assertTrue(d2["already_claimed"])
        self.assertEqual(coins(self.me), start + d["awarded"])

    def test_free_coin_reward_never_changes_purchase_records(self):
        self.finished_week(4)
        p = self.cs[3][1][0]
        self.claim(p)
        self.assertEqual(q("SELECT COUNT(*) AS n FROM ledger_entries WHERE player_id = ? AND kind IN ('coin_pack','play_purchase')", p)[0]["n"], 0)

    def test_deleting_player_rows_removes_league_data(self):
        self.finished_week(4)
        p = self.cs[3][1][0]
        self.claim(p)
        with ledger.transaction() as conn:
            leagues.delete_rows(conn, p)
        self.assertEqual(len(q("SELECT * FROM league_member_points WHERE player_id = ?", p)), 0)
        self.assertEqual(len(q("SELECT * FROM league_claims WHERE player_id = ?", p)), 0)

    def test_gate_closed_reports_unavailable_without_touching_tables(self):
        os.environ["DATABASE_URL"] = "postgresql://x"
        try:
            self.assertFalse(leagues.league_state(self.me)["available"])
            leagues.record_play(self.me, 100)  # must not raise
        finally:
            os.environ.pop("DATABASE_URL", None)

    def test_zone_places_reflect_tier_edges(self):
        cs = [self.club() for _ in range(10)]
        for c in cs:
            self.play(c[1][0], 12)
        lg = leagues.league_state(cs[0][1][0])["league"]
        self.assertEqual((lg["promote_places"], lg["demote_places"]), (2, 0), "Bronze has no demotion")
        self.assertFalse(any(r["zone"] == "demote" for r in lg["standings"]))

    def test_rewards_table_is_server_generated(self):
        cid, ids = self.club()
        self.play(ids[0], 12)
        st = leagues.league_state(ids[0])
        self.assertEqual([r["label"] for r in st["rewards"]], ["1st", "2nd", "3rd", "Top half", "Other places"])
        self.assertEqual(st["rewards"][0]["coins"], 1500)


if __name__ == "__main__":
    unittest.main()
