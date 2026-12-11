"""V17 pack: only the phone lobby grid was hand-merged; the pack's installer, second Three copy and live-file overwrites stay out."""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML = (ROOT / "index.html").read_text()
LOBBY_CSS = (ROOT / "css" / "lobby.css").read_text()


class V17Tests(unittest.TestCase):
    def test_pack_entry_points_not_linked(self):
        for bad in ("v17/integrate", "v17/remaster", "v15/integrate", "v15/environment", "graphics/master", "audio/audio.css"):
            self.assertNotIn(bad, HTML, bad)
        self.assertFalse((ROOT / "assets" / "v17").exists())
        self.assertFalse((ROOT / "assets" / "v15").exists())
        self.assertEqual(list(ROOT.rglob("*.pre-v17")), [])

    def test_no_second_three_copy_anywhere_in_assets(self):
        for f in list((ROOT / "assets").rglob("*.js")) + list((ROOT / "assets").rglob("*.mjs")):
            self.assertNotIn("build/three.module.js", f.read_text(errors="ignore"), str(f))

    def test_phone_lobby_two_columns_only_between_341_and_600(self):
        m = re.search(r"@media \(max-width: 600px\) and \(min-width: 341px\) \{\s*\.lobby-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); gap: 10px; \}", LOBBY_CSS)
        self.assertTrue(m)
        self.assertIn("@media (max-width: 360px)", LOBBY_CSS)  # existing 1-column rule for the smallest phones stays
        self.assertNotIn("!important", LOBBY_CSS[LOBBY_CSS.index("V17 (from the V17"):])

    def test_roulette_geometry_untouched_by_v17(self):
        css = (ROOT / "css" / "tables.css").read_text()
        self.assertNotIn("crystal-v17", css)
        self.assertIn(".rl-v6 .premium-wheel-host {\n    aspect-ratio: 2.05;", css)

    def test_service_worker_cache_bumped(self):
        self.assertRegex((ROOT / "sw.js").read_text(), r'const CACHE = "crystal-graphics-v(1\d|[2-9]\d)"')

    def test_compliance_text_intact(self):
        self.assertIn("no cash value", HTML.lower())


if __name__ == "__main__":
    unittest.main()
