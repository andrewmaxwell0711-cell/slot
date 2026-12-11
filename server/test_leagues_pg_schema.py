"""Leagues on Postgres: hot paths must not run CREATE ... IF NOT EXISTS once the schema exists
(it locks ledger_entries and deadlocked concurrent claims in 1.0.1 QA against a real Postgres)."""
import os
import sys
import unittest
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
import leagues  # noqa: E402
import prefs  # noqa: E402


class _Row(dict):
    pass


class FakePgConn:
    postgres = True

    def __init__(self, present):
        self.present = present
        self.sql = []
        self.scripts = 0

    def execute(self, sql, params=None):
        self.sql.append(sql)
        n = len(leagues._PG_OBJECTS) if self.present else 3
        return type("C", (), {"fetchone": lambda _s: _Row(n=n)})()

    def executescript(self, script):
        self.scripts += 1


class PgSchemaGuardTests(unittest.TestCase):
    def setUp(self):
        self._orig = prefs.schema_migrate_allowed
        prefs.schema_migrate_allowed = lambda: True

    def tearDown(self):
        prefs.schema_migrate_allowed = self._orig

    def test_existing_schema_skips_ddl(self):
        c = FakePgConn(present=True)
        leagues.ensure_schema(c)
        self.assertEqual(c.scripts, 0)
        self.assertTrue(all("CREATE" not in s.upper() for s in c.sql))
        self.assertIn("to_regclass", c.sql[0])

    def test_missing_schema_still_creates(self):
        c = FakePgConn(present=False)
        leagues.ensure_schema(c)
        self.assertEqual(c.scripts, 1)

    def test_guard_lists_every_created_object(self):
        import inspect, re
        src = inspect.getsource(leagues.ensure_schema)
        made = set(re.findall(r"CREATE (?:UNIQUE )?(?:TABLE|INDEX) IF NOT EXISTS (\w+)", src))
        self.assertEqual(made, set(leagues._PG_OBJECTS))


if __name__ == "__main__":
    unittest.main()
