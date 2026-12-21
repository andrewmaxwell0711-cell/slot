"""V26 visual polish pack: mounted after Customs, Chrome 83 safe, presentation only."""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML = (ROOT / "index.html").read_text()
CSS = (ROOT / "assets" / "v26" / "polish.css").read_text()
JS = (ROOT / "assets" / "v26" / "polish.js").read_text()
BODY = re.sub(r"/\*.*?\*/", "", CSS, flags=re.S)


class GraphicsPolishTests(unittest.TestCase):
    def test_tags_after_customs(self):
        self.assertIn('/assets/v26/polish.css?v=26', HTML)
        self.assertIn('/assets/v26/polish.js?v=26', HTML)
        self.assertLess(HTML.index("/assets/customs/skins.css"), HTML.index("/assets/v26/polish.css"))
        self.assertLess(HTML.index("/assets/customs/customs.js"), HTML.index("/assets/v26/polish.js"))

    def test_chrome83_and_reduced_motion(self):
        self.assertNotIn(":has(", BODY)
        self.assertNotRegex(BODY, r"(?<![-\w])inset(?:-block|-inline)?(?:-start|-end)?\s*:")
        self.assertIn("prefers-reduced-motion: reduce", CSS)
        self.assertIn("data-crystal-quality", CSS)
        self.assertNotIn("fetch(", JS)
        self.assertNotIn("/api/", JS)
        self.assertNotIn("?.", JS)

    def test_skins_and_compliance_untouched(self):
        self.assertIn('html[data-cabinet-skin="classic"] .cabinet', CSS)
        self.assertIn("felt_classic", CSS)
        self.assertNotIn("cash out", HTML.lower())
        self.assertIn("18+", HTML)
        mines = (ROOT / "casino.js").read_text()
        self.assertIn('t("casino.cash_out")', mines)
        en = (ROOT / "i18n" / "en.json").read_text()
        self.assertIn('"casino.cash_out": "Collect"', en)

    def test_shop_label_not_replaced_with_english(self):
        polish = CSS
        self.assertIn("content: none", polish)
        core = (ROOT / "css" / "core.css").read_text()
        self.assertNotIn('.hud-shop-btn::after { content: "Shop"', core)
        self.assertNotIn('.hud-shop-btn::after { content: "Buy"', core)

    def test_service_worker_cache_bumped(self):
        self.assertIn('const CACHE = "crystal-graphics-v18";', (ROOT / "sw.js").read_text())


if __name__ == "__main__":
    unittest.main()
