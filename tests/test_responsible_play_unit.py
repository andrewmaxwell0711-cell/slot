"""Responsible-play regression tests using an isolated SQLite database."""
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
import db
import ledger
import playtime

class ResponsiblePlayTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.conn = db.connect(Path(tmp.name) / "playtime.db")
        self.addCleanup(self.conn.close)
        self.conn.execute("CREATE TABLE players(id TEXT PRIMARY KEY)")
        self.conn.execute("INSERT INTO players VALUES ('a')")
        self.conn.execute("INSERT INTO players VALUES ('b')")
        self.at = datetime(2026, 1, 1, tzinfo=timezone.utc)
        for p in (patch.object(ledger, "get_conn", return_value=self.conn),
                  patch.object(playtime, "_ready", None),
                  patch.object(playtime, "now_fn", lambda: self.at),
                  patch.object(playtime.prefs, "schema_migrate_allowed", return_value=True)):
            p.start()
            self.addCleanup(p.stop)
        playtime.ensure_schema(self.conn)

    def test_break_blocks_player_only(self):
        playtime.start_break("a", "24h", True)
        with self.assertRaises(playtime.OnBreak):
            playtime.check_break(self.conn, "a")
        playtime.check_break(self.conn, "b")

    def test_break_expires_at_boundary(self):
        playtime.start_break("a", "24h", True)
        self.at += timedelta(hours=24)
        playtime.check_break(self.conn, "a")

    def test_break_cannot_shorten(self):
        playtime.start_break("a", "7d", True)
        end = playtime.break_end_for("a")
        self.at += timedelta(hours=1)
        playtime.start_break("a", "24h", True)
        self.assertEqual(playtime.break_end_for("a"), end)

    def test_confirmation_required(self):
        with self.assertRaises(playtime.BadRequest):
            playtime.start_break("a", "24h", False)
        playtime.check_break(self.conn, "a")

    def test_invalid_reminder(self):
        with self.assertRaises(playtime.BadRequest):
            playtime.set_reminder_minutes("a", 15)

    def test_delete_playtime_data(self):
        playtime.start_break("a", "24h", True)
        playtime.delete_rows(self.conn, "a")
        self.assertIsNone(self.conn.execute("SELECT * FROM player_playtime WHERE player_id = ?", ("a",)).fetchone())

if __name__ == "__main__":
    unittest.main()
