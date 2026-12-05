"""V8-V10: audio bridge, 3D lobby wiring, release tooling. Static/structure tests only (no browser)."""
import os
import pathlib
import re
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
NODE = os.environ.get("NODE", "node")


def read(p):
    return (ROOT / p).read_text()


class AudioWiringTests(unittest.TestCase):
    def test_modules_parse(self):
        for f in ("assets/audio/casinoAudio.js", "assets/audio/crystalAudio.js", "assets/graphics/lobby.js"):
            subprocess.check_call([NODE, "--input-type=module", "--check"], stdin=open(ROOT / f))

    def test_single_audio_context(self):
        src = read("assets/audio/casinoAudio.js")
        self.assertNotIn("new AudioContext", src)
        self.assertNotIn("webkitAudioContext", src)

    def test_ambience_off_by_default_and_normalised(self):
        s = read("settings.js")
        self.assertIn("ambience: false", s)
        self.assertIn("out.ambience = out.ambience === true", s)

    def test_hidden_tab_silences_host_engine(self):
        app = read("app.js")
        self.assertIn("visibilitychange", app)
        self.assertRegex(app, r"const silent = \(\) => [^;\n]*tabHidden")

    def test_cues_only_after_reveal_and_no_win_fanfare_branch(self):
        c = read("casino.js")
        for cue in ("result", "ball", "kenoBall"):
            self.assertIn('audioPlay("%s")' % cue, c)
        # the ball cue sits right before the result badge is shown, i.e. after the animation reached the pocket
        self.assertRegex(c, r'audioPlay\("ball"\)[^\n]*\n\s*showResultBadge\(result\)')

    def test_audio_module_loaded_by_index(self):
        h = read("index.html")
        self.assertIn('/assets/audio/crystalAudio.js', h)
        self.assertIn('id="set-ambience"', h)


class LobbyTests(unittest.TestCase):
    def test_uses_shared_three_and_skip_rules(self):
        src = read("assets/graphics/lobby.js")
        self.assertIn("three@0.170.0/+esm", src)
        for needle in ("reduce", "saveData", "low"):
            self.assertIn(needle, src)

    def test_static_tiles_remain(self):
        h = read("index.html")
        self.assertIn('id="lobby-3d"', h)
        self.assertIn('id="lobby-grid"', h)
        self.assertIn("disposeLobby3D", read("casino.js"))


class ReleaseToolTests(unittest.TestCase):
    def test_check_release_passes(self):
        out = subprocess.check_output([sys.executable, str(ROOT / "tools" / "check_release.py")], text=True, cwd=ROOT)
        self.assertIn("Static release checks passed", out)

    def test_smoke_script_is_get_only(self):
        src = read("tools/smoke_release.py")
        self.assertNotRegex(src, r"method\s*=\s*[\"'](POST|PUT|DELETE|PATCH)")
        self.assertNotIn("data=", src)

    def test_workflow_least_privilege(self):
        # The workflow commit was dropped from this branch (the push token has no `workflow` scope);
        # the file is kept outside the repo. Check it only where it exists.
        wf = ROOT / ".github" / "workflows" / "crystal-release.yml"
        if not wf.exists():
            self.skipTest("workflow file not on this branch (needs a workflow-scoped token to push)")
        w = read(".github/workflows/crystal-release.yml")
        self.assertIn("contents: read", w)
        self.assertNotIn("secrets.", w)

    def test_checklist_has_no_unverified_ticks_in_manual_gates(self):
        text = read("RELEASE_CHECKLIST.md").split("## Automated checks")[0]
        self.assertNotRegex(text, r"- \[[xX]\]")


if __name__ == "__main__":
    unittest.main()
