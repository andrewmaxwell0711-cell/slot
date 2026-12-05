"""V16 roulette CSS: hand-merged into css/tables.css; root styles.css untouched; wheel geometry rules unchanged."""
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSS = (ROOT / "css" / "tables.css").read_text()
START = CSS.rindex("/*", 0, CSS.index("V16 roulette polish"))
BLOCK = re.sub(r"/\*.*?\*/", "", CSS[START:CSS.index("@media (prefers-reduced-motion: reduce) {\n    .rl-v6 .rl-spin-btn", START)], flags=re.S)


class RouletteV16Tests(unittest.TestCase):
    def test_block_is_scoped_and_not_important(self):
        self.assertNotIn("!important", BLOCK)
        for sel in re.findall(r"^\s*(\.[^{}\n]+)\{", BLOCK, flags=re.M):
            for part in sel.split(","):
                self.assertIn(".rl-v6", part, part)

    def test_block_does_not_touch_wheel_geometry(self):
        for bad in ("rotateX", "perspective", "aspect-ratio", "wheel-stage", "wheel-scene", "bowl-ring", "wheel-face", "premium-wheel"):
            self.assertNotIn(bad, BLOCK, bad)

    def test_wheel_geometry_rules_unchanged_from_v6(self):
        self.assertIn("transform: rotateX(48deg);", CSS)  # SVG fallback stage tilt
        self.assertIn(".rl-v6 .premium-wheel-host {\n    aspect-ratio: 2.05;", CSS)

    def test_root_styles_css_not_modified_by_pack(self):
        root = (ROOT / "styles.css").read_text()
        self.assertNotIn("V16: presentation only", root)

    def test_portrait_felt_rows_at_least_30px(self):
        m = re.search(r"grid-template-rows: 34px repeat\(12, minmax\((\d+)px, 1fr\)\) (\d+)px (\d+)px (\d+)px (\d+)px !important;", CSS)
        self.assertTrue(m)
        self.assertTrue(all(int(x) >= 30 for x in m.groups()))

    def test_touch_targets_and_disabled_states_present(self):
        self.assertIn("@media (pointer: coarse)", BLOCK)
        self.assertRegex(BLOCK, r"\.rl-chip-step\s*\{\s*width:\s*44px")
        self.assertRegex(BLOCK, r"\.rl-view-toggle button\s*\{\s*min-height:\s*44px")
        self.assertIn(".rl-spin-btn:disabled", BLOCK)
        self.assertIn(":focus-visible", BLOCK)

    def test_reduced_motion_still_stops_spin_glow(self):
        self.assertIn("html.reduce-motion .rl-v6 .rl-spin-btn", CSS)
        self.assertIn("animation: none;", BLOCK)  # disabled spin button also stops the glow


if __name__ == "__main__":
    unittest.main()
