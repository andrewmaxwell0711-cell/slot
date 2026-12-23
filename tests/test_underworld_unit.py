"""Underworld Empire: its own engine (server/underworld.py), exact RTP, features and ledger integration."""
from __future__ import annotations

import math
import os
import random
import sys
import tempfile
import unittest
from fractions import Fraction
from pathlib import Path
from unittest import mock

SERVER = Path(__file__).resolve().parents[1] / "server"
sys.path.insert(0, str(SERVER))
os.environ.pop("DATABASE_URL", None)

import underworld as uw  # noqa: E402


def grid_of(rows: list[str]) -> list[list[str]]:
    """Grid from 4 row strings of 5 symbol ids separated by spaces (row 0 first)."""
    cells = [r.split() for r in rows]
    return [[cells[row][reel] for row in range(uw.ROWS)] for reel in range(uw.REELS)]


class Engine(unittest.TestCase):
    def test_separate_from_the_shared_reel_engine(self):
        import reelgames
        self.assertNotIn("underworld", reelgames.GAMES)
        src = (SERVER / "underworld.py").read_text()
        self.assertNotIn("import reelgames", src)
        self.assertNotIn("import game", src)

    def test_rtp_is_exact_and_published(self):
        rtp = uw.exact_rtp()
        self.assertGreaterEqual(rtp["total"], Fraction(94, 100))
        self.assertLessEqual(rtp["total"], Fraction(955, 1000))
        self.assertEqual(rtp["jackpots"], Fraction(2, 100))
        self.assertEqual(rtp["total"], rtp["lines"] + rtp["scatter"] + rtp["free_spins"] + rtp["vault"] + rtp["jackpots"])
        self.assertEqual(uw.rules()["rtp"]["total"], round(float(rtp["total"]) * 100, 2))

    def test_reel_rules(self):
        for r, reel in enumerate(uw.BASE_WEIGHTS):
            w = dict(zip(uw.SYMBOLS, reel))
            self.assertEqual(w["wild"] == 0, r == 0)
            self.assertEqual(w["token"] > 0, r in uw.TOKEN_REELS)
        self.assertTrue(all(dict(zip(uw.SYMBOLS, reel))["token"] == 0 for reel in uw.FREE_WEIGHTS))

    def test_fifty_distinct_paylines_and_line_options(self):
        self.assertEqual(len(uw.PAYLINES), 50)
        self.assertEqual(len(set(uw.PAYLINES)), 50)
        self.assertTrue(all(len(p) == 5 and all(0 <= r < uw.ROWS for r in p) for p in uw.PAYLINES))
        self.assertEqual(uw.LINE_OPTIONS, (10, 25, 50))

    def test_line_win_rules(self):
        self.assertEqual(uw.line_win(["boss", "boss", "boss", "car", "car"]), ("boss", 3, 40))
        self.assertEqual(uw.line_win(["car", "wild", "car", "wild", "car"]), ("car", 5, 150))
        self.assertEqual(uw.line_win(["wild", "wild", "wild", "wild", "wild"]), ("boss", 5, 750))
        self.assertEqual(uw.line_win(["wild", "chips", "chips", "boss", "boss"]), ("chips", 3, 4))
        self.assertEqual(uw.line_win(["boss", "boss", "safehouse", "boss", "boss"]), (None, 0, 0))
        self.assertEqual(uw.line_win(["safehouse", "boss", "boss", "boss", "boss"]), (None, 0, 0))
        self.assertEqual(uw.line_win(["token", "boss", "boss", "boss", "boss"]), (None, 0, 0))
        self.assertEqual(uw.line_win(["boss", "boss", "car", "boss", "boss"]), (None, 0, 0))

    def test_evaluate_fixed_grid(self):
        g = grid_of([
            "boss boss boss dice dice",
            "car wild car car chips",
            "safehouse ring safehouse ring safehouse",
            "token dice token dice token",
        ])
        out = uw.evaluate(g, 10, 4)
        by_line = {w["line"]: w for w in out["wins"]}
        self.assertEqual(by_line[3]["amount"], 40 * 4)        # line 3 = top row: boss x3
        self.assertEqual(by_line[1]["amount"], 45 * 4)        # line 1 = row 1: car wild car car = car x4
        self.assertEqual(by_line[1]["cells"], [[0, 1], [1, 1], [2, 1], [3, 1]])
        self.assertEqual(out["scatters"], 3)
        self.assertEqual(out["scatter_win"], 2 * 40)
        self.assertEqual(out["tokens"], 3)
        self.assertEqual(len(out["token_cells"]), 3)
        self.assertEqual(out["win"], out["line_win"] + out["scatter_win"])
        # 10 lines only count lines 1-10, the multiplier doubles everything
        self.assertEqual(uw.evaluate(g, 10, 4, 2)["win"], 2 * out["win"])

    def test_line_ev_matches_monte_carlo(self):
        rng = random.Random(7)
        with mock.patch.object(uw, "_rng", rng):
            n, acc = 200_000, 0
            for _ in range(n):
                g = uw._grid(uw.BASE_WEIGHTS)
                acc += uw.line_win([g[r][1] for r in range(5)])[2]
        mc = acc / n
        self.assertAlmostEqual(mc, float(uw._line_ev(False)), delta=0.05)

    def test_scatter_distribution_matches_per_reel_binomials(self):
        dist = uw.scatter_distribution(False)
        self.assertEqual(sum(dist), 1)
        conv = [Fraction(1)]
        for reel in uw.BASE_WEIGHTS:
            q = Fraction(dict(zip(uw.SYMBOLS, reel))["safehouse"], sum(reel))
            per = [math.comb(4, k) * q ** k * (1 - q) ** (4 - k) for k in range(5)]
            conv = [sum(conv[i] * per[k - i] for i in range(len(conv)) if 0 <= k - i < 5) for k in range(len(conv) + 4)]
        self.assertEqual(list(dist), conv)

    def test_vault_odds(self):
        p = Fraction(1)
        for r in uw.TOKEN_REELS:
            reel = uw.BASE_WEIGHTS[r]
            p *= 1 - (1 - Fraction(dict(zip(uw.SYMBOLS, reel))["token"], sum(reel))) ** 4
        self.assertEqual(uw.p_vault(), p)
        self.assertAlmostEqual(sum(v["chance"] for v in uw.vault_table()), 1.0)

    def test_bets(self):
        self.assertEqual(uw.valid_bet(25, 40), (25, 40, 1000))
        for bad in ((20, 40), (25, 3), ("x", 40), (None, None), (50, 10_000)):
            with self.assertRaises(uw.UnderworldError):
                uw.valid_bet(*bad)

    def test_jackpot_share(self):
        self.assertEqual(uw.jackpot_share(1_000_000, uw.MAX_STAKE), 1_000_000)
        self.assertEqual(uw.jackpot_share(1_000_000, uw.MAX_STAKE // 10), 100_000)
        self.assertEqual(uw.jackpot_share(999, 1), 0)
        self.assertLessEqual(uw.jackpot_share(5_000_000, 10 ** 9), 5_000_000)

    def test_contributions_are_two_percent(self):
        c = uw.contributions(10_000)
        self.assertEqual(c, {"mini": 40, "major": 60, "grand": 100})
        self.assertEqual(sum(uw.contributions(10).values()), 0)  # whole coins only, rounded down

    def test_free_spins_are_doubled_and_capped(self):
        trigger = grid_of(["safehouse dice safehouse dice safehouse"] + ["chips dice ring car singer"] * 3)
        free = grid_of(["safehouse safehouse safehouse safehouse safehouse"] + ["boss boss boss dice dice"] * 3)
        grids = iter([trigger] + [free] * 500)
        with mock.patch.object(uw, "_grid", lambda table: next(grids)):
            out = uw.spin(25, 4)
        self.assertEqual(out["free_awarded"], uw.FREE_CAP)
        self.assertEqual(len(out["free_spins"]), uw.FREE_CAP)
        one = uw.evaluate(free, 25, 4, uw.FREE_MULT)
        self.assertEqual(out["free_spins"][0]["win"], one["win"])
        self.assertEqual(out["free_win"], uw.FREE_CAP * one["win"])
        self.assertEqual(out["payout"], out["base"]["win"] + out["free_win"])

    def test_no_feature_without_its_symbols(self):
        dull = grid_of(["chips dice ring car singer"] * 4)
        with mock.patch.object(uw, "_grid", lambda table: dull):
            out = uw.spin(10, 2)
        self.assertEqual(out["free_spins"], [])
        self.assertIsNone(out["vault"])
        self.assertIsNone(out["jackpot"])
        self.assertEqual(out["payout"], out["base"]["win"])
        self.assertEqual(out["net"], out["payout"] - 20)


def fresh_db() -> None:
    import db as dbmod
    import ledger
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()


VAULT_GRID = grid_of(["token chips token dice token"] + ["chips dice ring car singer"] * 3)


class Ledger(unittest.TestCase):
    def setUp(self):
        fresh_db()
        import app as app_module
        import ledger
        self.ledger = ledger
        self.client = app_module.app.test_client()
        self.client.get("/api/balance")

    def coins(self):
        return self.client.get("/api/balance").get_json()["coins"]

    def spin(self, **body):
        return self.client.post("/api/side/underworld", json={"lines": 25, "line_bet": 40, **body})

    def play(self, **body):
        r = self.spin(**body)
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["result"]

    def test_spin_settles_stake_and_payout(self):
        before = self.coins()
        j = self.play()
        self.assertEqual(j["bet"], 1000)
        self.assertEqual(self.coins(), before - 1000 + j["payout"])
        self.assertEqual(set(j["pools"]), {"mini", "major", "grand"})

    def test_bad_bets_charge_nothing(self):
        before = self.coins()
        for body in ({"lines": 20}, {"line_bet": 3}, {"lines": "all"}):
            self.assertEqual(self.spin(**body).status_code, 400)
        self.assertEqual(self.coins(), before)

    def test_pools_grow_by_contributions(self):
        start = self.client.get("/api/progressive/underworld").get_json()["pools"]
        self.assertEqual(start, {t: seed for t, (_, seed, _) in uw.JACKPOTS.items()})
        with mock.patch.object(uw, "_grid", lambda table: grid_of(["chips dice ring car singer"] * 4)):
            self.spin(lines=50, line_bet=200)
        after = self.client.get("/api/progressive/underworld").get_json()["pools"]
        self.assertEqual(after, {t: start[t] + c for t, c in uw.contributions(10_000).items()})

    def test_grand_jackpot_pays_the_share_and_reseeds(self):
        before = self.coins()
        with mock.patch.object(uw, "_grid", lambda table: VAULT_GRID), \
                mock.patch.object(uw, "_pick_vault", lambda: ("GRAND", "grand")):
            j = self.play(lines=50, line_bet=200)
        seed = uw.JACKPOTS["grand"][1]
        pool = seed + uw.contributions(10_000)["grand"]
        self.assertEqual(j["jackpot"], {"tier": "grand", "award": pool, "pool_before": pool})
        self.assertEqual(j["vault"]["coins"], pool)
        self.assertEqual(j["pools"]["grand"], seed)
        self.assertEqual(self.coins(), before - 10_000 + j["payout"])
        state = self.ledger.underworld_pools()["grand"]
        self.assertEqual(state["awarded"], pool)
        self.assertEqual(state["seeded"], 2 * seed)

    def test_small_stake_gets_its_share_and_the_rest_stays(self):
        with mock.patch.object(uw, "_grid", lambda table: VAULT_GRID), \
                mock.patch.object(uw, "_pick_vault", lambda: ("MAJOR", "major")):
            j = self.play(lines=10, line_bet=10)   # stake 100 of 10,000
        pool = uw.JACKPOTS["major"][1] + uw.contributions(100)["major"]
        self.assertEqual(j["jackpot"]["award"], pool // 100)
        self.assertEqual(j["pools"]["major"], max(uw.JACKPOTS["major"][1], pool - pool // 100))  # topped up to the seed

    def test_fixed_vault_prize(self):
        with mock.patch.object(uw, "_grid", lambda table: VAULT_GRID), \
                mock.patch.object(uw, "_pick_vault", lambda: ("20x", 20)):
            j = self.play()
        self.assertEqual(j["vault"]["coins"], 20 * 1000)
        self.assertIsNone(j["jackpot"])

    def test_replay_settles_once(self):
        before = self.coins()
        first = self.play(play_id="uw-replay-1")
        again = self.play(play_id="uw-replay-1")
        self.assertTrue(again.get("replayed"))
        self.assertEqual(again["payout"], first["payout"])
        self.assertEqual(self.coins(), before - 1000 + first["payout"])


if __name__ == "__main__":
    unittest.main()
