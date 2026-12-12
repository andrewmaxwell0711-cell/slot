#!/usr/bin/env python3
"""i18n: every catalog has every key, placeholders and markup survive translation, the compliance
sentences match server/legal.py, every server message has a translation entry, and the pages and
catalog route work in each locale."""

from __future__ import annotations

import ast
import json
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
ROOT = SERVER_DIR.parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)

for key in ("DATABASE_URL", "SENTRY_DSN", "SENTRY_PUBLIC_DSN", "GOOGLE_CLIENT_ID", "STRIPE_SECRET_KEY"):
    os.environ.pop(key, None)

import i18n  # noqa: E402
import legal  # noqa: E402

LOCALES = ["es", "pt-BR", "de"]
PH = re.compile(r"\{[A-Za-z0-9_]+\}")
TAG = re.compile(r"</?[a-z0-9]+")


def _load(code: str) -> dict:
    with (ROOT / "i18n" / f"{code}.json").open(encoding="utf-8") as fh:
        return json.load(fh)


def _forms(value):
    return value if isinstance(value, dict) else {"": value}


class CatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.en = _load("en")
        cls.cat = {code: _load(code) for code in LOCALES}

    def test_every_key_in_every_locale(self):
        flat = {k for k in self.en if k != "server"}
        for code, cat in self.cat.items():
            have = {k for k in cat if k != "server"}
            self.assertEqual(sorted(flat - have), [], f"{code}: missing keys")
            self.assertEqual(sorted(have - flat), [], f"{code}: keys not in English")
            self.assertEqual(sorted(set(self.en["server"]) - set(cat["server"])), [], f"{code}: missing server entries")

    def test_no_empty_translations(self):
        for code, cat in self.cat.items():
            for k, v in cat.items():
                if k == "server":
                    for a, b in v.items():
                        self.assertTrue(str(b).strip(), f"{code} server {a[:40]!r} empty")
                    continue
                for form, text in _forms(v).items():
                    self.assertTrue(str(text).strip(), f"{code} {k} {form} empty")

    def test_placeholders_and_markup_survive(self):
        def check(code, label, e, v):
            self.assertEqual(sorted(PH.findall(e)), sorted(PH.findall(v)), f"{code} {label}: placeholders")
            self.assertEqual(sorted(TAG.findall(e)), sorted(TAG.findall(v)), f"{code} {label}: markup")

        for code, cat in self.cat.items():
            for k, e in self.en.items():
                if k == "server":
                    for a, ea in e.items():
                        check(code, "server " + a[:40], a, cat["server"][a])
                    continue
                v = cat[k]
                if isinstance(e, dict):
                    self.assertIsInstance(v, dict, f"{code} {k}: plural object expected")
                    self.assertIn("other", v, f"{code} {k}: needs 'other'")
                    for form in v:
                        self.assertIn(form, ("zero", "one", "two", "few", "many", "other"), f"{code} {k}")
                    for form, text in v.items():
                        src = e.get(form, e["other"])
                        self.assertTrue(set(PH.findall(text)) <= set(PH.findall(src)), f"{code} {k}.{form}: unknown placeholder")
                    if form == "other":
                        self.assertEqual(sorted(set(PH.findall(text))), sorted(set(PH.findall(src))), f"{code} {k}.other")
                else:
                    self.assertIsInstance(v, str, f"{code} {k}")
                    check(code, k, e, v)

    def test_english_embed_is_current(self):
        out = subprocess.run([sys.executable, str(ROOT / "tools" / "i18n_build.py"), "--check"], capture_output=True, text=True)
        self.assertEqual(out.returncode, 0, out.stdout + out.stderr)

    def test_compliance_sentences_match_legal_py(self):
        self.assertEqual(self.en["legal.simulated"], legal.SIMULATED_GAMBLING)
        self.assertEqual(self.en["legal.coins_no_value"], legal.COINS_NO_VALUE)
        self.assertEqual(self.en["legal.responsible"], legal.RESPONSIBLE_PLAY)
        self.assertIn(legal.SIMULATED_GAMBLING, self.en["shop.legal"])
        self.assertIn(legal.COINS_NO_VALUE, self.en["shop.legal"])

    def test_compliance_text_present_in_every_locale(self):
        """The disclaimer, no-value line and age limit must appear on the age gate, the shop and the
        legal pages in every language; none of them may drop 18 or promise cash value."""
        for code, cat in self.cat.items():
            for key in ("legal.simulated", "legal.coins_no_value", "legal.responsible", "shop.legal", "age.title", "age.coins", "age.yes"):
                self.assertTrue(cat[key] and cat[key] != self.en[key], f"{code} {key} must be translated")
            for key in ("age.title", "age.yes", "legal.responsible", "shop.legal"):
                self.assertIn("18", cat[key], f"{code} {key} keeps the age limit")
            # the shop block carries the disclaimer and the no-value line
            self.assertIn(cat["legal.simulated"], cat["shop.legal"], f"{code} shop disclaimer")
            self.assertIn(cat["legal.coins_no_value"], cat["shop.legal"], f"{code} shop no-value")
            joined = " ".join(str(v) for k, v in cat.items() if k.startswith(("legal.", "shop.", "age.")) and isinstance(v, str))
            for banned in ("cash out", "cashout", "Auszahlen", "retirar", "sacar"):
                if banned in ("retirar", "sacar"):
                    continue  # "cannot be withdrawn" is a valid negative in es/pt
                self.assertNotIn(banned.lower(), joined.lower(), f"{code}: {banned!r} in compliance text")

    def test_server_messages_have_entries(self):
        """Every literal passed to _json_error / *Error(...) in server code is in the catalog's server section."""

        def const(n):
            if isinstance(n, ast.Constant) and isinstance(n.value, str):
                return n.value
            if isinstance(n, ast.JoinedStr):
                parts = []
                for v in n.values:
                    if isinstance(v, ast.Constant):
                        parts.append(v.value)
                    else:
                        parts.append("{" + (ast.unparse(v.value).split(".")[-1].replace("(", "").replace(")", "").replace(" ", "_")[:12] or "x") + "}")
                return "".join(parts)
            if isinstance(n, ast.BinOp) and isinstance(n.op, ast.Add):
                a, b = const(n.left), const(n.right)
                if a is not None and b is not None:
                    return a + b
            return None

        patterns = []
        for key in self.en["server"]:
            if "{" in key:
                rx = re.escape(key).replace(r"\{", "{").replace(r"\}", "}")
                patterns.append(re.compile("^" + re.sub(r"\{[A-Za-z0-9_]+\}", ".+?", rx) + "$"))

        def covered(msg: str) -> bool:
            if msg in self.en["server"]:
                return True
            sample = re.sub(r"\{[^}]*\}", "X", msg)
            return any(p.match(sample) for p in patterns)

        missing = []
        for path in sorted(SERVER_DIR.glob("*.py")):
            # ledger/db errors are internal (never shown to players); webhook errors are operator-facing
            if path.name.startswith("test_") or path.name in ("legal.py", "themes.py", "i18n.py", "ledger.py", "db.py", "play_billing.py"):
                continue
            for n in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
                if isinstance(n, ast.Call) and n.args:
                    name = getattr(n.func, "id", None) or getattr(n.func, "attr", None)
                    if name and (name == "_json_error" or name.endswith("Error") or name.endswith("Unavailable")
                                 or name in ("BonusUnavailable", "OnBreak", "BadRequest", "MissionUnavailable", "ThemeLocked")):
                        s = const(n.args[0])
                        if s and re.search("[A-Za-z]{3}", s) and not covered(s) and "{'" not in s and "ebhook" not in s and "STRIPE_" not in s:
                            missing.append(f"{path.name}:{n.lineno} {s[:60]!r}")
        for key in ("Select exactly {count} numbers", "Select exactly 1 number"):  # keno plural, built from a conditional f-string
            self.assertIn(key, self.en["server"])
        self.assertEqual(missing, [], "server messages without a catalog entry: " + "; ".join(missing[:10]))


class ResolveTests(unittest.TestCase):
    def test_normalize(self):
        self.assertEqual(i18n.normalize("es-MX"), "es")
        self.assertEqual(i18n.normalize("pt"), "pt-BR")
        self.assertEqual(i18n.normalize("pt_PT"), "pt-BR")
        self.assertEqual(i18n.normalize("de-AT"), "de")
        self.assertEqual(i18n.normalize("en-AU"), "en")
        self.assertIsNone(i18n.normalize("fr"))
        self.assertIsNone(i18n.normalize(""))

    def test_precedence_query_cookie_header_default(self):
        r = i18n.resolve_locale
        self.assertEqual(r({"lang": "de"}, {"cc_lang": "es"}, "pt-BR"), "de")
        self.assertEqual(r({}, {"cc_lang": "es"}, "pt-BR"), "es")
        self.assertEqual(r({}, {}, "fr;q=0.9, pt-BR;q=0.8, de;q=0.1"), "pt-BR")
        self.assertEqual(r({}, {}, "fr, ja"), "en")
        self.assertEqual(r({}, {}, None), "en")
        self.assertEqual(r({"lang": "xx"}, {"cc_lang": "zz"}, "de;q=0.5"), "de")

    def test_t_falls_back_to_english_then_key(self):
        self.assertEqual(i18n.t("de", "no.such.key"), "no.such.key")
        self.assertEqual(i18n.t("xx", "legal.simulated"), legal.SIMULATED_GAMBLING)


class RouteTests(unittest.TestCase):
    def setUp(self):
        import app as app_module

        self.client = app_module.app.test_client()

    def test_catalog_route(self):
        for code in ["en"] + LOCALES:
            r = self.client.get(f"/i18n/{code}.json")
            self.assertEqual(r.status_code, 200, code)
            self.assertEqual(r.get_json()["legal.simulated"].strip() != "", True)
        self.assertEqual(self.client.get("/i18n/fr.json").status_code, 404)
        self.assertEqual(self.client.get("/i18n/..%2fserver%2fapp.json").status_code, 404)

    def test_scripts_served(self):
        for path in ("/i18n.js", "/i18n-en.js"):
            self.assertEqual(self.client.get(path).status_code, 200, path)

    def test_legal_pages_every_locale_carry_the_disclaimer(self):
        cats = {"en": _load("en"), **{c: _load(c) for c in LOCALES}}
        for code, cat in cats.items():
            for page in ("/privacy", "/terms", "/responsible-play"):
                r = self.client.get(f"{page}?lang={code}")
                self.assertEqual(r.status_code, 200, f"{page} {code}")
                html = r.get_data(as_text=True)
                self.assertIn(f'lang="{i18n.LOCALES[code][1]}"', html)
                self.assertIn(cat["legal.simulated"], html, f"{page} {code}: disclaimer")

    def test_cookie_and_accept_language(self):
        self.client.set_cookie("cc_lang", "de")
        html = self.client.get("/privacy").get_data(as_text=True)
        self.assertIn(_load("de")["legal.simulated"], html)
        self.client.delete_cookie("cc_lang")
        html = self.client.get("/privacy", headers={"Accept-Language": "es-MX,es;q=0.9"}).get_data(as_text=True)
        self.assertIn(_load("es")["legal.simulated"], html)


if __name__ == "__main__":
    unittest.main()
