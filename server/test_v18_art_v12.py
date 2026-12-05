"""V12 art pack integration: mapping covers every server gem id with distinct art, assets exist, hidden cards stay hidden."""
import json
import pathlib
import re
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
V12 = ROOT / "assets" / "v12"
sys.path.insert(0, str(ROOT / "server"))


def obj(src, name):
    body = re.search(r"var %s = \{(.*?)\};" % name, src, re.S).group(1)
    return dict((k.strip().strip('"'), v.strip().strip('"')) for k, v in re.findall(r"([\w\"]+)\s*:\s*(\"[\w]+\"|\w+)", body))


class V12ArtTests(unittest.TestCase):
    src = (V12 / "art.js").read_text()

    def test_every_server_gem_has_distinct_v12_art(self):
        from game import SYMBOLS
        gem_ids = {s["id"] for s in SYMBOLS if not any(s.get(k) for k in ("wild", "scatter", "blank")) and s["id"] != "greentea"}
        mapping = obj(self.src, "GEM")
        self.assertEqual(set(mapping), gem_ids, "GEM map must list exactly the paying gem ids (greentea/wild/scatter/shard/coin keep their own art)")
        self.assertEqual(len(set(mapping.values())), len(mapping), "two server symbols must never share the same art")
        for f in mapping.values():
            self.assertTrue((V12 / "symbols" / (f + ".webp")).is_file(), f)

    def test_chips_are_distinct_and_exist(self):
        chips = obj(self.src, "CHIP")
        casino = (ROOT / "casino.js").read_text()
        denoms = [str(n) for n in json.loads(re.search(r"const CHIPS = (\[[\d, ]+\])", casino).group(1))]
        self.assertEqual(sorted(chips, key=int), sorted(denoms, key=int))
        self.assertEqual(len(set(chips.values())), len(chips))
        for f in chips.values():
            self.assertTrue((V12 / "chips" / (f + ".webp")).is_file(), f)

    def test_manifest_complete_and_cards_cover_deck(self):
        for rel in json.loads((V12 / "manifest.json").read_text()):
            self.assertTrue((V12 / rel).is_file(), rel)
        for r in ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]:
            for s in "CDHS":
                self.assertTrue((V12 / "cards" / f"{r}{s}.webp").is_file())
        self.assertTrue((V12 / "cards" / "back.webp").is_file())

    def test_hidden_cards_only_get_the_back(self):
        c = (ROOT / "casino.js").read_text()
        start = c.index("function cardHTML")
        hidden_branch = c[start:c.index("const red =", start)]
        self.assertIn("A.cardBack()", hidden_branch)
        self.assertNotIn("A.card(", hidden_branch)

    def test_gems_js_keeps_special_symbols_and_themes(self):
        g = (ROOT / "gems.js").read_text()
        self.assertIn('theme === "crystal" && window.CrystalArt', g)

    def test_chip_value_and_coins_drawn_by_app(self):
        a = (V12 / "art.js").read_text()
        self.assertIn("COINS", a)

    def test_served_by_flask(self):
        import app as app_module
        c = app_module.app.test_client()
        for p in ("/assets/v12/art.js", "/assets/v12/art.css", "/assets/v12/loader.js", "/assets/v12/loading.css",
                  "/assets/v12/cards/AS.webp", "/assets/v12/chips/gold.webp", "/assets/v12/symbols/topaz.webp"):
            self.assertEqual(c.get(p).status_code, 200, p)

    def test_icons_untouched(self):
        # V12's icons are not maskable-safe: the installed-app icons stay ours.
        m = json.loads((ROOT / "manifest.webmanifest").read_text())
        self.assertTrue(all(i["src"].startswith("/assets/icons/") for i in m["icons"]))
        self.assertTrue(any("maskable" in i.get("purpose", "") for i in m["icons"]))


if __name__ == "__main__":
    unittest.main()
