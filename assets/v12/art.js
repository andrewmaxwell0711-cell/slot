// Crystal Casino V12 art-style bridge (classic script, window.CrystalArt).
// Premium = the art the game already ships; "Crystal flat" = the V12 procedural pack in /assets/v12.
// Presentation only: it maps *existing* server ids (card rank/suit, chip value, gem id) to image URLs.
// It never changes a symbol id, paytable, outcome or what the server revealed, and it has no way to
// turn a hidden card into a face: hidden cards only ever get the shared card back.
(function () {
  "use strict";
  var BASE = "/assets/v12/";
  var SUIT = { hearts: "H", diamonds: "D", clubs: "C", spades: "S" };
  var RANK = { A: 1, J: 1, Q: 1, K: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1 };
  // Explicit mapping from the 7 server gem ids to V12 art. Two of them have derived files (see NOTICE.md).
  // wild / scatter / shard / coin / greentea have no V12 equivalent and always keep their own art.
  var GEM = { amethyst: "amethyst", emerald: "emerald", ruby: "ruby", sapphire: "sapphire", quartz: "diamond", citrine: "gold", topaz: "topaz" };
  // Seven chip values on six colours + one derived gold chip; the value is drawn by the app, never baked in.
  var CHIP = { 100: "ivory", 500: "blue", 1000: "green", 5000: "red", 10000: "purple", 25000: "black", 50000: "gold" };
  var TILE = { slots: "slots", baccarat: "baccarat", blackjack: "blackjack", keno: "keno", roulette: "roulette", poker: "poker" };
  var cached = null;

  function resolve() {
    var S = window.CrystalSettings;
    try { return S && S.resolveArtStyle ? S.resolveArtStyle(S.load()) : "premium"; } catch (e) { return "premium"; }
  }
  function style() { return cached || (cached = resolve()); }
  function flat() { return style() === "flat"; }
  function refresh() {
    var before = cached;
    cached = null;
    var now = style();
    document.documentElement.setAttribute("data-art", now);
    if (before !== now) window.dispatchEvent(new CustomEvent("crystal:artstyle", { detail: { style: now } }));
    return now;
  }

  function cardURL(rank, suit) {
    var s = SUIT[suit]; rank = String(rank);
    return s && RANK[rank] ? BASE + "cards/" + rank + s + ".webp" : null;
  }
  function backURL() { return BASE + "cards/back.webp"; }
  function chipURL(n) { return CHIP[n] ? BASE + "chips/" + CHIP[n] + ".webp" : null; }
  function gemURL(id) { return GEM[id] ? BASE + "symbols/" + GEM[id] + ".webp" : null; }
  function tileURL(id) { return TILE[id] ? BASE + "lobby/" + TILE[id] + ".webp" : null; }

  // ---- Fallback: when a current (Premium) image fails to load, show the V12 one instead. Once per image. ----
  function fallbackFor(src) {
    var path;
    try { path = new URL(src, location.href).pathname; } catch (e) { return null; }
    var m;
    if ((m = /^\/assets\/symbols\/([a-z]+?)(?:-(?:128|512))?\.webp$/.exec(path))) return gemURL(m[1]);
    if ((m = /^\/assets\/chips\/chip-(\d+)(?:-128)?\.webp$/.exec(path))) return chipURL(Number(m[1]));
    if (/^\/assets\/cards\/back(?:-sm)?\.webp$/.test(path)) return backURL();
    if ((m = /^\/assets\/tiles\/([a-z]+?)(?:-sm)?\.webp$/.exec(path))) return tileURL(m[1]);
    return null;
  }
  function recover(img) {
    if (!img || img.tagName !== "IMG" || img.dataset.v12Fallback) return;
    var alt = fallbackFor(img.currentSrc || img.src);
    if (!alt) return;
    img.dataset.v12Fallback = "1";
    img.removeAttribute("srcset");
    img.src = alt;
  }
  document.addEventListener("error", function (ev) { recover(ev.target); }, true);
  // Images in the static HTML can fail before this deferred script runs: sweep those once.
  function sweep() {
    Array.prototype.forEach.call(document.images, function (img) { if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) recover(img); });
  }
  sweep();
  window.addEventListener("load", sweep);

  // ---- Chip value overlay (V12 chips carry no number). Always says COINS. ----
  function chipLabel(n) { return n >= 1000 ? (n / 1000) + "K" : String(n); }
  function chipFaceHTML(n) {
    return '<span class="chip-flat-value" aria-hidden="true"><b>' + chipLabel(n) + "</b> <i>" + (window.t ? window.t("ui.coins") : "COINS") + "</i></span>";
  }

  // ---- Loading screen + preloader (V12 loader.js) for the first load ----
  function preloadList(isFlat) {
    var list = ["icons/icon-192.png"];
    if (!isFlat) return list;
    list.push("cards/back.webp", "textures/felt.webp");
    Object.keys(CHIP).forEach(function (n) { list.push("chips/" + CHIP[n] + ".webp"); });
    Object.keys(GEM).forEach(function (id) { list.push("symbols/" + GEM[id] + ".webp"); });
    return list;
  }
  function premiumList() {
    return ["/assets/cards/back.webp", "/assets/cards/royal-A.webp", "/assets/cards/royal-K.webp", "/assets/cards/royal-Q.webp", "/assets/cards/royal-J.webp"];
  }
  function startLoading() {
    var host = document.getElementById("splash");
    import(BASE + "loader.js").then(function (L) {
      var visible = host && !host.hidden && getComputedStyle(host).display !== "none";
      var screen = null;
      if (visible) {
        host.classList.add("splash-v12");
        screen = L.mountLoadingScreen(host);
      }
      var isFlat = flat();
      var v12 = preloadList(isFlat);
      var own = isFlat ? [] : premiumList();
      var total = v12.length + own.length, done = 0;
      var tick = function () { done += 1; if (screen) screen.progress(done, total); };
      var jobs = [L.preloadAssets(v12, tick)];
      own.forEach(function (u) {
        jobs.push(new Promise(function (res) { var i = new Image(); i.onload = i.onerror = function () { tick(); res(); }; i.src = u; }));
      });
      var finish = function () {
        if (!screen) return;
        screen.progress(1, 1);
        var s = screen; screen = null;
        // Remove the card once the app's own splash is dismissed (it owns the timing), never later than 6 s.
        var gone = function () { s.dispose(); if (host) host.classList.remove("splash-v12"); };
        if (!host || host.hidden || host.classList.contains("is-done")) { gone(); return; }
        var mo = new MutationObserver(function () { if (host.hidden || host.classList.contains("is-done")) { mo.disconnect(); gone(); } });
        mo.observe(host, { attributes: true, attributeFilter: ["class", "hidden"] });
        setTimeout(function () { mo.disconnect(); gone(); }, 6000);
      };
      Promise.allSettled(jobs).then(finish, finish);
    }).catch(function () { /* the built-in splash simply stays */ });
  }

  window.CrystalArt = {
    style: style, flat: flat, refresh: refresh,
    card: cardURL, cardBack: backURL, chip: chipURL, gem: gemURL, tile: tileURL,
    chipFaceHTML: chipFaceHTML, fallbackFor: fallbackFor,
    maps: { gem: GEM, chip: CHIP },
  };
  window.addEventListener("crystal:graphics", refresh);
  refresh();
  startLoading();
})();
