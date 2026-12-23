#!/usr/bin/env python3
"""Crystal Casino — social casino, test-mode-only Flask backend.

Virtual coins, a Stripe test-mode coin shop, free starting/daily/hourly
coins, and a server-side slot RNG. Coins have no cash value and cannot be
withdrawn, redeemed or exchanged for money or prizes. Live Stripe keys
(sk_live_) are refused.
"""

from __future__ import annotations

import gzip
import os
import secrets
import sys
import uuid
from decimal import Decimal, InvalidOperation
from pathlib import Path

from dotenv import load_dotenv
from flask import (
    Flask,
    g,
    jsonify,
    make_response,
    render_template,
    request,
    send_from_directory,
)

ROOT = Path(__file__).resolve().parent.parent
SERVER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))

load_dotenv(ROOT / ".env")

import auth  # noqa: E402
import db as dbmod  # noqa: E402
import game  # noqa: E402
import ledger  # noqa: E402
import prizes  # noqa: E402
import errors  # noqa: E402
import i18n  # noqa: E402
import legal  # noqa: E402
import prefs  # noqa: E402
import clubs  # noqa: E402
import club_gifts  # noqa: E402
import season  # noqa: E402
import leagues  # noqa: E402
import albums  # noqa: E402
import live_events  # noqa: E402
import events  # noqa: E402
import play_billing  # noqa: E402
import playtime  # noqa: E402
import play_billing  # noqa: E402
import account_deletion  # noqa: E402

PLAYER_COOKIE = "fr_player"
ALLOWED_STATIC = {"index.html", "styles.css", "fx.css", "app.js", "gems.js", "lobby.js", "casino.js", "errors.js", "settings.js", "fx.js", "clubs.js", "season.js", "events.js", "playtime.js", "albums.js", "i18n.js", "i18n-en.js", "sw.js"}
PORT = int(os.environ.get("PORT", "8765"))


def _load_flask_secret() -> str:
    env = os.environ.get("FLASK_SECRET_KEY", "").strip()
    if env:
        return env
    path = SERVER_DIR / ".flask_secret"
    if path.exists():
        return path.read_text().strip()
    value = secrets.token_hex(32)
    path.write_text(value)
    path.chmod(0o600)
    return value


def _read_stripe_secret() -> str | None:
    raw = (os.environ.get("STRIPE_SECRET_KEY") or "").strip()
    if not raw:
        return None
    if not raw.startswith("sk_test_"):
        print(
            "Refusing to start: STRIPE_SECRET_KEY must be a Stripe test key "
            "(it must start with sk_test_). Live keys are not accepted.",
            file=sys.stderr,
        )
        sys.exit(1)
    return raw


STRIPE_SECRET_KEY = _read_stripe_secret()
STRIPE_WEBHOOK_SECRET = (os.environ.get("STRIPE_WEBHOOK_SECRET") or "").strip() or None
STRIPE_ENABLED = STRIPE_SECRET_KEY is not None

stripe = None
if STRIPE_ENABLED:
    import stripe as stripe_module

    stripe = stripe_module
    stripe.api_key = STRIPE_SECRET_KEY


app = Flask(
    __name__,
    template_folder=str(SERVER_DIR / "templates"),
    static_folder=None,
)
app.secret_key = _load_flask_secret()
club_gifts.set_ref_secret(app.secret_key)
errors.init_sentry(app)
ledger.init_db()
print(f"Crystal Casino ledger: {dbmod.backend_name(ledger.DB_PATH)}", file=sys.stderr)


def _valid_player_id(value: str | None) -> bool:
    if not value:
        return False
    try:
        uuid.UUID(value)
        return True
    except (ValueError, TypeError):
        return False


def _cookie_secure() -> bool:
    xf = (request.headers.get("X-Forwarded-Proto") or "").split(",")[0].strip().lower()
    return xf == "https" or bool(request.is_secure)


# Origins used by the Capacitor native wrappers (Android WebView = https://localhost,
# iOS = capacitor://localhost). Only these get CORS + cross-site cookies; override with
# CORS_ALLOWED_ORIGINS="origin1,origin2" (empty string disables).
_NATIVE_ORIGINS = frozenset(
    o.strip()
    for o in os.environ.get("CORS_ALLOWED_ORIGINS", "capacitor://localhost,https://localhost").split(",")
    if o.strip()
)


def _native_origin() -> str | None:
    origin = request.headers.get("Origin")
    return origin if origin and origin in _NATIVE_ORIGINS else None


def _cookie_kwargs(max_age: int, httponly: bool) -> dict:
    secure = _cookie_secure()
    # Native app calls this API cross-site, so its cookies need SameSite=None (which requires Secure).
    cross_site = secure and _native_origin() is not None
    kw = {
        "max_age": max_age,
        "httponly": httponly,
        "samesite": "None" if cross_site else "Lax",
        "path": "/",
    }
    if secure:
        kw["secure"] = True
    return kw


def _mint_guest() -> str:
    guest_id = str(uuid.uuid4())
    g.guest_id = guest_id
    g.set_player_cookie = True
    ledger.ensure_player(guest_id)
    return guest_id


@app.before_request
def native_cors_preflight():
    """Answer CORS preflights from the native app origins before a guest cookie is minted."""
    if request.method == "OPTIONS" and request.path.startswith("/api/") and _native_origin():
        return "", 204


@app.after_request
def native_cors_headers(response):
    origin = _native_origin()
    if origin and request.path.startswith("/api/") and request.path != "/api/stripe/webhook":
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, X-CSRF-Token"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        response.headers["Access-Control-Max-Age"] = "600"
        vary = response.headers.get("Vary", "")
        if "Origin" not in vary:
            response.headers["Vary"] = (vary + ", Origin").lstrip(", ")
    return response


@app.before_request
def ensure_player() -> None:
    # Webhooks are signed by Stripe and must not mint a player cookie.
    if request.path == "/api/stripe/webhook":
        return
    g.account = None
    g.csrf_token = None
    g.set_session_cookie = None
    g.clear_session_cookie = False
    guest = request.cookies.get(PLAYER_COOKIE)
    if not _valid_player_id(guest):
        guest = _mint_guest()
    else:
        g.guest_id = guest
        g.set_player_cookie = False
        ledger.ensure_player(guest)
    sess = auth.load_session(request.cookies.get(auth.SESSION_COOKIE))
    if sess:
        g.account = sess["account"]
        g.player_id = sess["player_id"]
        g.csrf_token = sess["csrf_token"]
        ledger.ensure_player(g.player_id)
    else:
        g.player_id = g.guest_id
        # already ensured above


# --- Responsible play: cool-off enforcement -------------------------------------------------
# While a player is on a break these POST routes refuse (HTTP 403, on_break=true): every game /
# bet endpoint, the coin shop checkout, and every free-coin claim (daily, hourly, missions,
# clubs, season, events). ledger._take_stake / _take_coins / claim_daily / claim_hourly repeat
# the check inside their transactions, so a bet can never slip through a race.
# Deliberately NOT blocked: a Stripe payment that was already completed (GET /shop/success and
# the signed webhook still credit it once - refusing would keep the money and not deliver the
# coins; POST /api/play/verify is the same for a completed Google Play purchase), collecting an existing gamble win, abandoning an open hand, reading balances, and
# changing responsible-play settings. Every other POST route must appear in one of the two sets;
# test_playtime.py fails if a new route is added without a decision.
BREAK_BLOCKED_RULES = frozenset({
    "/api/spin",
    "/api/gamble",
    "/api/side/<game>",
    "/api/shop/checkout",
    "/api/bonus/daily",
    "/api/bonus/hourly",
    "/api/missions/claim",
    "/api/clubs/claim",
    "/api/clubs/league/claim",
    "/api/season/claim",
    "/api/events/claim",
    "/api/clubs/gifts/claim",
    "/api/clubs/gifts/claim-all",
    # Card albums: the daily card drop, set/album coin rewards and swap offers/accepts pause on a break.
    "/api/albums/daily",
    "/api/albums/claim",
    "/api/albums/swaps/offer",
    "/api/albums/swaps/accept",
    # Spending coins on a cosmetic is blocked on a break, like the coin shop.
    "/api/customs/buy",
})
BREAK_ALLOWED_POST_RULES = frozenset({
    "/api/auth/google", "/api/auth/logout", "/api/auth/merge", "/api/auth/delete",
    "/api/prefs", "/api/errors", "/api/profile", "/api/theme",
    "/api/clubs", "/api/clubs/join", "/api/clubs/leave", "/api/clubs/chat",
    "/api/clubs/gifts/send", "/api/clubs/gifts/send-all",  # house-minted free gifts cost the sender nothing
    "/api/gamble/collect", "/api/side/cancel", "/api/stripe/webhook",
    "/api/playtime/settings", "/api/playtime/ack", "/api/playtime/break",
    # Google Play: the purchase is already paid for when these run (like the Stripe webhook), so
    # refusing would keep the money and not deliver the coins. Starting a purchase is blocked
    # client-side by checking /api/playtime first (the Play sheet itself is not a server route).
    "/api/play/verify", "/api/play/consumed",
    # Marking revealed cards as seen and withdrawing your own swap offer change no balances.
    "/api/albums/seen", "/api/albums/swaps/cancel",
    # Equipping an owned cosmetic spends nothing.
    "/api/customs/equip",
})
# Routes that count as "playing" for session tracking.
PLAY_RULES = frozenset({"/api/spin", "/api/gamble", "/api/side/<game>"})


@app.before_request
def enforce_cool_off():
    rule = request.url_rule.rule if request.url_rule else ""
    if request.method != "POST" or rule not in BREAK_BLOCKED_RULES:
        return None
    player_id = getattr(g, "player_id", None)
    if not player_id:
        return None
    until = playtime.break_end_for(player_id)
    if until is not None:
        return jsonify(playtime.OnBreak(until).payload()), 403
    if rule in PLAY_RULES:
        playtime.touch(player_id)
    return None


@app.errorhandler(playtime.OnBreak)
def on_break(exc):
    return jsonify(exc.payload()), 403


_GZIP_TYPES = (
    "text/",
    "javascript",
    "json",
    "xml",
    "svg+xml",
    "manifest",
    "x-javascript",
)


@app.after_request
def gzip_response(response):
    """Compress text responses when the client accepts gzip."""
    if response.status_code < 200 or response.status_code >= 300:
        return response
    if "gzip" not in (request.headers.get("Accept-Encoding") or "").lower():
        return response
    if response.headers.get("Content-Encoding"):
        return response
    mime = (response.mimetype or "").lower()
    if not any(token in mime for token in _GZIP_TYPES):
        return response
    try:
        if response.direct_passthrough:
            response.direct_passthrough = False
        data = response.get_data()
    except Exception:
        return response
    if not data or len(data) < 400:
        return response
    compressed = gzip.compress(data, compresslevel=5)
    if len(compressed) >= len(data):
        return response
    response.set_data(compressed)
    response.headers["Content-Encoding"] = "gzip"
    response.headers["Content-Length"] = str(len(compressed))
    vary = response.headers.get("Vary", "")
    if "Accept-Encoding" not in vary:
        response.headers["Vary"] = (vary + ", Accept-Encoding").lstrip(", ").strip()
    return response


@app.after_request
def set_player_cookie(response):
    if getattr(g, "set_player_cookie", False) and getattr(g, "guest_id", None):
        response.set_cookie(
            PLAYER_COOKIE,
            g.guest_id,
            **_cookie_kwargs(365 * 24 * 3600, True),
        )
    sess = getattr(g, "set_session_cookie", None)
    if sess:
        age = auth.SESSION_DAYS * 24 * 3600
        response.set_cookie(auth.SESSION_COOKIE, sess["token"], **_cookie_kwargs(age, True))
        response.set_cookie(auth.CSRF_COOKIE, sess["csrf_token"], **_cookie_kwargs(age, False))
    if getattr(g, "clear_session_cookie", False):
        response.delete_cookie(auth.SESSION_COOKIE, path="/")
        response.delete_cookie(auth.CSRF_COOKIE, path="/")
    return response


def _require_signed_in_csrf():
    if not getattr(g, "account", None):
        return _json_error("Sign in required", 401)
    provided = request.headers.get("X-CSRF-Token")
    if provided is None:
        provided = (request.get_json(silent=True) or {}).get("csrf")
    if not auth.csrf_ok(getattr(g, "csrf_token", None), provided):
        return _json_error("Invalid or missing CSRF token", 403)
    return None


def _become_fresh_guest() -> None:
    g.account = None
    g.csrf_token = None
    g.player_id = _mint_guest()


def _json_error(message: str, status: int = 400):
    return jsonify({"error": message}), status


def _public_base_url() -> str:
    configured = (os.environ.get("PUBLIC_BASE_URL") or "").strip().rstrip("/")
    if configured:
        return configured
    return request.host_url.rstrip("/")


def _config_payload() -> dict:
    payload = {
        "stripe_enabled": STRIPE_ENABLED,
        "test_mode": True,
        "social_casino": True,
        "banner": None
        if STRIPE_ENABLED
        else "Add a Stripe test key to enable the coin shop",
        "legal": game.LEGAL_COINS,
        "responsible_play": game.RESPONSIBLE_PLAY,
        "coin_scale": game.COIN_SCALE,
        "starting_coins": game.STARTING_COINS,
        "jackpot_mult": game.JACKPOT_MULT,
        "prizes": prizes.catalogue(),
        "prize_legal": prizes.PRIZE_LEGAL,
        "clubs": clubs.catalogue(),
        "season": season.catalogue(),
        "google_client_id": auth.google_client_id() or None,
        "google_enabled": auth.google_enabled(),
        "privacy": auth.PRIVACY_NOTE,
        "packs": [
            {
                "id": p["id"],
                "label": p["label"],
                "price": p["price_aud"],
                "price_cents": p["price_cents"],
                "currency": "AUD",
                "coins": p["coins"],
                "tag": p["tag"],
                "play_product_id": p.get("play_product_id"),
            }
            for p in game.COIN_PACKS
        ],
        "play_billing_enabled": play_billing.enabled(),
        "line_options": game.LINE_OPTIONS,
        "bet_per_line": [game.to_coins(x) for x in game.BET_PER_LINE_AUD],
        "paylines": [list(p) for p in game.PAYLINES],
        "symbols": [
            {
                "id": s["id"],
                "name": s["name"],
                "emoji": s["emoji"],
                "pays": {str(k): v for k, v in s["pays"].items()},
                "wild": bool(s.get("wild")),
                "scatter": bool(s.get("scatter")),
                "blank": bool(s.get("blank")),
            }
            for s in game.SYMBOLS
        ],
        "features": {
            "wild_mult": game.WILD_MULT,
            "wild_reels": [1, 2, 3],
            "scatter_pays": {str(k): {"pay": v[0], "free_spins": v[1]} for k, v in game.SCATTER_PAYS.items()},
            "free_spin_mult": game.FREE_SPIN_MULT,
            "max_free_spins": game.MAX_FREE_SPINS,
            "gamble_max_rounds": game.GAMBLE_MAX_ROUNDS,
        },
        "modes": list(game.MODES),
        "megaways": {
            "bet": [game.to_coins(x) for x in game.MW_BET_AUD],
            "reels": game.MW_REELS,
            "top_reels": list(game.MW_TOP_REELS),
            "min_rows": game.MW_MIN_ROWS,
            "max_rows": game.MW_MAX_ROWS,
            "max_ways": game.MW_MAX_ROWS ** game.MW_REELS,
            "pays": {sid: {str(k): round(v * game.MW_PAY_SCALE, 4) for k, v in p.items()} for sid, p in game.MW_PAYS.items()},
            "scatter_pays": {str(k): {"pay": v[0], "free_spins": v[1]} for k, v in game.MW_SCATTER_PAYS.items()},
            "retrigger": {str(k): v for k, v in game.MW_RETRIGGER.items()},
        },
        "minigames": {
            "pick_tiles": game.PICK_TILES,
            "pick_prizes": [p for p, _ in game.PICK_PRIZES],
            "wheel_wedges": game.WHEEL_WEDGES,
            "wheel_min_scatters": game.WHEEL_MIN_SCATTERS,
            "wheel_angles": game.wheel_wedge_angles(),
        },
        "hold_spin": {
            "trigger": game.HOLD_TRIGGER,
            "cells": game.HOLD_CELLS,
            "cols": game.HOLD_COLS,
            "rows": game.HOLD_ROWS,
            "respins": game.HOLD_RESPINS,
            "grand_mult": game.HOLD_GRAND_MULT,
        },
        "collection": {
            "types": list(game.COLLECT_TYPES),
            "set_size": game.COLLECT_SET,
            "pay_mult": game.COLLECT_PAY_MULT,
        },
        "surprise_wilds": True,
        "progressive": ledger.progressive_public(),
        "side": __import__("side").catalogue(),
        "slot_themes": __import__("themes").catalogue(),
        "simulated_gambling": game.SIMULATED_GAMBLING,
        "age_limit": game.AGE_LIMIT,
        "disclosure": legal.disclosure_block(),
        "privacy_url": legal.PRIVACY_URL,
        "terms_url": legal.TERMS_URL,
        "sentry_dsn": errors.sentry_public_dsn() or None,
    }

    try:
        import baccarat as _bac
        _conn = ledger.get_conn()
        _bac.ensure_schema(_conn)
        payload.setdefault("side", {}).setdefault("baccarat", {})["road"] = _bac.load_road(_conn)
        _conn.commit()
    except Exception:
        pass
    return payload


@app.get("/")
def index():
    return send_from_directory(ROOT, "index.html")


SPA_PAGES = {
    "home", "lobby", "games", "slots", "dragon", "pharaoh", "neon", "profile",
    "baccarat", "keno", "roulette", "blackjack", "poker", "war", "highcard",
    "mines", "scratch", "dice", "videopoker", "threecard", "clubs", "season", "events", "albums",
    # V53-V57 next-generation reel games
    "lucky777", "pharaohfortune", "crystalcrown", "underworld", "reactorx",
}


@app.get("/<page>")
def spa_page(page: str):
    if page not in SPA_PAGES:
        return ("Not found", 404)
    return send_from_directory(ROOT, "index.html")


def _legal_page(kind: str, body_fn):
    locale = i18n.resolve_locale(request.args, request.cookies, request.headers.get("Accept-Language"))
    tr = lambda key, **p: i18n.t(locale, key, **p)  # noqa: E731
    resp = make_response(render_template(
        "legal.html",
        locale=locale,
        html_lang=i18n.LOCALES[locale][1],
        locales=i18n.LOCALES,
        tr=tr,
        kind=kind,
        title=tr(f"legalpage.title.{kind}"),
        description=tr(f"legalpage.desc.{kind}"),
        body=body_fn(locale),
        notice=tr("legal.simulated"),
        translated=locale != i18n.DEFAULT_LOCALE and kind in ("privacy", "terms"),
    ))
    resp.headers["Vary"] = "Accept-Language, Cookie"
    return resp


@app.get("/privacy")
def privacy_page():
    return _legal_page("privacy", legal.privacy_html)


@app.get("/terms")
def terms_page():
    return _legal_page("terms", legal.terms_html)


@app.get("/responsible-play")
def responsible_play_page():
    return _legal_page("responsible", legal.responsible_play_html)


@app.get("/i18n/<locale>.json")
def i18n_catalog(locale: str):
    """String catalogs for the browser (i18n.js). Public, static, cached briefly; the service
    worker keeps a copy for offline use."""
    if locale not in i18n.LOCALES:
        return ("Not found", 404)
    return send_from_directory(i18n.I18N_DIR, f"{locale}.json", max_age=300, mimetype="application/json")


@app.get("/i18n.js")
def i18n_js():
    return send_from_directory(ROOT, "i18n.js")


@app.get("/i18n-en.js")
def i18n_en_js():
    return send_from_directory(ROOT, "i18n-en.js")


# ---- Public account deletion page (Google Play Data safety deletion URL) ----

DEVELOPER_NAME = (os.environ.get("DEVELOPER_NAME") or "Crystal Casino").strip()


def _render_delete_page(status: int = 200, message: str = "", ok: bool = False, message_key: str = "", message_params: dict | None = None, **form):
    """Render /delete-account in the visitor's language (?lang=, the cc_lang cookie, then Accept-Language).
    message_key is a catalog key (delete.msg.*); a plain message is an English server text translated by exact match."""
    locale = i18n.resolve_locale(request.args, request.cookies, request.headers.get("Accept-Language"))
    tr = lambda key, **p: i18n.t(locale, key, **p)  # noqa: E731
    if message_key:
        message = tr(message_key, **(message_params or {}))
    elif message:
        message = i18n.server_msg(locale, message)
    account = getattr(g, "account", None)
    token = request.cookies.get(account_deletion.FORM_CSRF_COOKIE) or ""
    fresh = False
    if not token or len(token) < 20:
        token = account_deletion.new_form_token()
        fresh = True
    resp = make_response(
        render_template(
            "delete_account.html",
            developer=DEVELOPER_NAME,
            notice=tr("legal.simulated"),
            tr=tr,
            locale=locale,
            html_lang=i18n.LOCALES[locale][1],
            locales=i18n.LOCALES,
            signed_in=bool(account),
            display_name=(account or {}).get("display_name") or "",
            session_csrf=getattr(g, "csrf_token", None) or "",
            form_csrf=token,
            requests_available=account_deletion.table_ready(ledger.get_conn()),
            message=message,
            message_ok=ok,
            **form,
        ),
        status,
    )
    resp.headers["Cache-Control"] = "no-store"
    resp.headers["Vary"] = "Accept-Language, Cookie"
    if fresh:
        kw = _cookie_kwargs(7 * 24 * 3600, True)
        resp.set_cookie(account_deletion.FORM_CSRF_COOKIE, token, **kw)
    return resp


@app.get("/delete-account")
def delete_account_page():
    return _render_delete_page()


@app.post("/delete-account/confirm")
def delete_account_confirm():
    # HTML form post: the session CSRF token arrives as a form field (JS clients send the header).
    err = None
    if not getattr(g, "account", None):
        err = _json_error("Sign in required", 401)
    elif not auth.csrf_ok(getattr(g, "csrf_token", None), request.form.get("csrf") or request.headers.get("X-CSRF-Token")):
        err = _json_error("Invalid or missing CSRF token", 403)
    if err:
        if not getattr(g, "account", None):
            return _render_delete_page(401, message_key="delete.msg.sign_in_first")
        return _render_delete_page(403, message_key="delete.msg.session_failed")
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "unknown").split(",")[0].strip()
    if not account_deletion.allow("del:" + ip, 10, 3600):
        return _render_delete_page(429, message_key="delete.msg.too_many_attempts")
    if request.form.get("confirm") != "yes":
        return _render_delete_page(400, message_key="delete.msg.tick_box")
    account_break = playtime.break_end_for(g.player_id)
    try:
        auth.delete_account(g.account["id"])
    except ValueError as exc:
        return _render_delete_page(400, str(exc))
    except Exception:
        return _render_delete_page(500, message_key="delete.msg.delete_failed")
    g.clear_session_cookie = True
    _become_fresh_guest()
    playtime.carry_break(g.player_id, account_break)
    return _render_delete_page(200, ok=True, message_key="delete.msg.deleted")


@app.post("/delete-account/request")
def delete_account_request():
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "unknown").split(",")[0].strip()
    form = {
        "identifier": (request.form.get("identifier") or "")[:120],
        "contact_email": (request.form.get("contact_email") or "")[:200],
        "note": (request.form.get("note") or "")[:500],
    }
    if not account_deletion.token_ok(request.cookies.get(account_deletion.FORM_CSRF_COOKIE), request.form.get("csrf")):
        return _render_delete_page(403, message_key="delete.msg.form_expired", **form)
    if (request.form.get("website") or "").strip():
        # Honeypot filled by bots: pretend success, store nothing.
        return _render_delete_page(200, ok=True, message_key="delete.msg.received")
    if not account_deletion.allow("req:" + ip, 5, 3600):
        return _render_delete_page(429, message_key="delete.msg.too_many_conn", **form)
    clean, problem = account_deletion.validate_request(form["identifier"], form["contact_email"], form["note"])
    if problem:
        return _render_delete_page(400, problem, **form)
    if not account_deletion.allow("reqmail:" + account_deletion.email_fingerprint(clean["email"]), 3, 86400):
        return _render_delete_page(429, message_key="delete.msg.too_many_email", **form)
    try:
        ref, _created = account_deletion.create_request(clean["identifier"], clean["email"], clean["note"])
    except Exception:
        return _render_delete_page(503, message_key="delete.msg.unavailable")
    return _render_delete_page(200, ok=True, message_key="delete.msg.received_ref", message_params={"ref": ref})


@app.get("/styles.css")
def styles():
    return send_from_directory(ROOT, "styles.css")


CSS_DIR = ROOT / "css"


@app.get("/css/<path:filename>")
def css_file(filename: str):
    if not filename.endswith(".css") or "/" in filename or "\\" in filename:
        return ("Not found", 404)
    return send_from_directory(CSS_DIR, filename, max_age=7 * 24 * 3600)



@app.get("/gems.js")
def gems_js():
    return send_from_directory(ROOT, "gems.js")


@app.get("/app.js")
def app_js():
    return send_from_directory(ROOT, "app.js")


@app.get("/errors.js")
def errors_js():
    return send_from_directory(ROOT, "errors.js")


@app.get("/lobby.js")
def lobby_js():
    return send_from_directory(ROOT, "lobby.js")


@app.get("/casino.js")
def casino_js():
    return send_from_directory(ROOT, "casino.js")


@app.get("/settings.js")
def settings_js():
    return send_from_directory(ROOT, "settings.js")


@app.get("/fx.js")
def fx_js():
    return send_from_directory(ROOT, "fx.js")

@app.get("/clubs.js")
def clubs_js():
    return send_from_directory(ROOT, "clubs.js")


@app.get("/albums.js")
def albums_js():
    return send_from_directory(ROOT, "albums.js")

@app.get("/season.js")
def season_js():
    return send_from_directory(ROOT, "season.js")


@app.get("/playtime.js")
def playtime_js():
    return send_from_directory(ROOT, "playtime.js")

@app.get("/events.js")
def events_js():
    return send_from_directory(ROOT, "events.js")




@app.get("/fx.css")
def fx_css():
    return send_from_directory(ROOT, "fx.css")


@app.get("/manifest.webmanifest")
def manifest():
    return send_from_directory(ROOT, "manifest.webmanifest", max_age=24 * 3600, mimetype="application/manifest+json")


@app.get("/sw.js")
def service_worker():
    """V7 PWA service worker: always revalidated so updates roll out; scope is the whole app."""
    resp = send_from_directory(ROOT, "sw.js", mimetype="application/javascript", max_age=0)
    resp.headers["Cache-Control"] = "no-cache"
    resp.headers["Service-Worker-Allowed"] = "/"
    return resp


ASSETS_DIR = ROOT / "assets"


@app.get("/assets/<path:filename>")
def assets(filename: str):
    # send_from_directory rejects path traversal outside ASSETS_DIR.
    resp = send_from_directory(ASSETS_DIR, filename, max_age=7 * 24 * 3600)
    return resp



def _public_snap(snap: dict, include_config: bool = False) -> dict:
    """Player-facing ledger view: coins only, no pool or cash-out fields."""
    out = {
        "coins": snap["coins"],
        "stats": snap["stats"],
        "last_win": snap["last_win"],
        "gamble": snap["gamble"],
        "bonuses": snap["bonuses"],
    }
    for key in ("profile", "trophies", "missions", "themes", "prize_legal", "level_up",
                "progressive", "progressive_hit", "progressive_paid", "collection", "weekend"):
        if key in snap:
            out[key] = snap[key]
    if include_config:
        out["config"] = _config_payload()
    pid = getattr(g, "player_id", None) if request.path != "/api/stripe/webhook" else None
    if pid:
        try:
            out["albums"] = albums.badge(pid)  # unseen card count + daily drop flag; never coins
        except Exception:
            pass
    if "awarded" in snap:
        out["awarded"] = snap["awarded"]
        out["bonus"] = snap.get("bonus")
    if request.path != "/api/stripe/webhook":
        out["account"] = auth.account_public(
            getattr(g, "account", None),
            guest_id=getattr(g, "guest_id", None),
        )
        # The native app cannot read the cc_csrf cookie cross-site, so hand it the token in JSON.
        if _native_origin() and getattr(g, "csrf_token", None):
            out["csrf_token"] = g.csrf_token
    return out


@app.get("/api/auth/me")
def api_auth_me():
    return jsonify(_public_snap(ledger.snapshot(g.player_id), include_config=True))


@app.post("/api/auth/google")
def api_auth_google():
    if not auth.google_enabled():
        return _json_error("Google sign-in is not configured", 503)
    data = request.get_json(silent=True) or {}
    credential = data.get("credential") or data.get("id_token") or ""
    try:
        profile = auth.verify_google_token(credential)
    except ValueError as exc:
        return _json_error(str(exc), 401)
    except Exception:
        return _json_error("Could not verify Google sign-in", 401)
    guest_id = getattr(g, "guest_id", None) or g.player_id
    guest_break = playtime.break_end_for(guest_id)
    account = auth.upsert_account_from_google(profile, guest_id)
    session = auth.create_session(account["id"])
    g.account = account
    g.player_id = account["player_id"]
    playtime.carry_break(g.player_id, guest_break)  # a guest break follows the player into the account
    g.csrf_token = session["csrf_token"]
    g.set_session_cookie = session
    return jsonify(_public_snap(ledger.snapshot(g.player_id), include_config=True))


@app.post("/api/auth/logout")
def api_auth_logout():
    err = _require_signed_in_csrf()
    if err:
        return err
    auth.revoke_session(request.cookies.get(auth.SESSION_COOKIE))
    g.clear_session_cookie = True
    account_break = playtime.break_end_for(g.player_id)
    _become_fresh_guest()
    playtime.carry_break(g.player_id, account_break)  # signing out does not end a break
    return jsonify(_public_snap(ledger.snapshot(g.player_id), include_config=True))


@app.post("/api/auth/merge")
def api_auth_merge():
    err = _require_signed_in_csrf()
    if err:
        return err
    guest_id = getattr(g, "guest_id", None)
    guest_break = playtime.break_end_for(guest_id) if guest_id else None
    try:
        account = auth.merge_guest(g.account["id"], guest_id)
    except ValueError as exc:
        return _json_error(str(exc), 400)
    g.account = account
    g.player_id = account["player_id"]
    playtime.carry_break(g.player_id, guest_break)
    # Replace the merged guest cookie so it cannot be merged again.
    g.guest_id = str(uuid.uuid4())
    g.set_player_cookie = True
    ledger.ensure_player(g.guest_id)
    return jsonify(_public_snap(ledger.snapshot(g.player_id), include_config=True))


@app.post("/api/auth/delete")
def api_auth_delete():
    err = _require_signed_in_csrf()
    if err:
        return err
    account_break = playtime.break_end_for(g.player_id)
    try:
        auth.delete_account(g.account["id"])
    except ValueError as exc:
        return _json_error(str(exc), 400)
    g.clear_session_cookie = True
    _become_fresh_guest()
    playtime.carry_break(g.player_id, account_break)
    return jsonify(_public_snap(ledger.snapshot(g.player_id), include_config=True))


@app.get("/api/prefs")
def api_prefs_get():
    with ledger.transaction() as conn:
        prefs.ensure_schema(conn)
        state = prefs.get_tutorial(conn, g.player_id)
    return jsonify({"tutorial": state})


@app.post("/api/prefs")
def api_prefs_set():
    data = request.get_json(silent=True) or {}
    tut = data.get("tutorial") if isinstance(data.get("tutorial"), dict) else data
    with ledger.transaction() as conn:
        ledger.lock_player(conn, g.player_id)
        prefs.ensure_schema(conn)
        state = prefs.set_tutorial(conn, g.player_id, tut or {})
    return jsonify({"tutorial": state})



@app.get("/api/playtime")
def api_playtime_get():
    return jsonify(playtime.status(g.player_id))


def _playtime_call(fn, *args):
    try:
        return jsonify(fn(g.player_id, *args))
    except playtime.Unavailable as exc:
        return _json_error(str(exc), 503)
    except playtime.BadRequest as exc:
        return _json_error(str(exc), 400)


@app.post("/api/playtime/settings")
def api_playtime_settings():
    data = request.get_json(silent=True) or {}
    return _playtime_call(playtime.set_reminder_minutes, data.get("reminder_minutes"))


@app.post("/api/playtime/ack")
def api_playtime_ack():
    data = request.get_json(silent=True) or {}
    return _playtime_call(playtime.acknowledge_reminder, str(data.get("action") or ""))


@app.post("/api/playtime/break")
def api_playtime_break():
    data = request.get_json(silent=True) or {}
    return _playtime_call(playtime.start_break, data.get("duration"), data.get("confirm"))


@app.post("/api/errors")
def api_client_errors():
    raw = request.get_data(cache=True) or b""
    if len(raw) > errors.MAX_BODY:
        return _json_error("Report too large", 413)
    data = request.get_json(silent=True) or {}
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "unknown").split(",")[0].strip()
    player = getattr(g, "player_id", "") or "anon"
    if not errors.allow_report(f"ip:{ip}") or not errors.allow_report(f"p:{player}", limit=20):
        return _json_error("Too many reports", 429)
    errors.record_client_error(data if isinstance(data, dict) else {}, source=ip)
    return jsonify({"ok": True})


@app.get("/api/config")
def api_config():
    return jsonify(_config_payload())


@app.get("/api/balance")
def api_balance():
    return jsonify(_public_snap(ledger.snapshot(g.player_id), include_config=True))


# ---- Google Play Billing (Android app only; the website keeps Stripe test checkout) ----


@app.get("/api/play/products")
def api_play_products():
    return jsonify({
        "enabled": play_billing.enabled(),
        "package_name": play_billing.PACKAGE_NAME,
        "products": play_billing.products(),
        "account_token": play_billing.account_token(g.player_id),
    })


@app.post("/api/play/verify")
def api_play_verify():
    data = request.get_json(silent=True) or {}
    status, body = play_billing.verify_and_credit(
        g.player_id,
        data.get("productId") or data.get("product_id"),
        data.get("purchaseToken") or data.get("purchase_token"),
        order_id=data.get("orderId") or data.get("order_id"),
        package_name=data.get("packageName") or data.get("package_name"),
    )
    if status in (200, 202):
        out = _public_snap(ledger.snapshot(g.player_id))
        out["purchase"] = body
        return jsonify(out), status
    return jsonify(body), status


@app.post("/api/play/consumed")
def api_play_consumed():
    data = request.get_json(silent=True) or {}
    ok = play_billing.mark_consumed(g.player_id, data.get("purchaseToken") or data.get("purchase_token") or "")
    return jsonify({"ok": ok}), (200 if ok else 404)


@app.post("/api/shop/checkout")
def api_shop_checkout():
    if not STRIPE_ENABLED:
        return _json_error("Add a Stripe test key to enable the coin shop", 503)
    data = request.get_json(silent=True) or {}
    pack = game.pack_by_id(str(data.get("pack_id") or ""))
    if not pack:
        return _json_error("Unknown coin pack")
    base = _public_base_url()
    try:
        session = stripe.checkout.Session.create(
            mode="payment",
            line_items=[
                {
                    "price_data": {
                        "currency": "aud",
                        "product_data": {
                            "name": f"Crystal Casino — {pack['coins']:,} Coins ({pack['label']})",
                            "description": (
                                f"{game.LEGAL_COINS} TEST MODE only. Not real-money gambling."
                            ),
                        },
                        "unit_amount": pack["price_cents"],
                    },
                    "quantity": 1,
                }
            ],
            success_url=base + "/shop/success?session_id={CHECKOUT_SESSION_ID}",
            cancel_url=base + "/shop/cancel",
            client_reference_id=g.player_id,
            metadata={
                "player_id": g.player_id,
                "pack_id": pack["id"],
                "coins": str(pack["coins"]),
                "price_cents": str(pack["price_cents"]),
                "app": "crystal-casino-social",
            },
        )
    except Exception as exc:
        return _json_error(f"Could not start Stripe Checkout: {exc}", 502)
    return jsonify({"url": session.url, "session_id": session.id, "test_mode": True, "pack_id": pack["id"]})


def _credit_from_stripe_session(session: dict) -> tuple[bool, str, dict | None]:
    session_id = session.get("id") or ""
    payment_status = session.get("payment_status")
    if payment_status != "paid":
        return False, f"Payment is not complete (status: {payment_status or 'unknown'}).", None

    metadata = session.get("metadata") or {}
    player_id = metadata.get("player_id") or session.get("client_reference_id")
    pack_id = metadata.get("pack_id") or ""
    pack = game.pack_by_id(str(pack_id))
    if not pack:
        return False, "Checkout session is missing a valid coin pack.", None
    if not player_id:
        return False, "Checkout session is missing a player id.", None

    amount_total = session.get("amount_total")
    currency = (session.get("currency") or "").lower()
    if amount_total is None:
        return False, "Checkout session is missing an amount.", None
    if currency != "aud" or int(amount_total) != int(pack["price_cents"]):
        return False, "Checkout session does not match the coin pack price.", None
    return ledger.credit_coin_pack(
        session_id, str(player_id), pack["id"], pack["coins"], pack["price_aud"]
    )


@app.get("/shop/success")
def shop_success():
    session_id = (request.args.get("session_id") or "").strip()
    if not session_id:
        return render_template(
            "success.html",
            ok=False,
            status_label="incomplete",
            heading="Missing session",
            message="No Checkout session id was provided.",
            amount_label=None,
        )
    if not STRIPE_ENABLED:
        return render_template(
            "success.html",
            ok=False,
            status_label="unavailable",
            heading="Stripe is not configured",
            message="Add a Stripe test key to enable the coin shop.",
            amount_label=None,
        )
    try:
        session = stripe.checkout.Session.retrieve(session_id)
        session_dict = session.to_dict() if hasattr(session, "to_dict") else dict(session)
    except Exception as exc:
        return render_template(
            "success.html",
            ok=False,
            status_label="error",
            heading="Could not verify session",
            message=str(exc),
            amount_label=None,
        ), 400
    try:
        credited, message, snap = _credit_from_stripe_session(session_dict)
    except ValueError as exc:
        return render_template(
            "success.html",
            ok=False,
            status_label="error",
            heading="Coins not credited",
            message=str(exc),
            amount_label=None,
        ), 400

    processed = ledger.get_processed_session(session_id)
    amount_label = None
    if processed:
        amount_label = f"{int(processed['amount']):,} coins"
        if credited:
            heading = "Coins added to your account"
            detail = (
                "Your coin pack has been credited once for this Checkout session. "
                + game.LEGAL_COINS
            )
        else:
            heading = "Already credited"
            detail = (
                "This Checkout session was already applied to your coin balance (idempotent). "
                + game.LEGAL_COINS
            )
    else:
        heading = "Coins not credited"
        detail = message
        credited = False

    return render_template(
        "success.html",
        ok=bool(processed),
        status_label="credited" if processed else "incomplete",
        heading=heading,
        message=detail,
        amount_label=amount_label,
    )


@app.get("/shop/cancel")
def shop_cancel():
    return render_template("cancel.html")


@app.post("/api/bonus/daily")
def api_bonus_daily():
    try:
        snap = ledger.claim_daily(g.player_id)
    except ledger.BonusUnavailable as exc:
        out = _public_snap(ledger.snapshot(g.player_id))
        out["error"] = str(exc)
        return jsonify(out), 429
    except ValueError as exc:
        return _json_error(str(exc))
    return jsonify(_public_snap(snap))


@app.post("/api/bonus/hourly")
def api_bonus_hourly():
    try:
        snap = ledger.claim_hourly(g.player_id)
    except ledger.BonusUnavailable as exc:
        out = _public_snap(ledger.snapshot(g.player_id))
        out["error"] = str(exc)
        out["hourly_seconds"] = getattr(exc, "seconds", 0)
        return jsonify(out), 429
    except ValueError as exc:
        return _json_error(str(exc))
    return jsonify(_public_snap(snap))



@app.post("/api/profile")
def api_profile():
    data = request.get_json(silent=True) or {}
    try:
        snap = prizes.set_nickname(g.player_id, str(data.get("nickname") or ""))
    except ValueError as exc:
        return _json_error(str(exc))
    return jsonify(_public_snap(snap))


@app.post("/api/theme")
def api_theme():
    data = request.get_json(silent=True) or {}
    try:
        snap = prizes.set_theme(g.player_id, str(data.get("theme") or ""))
    except prizes.ThemeLocked as exc:
        return _json_error(str(exc), 403)
    except ValueError as exc:
        return _json_error(str(exc))
    return jsonify(_public_snap(snap))


@app.get("/api/leaderboard")
def api_leaderboard():
    period = str(request.args.get("period") or "daily").lower()
    board = str(request.args.get("board") or "biggest").lower()
    try:
        prizes.settle_due_periods()
        data = prizes.leaderboard(period, board, viewer_id=g.player_id)
    except ValueError as exc:
        return _json_error(str(exc))
    return jsonify(data)


@app.post("/api/missions/claim")
def api_missions_claim():
    data = request.get_json(silent=True) or {}
    try:
        snap = prizes.claim_mission(g.player_id, str(data.get("mission_id") or ""))
    except prizes.MissionUnavailable as exc:
        out = _public_snap(ledger.snapshot(g.player_id))
        out["error"] = str(exc)
        return jsonify(out), 429
    except ValueError as exc:
        return _json_error(str(exc))
    return jsonify(_public_snap(snap))


def _club_payload(extra: dict | None = None) -> dict:
    player = g.player_id
    data = clubs.club_state(player)
    data["open"] = clubs.list_open_clubs()
    data["board"] = clubs.leaderboard()
    data["gifts"] = club_gifts.gift_state(player)
    data["league"] = leagues.league_state(player)
    if extra:
        data.update(extra)
    if data.get("snapshot"):
        data["snapshot"] = _public_snap(data["snapshot"])
        # Flatten common wallet fields for applySnapshot.
        data.setdefault("coins", data["snapshot"].get("coins"))
    return data


@app.get("/api/clubs")
def api_clubs_get():
    return jsonify(_club_payload())


@app.post("/api/clubs")
def api_clubs_create():
    data = request.get_json(silent=True) or {}
    try:
        clubs.create_club(
            g.player_id,
            str(data.get("name") or ""),
            str(data.get("emblem") or ""),
            str(data.get("visibility") or "open"),
        )
    except clubs.ClubError as exc:
        return _json_error(str(exc))
    return jsonify(_club_payload())


@app.post("/api/clubs/join")
def api_clubs_join():
    data = request.get_json(silent=True) or {}
    try:
        clubs.join_club(
            g.player_id,
            club_id=str(data.get("club_id") or "") or None,
            invite_code=str(data.get("invite_code") or "") or None,
        )
    except clubs.ClubError as exc:
        return _json_error(str(exc))
    return jsonify(_club_payload())


@app.post("/api/clubs/leave")
def api_clubs_leave():
    try:
        clubs.leave_club(g.player_id)
    except clubs.ClubError as exc:
        return _json_error(str(exc))
    return jsonify(_club_payload())


@app.get("/api/clubs/mine")
def api_clubs_mine():
    return jsonify(_club_payload())


@app.get("/api/clubs/leaderboard")
def api_clubs_leaderboard():
    return jsonify(clubs.leaderboard())


@app.post("/api/clubs/claim")
def api_clubs_claim():
    try:
        out = clubs.claim_reward(g.player_id)
    except clubs.ClubError as exc:
        payload = _club_payload({"error": str(exc), "awarded": 0, "already_claimed": "already" in str(exc).lower()})
        status = 429 if "already" in str(exc).lower() or "not reached" in str(exc).lower() else 400
        return jsonify(payload), status
    payload = _club_payload({
        "awarded": int(out.get("awarded") or 0),
        "already_claimed": bool(out.get("already_claimed")),
        "bonus": "club",
    })
    if out.get("snapshot"):
        payload["snapshot"] = _public_snap(out["snapshot"])
        payload["coins"] = payload["snapshot"].get("coins")
    if out.get("error"):
        payload["error"] = out["error"]
    return jsonify(payload)


# --- Crystal Customs: cosmetic cabinet skins / table felts (server-authoritative) ------------
import customs  # noqa: E402


def _customs_payload(out: dict) -> dict:
    if out.get("snapshot"):
        out["snapshot"] = _public_snap(out["snapshot"])
        out["coins"] = out["snapshot"].get("coins")
    return out


@app.get("/api/customs")
def api_customs_get():
    return jsonify(customs.state(g.player_id))


@app.post("/api/customs/buy")
def api_customs_buy():
    data = request.get_json(silent=True) or {}
    # Only the item id and idempotency key are read. Any client "price" is ignored by design.
    key = request.headers.get("Idempotency-Key") or data.get("key") or ""
    try:
        out = customs.buy(g.player_id, str(data.get("item") or ""), str(key))
    except customs.CustomsError as exc:
        return jsonify({"error": str(exc), "code": exc.code}), exc.status
    return jsonify(_customs_payload(out))


@app.post("/api/customs/equip")
def api_customs_equip():
    data = request.get_json(silent=True) or {}
    try:
        out = customs.equip(g.player_id, str(data.get("item") or ""))
    except customs.CustomsError as exc:
        return jsonify({"error": str(exc), "code": exc.code}), exc.status
    return jsonify(out)


@app.get("/api/clubs/league")
def api_clubs_league_get():
    return jsonify(leagues.league_state(g.player_id))


@app.post("/api/clubs/league/claim")
def api_clubs_league_claim():
    try:
        out = leagues.claim_reward(g.player_id)
    except leagues.LeagueError as exc:
        payload = _club_payload({"error": str(exc), "awarded": 0})
        return jsonify(payload), 400
    payload = _club_payload({
        "awarded": int(out.get("awarded") or 0),
        "already_claimed": bool(out.get("already_claimed")),
        "bonus": "league",
    })
    if out.get("snapshot"):
        payload["snapshot"] = _public_snap(out["snapshot"])
        payload["coins"] = payload["snapshot"].get("coins")
    if out.get("error"):
        payload["error"] = out["error"]
    return jsonify(payload)


# --- Card albums (free collectibles; never sold) ----------------------------------------------

def _album_error(exc: "albums.AlbumError"):
    out = {"error": str(exc), "code": exc.code}
    try:
        out.update(albums.album_state(g.player_id))
    except Exception:
        pass
    return jsonify(out), exc.status


def _album_ok(res: dict):
    snap = res.pop("snapshot", None)
    if snap:
        res["snapshot"] = _public_snap(snap)
        res["coins"] = res["snapshot"].get("coins")
    return jsonify(res)


@app.get("/api/albums")
def api_albums_get():
    return jsonify(albums.album_state(g.player_id))


@app.post("/api/albums/daily")
def api_albums_daily():
    try:
        return _album_ok(albums.claim_daily(g.player_id))
    except albums.AlbumError as exc:
        return _album_error(exc)


@app.post("/api/albums/claim")
def api_albums_claim():
    data = request.get_json(silent=True) or {}
    try:
        return _album_ok(albums.claim_reward(g.player_id, str(data.get("reward_id") or "")))
    except albums.AlbumError as exc:
        return _album_error(exc)


@app.post("/api/albums/seen")
def api_albums_seen():
    data = request.get_json(silent=True) or {}
    try:
        upto = int(data.get("upto") or 0)
    except (TypeError, ValueError):
        upto = 0
    try:
        return jsonify(albums.mark_seen(g.player_id, upto or None))
    except albums.AlbumError as exc:
        return _album_error(exc)


@app.post("/api/albums/swaps/offer")
def api_albums_swap_offer():
    data = request.get_json(silent=True) or {}
    key = request.headers.get("Idempotency-Key") or data.get("key") or None
    try:
        return _album_ok(albums.offer_swap(g.player_id, str(data.get("give") or ""), str(data.get("want") or ""), key))
    except albums.AlbumError as exc:
        return _album_error(exc)


@app.post("/api/albums/swaps/accept")
def api_albums_swap_accept():
    data = request.get_json(silent=True) or {}
    try:
        return _album_ok(albums.accept_swap(g.player_id, str(data.get("swap_id") or "")))
    except albums.AlbumError as exc:
        return _album_error(exc)


@app.post("/api/albums/swaps/cancel")
def api_albums_swap_cancel():
    data = request.get_json(silent=True) or {}
    try:
        return _album_ok(albums.cancel_swap(g.player_id, str(data.get("swap_id") or "")))
    except albums.AlbumError as exc:
        return _album_error(exc)


def _gift_key(data: dict) -> str | None:
    return request.headers.get("Idempotency-Key") or data.get("key") or None


def _gift_error(exc: "club_gifts.GiftError"):
    payload = _club_payload({"error": str(exc), "code": exc.code})
    return jsonify(payload), exc.status


def _gift_ok(res: dict, **extra):
    payload = _club_payload(extra)
    for k in ("replayed", "already_claimed", "awarded", "claimed", "sent",
              "skipped_already_sent", "skipped_recipient_cap", "amount"):
        if k in res:
            payload[k] = res[k]
    if res.get("snapshot"):
        payload["snapshot"] = _public_snap(res["snapshot"])
        payload["coins"] = payload["snapshot"].get("coins")
    return jsonify(payload)


@app.get("/api/clubs/gifts")
def api_club_gifts_get():
    return jsonify(club_gifts.gift_state(g.player_id))


@app.post("/api/clubs/gifts/send")
def api_club_gifts_send():
    data = request.get_json(silent=True) or {}
    try:
        res = club_gifts.send_gift(g.player_id, str(data.get("ref") or ""), _gift_key(data))
    except club_gifts.GiftError as exc:
        return _gift_error(exc)
    return _gift_ok(res)


@app.post("/api/clubs/gifts/send-all")
def api_club_gifts_send_all():
    data = request.get_json(silent=True) or {}
    try:
        res = club_gifts.send_to_all(g.player_id, _gift_key(data))
    except club_gifts.GiftError as exc:
        return _gift_error(exc)
    return _gift_ok(res)


@app.post("/api/clubs/gifts/claim")
def api_club_gifts_claim():
    data = request.get_json(silent=True) or {}
    try:
        res = club_gifts.claim_gift(g.player_id, str(data.get("gift_id") or ""), _gift_key(data))
    except club_gifts.GiftError as exc:
        return _gift_error(exc)
    return _gift_ok(res)


@app.post("/api/clubs/gifts/claim-all")
def api_club_gifts_claim_all():
    data = request.get_json(silent=True) or {}
    try:
        res = club_gifts.claim_all(g.player_id, _gift_key(data))
    except club_gifts.GiftError as exc:
        return _gift_error(exc)
    return _gift_ok(res)


@app.get("/api/clubs/chat")
def api_clubs_chat_get():
    return jsonify(_club_payload())


@app.post("/api/clubs/chat")
def api_clubs_chat_post():
    data = request.get_json(silent=True) or {}
    try:
        clubs.post_chat(g.player_id, str(data.get("phrase_id") or ""))
    except clubs.ClubError as exc:
        return _json_error(str(exc))
    return jsonify(_club_payload())



def _season_payload(extra: dict | None = None) -> dict:
    data = season.season_state(g.player_id)
    if extra:
        data.update(extra)
    if data.get("snapshot"):
        data["snapshot"] = _public_snap(data["snapshot"])
        data.setdefault("coins", data["snapshot"].get("coins"))
    return data


@app.get("/api/season")
def api_season_get():
    return jsonify(_season_payload())


@app.post("/api/season/claim")
def api_season_claim():
    data = request.get_json(silent=True) or {}
    try:
        out = season.claim_tier(
            g.player_id,
            int(data.get("tier") or 0),
            str(data.get("track") or "free"),
        )
    except season.SeasonError as exc:
        payload = _season_payload({
            "error": str(exc),
            "awarded": 0,
            "already_claimed": "already" in str(exc).lower(),
            "celebrate": False,
        })
        status = 429 if "already" in str(exc).lower() else 400
        return jsonify(payload), status
    payload = _season_payload({
        "awarded": int(out.get("awarded") or 0),
        "already_claimed": bool(out.get("already_claimed")),
        "reward": out.get("reward"),
        "celebrate": bool(out.get("celebrate")),
        "bonus": "season",
    })
    if out.get("snapshot"):
        payload["snapshot"] = _public_snap(out["snapshot"])
        payload["coins"] = payload["snapshot"].get("coins")
    if out.get("error"):
        payload["error"] = out["error"]
    return jsonify(payload)


def _events_payload(extra: dict | None = None) -> dict:
    data = live_events.events_state(g.player_id)
    if extra:
        data.update(extra)
    if data.get("snapshot"):
        data["snapshot"] = _public_snap(data["snapshot"])
        data.setdefault("coins", data["snapshot"].get("coins"))
    return data


@app.get("/api/events")
def api_events_get():
    return jsonify(_events_payload())


@app.post("/api/events/claim")
def api_events_claim():
    data = request.get_json(silent=True) or {}
    try:
        out = live_events.claim_prize(g.player_id, str(data.get("event_id") or ""))
    except live_events.EventError as exc:
        payload = _events_payload({
            "error": str(exc),
            "awarded": 0,
            "already_claimed": "already" in str(exc).lower(),
            "celebrate": False,
        })
        status = 429 if "already" in str(exc).lower() else 400
        return jsonify(payload), status
    payload = _events_payload({
        "awarded": int(out.get("awarded") or 0),
        "already_claimed": bool(out.get("already_claimed")),
        "celebrate": bool(out.get("celebrate")),
        "bonus": "event",
    })
    if out.get("snapshot"):
        payload["snapshot"] = _public_snap(out["snapshot"])
        payload["coins"] = payload["snapshot"].get("coins")
    # claim_prize already embeds snapshot via events_state + we re-fetch below if needed
    snap = None
    try:
        import ledger as _ledger
        snap = _ledger.snapshot(g.player_id)
    except Exception:
        snap = out.get("snapshot")
    if snap:
        payload["snapshot"] = _public_snap(snap)
        payload["coins"] = payload["snapshot"].get("coins")
    if out.get("error"):
        payload["error"] = out["error"]
    return jsonify(payload)


@app.post("/api/stripe/webhook")
def stripe_webhook():
    payload = request.get_data()
    if not STRIPE_ENABLED:
        return _json_error("Add a Stripe test key to enable the coin shop", 503)
    if not STRIPE_WEBHOOK_SECRET:
        return _json_error(
            "STRIPE_WEBHOOK_SECRET is not set. Run: stripe listen --forward-to "
            f"localhost:{PORT}/api/stripe/webhook",
            503,
        )
    sig = request.headers.get("Stripe-Signature", "")
    try:
        event = stripe.Webhook.construct_event(payload, sig, STRIPE_WEBHOOK_SECRET)
    except Exception as exc:
        return _json_error(f"Webhook signature verification failed: {exc}", 400)

    event_type = event.get("type") if isinstance(event, dict) else event["type"]
    obj = event["data"]["object"] if isinstance(event, dict) else event.data.object
    if hasattr(obj, "to_dict"):
        obj = obj.to_dict()
    elif not isinstance(obj, dict):
        obj = dict(obj)

    if event_type == "checkout.session.completed":
        try:
            credited, message, _snap = _credit_from_stripe_session(obj)
        except ValueError as exc:
            return jsonify({"received": True, "credited": False, "error": str(exc)}), 200
        return jsonify({"received": True, "credited": credited, "message": message})
    return jsonify({"received": True, "ignored": event_type})



def _to_coins_tree(obj):
    """Convert game-unit money fields to integer coins and drop _aud suffixes."""
    rename = {
        "raw_win_aud": "raw_win",
        "win_aud": "win",
        "jackpot_aud": "jackpot",
        "scatter_win_aud": "scatter_win",
        "bet_aud": "bet",
        "bet_per_line_aud": "bet_per_line",
        "gamble_aud": "gamble",
        "gamble_stake_aud": "gamble_stake",
        "gamble_payout_aud": "gamble_payout",
        "total_paid_aud": "win",
        "jackpot_paid_aud": "jackpot_paid",
        "last_win_aud": "last_win",
        "total_won_aud": "total_won",
        "total_bet_aud": "total_bet",
    }
    if isinstance(obj, list):
        return [_to_coins_tree(x) for x in obj]
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if k in rename:
                out[rename[k]] = game.to_coins(v) if isinstance(v, (int, float)) else _to_coins_tree(v)
            else:
                out[k] = _to_coins_tree(v)
        return out
    return obj


def _spin_payload(step: dict, settled: dict) -> dict:
    """Allow-listed player-facing fields only: never pool size, cap or max-win."""
    out = {
        "kind": step.get("kind", "spin"),
        "raw_win_aud": settled["raw_win_aud"],
        "win_aud": settled["paid_aud"],
        "jackpot_aud": settled["jackpot_aud"],
    }
    kind = out["kind"]
    if kind == "pick":
        out.update(picks=step["picks"], decoys=step["decoys"], tiles=step["tiles"])
    elif kind == "wheel":
        idx = settled.get("wheel_index", step["index"])
        jackpot = bool(settled.get("wheel_jackpot") or step.get("jackpot"))
        wedge = game.WHEEL_WEDGES[idx]
        out.update(
            wedges=step["wedges"], index=idx, jackpot=jackpot,
            angles=step.get("angles") or game.wheel_wedge_angles(),
            prize_mult=0 if jackpot else wedge.get("value", 0) if wedge["type"] == "mult" else 0,
            free_spins=step.get("free_spins", 0),
        )
    elif kind == "hold_spin":
        out.update(
            cells=step.get("cells"), values=step.get("values"),
            rounds=step.get("rounds"), filled=bool(step.get("filled")),
            grand=bool(step.get("grand")), grand_mult=step.get("grand_mult") or 0,
            coins_locked=step.get("coins_locked"),
        )
    elif step.get("mode") == "megaways":
        out.update(
            mode="megaways", stages=step["stages"], ways=step["ways"], cascades=step["cascades"],
            scatters=step["scatters"], scatter_pos=step["scatter_pos"], scatter_win_aud=step["scatter_win_aud"],
            free_spins_awarded=step["free_spins_awarded"], multiplier=step["multiplier"],
            multiplier_end=step["multiplier_end"],
            surprise_wilds=step.get("surprise_wilds") or [],
            coins=step.get("coins") or [],
            coin_count=step.get("coin_count") or 0,
        )
    else:
        out.update(
            mode="classic", grid=step["grid"], line_wins=step["line_wins"], scatters=step["scatters"],
            scatter_pos=step["scatter_pos"], scatter_win_aud=step["scatter_win_aud"],
            free_spins_awarded=step["free_spins_awarded"], multiplier=step["multiplier"],
            surprise_wilds=step.get("surprise_wilds") or [],
            coins=step.get("coins") or [],
            coin_count=step.get("coin_count") or 0,
        )
    return _to_coins_tree(out)


@app.post("/api/spin")
def api_spin():
    data = request.get_json(silent=True) or {}
    mode = str(data.get("mode") or "classic").lower()
    if mode not in game.MODES:
        return _json_error("Invalid mode")
    try:
        if mode == "megaways":
            bet_index = int(data.get("bet_index", 0))
            if not 0 <= bet_index < len(game.MW_BET_AUD):
                return _json_error("Invalid bet")
            total_bet = round(float(game.MW_BET_AUD[bet_index]), 2)
            lines, bpl = None, None
        else:
            lines = int(data.get("lines", 25))
            bpl_index = int(data.get("bet_per_line_index", 0))
            if lines not in game.LINE_OPTIONS or not 0 <= bpl_index < len(game.BET_PER_LINE_AUD):
                return _json_error("Invalid bet")
            bpl = float(game.BET_PER_LINE_AUD[bpl_index])
            total_bet = round(bpl * lines, 2)
    except (TypeError, ValueError):
        return _json_error("Invalid bet")

    play_id = data.get("play_id")
    rnd = game.play_megaways(total_bet) if mode == "megaways" else game.play_classic(bpl, lines)
    try:
        snap = ledger.settle_round(g.player_id, total_bet, rnd, "COIN", play_id=play_id)
    except ValueError as exc:
        return _json_error(str(exc))
    if "replay" in snap:
        # V66: this play_id already settled (the first reply was lost). Nothing is charged or paid again:
        # return the original outcome with the player's current balance.
        cur = _public_snap(ledger.snapshot(g.player_id))
        if snap["replay"] is None:
            return jsonify({**cur, "replayed": True, "pending": True})
        return jsonify({**snap["replay"], **cur, "replayed": True})

    steps = game.round_steps(rnd)
    payload = [_spin_payload(st, se) for st, se in zip(steps, snap["steps"])]
    n_games = len(rnd.get("minigames") or [])
    pub = _public_snap(snap)
    resp = jsonify(
        {
            "mode": mode,
            "lines": lines,
            "bet_per_line": game.to_coins(bpl) if bpl is not None else None,
            "bet": game.to_coins(total_bet),
            "base": payload[0],
            "minigames": payload[1:1 + n_games],
            "free_spins": payload[1 + n_games:],
            "jackpot_hit": snap["jackpot_hit"],
            "jackpot_paid": game.to_coins(snap["jackpot_paid_aud"]),
            "win": game.to_coins(snap["total_paid_aud"]),
            **pub,
        }
    )
    ledger.record_play_response(g.player_id, ledger.check_play_id(play_id), resp.get_json())
    return resp


@app.post("/api/gamble")
def api_gamble():
    data = request.get_json(silent=True) or {}
    choice = str(data.get("choice") or "").lower()
    try:
        snap = ledger.gamble(g.player_id, choice, game.draw_card)
    except ledger.GambleUnavailable as exc:
        out = _public_snap(ledger.snapshot(g.player_id))
        out["error"] = str(exc)
        out["gamble_closed"] = True
        return jsonify(out), 409
    except ValueError as exc:
        return _json_error(str(exc))
    out = _public_snap(snap)
    out.update(
        card=snap["card"],
        won=snap["won"],
        gamble_stake=game.to_coins(snap["gamble_stake_aud"]),
        gamble_payout=game.to_coins(snap["gamble_payout_aud"]),
        rounds_left=snap["rounds_left"],
    )
    return jsonify(out)


@app.post("/api/gamble/collect")
def api_gamble_collect():
    return jsonify(_public_snap(ledger.gamble_collect(g.player_id)))


@app.get("/api/jackpots")
def api_jackpots():
    return jsonify(ledger.progressive_public())


@app.post("/api/side/cancel")
def api_side_cancel():
    ledger.clear_side_session(g.player_id)
    return jsonify({**_public_snap(ledger.snapshot(g.player_id)), "session": None})


@app.get("/api/side/session")
def api_side_session():
    sess = ledger.side_session(g.player_id)
    if not sess:
        return jsonify({"session": None, **_public_snap(ledger.snapshot(g.player_id))})
    out = _public_snap(ledger.snapshot(g.player_id))
    out["session"] = sess
    return jsonify(out)


@app.get("/api/progressive/crystalcrown")
def api_crown_progressive():
    """Current Crown Jewels progressive (virtual coins, game id crystalcrown) and its published rules."""
    import reelgames

    state = ledger.crown_pool()
    return jsonify({"amount": state["amount"], "rules": reelgames.catalogue_block("crystalcrown")["jackpot_rules"]})


@app.get("/api/progressive/underworld")
def api_underworld_progressive():
    """Current Underworld Empire jackpots (virtual coins) and their published rules."""
    import underworld

    pools = ledger.underworld_pools()
    return jsonify({"pools": {tier: p["amount"] for tier, p in pools.items()}, "rules": underworld.rules()})


@app.post("/api/side/<game>")
def api_side(game: str):
    data = request.get_json(silent=True) or {}
    try:
        result = ledger.play_side(g.player_id, game, data)
    except ValueError as exc:
        return _json_error(str(exc), 400)
    snap = _public_snap(ledger.snapshot(g.player_id))
    snap["result"] = result
    # result already includes coins after the action
    if "coins" in result:
        snap["coins"] = result["coins"]
    return jsonify(snap)



@app.errorhandler(Exception)
def on_uncaught(exc):
    from werkzeug.exceptions import HTTPException

    if isinstance(exc, HTTPException):
        return exc
    errors.capture(exc)
    return _json_error("Something went wrong", 500)


def main() -> None:
    mode = "Stripe test coin shop enabled" if STRIPE_ENABLED else "no Stripe key — coin shop disabled"
    print(f"Crystal Casino SOCIAL · TEST MODE listening on http://0.0.0.0:{PORT}/ ({mode})")
    app.run(host="0.0.0.0", port=PORT, debug=False, use_reloader=False)


if __name__ == "__main__":
    main()
