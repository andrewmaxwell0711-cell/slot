"""SQLite ledger integration tests; no live database or payment calls."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
import ledger
import db
import game

class LedgerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "test.db"
        self.conn = db.connect(self.path)
        self.addCleanup(self.conn.close)
        self.conn.executescript("""
            CREATE TABLE players(id TEXT PRIMARY KEY);
            CREATE TABLE balances(player_id TEXT, asset TEXT, amount REAL, PRIMARY KEY(player_id, asset));
            CREATE TABLE processed_sessions(session_id TEXT PRIMARY KEY, player_id TEXT, asset TEXT, amount REAL, created_at TEXT);
            CREATE TABLE ledger_entries(id INTEGER PRIMARY KEY, player_id TEXT, kind TEXT, asset TEXT, amount REAL, stripe_session_id TEXT, note TEXT, created_at TEXT);
        """)
        self.conn.execute("INSERT INTO players VALUES (?)", ("a",))
        self.conn.execute("INSERT INTO balances VALUES (?, ?, ?)", ("a", game.COIN_ASSET, 1000))
        p = patch.object(ledger, "get_conn", return_value=self.conn)
        p.start()
        self.addCleanup(p.stop)

    def balance(self):
        return ledger._coin_balance(self.conn, "a")

    def test_debit_and_credit_persist(self):
        with ledger.transaction() as c:
            ledger._debit(c, "a", game.COIN_ASSET, 200)
            ledger._credit(c, "a", game.COIN_ASSET, 50)
        other = db.connect(self.path)
        try:
            self.assertEqual(ledger._coin_balance(other, "a"), 850)
        finally:
            other.close()

    def test_insufficient_balance(self):
        with self.assertRaises(ValueError):
            with ledger.transaction() as c:
                ledger._debit(c, "a", game.COIN_ASSET, 1001)
        self.assertEqual(self.balance(), 1000)

    def test_rollback(self):
        with self.assertRaises(RuntimeError):
            with ledger.transaction() as c:
                ledger._debit(c, "a", game.COIN_ASSET, 100)
                raise RuntimeError("simulated failure")
        self.assertEqual(self.balance(), 1000)

    def test_nonpositive_amounts(self):
        for operation in (ledger._credit, ledger._debit):
            for amount in (0, -1):
                with self.assertRaises(ValueError):
                    operation(self.conn, "a", game.COIN_ASSET, amount)
        self.assertEqual(self.balance(), 1000)

    def test_duplicate_pack_credit(self):
        pack = {"coins": 500, "price_aud": 2.99}
        with patch.object(ledger, "pack_by_id", return_value=pack), patch.object(ledger, "snapshot", return_value={}):
            self.assertTrue(ledger.credit_coin_pack("test-session", "a", "test-pack", 500, 2.99)[0])
            self.assertFalse(ledger.credit_coin_pack("test-session", "a", "test-pack", 500, 2.99)[0])
        self.assertEqual(self.balance(), 1500)
        self.assertEqual(self.conn.execute("SELECT COUNT(*) FROM processed_sessions").fetchone()[0], 1)
        self.assertEqual(self.conn.execute("SELECT COUNT(*) FROM ledger_entries").fetchone()[0], 1)

if __name__ == "__main__":
    unittest.main()
