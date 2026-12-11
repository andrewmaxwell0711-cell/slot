import unittest
from server.edition.policy import load_policy, require_wallet
class PolicyTests(unittest.TestCase):
    def test_missing(self):
        with self.assertRaises(RuntimeError): load_policy({})
    def test_real_money_disabled(self):
        for e in ('social','web-demo'):
            p=load_policy({'CRYSTAL_EDITION':e})
            self.assertFalse(p.real_money_enabled or p.withdrawals_enabled or p.purchases_enabled)
    def test_separation(self):
        p=load_policy({'CRYSTAL_EDITION':'social'})
        require_wallet(p,'social-v1')
        with self.assertRaises(PermissionError): require_wallet(p,'demo-v1')
    def test_invalid(self):
        with self.assertRaises(RuntimeError): load_policy({'CRYSTAL_EDITION':'real'})


class NotWiredTests(unittest.TestCase):
    """V26 is standalone: the live app must not import it (boot would fail without CRYSTAL_EDITION)."""
    def test_app_does_not_import_edition(self):
        import pathlib
        app = (pathlib.Path(__file__).resolve().parent / "app.py").read_text()
        self.assertNotIn("edition", app)

    def test_no_real_money_mode(self):
        from server.edition.policy import load_policy
        for bad in ("real", "real-money", "cash", "", "SOCIAL"):
            with self.assertRaises(RuntimeError):
                load_policy({"CRYSTAL_EDITION": bad})


if __name__ == "__main__":
    unittest.main()
