"""Offline purchase verification guard tests; no real billing or database."""
import importlib.util
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

class PurchaseGuards(unittest.TestCase):
    def setUp(self):
        game = SimpleNamespace(pack_by_play_product=lambda p: {"id":"test","coins":100} if p == "test.pack" else None)
        ledger = SimpleNamespace(get_conn=Mock(return_value=object()))
        spec = importlib.util.spec_from_file_location("billing_under_test", Path(__file__).resolve().parents[1]/"server/play_billing.py")
        self.mod = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, {"game":game,"ledger":ledger,"prefs":SimpleNamespace(schema_migrate_allowed=lambda:False)}):
            spec.loader.exec_module(self.mod)
        self.mod.PACKAGE_NAME = "com.crystalcasino.app"
        self.mod._row = Mock(return_value=None)
        self.mod._credit_once = Mock(side_effect=AssertionError("Unexpected credit"))
        self.client = Mock()
        self.mod.get_client = Mock(return_value=self.client)
        self.valid = {"productId":"test.pack","purchaseState":0,"orderId":"order","obfuscatedExternalAccountId":self.mod.account_token("player"),"consumptionState":0,"quantity":1}

    def verify(self, **kw):
        args = dict(player_id="player",product_id="test.pack",purchase_token="token",order_id="order",package_name="com.crystalcasino.app")
        args.update(kw)
        return self.mod.verify_and_credit(**args)

    def test_invalid_inputs(self):
        for args in ({"package_name":"wrong"},{"product_id":"wrong"},{"purchase_token":""},{"purchase_token":"x"*4097}):
            with self.subTest(args=list(args)):
                self.assertEqual(self.verify(**args)[0],400)
        self.client.get_product_purchase.assert_not_called()
        self.mod._credit_once.assert_not_called()

    def test_google_rejections(self):
        for fields,status in (({"purchaseState":2},202),({"purchaseState":1},400),({"productId":"wrong"},400),({"orderId":"wrong"},400),({"obfuscatedExternalAccountId":"wrong"},409),({"consumptionState":1},400),({"quantity":2},400)):
            with self.subTest(fields=fields):
                self.client.get_product_purchase.return_value = dict(self.valid,**fields)
                self.assertEqual(self.verify()[0],status)
        self.mod._credit_once.assert_not_called()

    def test_unavailable_verification(self):
        self.mod.get_client.return_value = None
        self.assertEqual(self.verify()[0],503)
        self.mod.get_client.return_value = self.client
        self.client.get_product_purchase.side_effect = self.mod.PlayApiError("offline")
        self.assertEqual(self.verify()[0],502)
        self.mod._credit_once.assert_not_called()

    def test_existing_token_wrong_owner_or_product(self):
        self.mod._row.return_value = {"player_id":"other","product_id":"test.pack"}
        self.assertEqual(self.verify()[0],409)
        self.mod._row.return_value = {"player_id":"player","product_id":"other"}
        self.assertEqual(self.verify()[0],400)
        self.client.get_product_purchase.assert_not_called()
        self.mod._credit_once.assert_not_called()

if __name__ == "__main__":
    unittest.main()
