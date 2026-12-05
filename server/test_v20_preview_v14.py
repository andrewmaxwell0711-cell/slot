"""V14 decorative 3D gem showcase: shared Three URL, no diamond-default, net-win-only hooks."""
import os
import pathlib
import re
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
V14 = ROOT / "assets" / "v14"
NODE = os.environ.get("NODE", "node")


class PreviewTests(unittest.TestCase):
    def test_modules_parse(self):
        for f in ("renderer.mjs", "crystalPreview.js"):
            subprocess.check_call([NODE, "--input-type=module", "--check"], stdin=open(V14 / f))

    def test_shared_three_url(self):
        src = (V14 / "renderer.mjs").read_text()
        self.assertIn("three@0.170.0/+esm", src)
        self.assertNotIn("build/three.module.js", src)

    def test_unknown_symbols_are_neutral_not_diamond(self):
        src = (V14 / "renderer.mjs").read_text()
        self.assertIn("NEUTRAL", src)
        self.assertNotRegex(src, r"palette\[[^\]]+\]\s*\?\?\s*palette\.diamond")
        self.assertNotRegex(src, r"PALETTE\[[^\]]+\]\s*\?\?\s*PALETTE\.diamond")
        # colourOf falls back to NEUTRAL
        self.assertRegex(src, r"PALETTE\[name\]\s*:\s*NEUTRAL")

    def test_explicit_gem_map_covers_paying_ids_only(self):
        sys.path.insert(0, str(ROOT / "server"))
        from game import SYMBOLS
        paying = {s["id"] for s in SYMBOLS if not any(s.get(k) for k in ("wild", "scatter", "blank")) and s["id"] != "greentea"}
        src = (V14 / "crystalPreview.js").read_text()
        body = re.search(r"export const GEM_COLOUR = \{([^}]+)\}", src).group(1)
        mapping = dict(re.findall(r"(\w+)\s*:\s*\"(\w+)\"", body))
        self.assertEqual(set(mapping), paying)
        allowed = {"ruby", "emerald", "diamond", "sapphire", "amethyst", "gold"}
        self.assertTrue(set(mapping.values()) <= allowed)
        # diamond is only used for the explicit quartz mapping, never as a default
        self.assertEqual(mapping["quartz"], "diamond")
        self.assertEqual(mapping["citrine"], "gold")
        self.assertEqual(mapping["topaz"], "gold")

    def test_hooks_after_result_and_not_awaited(self):
        a = (ROOT / "app.js").read_text()
        self.assertIn("CrystalPreview.idle()", a)
        self.assertIn("CrystalPreview.showWin(", a)
        # idle happens at the start of playRound, before the request body is sent
        i = a.index("if (window.CrystalPreview) CrystalPreview.idle()")
        j = a.index("let res;", i)
        self.assertLess(i, j)
        for m in re.finditer(r"CrystalPreview\.showWin\(", a):
            self.assertNotIn("await", a[max(0, m.start() - 6):m.start()])

    def test_navigation_disposes(self):
        c = (ROOT / "casino.js").read_text()
        self.assertIn("CrystalPreview.dispose()", c)
        self.assertIn("CrystalPreview.sync()", c)

    def test_host_is_decorative(self):
        h = (ROOT / "index.html").read_text()
        self.assertRegex(h, r'id="slot-gem-showcase"[^>]*aria-hidden="true"')
        self.assertIn("/assets/v14/crystalPreview.js", h)
        self.assertIn("/assets/v14/render.css", h)
        self.assertIn('id="set-showcase"', h)

    def test_served_by_flask(self):
        sys.path.insert(0, str(ROOT / "server"))
        import app as app_module
        c = app_module.app.test_client()
        for p in ("/assets/v14/renderer.mjs", "/assets/v14/crystalPreview.js", "/assets/v14/render.css"):
            r = c.get(p)
            self.assertEqual(r.status_code, 200, p)
            if p.endswith((".js", ".mjs")):
                self.assertIn("javascript", (r.mimetype or "").lower())

    def test_skip_and_quality_helpers_exist(self):
        src = (V14 / "crystalPreview.js").read_text()
        for needle in ("reduced-motion", "save-data", "low-preset", "other-webgl", "themed-slots"):
            self.assertIn(needle, src)
        self.assertIn("phone", src)
        self.assertIn("medium", src)


if __name__ == "__main__":
    unittest.main()
