"""Run with python -m unittest discover -s tests -p test_customs_unit.py."""
import importlib.util
import sqlite3
import sys
import unittest
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

class CustomsTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:",isolation_level=None)
        self.db.row_factory=sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("CREATE TABLE players(id TEXT PRIMARY KEY, coins INTEGER, spins INTEGER)")
        self.db.executemany("INSERT INTO players VALUES (?,?,?)",[("a",200000,100),("b",100,0)])
        @contextmanager
        def transaction():
            self.db.execute("BEGIN")
            try:
                yield self.db
                self.db.execute("COMMIT")
            except Exception:
                self.db.execute("ROLLBACK")
                raise
        def coins(c,p):
            return c.execute("SELECT coins FROM players WHERE id=?",(p,)).fetchone()[0]
        def debit(c,p,n,*args):
            if coins(c,p)<n: raise ValueError("Insufficient coins")
            c.execute("UPDATE players SET coins=coins-? WHERE id=?",(n,p))
        fake=SimpleNamespace(transaction=transaction,lock_player=lambda *a:None,lock_balance=lambda *a:None,_coin_balance=coins,_take_coins=debit,_player_stats=lambda c,p:{"spins":c.execute("SELECT spins FROM players WHERE id=?",(p,)).fetchone()[0]})
        spec=importlib.util.spec_from_file_location("customs_under_test",Path(__file__).resolve().parents[1]/"server/customs.py")
        self.mod=importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules,{"ledger":fake}):
            spec.loader.exec_module(self.mod)
        self.mod.ensure_schema(self.db)
    def tearDown(self):
        self.db.close()
    def test_duplicate_purchase(self):
        for _ in range(2): s=self.mod.change("a","buy","royal")
        self.assertEqual(s["coins"],150000)
        self.assertEqual(s["owned"].count("royal"),1)
    def test_insufficient(self):
        with self.assertRaises(ValueError): self.mod.change("b","buy","royal")
        self.assertEqual(self.mod.state(self.db,"b")["coins"],100)
    def test_ownership(self):
        with self.assertRaises(ValueError): self.mod.change("b","equip","royal")
        self.mod.change("a","buy","royal")
        self.mod.change("a","equip","royal")
        self.assertEqual(self.mod.state(self.db,"a")["equipped"],"royal")
        self.assertEqual(self.mod.state(self.db,"b")["equipped"],"classic")
    def test_achievement(self):
        with self.assertRaises(ValueError): self.mod.change("b","claim","diamond")
        with self.assertRaises(ValueError): self.mod.change("a","buy","diamond")
        self.assertIn("diamond",self.mod.change("a","claim","diamond")["owned"])
    def test_expanded_catalog(self):
        s=self.mod.change("a","buy","obsidian")
        self.assertEqual(s["coins"],75000)
        self.assertIn("obsidian",s["owned"])
        self.assertEqual(self.mod.change("a","equip","obsidian")["equipped"],"obsidian")
    def test_welcome_reward(self):
        for _ in range(2): s=self.mod.change("b","claim","sapphire")
        self.assertEqual(s["coins"],100)
        self.assertEqual(s["owned"].count("sapphire"),1)
        self.assertNotIn("sapphire",self.mod.state(self.db,"a")["owned"])
    def test_seasonal_reward(self):
        with patch.object(self.mod,"festive_available",return_value=False):
            self.assertNotIn("frost",self.mod.state(self.db,"a")["catalog"])
            with self.assertRaises(ValueError): self.mod.change("a","claim","frost")
        with patch.object(self.mod,"festive_available",return_value=True):
            for _ in range(2): s=self.mod.change("a","claim","frost")
            self.assertEqual(s["coins"],200000)
            self.assertEqual(s["owned"].count("frost"),1)
        with patch.object(self.mod,"festive_available",return_value=False):
            self.assertEqual(self.mod.change("a","equip","frost")["equipped"],"frost")
    def test_invalid(self):
        with self.assertRaises(ValueError): self.mod.change("a","buy","unknown")
if __name__=="__main__": unittest.main()
