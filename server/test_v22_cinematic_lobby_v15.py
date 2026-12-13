"""V15 cinematic casino lobby: structure, compliance and safety checks (static; the browser QA is in RELEASE_CHECKLIST.md)."""
import os
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = (ROOT / "assets" / "graphics" / "cinematicLobby.js").read_text()
NODE = os.environ.get("NODE", "node")


def code_only(text):
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return re.sub(r"(?m)^\s*//.*$|(?<=[;{}),])\s*//.*$", "", text)


CODE = code_only(SRC)


class CinematicLobbyTests(unittest.TestCase):
    def test_module_parses(self):
        subprocess.check_call([NODE, "--input-type=module", "--check"], stdin=open(ROOT / "assets" / "graphics" / "cinematicLobby.js"))

    def test_single_shared_three_and_gpu_recovery(self):
        lobby = (ROOT / "assets" / "graphics" / "lobby.js").read_text()
        self.assertIn("three@0.170.0/+esm", lobby)
        self.assertNotIn("three@", CODE)  # the URL comes from lobby.js only
        self.assertNotIn("three.module", CODE)
        self.assertIn("attachGPURecovery(renderer", CODE)
        self.assertEqual(CODE.count("new T.WebGLRenderer("), 1)
        self.assertIn("recovery.dispose()", CODE)
        self.assertIn("renderer.forceContextLoss()", CODE)
        self.assertIn("renderer.domElement.remove()", CODE)

    def test_skip_rules_reuse_v9_gate(self):
        self.assertIn("lobby3DSkipReason()", CODE)
        self.assertRegex(CODE, r"if \(skip\) return \{ skipped: skip")

    def test_rooms_cover_the_14_games_and_routes_are_real(self):
        casino = (ROOT / "casino.js").read_text()
        tiles = re.findall(r'\{ id: "(\w+)", name: (?:"[^"]+"|t\("[^"]+"\)), cat:', casino)
        self.assertEqual(len(set(tiles)), 14)
        block = SRC[SRC.index("const ROOMS"):SRC.index("const DEFAULT_ROOM")]
        ids = set(re.findall(r"(\w+): \{ kind:", block))
        self.assertEqual(ids, set(tiles))
        self.assertIn('onSelect: (id) => go("/" + id)', casino)
        self.assertIn("cinematicLobby.js", casino)
        self.assertIn("lobby.js", casino)  # V9 stays as the import-failure fallback
        self.assertIn("lobby3D: lobby3DHandle", casino)

    def test_transition_is_short_and_skippable(self):
        m = re.search(r"TRANSITION_MS = (\d+)", SRC); f = re.search(r"TRANSITION_MAX_MS = (\d+)", SRC)
        self.assertTrue(m and f)
        self.assertLessEqual(int(m.group(1)), 900)
        self.assertLessEqual(int(f.group(1)), 1150)
        self.assertIn("setTimeout(() => finishTransition(false), TRANSITION_MAX_MS)", CODE)  # hard stop even if frames stop
        self.assertIn('addEventListener("keydown", skipKey, true)', CODE)
        self.assertIn('addEventListener("pointerdown", skipPointer, true)', CODE)

    def test_phone_profile_capped_and_without_navigation(self):
        self.assertRegex(CODE, r'phone && \(quality === "high" \|\| quality === "ultra"\)\) quality = "medium"')
        self.assertIn("nav: !coarse", CODE)
        self.assertIn("lite = phone || quality === \"medium\"", CODE)
        self.assertIn("mirror: !lite", CODE)
        self.assertIn('stage.setAttribute("aria-hidden", "true")', CODE)

    def test_decorative_only_no_network_no_outcomes(self):
        for bad in ("fetch(", "XMLHttpRequest", "/api/", "CrystalFX", "CrystalCasino", "localStorage", "sessionStorage", "navigator.sendBeacon"):
            self.assertNotIn(bad, CODE, bad)
        self.assertEqual(CODE.count("onSelect("), 1)  # the only outward call is navigation

    def test_no_cash_or_win_wording_in_code_or_labels(self):
        banned = re.compile(r"\b(cash|jackpot|wins?|winner|winning|bonus|prize|money|payout|dollar|free spins?|big win|\$)\b", re.I)
        strings = re.findall(r"(\"[^\"\n]*\"|'[^'\n]*'|`[^`\n]*`)", CODE)
        for s in strings:
            self.assertIsNone(banned.search(s), s)
        self.assertNotIn("$", "".join(re.findall(r"fillText\([^)]*\)", CODE)))
        # the only canvas text is the game's own name
        self.assertEqual(re.findall(r"fillText\(([^,]+),", CODE), ["label"])

    def test_css_controls(self):
        css = (ROOT / "css" / "lobby.css").read_text()
        self.assertRegex(css, r"\.crystal-lobby-explore\s*\{[^}]*min-height: 44px")
        self.assertIn("html.reduce-motion .lobby-3d-slot { display: none !important; }", css)
        self.assertIn("@media (prefers-reduced-motion: reduce) { .lobby-3d-slot { display: none !important; } }", css)


if __name__ == "__main__":
    unittest.main()
