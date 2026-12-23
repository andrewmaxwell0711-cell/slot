#!/usr/bin/env python3
"""Google Play Billing: verify + credit once, duplicates, concurrency, pending/cancelled,
wrong package, Google API failure, consume after credit, voids. Google API is mocked."""

from __future__ import annotations

import os
import sys
import tempfile
import threading
import unittest
import uuid
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)
os.environ.pop("DATABASE_URL", None)
os.environ.pop("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON", None)
os.environ.pop("GOOGLE_PLAY_SERVICE_ACCOUNT_FILE", None)

import app as appmod  # noqa: E402
import db as dbmod  # noqa: E402
import game  # noqa: E402
import ledger  # noqa: E402
import play_billing as pb  # noqa: E402

PRODUCT = "coins_small"
PACK = game.pack_by_play_product(PRODUCT)


def fresh_db() -> None:
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()


def new_player() -> str:
    p = str(uuid.uuid4())
    ledger.ensure_player(p)
    return p


def coins(pid: str) -> int:
    return int(ledger.snapshot(pid)["coins"])


class FakePlay:
    """Stands in for GooglePlayClient. `purchases[token]` is the ProductPurchase JSON."""

    def __init__(self):
        self.purchases: dict[str, dict] = {}
        self.fail: Exception | None = None
        self.ack_fail: Exception | None = None
        self.get_calls = 0
        self.acks: list[str] = []
        self.voided: list[dict] = []
        self.lock = threading.Lock()

    def add(self, token, product=PRODUCT, state=0, order="GPA.1111-2222-3333-44444", **extra):
        self.purchases[token] = {"kind": "androidpublisher#productPurchase", "productId": product,
                                 "purchaseState": state, "consumptionState": 0, "acknowledgementState": 0,
                                 "orderId": order, "quantity": 1, **extra}

    def get_product_purchase(self, product_id, token):
        with self.lock:
            self.get_calls += 1
        if self.fail:
            raise self.fail
        if token not in self.purchases:
            raise pb.PlayInvalidPurchase("Google Play rejected the purchase (404)")
        return dict(self.purchases[token])

    def acknowledge(self, product_id, token):
        if self.ack_fail:
            raise self.ack_fail
        with self.lock:
            self.acks.append(token)

    def list_voided(self, start_ms, page_token=None):
        return {"voidedPurchases": self.voided}


class PlayBillingTests(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.play = FakePlay()
        pb.set_client(self.play)
        self.pid = new_player()

    def tearDown(self):
        pb.set_client(None)

    def verify(self, token, pid=None, product=PRODUCT, **kw):
        # The Android client always sets appAccountToken, so real Google responses carry the player's
        # obfuscatedExternalAccountId; purchases created without one get the verifying player's.
        if token in self.play.purchases:
            self.play.purchases[token].setdefault("obfuscatedExternalAccountId", pb.account_token(pid or self.pid))
        return pb.verify_and_credit(pid or self.pid, product, token, **kw)

    def test_happy_path_credits_once_and_acknowledges(self):
        self.play.add("tok-1")
        before = coins(self.pid)
        status, body = self.verify("tok-1", order_id="GPA.1111-2222-3333-44444", package_name="com.crystalcasino.app")
        self.assertEqual(status, 200)
        self.assertTrue(body["credited_now"])
        self.assertTrue(body["consume"])
        self.assertEqual(coins(self.pid), before + PACK["coins"])
        self.assertEqual(self.play.acks, ["tok-1"])
        rows = ledger.get_conn().execute(
            "SELECT kind, amount, note FROM ledger_entries WHERE player_id = ? AND kind = 'purchased'", (self.pid,)).fetchall()
        self.assertEqual(len(rows), 1)
        self.assertEqual(int(rows[0]["amount"]), PACK["coins"])
        self.assertTrue(rows[0]["note"].startswith("purchased:"))

    def test_duplicate_token_same_result_no_double_credit(self):
        self.play.add("tok-dup")
        s1, b1 = self.verify("tok-dup")
        after_first = coins(self.pid)
        calls = self.play.get_calls
        s2, b2 = self.verify("tok-dup")
        self.assertEqual((s1, s2), (200, 200))
        self.assertFalse(b2["credited_now"])
        self.assertEqual(b1["coins"], b2["coins"])
        self.assertEqual(coins(self.pid), after_first)
        self.assertEqual(self.play.get_calls, calls)  # answered from the ledger

    def test_concurrent_verify_same_token_credits_exactly_once(self):
        self.play.add("tok-race")
        before = coins(self.pid)
        results, errors = [], []

        def worker():
            try:
                results.append(self.verify("tok-race"))
            except Exception as exc:  # pragma: no cover
                errors.append(exc)
            finally:
                ledger._local.conn = None

        threads = [threading.Thread(target=worker) for _ in range(8)]
        [t.start() for t in threads]
        [t.join() for t in threads]
        self.assertEqual(errors, [])
        self.assertTrue(all(s == 200 for s, _ in results))
        self.assertEqual(sum(1 for _, b in results if b["credited_now"]), 1)
        self.assertEqual(coins(self.pid), before + PACK["coins"])
        n = ledger.get_conn().execute("SELECT COUNT(*) AS n FROM play_purchases WHERE purchase_token = 'tok-race'").fetchone()["n"]
        self.assertEqual(int(n), 1)

    def test_concurrent_different_tokens_all_credit(self):
        for i in range(5):
            self.play.add(f"tok-{i}", order=f"GPA.0000-{i}")
        before = coins(self.pid)
        threads = [threading.Thread(target=lambda i=i: (self.verify(f"tok-{i}"), setattr(ledger._local, "conn", None)))
                   for i in range(5)]
        [t.start() for t in threads]
        [t.join() for t in threads]
        self.assertEqual(coins(self.pid), before + 5 * PACK["coins"])

    def test_wrong_package_rejected_without_google_call(self):
        self.play.add("tok-pkg")
        before = coins(self.pid)
        status, body = self.verify("tok-pkg", package_name="com.evil.app")
        self.assertEqual(status, 400)
        self.assertEqual(self.play.get_calls, 0)
        self.assertEqual(coins(self.pid), before)

    def test_unknown_product_and_product_mismatch(self):
        self.assertEqual(self.verify("t", product="coins_free")[0], 400)
        self.play.add("tok-mm", product="coins_xlarge")
        before = coins(self.pid)
        self.assertEqual(self.verify("tok-mm", product=PRODUCT)[0], 400)
        self.assertEqual(coins(self.pid), before)

    def test_order_id_mismatch(self):
        self.play.add("tok-ord", order="GPA.real")
        self.assertEqual(self.verify("tok-ord", order_id="GPA.fake")[0], 400)

    def test_cancelled_purchase_no_credit(self):
        self.play.add("tok-cancel", state=1)
        before = coins(self.pid)
        status, body = self.verify("tok-cancel")
        self.assertEqual(status, 400)
        self.assertEqual(body["status"], "cancelled")
        self.assertEqual(coins(self.pid), before)
        self.assertEqual(self.play.acks, [])

    def test_pending_then_completed(self):
        self.play.add("tok-pend", state=2)
        before = coins(self.pid)
        status, body = self.verify("tok-pend")
        self.assertEqual(status, 202)
        self.assertEqual(body["status"], "pending")
        self.assertFalse(body["consume"])
        self.assertEqual(coins(self.pid), before)
        self.assertEqual(self.play.acks, [])
        self.play.purchases["tok-pend"]["purchaseState"] = 0
        status, body = self.verify("tok-pend")
        self.assertEqual(status, 200)
        self.assertTrue(body["credited_now"])
        self.assertEqual(coins(self.pid), before + PACK["coins"])

    def test_google_api_failure_no_credit_then_retry(self):
        self.play.add("tok-down")
        self.play.fail = pb.PlayApiError("timeout")
        before = coins(self.pid)
        status, _ = self.verify("tok-down")
        self.assertEqual(status, 502)
        self.assertEqual(coins(self.pid), before)
        n = ledger.get_conn().execute("SELECT COUNT(*) AS n FROM play_purchases").fetchone()["n"]
        self.assertEqual(int(n), 0)
        self.play.fail = None
        self.assertEqual(self.verify("tok-down")[0], 200)
        self.assertEqual(coins(self.pid), before + PACK["coins"])

    def test_invalid_token_from_google(self):
        before = coins(self.pid)
        self.assertEqual(self.verify("never-issued")[0], 400)
        self.assertEqual(coins(self.pid), before)

    def test_not_configured_returns_503(self):
        pb.set_client(None)
        self.assertEqual(self.verify("tok-x")[0], 503)

    def test_ack_failure_keeps_credit(self):
        self.play.add("tok-ackfail")
        self.play.ack_fail = pb.PlayApiError("500")
        before = coins(self.pid)
        status, body = self.verify("tok-ackfail")
        self.assertEqual(status, 200)
        self.assertEqual(coins(self.pid), before + PACK["coins"])
        self.assertTrue(body["consume"])  # client consume will acknowledge

    def test_consume_after_credit(self):
        self.play.add("tok-consume")
        self.verify("tok-consume")
        after = coins(self.pid)
        self.assertTrue(pb.mark_consumed(self.pid, "tok-consume"))
        self.play.purchases["tok-consume"]["consumptionState"] = 1
        status, body = self.verify("tok-consume")
        self.assertEqual(status, 200)
        self.assertFalse(body["credited_now"])
        self.assertFalse(body["consume"])
        self.assertEqual(coins(self.pid), after)
        self.assertFalse(pb.mark_consumed(str(uuid.uuid4()), "tok-consume"))  # other player cannot touch it

    def test_consumed_before_verify_is_refused_without_credit(self):
        # V28 hardening (tests/test_play_verification_unit.py): a purchase Google already reports as
        # consumed is never credited on first verification. The app consumes only after the server
        # confirms the credit, so this only happens for tokens the server never credited.
        self.play.add("tok-early", consumptionState=1, acknowledgementState=1)
        before = coins(self.pid)
        status, body = self.verify("tok-early")
        self.assertEqual(status, 400)
        self.assertEqual(self.play.acks, [])
        self.assertEqual(coins(self.pid), before)

    def test_token_bound_to_first_player(self):
        self.play.add("tok-steal")
        self.verify("tok-steal")
        other = new_player()
        before = coins(other)
        self.assertEqual(self.verify("tok-steal", pid=other)[0], 409)
        self.assertEqual(coins(other), before)

    def test_obfuscated_account_mismatch(self):
        other = new_player()
        self.play.add("tok-bound", obfuscatedExternalAccountId=pb.account_token(other))
        before = coins(self.pid)
        self.assertEqual(self.verify("tok-bound")[0], 409)
        self.assertEqual(coins(self.pid), before)
        self.assertEqual(self.verify("tok-bound", pid=other)[0], 200)

    def test_voided_purchase_clawback_idempotent(self):
        self.play.add("tok-void")
        before = coins(self.pid)
        self.verify("tok-void")
        self.play.voided = [{"purchaseToken": "tok-void", "orderId": "GPA.1111-2222-3333-44444"},
                            {"purchaseToken": "unknown-token"}]
        self.assertEqual(pb.sync_voided(), {"seen": 2, "voided": 1})
        self.assertEqual(coins(self.pid), before)
        self.assertEqual(pb.sync_voided(), {"seen": 2, "voided": 0})
        self.assertEqual(coins(self.pid), before)
        status, body = self.verify("tok-void")
        self.assertEqual(status, 410)
        self.assertEqual(body["status"], "voided")

    def test_void_clawback_never_negative(self):
        self.play.add("tok-spent")
        self.verify("tok-spent")
        with ledger.transaction() as c:
            c.execute("UPDATE balances SET amount = 1000 WHERE player_id = ? AND asset = ?", (self.pid, game.COIN_ASSET))
        row = pb.void_purchase("tok-spent")
        self.assertEqual(row["clawback_coins"], 1000)
        self.assertEqual(coins(self.pid), 0)


class PlayEndpointTests(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.play = FakePlay()
        pb.set_client(self.play)
        self.client = appmod.app.test_client()

    def tearDown(self):
        pb.set_client(None)

    def test_products_verify_consumed_flow(self):
        res = self.client.get("/api/play/products")
        data = res.get_json()
        self.assertTrue(data["enabled"])
        ids = [p["product_id"] for p in data["products"]]
        self.assertEqual(ids, ["coins_small", "coins_medium", "coins_large", "coins_xlarge"])
        bal = self.client.get("/api/balance").get_json()["coins"]
        self.play.add("tok-http", obfuscatedExternalAccountId=pb.account_token(self.client.get_cookie("fr_player").value))
        body = {"productId": "coins_small", "purchaseToken": "tok-http", "orderId": "GPA.1111-2222-3333-44444",
                "packageName": "com.crystalcasino.app"}
        r1 = self.client.post("/api/play/verify", json=body)
        self.assertEqual(r1.status_code, 200)
        j1 = r1.get_json()
        self.assertEqual(j1["coins"], bal + PACK["coins"])
        self.assertTrue(j1["purchase"]["consume"])
        r2 = self.client.post("/api/play/verify", json=body)
        self.assertEqual(r2.get_json()["coins"], bal + PACK["coins"])
        self.assertFalse(r2.get_json()["purchase"]["credited_now"])
        self.assertEqual(self.client.post("/api/play/consumed", json={"purchaseToken": "tok-http"}).status_code, 200)

    def test_config_lists_play_products(self):
        cfg = self.client.get("/api/auth/me").get_json()["config"]
        self.assertTrue(cfg["play_billing_enabled"])
        self.assertEqual({p["play_product_id"] for p in cfg["packs"]},
                         {"coins_small", "coins_medium", "coins_large", "coins_xlarge"})


if __name__ == "__main__":
    unittest.main()
