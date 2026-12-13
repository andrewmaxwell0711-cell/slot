"""Chrome 83 (Android 11 WebView) compatibility guards.

CSS `inset` shorthand needs Chrome 87. Without top/right/bottom/left, fixed overlays such as the
age gate, Settings and other modals are not pinned to the viewport and sit below the screen.
"""
from __future__ import annotations

import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_PREFIXES = ("dist/", "node_modules/", "android/", "server/", "tools/", "docs/")
EXTS = (".css", ".html", ".js", ".mjs")

# `inset:` as a declaration (not box-shadow "inset", not env(safe-area-inset-*)).
INSET_DECL = re.compile(r"(?<![-\w])inset(?:-block|-inline)?(?:-start|-end)?\s*:")
COMMENT = re.compile(r"/\*.*?\*/", re.S)
HTML_COMMENT = re.compile(r"<!--.*?-->", re.S)


def shipped_files():
    out = subprocess.check_output(["git", "ls-files"], cwd=ROOT, text=True).split()
    return [f for f in out if f.endswith(EXTS) and not f.startswith(SKIP_PREFIXES)]


def strip_comments(text: str) -> str:
    text = COMMENT.sub(lambda m: "\n" * m.group(0).count("\n"), text)
    return HTML_COMMENT.sub(lambda m: "\n" * m.group(0).count("\n"), text)


class Chrome83Tests(unittest.TestCase):
    def test_no_bare_css_inset_shorthand(self):
        bad = []
        files = shipped_files()
        self.assertGreater(len(files), 20)
        for f in files:
            text = strip_comments((ROOT / f).read_text(encoding="utf-8"))
            for m in INSET_DECL.finditer(text):
                bad.append(f"{f}:{text.count(chr(10), 0, m.start()) + 1}")
        self.assertEqual(bad, [], "CSS inset shorthand is unsupported in Chrome 83; use top/right/bottom/left: " + ", ".join(bad))

    def test_no_js_inset_style_writes(self):
        bad = []
        pat = re.compile(r"""\.style\s*\.\s*inset\b|\[\s*['"]inset['"]\s*\]|setProperty\(\s*['"]inset['"]|inset\s*:\s*['"]?\s*\d""")
        for f in shipped_files():
            if not f.endswith((".js", ".mjs", ".html")):
                continue
            text = strip_comments((ROOT / f).read_text(encoding="utf-8"))
            for m in pat.finditer(text):
                bad.append(f"{f}:{text.count(chr(10), 0, m.start()) + 1}")
        self.assertEqual(bad, [], "JS-set inset style is unsupported in Chrome 83: " + ", ".join(bad))

    def test_overlays_pinned_with_longhands(self):
        core = (ROOT / "css" / "core.css").read_text(encoding="utf-8")
        for sel in (".modal {", ".modal-backdrop {", ".age-blocked {", ".tutorial {"):
            i = core.find(sel)
            self.assertGreaterEqual(i, 0, sel)
            block = core[i:core.index("}", i)]
            for side in ("top:", "right:", "bottom:", "left:"):
                self.assertIn(side, block.replace(" ", ""), f"{sel} missing {side}")

    def test_service_worker_cache_v17(self):
        self.assertIn('const CACHE = "crystal-graphics-v17";', (ROOT / "sw.js").read_text())


if __name__ == "__main__":
    unittest.main()
