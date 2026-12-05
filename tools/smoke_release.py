"""Read-only HTTP smoke checks against an explicitly selected deployment (GET requests only).

    python tools/smoke_release.py http://127.0.0.1:8765 --pwa

Never point this at production by habit: choose the URL on purpose (local or staging).
No request places a bet or changes a balance.
"""
import argparse
import urllib.error
import urllib.parse
import urllib.request

p = argparse.ArgumentParser()
p.add_argument("base_url")
p.add_argument("--pwa", action="store_true", help="also check manifest, service worker and icons")
a = p.parse_args()
base = a.base_url.rstrip("/")
if urllib.parse.urlparse(base).scheme not in ("http", "https"):
    p.error("Use an HTTP(S) URL")

# path -> (expected content-type fragment)
paths = {
    "/": "text/html", "/styles.css": "text/css", "/css/core.css": "text/css", "/fx.css": "text/css",
    "/app.js": "javascript", "/casino.js": "javascript", "/settings.js": "javascript",
    "/lobby.js": "javascript", "/assets/graphics/roulette3d.js": "javascript",
    "/assets/graphics/lobby.js": "javascript", "/assets/audio/casinoAudio.js": "javascript",
}
if a.pwa:
    paths.update({"/sw.js": "javascript", "/manifest.webmanifest": "json",
                  "/assets/icons/icon-192.png": "image/png", "/assets/icons/icon-512.png": "image/png",
                  "/assets/icons/maskable-512.png": "image/png"})
failed = False
for path, expected in paths.items():
    try:
        with urllib.request.urlopen(base + path, timeout=15) as r:
            body = r.read(1)
            assert r.status == 200 and expected in r.headers.get("Content-Type", "").lower() and body, "unexpected status, MIME or empty body"
            if path == "/sw.js":
                assert "no-cache" in r.headers.get("Cache-Control", ""), "sw.js must be served no-cache"
                assert r.headers.get("Service-Worker-Allowed") == "/", "sw.js needs Service-Worker-Allowed: /"
        print("PASS", path)
    except (AssertionError, urllib.error.URLError, OSError) as e:
        failed = True
        print("FAIL", path, str(e))
raise SystemExit(int(failed))
