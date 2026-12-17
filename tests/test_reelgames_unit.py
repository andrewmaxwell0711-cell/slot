"""V53-V57 reel games: exact maths, deterministic evaluation, ledger integrity, replay guard, progressive pool."""
from __future__ import annotations

import json
import os
import random
import sys
import tempfile
import unittest
import uuid
from fractions import Fraction
from itertools import product
from pathlib import Path
from unittest.mock import patch

SERVER = Path(__file__).resolve().parents[1] / "server"
sys.path.insert(0, str(SERVER))
os.environ.pop("DATABASE_URL", None)

import db as dbmod  # noqa: E402
import ledger  # noqa: E402
import reelgames as rg  # noqa: E402
import side  # noqa: E402


def fresh_db() -> None:
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()


class ExactMaths(unittest.TestCase):
    def test_every_game_returns_between_94_and_95_5_percent(self):
        for gid in rg.GAME_IDS:
            total = rg.exact_rtp(gid)["total"]
            self.assertTrue(Fraction(94, 100) <= total <= Fraction(955, 1000), (gid, float(total)))

    def test_lucky777_line_ev_matches_independent_brute_force(self):
        g = rg.GAMES["lucky777"]
        tot = sum(g["weights"][0])
        acc = Fraction(0)
        for a, b, c in product(range(len(g["symbols"])), repeat=3):
            w = g["weights"][0][a] * g["weights"][1][b] * g["weights"][2][c]
            syms = [g["symbols"][a], g["symbols"][b], g["symbols"][c]]
            acc += Fraction(w, tot ** 3) * rg.classic_line_pay(g, syms)[0]
        self.assertEqual(acc, rg.exact_rtp("lucky777")["lines"])

    def test_scatter_distribution_sums_to_one(self):
        for gid in ("pharaohfortune", "underworld"):
            self.assertEqual(sum(rg._scatter_distribution(rg.GAMES[gid])), 1)

    def test_ways_formula_matches_full_enumeration_on_reduced_reactor(self):
        g = json.loads(json.dumps(rg.GAMES["reactorx"]))
        g.update(reels=3, heights=[1, 2], height_weights=[1, 1], symbols=["a", "b", "wild"],
                 weights=[[2, 1, 0], [1, 1, 1], [1, 2, 0]], pays={"a": {2: 3, 3: 7}, "b": {2: 2, 3: 5}})
        g["pays"] = {k: {int(n): v for n, v in t.items()} for k, t in g["pays"].items()}
        brute = Fraction(0)
        for hs in product(g["heights"], repeat=3):
            p_h = Fraction(1, 2 ** 3)
            cells = [(r, i) for r in range(3) for i in range(hs[r])]
            for syms in product(g["symbols"], repeat=len(cells)):
                p = p_h
                for (r, _), s in zip(cells, syms):
                    w = dict(zip(g["symbols"], g["weights"][r]))
                    p *= Fraction(w[s], sum(w.values()))
                if not p:
                    continue
                grid = [[] for _ in range(3)]
                for (r, _), s in zip(cells, syms):
                    grid[r].append(s)
                brute += p * sum(w["units"] for w in rg.evaluate_ways(g, grid))
        self.assertEqual(brute, rg._ways_ev(g))

    def _monte_carlo(self, gid: str, spins: int, seed: int) -> float:
        bet = 1000
        with patch.object(rg, "_rng", random.Random(seed)):
            paid = sum(rg.play(gid, bet)["payout"] for _ in range(spins))
        return paid / (bet * spins)

    def test_monte_carlo_agrees_with_exact_rtp(self):
        # Seeded, so deterministic. Tolerances are several standard errors for each game's volatility.
        for gid, spins, tol in (("lucky777", 200_000, 0.03), ("reactorx", 100_000, 0.04)):
            mc = self._monte_carlo(gid, spins, 7)
            self.assertAlmostEqual(mc, float(rg.exact_rtp(gid)["total"]), delta=tol, msg=gid)

    def test_base_game_components_agree_with_monte_carlo(self):
        g = rg.GAMES["pharaohfortune"]
        line_bet = 100
        with patch.object(rg, "_rng", random.Random(11)):
            spins = [rg._line_spin(g, line_bet) for _ in range(60_000)]
        per_coin = sum(s["win"] for s in spins) / (line_bet * len(g["lines"]) * len(spins))
        self.assertAlmostEqual(per_coin, float(rg.exact_rtp("pharaohfortune")["base"]), delta=0.04)
        p_free = sum(1 for s in spins if s["scatters"] >= 3) / len(spins)
        self.assertAlmostEqual(p_free, float(rg.exact_rtp("pharaohfortune")["p_free"]), delta=0.004)


class Evaluation(unittest.TestCase):
    def test_lucky777_fixed_lines(self):
        g = rg.GAMES["lucky777"]
        self.assertEqual(rg.classic_line_pay(g, ["seven"] * 3), (g["pays3"]["seven"], "3 seven"))
        self.assertEqual(rg.classic_line_pay(g, ["bar1", "bar3", "bar2"]), (g["any_bar"], "any bar"))
        self.assertEqual(rg.classic_line_pay(g, ["cherry", "cherry", "bell"])[0], g["cherry"][2])
        self.assertEqual(rg.classic_line_pay(g, ["bell", "cherry", "cherry"])[0], 0)  # cherries pay from the left only
        grid = [["blank", "seven", "blank"], ["blank", "seven", "blank"], ["blank", "seven", "blank"]]
        wins = rg.evaluate_lines(g, grid)
        self.assertEqual([(w["line"], w["mult"]) for w in wins], [(0, g["pays3"]["seven"])])

    def test_wild_substitution_and_scatter_never_on_lines(self):
        g = rg.GAMES["pharaohfortune"]
        self.assertEqual(rg.line_pay(g, ["mask", "wild", "mask", "wild", "lotus"]), (g["pays"]["mask"][4], "mask", 4))
        self.assertEqual(rg.line_pay(g, ["scatter", "mask", "mask", "mask", "mask"])[0], 0)
        self.assertEqual(rg.line_pay(g, ["ankh", "ankh", "scarab", "ankh", "ankh"])[0], 0)

    def test_crown_natural_line_is_jackpot_and_wild_line_is_fixed_pay(self):
        g = rg.GAMES["crystalcrown"]
        row = ["crown"] * 5
        grid = [[s, "topaz", "ruby"] for s in row]
        wins = rg.evaluate_lines(g, grid)
        self.assertTrue(any(w.get("jackpot") for w in wins))
        grid[2][0] = "wild"
        wins = rg.evaluate_lines(g, grid)
        self.assertFalse(any(w.get("jackpot") for w in wins))
        self.assertIn(g["pays"]["crown"][5], [w["mult"] for w in wins])

    def test_reactor_every_reel_height_configuration(self):
        g = rg.GAMES["reactorx"]
        n = 0
        for heights in product(g["heights"], repeat=g["reels"]):
            # Gear everywhere except the last reel (bolt): 5-reel gear win with ways = product of first five heights.
            grid = [["gear"] * h for h in heights[:-1]] + [["bolt"] * heights[-1]]
            wins = {w["symbol"]: w for w in rg.evaluate_ways(g, grid)}
            ways = 1
            for h in heights[:-1]:
                ways *= h
            self.assertEqual(wins["gear"]["ways"], ways, heights)
            self.assertEqual(wins["gear"]["units"], g["pays"]["gear"][5] * ways)
            self.assertEqual(len(wins), 1)
            n += 1
        self.assertEqual(n, len(g["heights"]) ** g["reels"])

    def test_outcome_classes_never_call_a_partial_return_a_win(self):
        with patch.object(rg, "_rng", random.Random(3)):
            for _ in range(5000):
                r = rg.play("lucky777", 500)
                if 0 < r["payout"] < r["bet"]:
                    self.assertEqual(r["outcome"], "partial")
                    self.assertFalse(r["win"])
                self.assertEqual(r["win"], r["payout"] > r["bet"])

    def test_stakes_are_restricted_and_payouts_are_whole_coins(self):
        with self.assertRaises(ValueError):
            rg.play("pharaohfortune", 150)
        with patch.object(rg, "_rng", random.Random(5)):
            for gid in rg.GAME_IDS:
                for bet in side.BETS[:3]:
                    self.assertIsInstance(rg.play(gid, bet)["payout"], int)


class LedgerIntegration(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.player = str(uuid.uuid4())
        ledger.ensure_player(self.player)

    def coins(self) -> int:
        return int(ledger.snapshot(self.player)["coins"])

    def test_every_game_settles_stake_and_payout_exactly(self):
        for gid in rg.GAME_IDS:
            before = self.coins()
            pub = ledger.play_side(self.player, gid, {"bet": 1000})
            self.assertEqual(self.coins(), before - 1000 + pub["payout"], gid)
            self.assertEqual(pub["coins"], self.coins())

    def test_replayed_play_id_is_not_debited_or_paid_twice(self):
        before = self.coins()
        first = ledger.play_side(self.player, "reactorx", {"bet": 1000, "play_id": "abc-123"})
        after = self.coins()
        again = ledger.play_side(self.player, "reactorx", {"bet": 1000, "play_id": "abc-123"})
        self.assertTrue(again["replayed"])
        self.assertEqual(again["payout"], first["payout"])
        self.assertEqual(again["grid"], first["grid"])
        self.assertEqual(self.coins(), after)
        self.assertEqual(after, before - 1000 + first["payout"])
        with self.assertRaises(ValueError):
            ledger.play_side(self.player, "lucky777", {"bet": 1000, "play_id": "abc-123"})
        with self.assertRaises(ValueError):
            ledger.play_side(self.player, "lucky777", {"bet": 1000, "play_id": "bad id!"})

    def test_failed_stake_is_not_recorded_as_played(self):
        with ledger.transaction() as conn:
            conn.execute("UPDATE balances SET amount = 0 WHERE player_id = ?", (self.player,))
        with self.assertRaises(ValueError):
            ledger.play_side(self.player, "lucky777", {"bet": 1000, "play_id": "p1"})
        with ledger.transaction() as conn:
            self.assertIsNone(conn.execute("SELECT 1 FROM play_requests WHERE play_id = 'p1'").fetchone())

    def test_progressive_pool_accounting(self):
        for _ in range(20):
            ledger.play_side(self.player, "crystalcrown", {"bet": 1000})
        pool = ledger.crown_pool()
        self.assertEqual(pool["contributed"], 20 * rg.jackpot_contribution(1000))
        self.assertEqual(pool["amount"], pool["seeded"] + pool["contributed"] - pool["awarded"])

    def test_forced_jackpot_pays_share_and_reseeds(self):
        ledger.play_side(self.player, "crystalcrown", {"bet": 1000})
        real = rg.play

        def jackpot_play(gid, bet, jackpot_pool=None):
            res = real(gid, bet, jackpot_pool=jackpot_pool)
            award = int(jackpot_pool * Fraction(bet, rg.JACKPOT_BET_REF))
            res.update(jackpot_hit=True, jackpot_award=award, payout=res["payout"] + award)
            return res

        before = self.coins()
        pool_before = ledger.crown_pool()["amount"] + rg.jackpot_contribution(5000)
        with patch.object(rg, "play", jackpot_play):
            pub = ledger.play_side(self.player, "crystalcrown", {"bet": 5000})
        self.assertEqual(pub["jackpot_award"], pool_before // 2)
        self.assertEqual(self.coins(), before - 5000 + pub["payout"])
        pool = ledger.crown_pool()
        self.assertGreaterEqual(pool["amount"], rg.JACKPOT_SEED)
        self.assertEqual(pool["amount"], pool["seeded"] + pool["contributed"] - pool["awarded"])

    def test_catalogue_publishes_rules(self):
        cat = side.catalogue()
        dumped = json.dumps(cat)
        for gid in rg.GAME_IDS:
            self.assertIn(rg.GAMES[gid]["name"], dumped)


if __name__ == "__main__":
    unittest.main()
