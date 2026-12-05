"""V13 animation pack integration: win-only gates, no doubling of fx.js, per-view disposal. Structure tests + a Node run of the gates."""
import os
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
V13 = ROOT / "assets" / "v13"
NODE = os.environ.get("NODE", "node")


class MotionTests(unittest.TestCase):
    def test_modules_parse(self):
        for f in ("animation.js", "particles.js", "crystalMotion.js"):
            subprocess.check_call([NODE, "--input-type=module", "--check"], stdin=open(V13 / f))

    def test_pack_files_unmodified_names(self):
        for f in ("animation.js", "particles.js", "animation.css"):
            self.assertTrue((V13 / f).is_file())

    def test_win_only_gate_in_bridge(self):
        src = (V13 / "crystalMotion.js").read_text()
        self.assertRegex(src, r"payout > bet")
        self.assertIn("!netWin(payout, bet)", src)

    def test_node_gate_behaviour(self):
        # Run the bridge's gate logic in Node with a minimal DOM stub: only payout > bet > 0 may burst.
        script = r"""
        const src = require('fs').readFileSync(process.argv[1], 'utf8');
        const m = /function netWin\(payout, bet\) \{[\s\S]*?\n\}/.exec(src);
        const netWin = new Function(m[0] + '; return netWin;')();
        const cases = [[0,1000,false],[1000,1000,false],[999,1000,false],[1001,1000,true],[5,0,false],[NaN,10,false],[10,NaN,false],[-5,10,false]];
        for (const [p,b,want] of cases) if (netWin(p,b) !== want) { console.error('bad', p, b); process.exit(1); }
        console.log('gates ok');
        """
        out = subprocess.run([NODE, "-e", script, str(V13 / "crystalMotion.js")], capture_output=True, text=True)
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn("gates ok", out.stdout)

    def test_hooks_are_after_validation_and_not_awaited(self):
        c = (ROOT / "casino.js").read_text()
        a = (ROOT / "app.js").read_text()
        # table burst only after the net>0 early return in maybeTableWinBeat
        i = c.index("never celebrate a loss or a push")
        j = c.index("CrystalMotion.tableBurst")
        self.assertLess(i, j)
        for text in (c, a):
            for m in re.finditer(r"CrystalMotion\.(gemSpin|tableBurst)\(", text):
                self.assertNotIn("await", text[max(0, m.start() - 6):m.start()])
        # blackjack flip is fire-and-forget with its own catch
        self.assertRegex(c, r"CrystalMotion\.revealFlip\(hole, cardBackSrc\(\)\)\.catch")

    def test_navigation_disposes(self):
        self.assertRegex((ROOT / "casino.js").read_text(), r"CrystalMotion\.dispose\(\)")

    def test_no_double_animation_with_fx(self):
        # The pack's reel / deal / chip / transition animations are intentionally not wired.
        for f in ("casino.js", "app.js", "assets/v13/crystalMotion.js"):
            t = (ROOT / f).read_text()
            for name in ("createAnimations().reels", ".deal(", "fx.chip(", "fx.transition("):
                self.assertNotIn(name, t.replace("CrystalFX", ""), f + " " + name)

    def test_served_by_flask(self):
        import sys
        sys.path.insert(0, str(ROOT / "server"))
        import app as app_module
        c = app_module.app.test_client()
        for p in ("/assets/v13/animation.js", "/assets/v13/particles.js", "/assets/v13/animation.css", "/assets/v13/crystalMotion.js"):
            self.assertEqual(c.get(p).status_code, 200, p)

    def test_index_loads_bridge_and_css(self):
        h = (ROOT / "index.html").read_text()
        self.assertIn("/assets/v13/crystalMotion.js", h)
        self.assertIn("/assets/v13/animation.css", h)


if __name__ == "__main__":
    unittest.main()
