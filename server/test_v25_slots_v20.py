"""V20 slot presentation: gold reel-window bezel is mounted; theme cabinets, win filters and skins stay."""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML = (ROOT / "index.html").read_text()
CSS = (ROOT / "assets" / "v20" / "slots.css").read_text()
SLOTS = (ROOT / "css" / "slots.css").read_text()
BODY = re.sub(r"/\*.*?\*/", "", CSS, flags=re.S)


class SlotsV20Tests(unittest.TestCase):
    def test_tag_and_file_present(self):
        self.assertIn('href="/assets/v20/slots.css?v=20"', HTML)
        self.assertLess(HTML.index("/assets/v19/roulette.css"), HTML.index("/assets/v20/slots.css"))
        self.assertTrue((ROOT / "assets" / "v20" / "slots.css").is_file())
        self.assertNotIn("v17/remaster", HTML)

    def test_targets_frames_not_cabinets(self):
        self.assertIn(".reels-frame", BODY)
        self.assertIn(".mw-frame", BODY)
        self.assertNotIn(".cabinet", BODY)
        self.assertNotIn("data-slot-theme", BODY)

    def test_dim_skips_wins_and_shatter_without_important(self):
        self.assertNotIn("!important", BODY)
        self.assertIn(".symbols-dim .symbol:not(.win):not(.scatter-hit):not(.shatter) img", BODY)
        self.assertIn(".symbols-dim .symbol.shatter:not(.win):not(.scatter-hit) img", BODY)
        self.assertNotIn(".mw-mult", BODY)
        # idle drop-shadow on every symbol would clobber unlockable skin hue-rotates
        self.assertNotIn("drop-shadow", BODY.split(".symbol.shatter")[0])

    def test_live_win_and_theme_rules_untouched(self):
        self.assertIn(".symbol.win img { filter: brightness(1.25)", SLOTS)
        self.assertIn(".symbol.shatter img { filter: brightness(2.4)", SLOTS)
        self.assertIn('body[data-slot-theme="dragon"] .cabinet', SLOTS)
        self.assertIn('body[data-slot-theme="neon"] .cabinet', SLOTS)
        self.assertIn('body[data-theme="ruby"] .symbol img', SLOTS)

    def test_service_worker_cache_bumped(self):
        self.assertRegex((ROOT / "sw.js").read_text(), r'const CACHE = "crystal-graphics-v(1[2-9]|[2-9]\d)"')

    def test_compliance_text_intact(self):
        self.assertIn("no cash value", HTML.lower())


if __name__ == "__main__":
    unittest.main()
