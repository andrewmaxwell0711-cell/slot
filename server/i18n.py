"""Server-side i18n. Shares the JSON catalogs in /i18n with the browser (i18n.js).

Used for the server-rendered pages (privacy, terms, responsible play). English is the source
of truth and the fallback for any missing key or locale, so a page never breaks for lack of a
translation. Catalogs are read-only files; nothing here touches the database.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Mapping

I18N_DIR = Path(__file__).resolve().parent.parent / "i18n"
DEFAULT_LOCALE = "en"
# code -> (native name, <html lang> tag)
LOCALES: dict[str, tuple[str, str]] = {
    "en": ("English", "en"),
    "es": ("Español", "es"),
    "pt-BR": ("Português (Brasil)", "pt-BR"),
    "de": ("Deutsch", "de"),
}
COOKIE = "cc_lang"


def normalize(tag: str | None) -> str | None:
    """Map a BCP-47-ish tag (en-GB, es_MX, pt, de-AT) to a supported locale, or None."""
    if not tag:
        return None
    low = str(tag).strip().replace("_", "-").lower()
    for prefix, code in (("en", "en"), ("es", "es"), ("pt", "pt-BR"), ("de", "de")):
        if low == prefix or low.startswith(prefix + "-"):
            return code
    return None


@lru_cache(maxsize=None)
def _load(locale: str) -> dict[str, Any]:
    path = I18N_DIR / f"{locale}.json"
    try:
        with path.open(encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def load(locale: str) -> dict[str, Any]:
    return _load(locale if locale in LOCALES else DEFAULT_LOCALE)


def reload() -> None:
    """Drop cached catalogs (tests)."""
    _load.cache_clear()


def t(locale: str, key: str, **params: Any) -> str:
    """Translate `key` for `locale`: locale -> English -> the key. Plural objects use `count`."""
    value = load(locale).get(key)
    if value is None:
        value = load(DEFAULT_LOCALE).get(key)
    if value is None:
        return key
    if isinstance(value, dict):
        count = params.get("count")
        form = "one" if count == 1 else "other"
        value = value.get(form, value.get("other", ""))
    out = str(value)
    for name, val in params.items():
        out = out.replace("{" + name + "}", str(val))
    return out


def server_msg(locale: str, text: str) -> str:
    """Translate an English server message by exact match in the catalog's "server" section."""
    table = load(locale).get("server")
    if isinstance(table, dict) and isinstance(table.get(text), str) and table[text].strip():
        return table[text]
    return text


def resolve_locale(args: Mapping[str, str], cookies: Mapping[str, str], accept_language: str | None) -> str:
    """?lang= beats the cc_lang cookie (set by the in-app picker) beats Accept-Language."""
    for candidate in (args.get("lang"), cookies.get(COOKIE)):
        code = normalize(candidate)
        if code:
            return code
    ranked: list[tuple[float, int, str]] = []
    for idx, part in enumerate((accept_language or "").split(",")):
        piece = part.strip()
        if not piece:
            continue
        tag, _, rest = piece.partition(";")
        q = 1.0
        m = re.search(r"q=([0-9.]+)", rest)
        if m:
            try:
                q = float(m.group(1))
            except ValueError:
                q = 0.0
        code = normalize(tag)
        if code and q > 0:
            ranked.append((-q, idx, code))
    if ranked:
        return sorted(ranked)[0][2]
    return DEFAULT_LOCALE


def legal_blocks(kind: str, locale: str, params: Mapping[str, Any]) -> str:
    """Join the catalog blocks legal.<kind>.NN_* (English key order) for a legal page."""
    keys = sorted(k for k in load(DEFAULT_LOCALE) if k.startswith(f"legal.{kind}."))
    return "\n" + "\n".join(t(locale, k, **params) for k in keys) + "\n"
