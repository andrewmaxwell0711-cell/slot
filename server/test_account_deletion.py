#!/usr/bin/env python3
"""Public /delete-account page: page content, signed-in deletion, request form, CSRF, rate limits,
purchase-record retention, additive schema gate."""

from __future__ import annotations

import os
import re
import sys
import tempfile
import unittest
import uuid
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)
os.environ.pop("DATABASE_URL", None)
os.environ["GOOGLE_CLIENT_ID"] = "test-client.apps.googleusercontent.com"

import account_deletion as ad  # noqa: E402
import app as appmod  # noqa: E402
import auth  # noqa: E402
import db as dbmod  # noqa: E402
import ledger  # noqa: E402

DISCLAIMER = "Practice or success at social casino gaming does not imply future success at real money gambling."


def fresh_db() -> None:
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()
    ad.reset_limits()


def make_account(email="alice@example.com") -> tuple[str, str]:
    pid = str(uuid.uuid4())
    ledger.ensure_player(pid)
    acc = auth.upsert_account_from_google({
        "sub": "sub-" + uuid.uuid4().hex, "email": email, "email_verified": True,
        "name": "Alice Example", "given_name": "Alice", "family_name": "Example", "picture": "",
    }, pid)
    return acc["id"], acc["player_id"]


def sign_in(client, account_id: str) -> str:
    sess = auth.create_session(account_id)
    client.set_cookie(auth.SESSION_COOKIE, sess["token"], path="/")
    client.set_cookie(auth.CSRF_COOKIE, sess["csrf_token"], path="/")
    return sess["csrf_token"]


def count(sql, args=()):
    return int(ledger.get_conn().execute(sql, args).fetchone()["n"])


class PageTests(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.client = appmod.app.test_client()

    def test_page_names_app_developer_and_explains(self):
        r = self.client.get("/delete-account")
        self.assertEqual(r.status_code, 200)
        html = r.get_data(as_text=True)
        for text in ("Crystal Casino", "com.crystalcasino.app", "Developer:", "Delete my account",
                     "What is deleted", "What is kept", "7 years", "30 days", "90 days", DISCLAIMER,
                     'name="identifier"', 'name="contact_email"'):
            self.assertIn(text, html)
        self.assertIn("no-store", r.headers.get("Cache-Control", ""))
        self.assertIn(ad.FORM_CSRF_COOKIE, "; ".join(r.headers.getlist("Set-Cookie")))

    def test_page_is_chrome_83_safe(self):
        html = self.client.get("/delete-account").get_data(as_text=True)
        self.assertIsNone(re.search(r"(^|[\s;{])inset\s*:", html))
        self.assertNotIn("<script", html.lower())  # plain HTML forms, no JS needed

    def test_links_from_privacy_footer_and_settings(self):
        self.assertIn('href="/delete-account"', self.client.get("/privacy").get_data(as_text=True))
        root = SERVER_DIR.parent
        index = (root / "index.html").read_text()
        self.assertIn('id="footer-privacy"', index)
        self.assertGreaterEqual(index.count('href="/delete-account"'), 2)
        self.assertIn('id="settings-delete-link"', index)

    def test_privacy_terms_responsible_still_ok(self):
        for path in ("/privacy", "/terms", "/responsible-play"):
            r = self.client.get(path)
            self.assertEqual(r.status_code, 200)
            self.assertIn(DISCLAIMER, r.get_data(as_text=True))


class SignedInDeleteTests(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.client = appmod.app.test_client()

    def test_signed_in_sees_delete_form(self):
        acc, _ = make_account()
        sign_in(self.client, acc)
        html = self.client.get("/delete-account").get_data(as_text=True)
        self.assertIn("/delete-account/confirm", html)
        self.assertIn("Alice", html)

    def test_signed_in_delete_removes_account_and_progress(self):
        acc, pid = make_account()
        csrf = sign_in(self.client, acc)
        r = self.client.post("/delete-account/confirm", data={"csrf": csrf, "confirm": "yes"})
        self.assertEqual(r.status_code, 200)
        self.assertIn("have been deleted", r.get_data(as_text=True))
        self.assertEqual(count("SELECT COUNT(*) AS n FROM accounts WHERE id = ?", (acc,)), 0)
        self.assertEqual(count("SELECT COUNT(*) AS n FROM players WHERE id = ?", (pid,)), 0)
        self.assertEqual(count("SELECT COUNT(*) AS n FROM auth_sessions WHERE account_id = ?", (acc,)), 0)

    def test_delete_requires_csrf_and_confirmation(self):
        acc, pid = make_account()
        csrf = sign_in(self.client, acc)
        self.assertEqual(self.client.post("/delete-account/confirm", data={"confirm": "yes"}).status_code, 403)
        self.assertEqual(self.client.post("/delete-account/confirm", data={"csrf": "wrong", "confirm": "yes"}).status_code, 403)
        self.assertEqual(self.client.post("/delete-account/confirm", data={"csrf": csrf}).status_code, 400)
        self.assertEqual(count("SELECT COUNT(*) AS n FROM accounts WHERE id = ?", (acc,)), 1)

    def test_guest_cannot_confirm_delete(self):
        r = self.client.post("/delete-account/confirm", data={"confirm": "yes"})
        self.assertEqual(r.status_code, 401)

    def test_delete_with_play_purchase_keeps_detached_record(self):
        acc, pid = make_account()
        ledger.get_conn().execute(
            "INSERT INTO play_purchases (purchase_token, idempotency_key, order_id, player_id, product_id, pack_id, coins, status, created_at, updated_at) "
            "VALUES ('tok-1', 'order:GPA.1', 'GPA.1', ?, 'coins_small', 'pack_5', 50000, 'credited', 't', 't')", (pid,))
        ledger.get_conn().execute(
            "INSERT INTO processed_sessions (session_id, player_id, asset, amount, created_at) VALUES ('cs_1', ?, 'coins', 50000, 't')", (pid,))
        csrf = sign_in(self.client, acc)
        r = self.client.post("/delete-account/confirm", data={"csrf": csrf, "confirm": "yes"})
        self.assertEqual(r.status_code, 200, r.get_data(as_text=True))
        self.assertEqual(count("SELECT COUNT(*) AS n FROM players WHERE id = ?", (pid,)), 0)
        self.assertEqual(count("SELECT COUNT(*) AS n FROM play_purchases WHERE player_id = ?", (pid,)), 0)
        rows = ledger.get_conn().execute("SELECT * FROM retained_purchase_records").fetchall()
        self.assertEqual(len(rows), 2)
        for row in rows:
            self.assertTrue(row["deleted_ref"].startswith("deleted:"))
            self.assertNotIn(pid, row["deleted_ref"])
        self.assertEqual({row["source"] for row in rows}, {"google_play", "stripe"})

    def test_in_app_api_delete_also_handles_play_purchase(self):
        acc, pid = make_account()
        ledger.get_conn().execute(
            "INSERT INTO play_purchases (purchase_token, idempotency_key, order_id, player_id, product_id, pack_id, coins, status, created_at, updated_at) "
            "VALUES ('tok-2', 'order:GPA.2', 'GPA.2', ?, 'coins_small', 'pack_5', 50000, 'credited', 't', 't')", (pid,))
        csrf = sign_in(self.client, acc)
        r = self.client.post("/api/auth/delete", json={}, headers={"X-CSRF-Token": csrf})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(count("SELECT COUNT(*) AS n FROM retained_purchase_records"), 1)


class RequestFormTests(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.client = appmod.app.test_client()
        self.client.get("/delete-account")
        self.token = self.client.get_cookie(ad.FORM_CSRF_COOKIE).value

    def post(self, **kw):
        data = {"csrf": self.token, "identifier": "LuckyAce", "contact_email": "me@example.com", "note": ""}
        data.update(kw)
        return self.client.post("/delete-account/request", data=data)

    def test_request_stored(self):
        r = self.post()
        self.assertEqual(r.status_code, 200)
        self.assertIn("reference DEL-", r.get_data(as_text=True))
        row = ledger.get_conn().execute("SELECT * FROM account_deletion_requests").fetchone()
        self.assertEqual(row["identifier"], "LuckyAce")
        self.assertEqual(row["contact_email"], "me@example.com")
        self.assertEqual(row["status"], "pending")

    def test_request_matches_player_id(self):
        pid = str(uuid.uuid4())
        ledger.ensure_player(pid)
        self.post(identifier=pid)
        row = ledger.get_conn().execute("SELECT matched_player_id FROM account_deletion_requests").fetchone()
        self.assertEqual(row["matched_player_id"], pid)

    def test_duplicate_open_request_not_duplicated(self):
        self.post()
        self.post()
        self.assertEqual(count("SELECT COUNT(*) AS n FROM account_deletion_requests"), 1)

    def test_csrf_required(self):
        self.assertEqual(self.post(csrf="").status_code, 403)
        self.assertEqual(self.post(csrf="nope").status_code, 403)
        self.assertEqual(count("SELECT COUNT(*) AS n FROM account_deletion_requests"), 0)

    def test_validation(self):
        self.assertEqual(self.post(contact_email="not-an-email").status_code, 400)
        self.assertEqual(self.post(identifier="").status_code, 400)
        self.assertEqual(count("SELECT COUNT(*) AS n FROM account_deletion_requests"), 0)

    def test_honeypot_stores_nothing(self):
        r = self.post(website="http://spam.example")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(count("SELECT COUNT(*) AS n FROM account_deletion_requests"), 0)

    def test_rate_limited_per_ip(self):
        codes = [self.post(identifier=f"user{i}", contact_email=f"u{i}@example.com").status_code for i in range(6)]
        self.assertEqual(codes[:5], [200] * 5)
        self.assertEqual(codes[5], 429)
        self.assertEqual(count("SELECT COUNT(*) AS n FROM account_deletion_requests"), 5)

    def test_stored_values_are_escaped_on_redisplay(self):
        r = self.post(identifier="<script>alert(1)</script>", contact_email="bad")
        self.assertEqual(r.status_code, 400)
        self.assertNotIn("<script>alert(1)</script>", r.get_data(as_text=True))


class SchemaGateTests(unittest.TestCase):
    def test_tables_created_locally_and_gated_on_hosted_db(self):
        fresh_db()
        cols = dbmod.table_columns(ledger.get_conn(), "account_deletion_requests")
        self.assertIn("reference", cols)
        self.assertTrue(dbmod.table_columns(ledger.get_conn(), "retained_purchase_records"))
        old_db, old_flag = os.environ.get("DATABASE_URL"), os.environ.get("ALLOW_SCHEMA_MIGRATE")
        try:
            os.environ["DATABASE_URL"] = "postgresql://example.invalid/db"
            os.environ.pop("ALLOW_SCHEMA_MIGRATE", None)
            conn = ledger.get_conn()
            conn.execute("DROP TABLE account_deletion_requests")
            ad.ensure_schema(conn)
            self.assertFalse(dbmod.table_columns(conn, "account_deletion_requests"))
            os.environ["ALLOW_SCHEMA_MIGRATE"] = "1"
            ad.ensure_schema(conn)
            self.assertTrue(dbmod.table_columns(conn, "account_deletion_requests"))
        finally:
            if old_db is None:
                os.environ.pop("DATABASE_URL", None)
            else:
                os.environ["DATABASE_URL"] = old_db
            if old_flag is None:
                os.environ.pop("ALLOW_SCHEMA_MIGRATE", None)
            else:
                os.environ["ALLOW_SCHEMA_MIGRATE"] = old_flag

    def test_form_unavailable_without_table(self):
        fresh_db()
        ledger.get_conn().execute("DROP TABLE account_deletion_requests")
        client = appmod.app.test_client()
        html = client.get("/delete-account").get_data(as_text=True)
        self.assertIn("not available right now", html)


if __name__ == "__main__":
    unittest.main()
