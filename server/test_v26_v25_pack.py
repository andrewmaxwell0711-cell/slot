"""V25 graphics pack, hand-merged: V21 table polish, V22 dealer (card tables only), V23 quality hook,
V24 web install button. The pack installer was not run; the existing manifest, sw.js and V19 roulette stay."""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML = (ROOT / "index.html").read_text()
A = ROOT / "assets"


def body(p):
    return re.sub(r"/\*.*?\*/", "", (A / p).read_text(), flags=re.S)


class V25PackTests(unittest.TestCase):
    def test_tags_once_after_v20(self):
        for tag in ('/assets/v21/tables.css?v=25', '/assets/v22/dealer.css?v=25', '/assets/v23/quality.css?v=25',
                    '/assets/v24/mobile.css?v=25', '/assets/v23/engine.mjs?v=25', '/assets/v24/mobile.mjs?v=25'):
            self.assertEqual(HTML.count(tag), 1, tag)
        self.assertLess(HTML.index("/assets/v20/slots.css"), HTML.index("/assets/v21/tables.css"))
        self.assertLess(HTML.index("/assets/v19/roulette.mjs"), HTML.index("/assets/v23/engine.mjs"))

    def test_installer_side_effects_absent(self):
        self.assertIn('<link rel="manifest" href="/manifest.webmanifest" />', HTML)
        self.assertEqual(HTML.count('rel="manifest"'), 1)
        self.assertNotIn("v24/manifest.webmanifest", HTML)
        for legacy in ("v15/environment", "v17/integrate", "v17/remaster", "graphics/master", "audio/audio.css", "crystal-v25:start"):
            self.assertNotIn(legacy, HTML)
        m = json.loads((ROOT / "manifest.webmanifest").read_text())
        self.assertIn("no cash", m["description"].lower())
        self.assertTrue((ROOT / "sw.js").is_file())

    def test_v21_keeps_flat_card_art(self):
        css = body("v21/tables.css")
        self.assertIn(".pcard:not(.back):not(.art-flat)", css)
        self.assertIn(".pcard.back:not(.art-flat)", css)
        self.assertNotIn(".rl-table", css)
        self.assertNotIn("wheel", css)

    def test_v22_dealer_not_on_roulette_and_presentational(self):
        js = (A / "v22/dealer.mjs").read_text()
        routes = re.search(r"new Set\(\[(.*?)\]\)", js).group(1)
        self.assertNotIn("roulette", routes)
        self.assertNotIn("fetch(", js)
        self.assertNotIn("/api/", js)

    def test_v23_no_duplicate_selector_or_double_import(self):
        js = (A / "v23/engine.mjs").read_text()
        code = "\n".join(l for l in js.splitlines() if not l.lstrip().startswith("//"))
        self.assertNotIn("v19/roulette.mjs", code)
        self.assertNotIn("v17/integrate", code)
        self.assertNotIn("createElement('select')", code)
        self.assertIn("CrystalSettings", code)
        self.assertIn("crystal:graphics", code)
        # Chrome 83 WebView (Android 11 images) has no top-level await.
        self.assertNotRegex(code, r"(^|[;{}\s])await\s+import")

    def test_v24_install_button_hidden_in_native_app(self):
        js = (A / "v24/mobile.mjs").read_text()
        self.assertIn("CC_NATIVE", js)
        self.assertIn("Capacitor", js)
        self.assertNotIn("serviceWorker.register", js)
        self.assertIn("bottom:calc(", (A / "v24/mobile.css").read_text())


if __name__ == "__main__":
    unittest.main()
