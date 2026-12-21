"""V66: replay protection for every paid play (classic/Megaways spins and table games).

A client sends a play_id with each paid request. If the reply is lost and the client retries with the same
id, the server must not take the stake or pay again; it returns the original outcome and the current balance.
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

SERVER = Path(__file__).resolve().parents[1] / "server"
sys.path.insert(0, str(SERVER))
os.environ.pop("DATABASE_URL", None)

import db as dbmod  # noqa: E402
import ledger  # noqa: E402


def fresh_db() -> None:
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()


class SpinReplay(unittest.TestCase):
    def setUp(self):
        fresh_db()
        import app as app_module
        self.client = app_module.app.test_client()
        self.client.get("/api/balance")

    def coins(self):
        return self.client.get("/api/balance").get_json()["coins"]

    def spin(self, **extra):
        return self.client.post("/api/spin", json={"mode": "classic", "lines": 25, "bet_per_line_index": 0, **extra})

    def ledger_rows(self, pid):
        with ledger.transaction() as conn:
            return conn.execute("SELECT COUNT(*) AS n FROM play_requests WHERE play_id = ?", (pid,)).fetchone()["n"]

    def test_retry_with_same_play_id_settles_once(self):
        before = self.coins()
        first = self.spin(play_id="spin-aaa-1").get_json()
        after = self.coins()
        self.assertEqual(after, before - first["bet"] + first["win"])
        again = self.spin(play_id="spin-aaa-1")
        self.assertEqual(again.status_code, 200)
        body = again.get_json()
        self.assertTrue(body["replayed"])
        self.assertEqual(body["base"], first["base"])
        self.assertEqual(body["win"], first["win"])
        self.assertEqual(body["coins"], after)
        self.assertEqual(self.coins(), after)
        self.assertEqual(self.ledger_rows("spin-aaa-1"), 1)

    def test_megaways_replay(self):
        first = self.client.post("/api/spin", json={"mode": "megaways", "bet_index": 0, "play_id": "mw-1"}).get_json()
        after = self.coins()
        again = self.client.post("/api/spin", json={"mode": "megaways", "bet_index": 0, "play_id": "mw-1"}).get_json()
        self.assertTrue(again["replayed"])
        self.assertEqual(again["win"], first["win"])
        self.assertEqual(self.coins(), after)

    def test_distinct_ids_are_distinct_spins(self):
        before = self.coins()
        a = self.spin(play_id="s-1").get_json()
        b = self.spin(play_id="s-2").get_json()
        self.assertFalse(a.get("replayed"))
        self.assertFalse(b.get("replayed"))
        self.assertEqual(self.coins(), before - a["bet"] - b["bet"] + a["win"] + b["win"])

    def test_spins_without_id_still_work(self):
        before = self.coins()
        a = self.spin().get_json()
        self.assertEqual(self.coins(), before - a["bet"] + a["win"])

    def test_bad_or_reused_reference_is_refused_without_charge(self):
        before = self.coins()
        self.assertEqual(self.spin(play_id="bad id!").status_code, 400)
        self.assertEqual(self.coins(), before)
        # an id used by a table game cannot be reused for a spin
        r = self.client.post("/api/side/dice", json={"bet": 1000, "play_id": "shared-1"})
        self.assertEqual(r.status_code, 200)
        mid = self.coins()
        self.assertEqual(self.spin(play_id="shared-1").status_code, 400)
        self.assertEqual(self.coins(), mid)

    def test_failed_stake_does_not_reserve_the_id(self):
        with ledger.transaction() as conn:
            conn.execute("UPDATE balances SET amount = 0")
        self.assertEqual(self.spin(play_id="broke-1").status_code, 400)
        self.assertEqual(self.ledger_rows("broke-1"), 0)


class TableReplay(unittest.TestCase):
    def setUp(self):
        fresh_db()
        import app as app_module
        self.client = app_module.app.test_client()
        self.client.get("/api/balance")

    def coins(self):
        return self.client.get("/api/balance").get_json()["coins"]

    def test_one_shot_table_retry_settles_once(self):
        for game, body in (("dice", {"bet": 1000}), ("highcard", {"bet": 1000}), ("scratch", {"bet": 1000}),
                           ("roulette", {"bets": [{"type": "red", "amount": 1000}]})):
            before = self.coins()
            first = self.client.post(f"/api/side/{game}", json={**body, "play_id": f"{game}-r1"}).get_json()
            after = self.coins()
            again = self.client.post(f"/api/side/{game}", json={**body, "play_id": f"{game}-r1"}).get_json()
            self.assertTrue(again["result"].get("replayed"), game)
            self.assertEqual(again["result"].get("payout"), first["result"].get("payout"), game)
            self.assertEqual(self.coins(), after, game)
            self.assertLessEqual(abs(after - before), 1000 * 40, game)

    def test_multi_step_hand_actions_replay_individually(self):
        before = self.coins()
        deal = self.client.post("/api/side/blackjack", json={"action": "deal", "bet": 1000, "play_id": "bj-deal"}).get_json()
        mid = self.coins()
        redeal = self.client.post("/api/side/blackjack", json={"action": "deal", "bet": 1000, "play_id": "bj-deal"}).get_json()
        self.assertTrue(redeal["result"].get("replayed"))
        self.assertEqual(self.coins(), mid)
        # Exact: the stake is taken once, plus whatever the deal settled (a natural blackjack pays at once).
        self.assertEqual(mid, before - 1000 + (deal["result"].get("payout") or 0))
        state = deal["result"]
        if not state.get("done") and "no_insurance" in state.get("can", []):
            # Dealer shows an Ace: the insurance decision comes first, and it replays like any other action.
            ins = self.client.post("/api/side/blackjack", json={"action": "no_insurance", "play_id": "bj-ins"}).get_json()
            after_ins = self.coins()
            reins = self.client.post("/api/side/blackjack", json={"action": "no_insurance", "play_id": "bj-ins"}).get_json()
            self.assertTrue(reins["result"].get("replayed"))
            self.assertEqual(self.coins(), after_ins)
            state = ins["result"]
        if not state.get("done"):
            self.assertIn("stand", state.get("can", []))
            stand = self.client.post("/api/side/blackjack", json={"action": "stand", "play_id": "bj-stand"}).get_json()
            end = self.coins()
            restand = self.client.post("/api/side/blackjack", json={"action": "stand", "play_id": "bj-stand"}).get_json()
            self.assertTrue(restand["result"].get("replayed"))
            self.assertEqual(restand["result"].get("payout"), stand["result"].get("payout"))
            self.assertEqual(self.coins(), end)


if __name__ == "__main__":
    unittest.main()
