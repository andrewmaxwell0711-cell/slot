#!/usr/bin/env python3
"""Android free-coin reminders: planner unit tests, web build untouched, manifest and privacy checks."""

from __future__ import annotations

import os
import re
import subprocess
import sys
import unittest
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
ROOT = SERVER_DIR.parent
sys.path.insert(0, str(SERVER_DIR))


class AndroidReminderTests(unittest.TestCase):
    def test_node_planner(self):
        out = subprocess.check_output([os.environ.get("NODE", "node"), str(ROOT / "tools" / "test_reminders.js")], text=True)
        self.assertIn("ok reminders", out)

    def test_website_does_not_load_reminders(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("reminders.js", html)
        self.assertNotIn("set-reminders", html)
        import app as app_module
        self.assertNotIn("reminders.js", app_module.ALLOWED_STATIC)

    def test_build_adds_reminders_only_to_bundle(self):
        build = (ROOT / "tools" / "build_web.mjs").read_text(encoding="utf-8")
        self.assertIn('native", "reminders.js"', build)

    def test_manifest_has_no_exact_alarm_permission(self):
        manifest = (ROOT / "android" / "app" / "src" / "main" / "AndroidManifest.xml").read_text(encoding="utf-8")
        self.assertRegex(manifest, r'SCHEDULE_EXACT_ALARM"\s+tools:node="remove"')
        self.assertNotIn("USE_EXACT_ALARM", manifest)

    def test_controller_is_inexact_and_off_by_default(self):
        src = (ROOT / "native" / "reminders.js").read_text(encoding="utf-8")
        self.assertIn("isExactNotification: false", src)
        self.assertIn("allowWhileIdle: true", src)
        self.assertRegex(src, r"saved = \{ enabled: false, pending: null, lastNotifyDay: null \};")

    def test_privacy_policy_mentions_local_reminders(self):
        import legal
        text = re.sub(r"<[^>]+>", " ", legal.privacy_html())
        self.assertIn("Free coin reminders", text)
        self.assertIn("do not collect a push token", text)


if __name__ == "__main__":
    unittest.main()
