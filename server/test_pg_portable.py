"""Postgres has no two-argument MAX(); the spin path must not use SQLite-only scalars."""
import re
import unittest
from pathlib import Path

SERVER = Path(__file__).resolve().parent


class PortableSqlTests(unittest.TestCase):
    def test_no_scalar_max_min_in_updates(self):
        for path in SERVER.glob("*.py"):
            if path.name.startswith("test_"):
                continue
            src = path.read_text()
            for m in re.finditer(r"\b(MAX|MIN)\(\s*[a-z_]+\s*,", src):
                self.fail(f"{path.name}: SQLite-only scalar {m.group(0)} breaks Postgres")


if __name__ == "__main__":
    unittest.main()
