#!/usr/bin/env python3
"""Native (Capacitor) app CORS + cross-site cookie behaviour. Web behaviour must stay unchanged."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)
os.environ.pop("DATABASE_URL", None)

import app as appmod  # noqa: E402
import db as dbmod  # noqa: E402
import ledger  # noqa: E402

ANDROID = "https://localhost"
IOS = "capacitor://localhost"
HTTPS = {"X-Forwarded-Proto": "https"}


def fresh_db() -> None:
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()


class NativeCorsTests(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.client = appmod.app.test_client()

    def test_preflight_allowed_origin(self):
        for origin in (ANDROID, IOS):
            res = self.client.open("/api/spin", method="OPTIONS", headers={
                "Origin": origin, "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type"})
            self.assertEqual(res.status_code, 204)
            self.assertEqual(res.headers["Access-Control-Allow-Origin"], origin)
            self.assertEqual(res.headers["Access-Control-Allow-Credentials"], "true")
            self.assertIn("Content-Type", res.headers["Access-Control-Allow-Headers"])
            self.assertIn("Origin", res.headers["Vary"])
            self.assertNotIn("Set-Cookie", res.headers)  # no guest minted on a preflight

    def test_simple_request_gets_cors_and_samesite_none(self):
        res = self.client.get("/api/balance", headers={"Origin": ANDROID, **HTTPS})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers["Access-Control-Allow-Origin"], ANDROID)
        cookies = "; ".join(res.headers.getlist("Set-Cookie"))
        self.assertIn("SameSite=None", cookies)
        self.assertIn("Secure", cookies)

    def test_unknown_origin_gets_nothing(self):
        for origin in ("https://evil.example", "http://localhost", "null"):
            res = appmod.app.test_client().get("/api/balance", headers={"Origin": origin, **HTTPS})
            self.assertNotIn("Access-Control-Allow-Origin", res.headers)
            self.assertIn("SameSite=Lax", "; ".join(res.headers.getlist("Set-Cookie")))
            pre = self.client.open("/api/spin", method="OPTIONS", headers={"Origin": origin})
            self.assertNotIn("Access-Control-Allow-Origin", pre.headers)

    def test_web_requests_unchanged(self):
        res = self.client.get("/api/balance", headers=HTTPS)
        self.assertNotIn("Access-Control-Allow-Origin", res.headers)
        self.assertIn("SameSite=Lax", "; ".join(res.headers.getlist("Set-Cookie")))

    def test_no_none_cookie_without_https(self):
        res = self.client.get("/api/balance", headers={"Origin": ANDROID})
        self.assertNotIn("SameSite=None", "; ".join(res.headers.getlist("Set-Cookie")))

    def test_stripe_webhook_never_cors(self):
        res = self.client.post("/api/stripe/webhook", headers={"Origin": ANDROID}, data="{}")
        self.assertNotIn("Access-Control-Allow-Origin", res.headers)


if __name__ == "__main__":
    unittest.main()
