"""V19 roulette pack: files and tags are mounted, but wheel geometry and live gradients stay as V6."""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML = (ROOT / "index.html").read_text()
CSS = (ROOT / "assets" / "v19" / "roulette.css").read_text()
JS = (ROOT / "assets" / "v19" / "roulette.mjs").read_text()
TABLES = (ROOT / "css" / "tables.css").read_text()


class RouletteV19Tests(unittest.TestCase):
    def test_tags_and_files_present(self):
        self.assertIn('href="/assets/v19/roulette.css?v=19"', HTML)
        self.assertIn('src="/assets/v19/roulette.mjs?v=19"', HTML)
        # After the last live stylesheet; V17 remaster.css was never installed.
        self.assertNotIn("v17/remaster", HTML)
        self.assertLess(HTML.index("/assets/v14/render.css"), HTML.index("/assets/v19/roulette.css"))
        self.assertLess(HTML.index('src="casino.js"'), HTML.index("/assets/v19/roulette.mjs"))
        self.assertTrue((ROOT / "assets" / "v19" / "roulette.css").is_file())
        self.assertTrue((ROOT / "assets" / "v19" / "roulette.mjs").is_file())

    def test_adapted_css_does_not_fight_v6_geometry(self):
        body = re.sub(r"/\*.*?\*/", "", CSS, flags=re.S)
        for bad in ("rotateX", "perspective", "aspect-ratio", "bowl-ring", "wheel-stage",
                    "wheel-scene", "wheel-face", "roulette-wrap", "wheel-box", "!important",
                    "#rl-spin", "felt-col", "min-height:34px"):
            self.assertNotIn(bad, body, bad)
        self.assertIn("button:focus-visible", CSS)
        self.assertIn("prefers-reduced-motion", CSS)

    def test_live_wheel_geometry_unchanged(self):
        self.assertIn("transform: rotateX(48deg);", TABLES)
        self.assertIn(".rl-v6 .premium-wheel-host {\n    aspect-ratio: 2.05;", TABLES)

    def test_js_is_presentation_only_and_skips_mismatched_ramps(self):
        self.assertNotIn("fetch(", JS)
        self.assertNotIn("/api/", JS)
        self.assertNotIn("Math.random", JS)
        self.assertIn("WeakSet", JS)
        self.assertIn("MutationObserver", JS)
        self.assertIn("stops.length !== colors.length", JS)
        self.assertNotIn("build/three.module.js", JS)

    def test_service_worker_cache_bumped(self):
        self.assertRegex((ROOT / "sw.js").read_text(), r'const CACHE = "crystal-graphics-v(1[1-9]|[2-9]\d)"')
        self.assertIn('pathname.startsWith("/assets/")', (ROOT / "sw.js").read_text())

    def test_compliance_text_intact(self):
        self.assertIn("no cash value", HTML.lower())


if __name__ == "__main__":
    unittest.main()
