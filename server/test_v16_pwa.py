#!/usr/bin/env python3
"""V7 mobile/PWA: manifest stays compliant, icons exist, service worker is served with the right
headers and never caches the API or auth."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
ROOT = SERVER_DIR.parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)

for key in ("DATABASE_URL", "SENTRY_DSN", "SENTRY_PUBLIC_DSN", "GOOGLE_CLIENT_ID", "STRIPE_SECRET_KEY"):
    os.environ.pop(key, None)

DESCRIPTION = "Social casino for entertainment. Virtual coins only — no cash value, no cash-out. 18+."


class PwaTests(unittest.TestCase):
    def setUp(self):
        import app as app_module

        self.client = app_module.app.test_client()

    def test_manifest_compliant_and_icons_exist(self):
        r = self.client.get("/manifest.webmanifest")
        self.assertEqual(r.status_code, 200)
        self.assertIn("manifest+json", r.mimetype)
        m = json.loads(r.get_data(as_text=True))
        self.assertEqual(m["description"], DESCRIPTION)
        self.assertEqual(m["theme_color"], "#08090b")
        self.assertEqual(m["background_color"], "#08090b")
        purposes = {i["purpose"] for i in m["icons"]}
        self.assertIn("maskable", purposes)
        for icon in m["icons"]:
            self.assertTrue(icon["src"].startswith("/assets/icons/"), icon["src"])
            self.assertTrue((ROOT / icon["src"].lstrip("/")).is_file(), icon["src"])
            self.assertEqual(self.client.get(icon["src"]).status_code, 200)

    def test_service_worker_headers(self):
        r = self.client.get("/sw.js")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.mimetype, "application/javascript")
        self.assertIn("no-cache", r.headers.get("Cache-Control", ""))
        self.assertEqual(r.headers.get("Service-Worker-Allowed"), "/")

    def test_service_worker_never_caches_api_or_auth(self):
        src = (ROOT / "sw.js").read_text()
        self.assertIn('url.pathname.startsWith("/api/")', src)
        self.assertIn('request.headers.has("Authorization")', src)
        self.assertIn('request.method !== "GET"', src)
        # API paths are never in the allowlist
        self.assertNotRegex(src, re.compile(r'ROOT_FILES[^;]*"/api', re.S))

    def test_index_registers_sw_and_points_at_icons(self):
        html = (ROOT / "index.html").read_text()
        self.assertIn('navigator.serviceWorker.register("/sw.js"', html)
        self.assertIn('rel="apple-touch-icon" href="/assets/icons/icon-192.png"', html)
        self.assertIn('name="theme-color" content="#08090b"', html)


class PerformanceEngineTests(unittest.TestCase):
    def test_node_performance_engine(self):
        out = subprocess.check_output(
            [os.environ.get("NODE", "node"), str(ROOT / "tools" / "test_performance.mjs")], text=True
        )
        self.assertIn("performance engine tests ok", out)


if __name__ == "__main__":
    unittest.main()
