"""Deterministic offline tests of existing virtual-coin game rules."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("game_under_test", Path(__file__).resolve().parents[1]/"server/game.py")
game = importlib.util.module_from_spec(spec)
spec.loader.exec_module(game)

class GameEconomyTests(unittest.TestCase):
    def test_coin_round_trip(self):
        for coins in (0, 1, 20, 400, 1000, 999999, 10000000):
            with self.subTest(coins=coins):
                self.assertEqual(game.to_coins(game.from_coins(coins)), coins)

    def test_classic_payout(self):
        grid = [["shard","quartz","shard"] for _ in range(5)]
        wins = game.evaluate_lines(grid, 0.2, 1)
        self.assertEqual(len(wins), 1)
        self.assertEqual(wins[0]["count"], 5)
        self.assertEqual(game.to_coins(wins[0]["win_aud"]), 18400)

    def test_wild_multiplier(self):
        grid = [["shard",s,"shard"] for s in ("quartz","wild","quartz","shard","quartz")]
        wins = game.evaluate_lines(grid, 0.2, 1)
        self.assertEqual(len(wins), 1)
        self.assertTrue(wins[0]["wild"])
        self.assertEqual(wins[0]["count"], 3)
        self.assertEqual(game.to_coins(wins[0]["win_aud"]), 7200)

    def test_nonpaying_symbols_break_run(self):
        for blocker in ("shard","scatter","coin"):
            with self.subTest(blocker=blocker):
                self.assertEqual(game.evaluate_payline(["quartz",blocker,"quartz","quartz","quartz"]), (0,None,False))

    def test_inactive_lines_do_not_pay(self):
        grid = [["quartz","shard","shard"] for _ in range(5)]
        self.assertEqual(game.evaluate_lines(grid, 0.2, 1), [])
        self.assertEqual(len(game.evaluate_lines(grid, 0.2, 2)), 1)

    def test_megaways_count_and_multiplier(self):
        sid = next(iter(game.MW_PAYS))
        cols = [[sid,sid],[sid,"wild"],[sid,sid,sid],["shard"],["shard"],["shard"]]
        wins = game.mw_evaluate(cols, 0.4, 2)
        win = next(w for w in wins if w["symbol"] == sid)
        self.assertEqual(win["ways"], 12)
        self.assertEqual(win["count"], 3)
        self.assertAlmostEqual(win["win_aud"], 0.4 * game.MW_PAYS[sid][3] * game.MW_PAY_SCALE * 12 * 2, places=7)

if __name__ == "__main__":
    unittest.main()
