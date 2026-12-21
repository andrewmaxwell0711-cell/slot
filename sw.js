// Crystal Casino V7 — offline graphics cache (guide section 5), extended allowlist.
// Network-first: the latest file is always used when online, and the cached copy only when the
// network fails. Only public static files are cached, plus the static app shell (index.html,
// which holds no player data) as an offline fallback for app routes. Never cached: /api/* (all
// game outcomes, coins and auth), legal pages, anything with an Authorization header, Range
// requests, private/no-store responses, and other origins (the Three.js CDN keeps its own
// HTTP cache).
const CACHE = "crystal-graphics-v18";

const STATIC_EXTENSIONS = /\.(css|js|mjs|webp|png|jpg|jpeg|svg|woff2|glb|ktx2|hdr|wasm|mp3|ogg|json|webmanifest)$/i;

// Root files served by Flask (see ALLOWED_STATIC in server/app.py). sw.js itself is excluded.
const ROOT_FILES = new Set([
    "/styles.css", "/fx.css", "/app.js", "/gems.js", "/lobby.js", "/casino.js", "/errors.js",
    "/settings.js", "/i18n.js", "/i18n-en.js", "/fx.js", "/clubs.js", "/season.js", "/events.js", "/albums.js", "/playtime.js", "/manifest.webmanifest"
]);

// App routes that all serve the same static index.html (SPA_PAGES in server/app.py).
const SHELL_ROUTE = /^\/(?:|home|lobby|games|slots|dragon|pharaoh|neon|profile|baccarat|keno|roulette|blackjack|poker|war|highcard|mines|scratch|dice|videopoker|threecard|clubs|season|events|albums)$/;
const SHELL_KEY = "/";

function isPublicAsset(pathname) {
    if (pathname.startsWith("/assets/")) return true;
    if (/^\/css\/[\w.-]+\.css$/.test(pathname)) return true;
    if (/^\/i18n\/[\w-]+\.json$/.test(pathname)) return true; // string catalogs (offline language support)
    return ROOT_FILES.has(pathname);
}

self.addEventListener("install", (event) => {
    // Precache the string catalogs so a language chosen online still works offline.
    const catalogs = ["/i18n/en.json", "/i18n/es.json", "/i18n/pt-BR.json", "/i18n/de.json"];
    event.waitUntil(caches.open(CACHE)
        .then((cache) => Promise.all(catalogs.map((u) => cache.add(u).catch(() => {}))))
        .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys
                .filter((key) => key.startsWith("crystal-graphics-") && key !== CACHE)
                .map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth")) return;
    if (request.mode === "navigate") {
        if (!SHELL_ROUTE.test(url.pathname)) return;
        event.respondWith((async () => {
            const cache = await caches.open(CACHE);
            try {
                const response = await fetch(request);
                if (response.ok && response.type === "basic") {
                    await cache.put(SHELL_KEY, response.clone()).catch(() => {});
                }
                return response;
            } catch (error) {
                return (await cache.match(SHELL_KEY)) ||
                    new Response("Crystal Casino is offline.", { status: 503, headers: { "Content-Type": "text/plain" } });
            }
        })());
        return;
    }
    if (request.headers.has("Authorization") || request.headers.has("Range")) return;
    if (!isPublicAsset(url.pathname) || !STATIC_EXTENSIONS.test(url.pathname)) return;

    event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        try {
            const response = await fetch(request);
            const control = response.headers.get("Cache-Control") || "";
            if (response.ok && response.type === "basic" && !/private|no-store/i.test(control)) {
                await cache.put(request, response.clone()).catch(() => {});
            }
            return response;
        } catch (error) {
            const cached = await cache.match(request);
            return cached || new Response("Asset unavailable offline", { status: 503 });
        }
    })());
});
