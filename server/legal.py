"""Privacy policy, terms, and the required simulated-gambling disclosure.

These strings are the source of truth for /privacy, /terms, the age gate,
the shop, the footer, and the Google Play store-copy checklist. Coins have
no cash value. Do not mention the internal house pool in public legal copy.
"""

from __future__ import annotations

# Exact sentence required for Google Play / simulated-gambling disclosure.
SIMULATED_GAMBLING = (
    "Practice or success at social casino gaming does not imply future success "
    "at real money gambling."
)

AGE_LIMIT = 18

COINS_NO_VALUE = (
    "Coins are for entertainment only, have no monetary value and cannot be "
    "redeemed for cash or prizes."
)

RESPONSIBLE_PLAY = (
    "Play for fun. This is a social casino, not real-money gambling. "
    "If you need a break, step away. 18+ only."
)

PRIVACY_URL = "/privacy"
TERMS_URL = "/terms"


def disclosure_block() -> str:
    """Shop, footer and store-listing paragraph."""
    return (
        f"{COINS_NO_VALUE} Coins have no real-world value and cannot be redeemed. "
        f"{SIMULATED_GAMBLING} "
        f"Crystal Casino is a social casino for entertainment. "
        f"18+ only. You must be {AGE_LIMIT} or older to play."
    )


def _params(locale: str) -> dict:
    import i18n

    return {
        "coins_no_value": i18n.t(locale, "legal.coins_no_value"),
        "simulated": i18n.t(locale, "legal.simulated"),
        "responsible": i18n.t(locale, "legal.responsible"),
        "age": AGE_LIMIT,
    }


def _page(kind: str, locale: str) -> str:
    import i18n

    return i18n.legal_blocks(kind, locale, _params(locale))


def privacy_html(locale: str = "en") -> str:
    """Privacy policy body. English text lives in i18n/en.json (legal.privacy.*)."""
    return _page("privacy", locale)


def responsible_play_html(locale: str = "en") -> str:
    return _page("responsible", locale)


def terms_html(locale: str = "en") -> str:
    return _page("terms", locale)
