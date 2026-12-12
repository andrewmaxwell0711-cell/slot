/* Crystal Casino card albums: free collectibles, never sold. Every drop is decided on the server.
   Chrome 83 WebView safe: no top-level await, no ??=, no replaceChildren, no CSS inset. */
(function () {
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function CC() { return window.CrystalCasino; }
  function num(n) {
    if (CC() && CC().moneyShort) return CC().moneyShort(n);
    return Math.round(Number(n) || 0).toLocaleString("en-US");
  }
  function toast(msg, err) { if (CC() && CC().toast) CC().toast(msg, !!err); }
  function api(path, opts) {
    if (!CC() || !CC().api) return Promise.reject(new Error("Casino is still loading"));
    return CC().api(path, opts);
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function applySnap(res) {
    if (res && res.snapshot && CC() && CC().applySnapshot) CC().applySnapshot(res.snapshot);
  }
  function newKey() {
    try { if (window.crypto && window.crypto.randomUUID) return "a-" + window.crypto.randomUUID(); } catch (e) { /* fall through */ }
    return "a-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  function ensureCss() {
    if (document.querySelector('link[data-view-css="css/albums.css"]')) return;
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = "css/albums.css"; l.setAttribute("data-view-css", "css/albums.css");
    document.head.appendChild(l);
  }
  /* Light motion only: honours Reduce effects / OS reduced motion and the Graphics quality setting. */
  function lowMotion() {
    const html = document.documentElement;
    if (html.classList.contains("reduce-motion")) return true;
    const q = html.dataset.crystalQuality;
    return q === "low";
  }

  let state = null;
  let tab = "crystals";
  let offerKey = newKey();
  let busy = false;

  function cat() { return (state && state.catalog) || {}; }
  function cardById(id) {
    const albums = cat().albums || [];
    for (let i = 0; i < albums.length; i++) {
      const sets = albums[i].sets;
      for (let j = 0; j < sets.length; j++) {
        for (let k = 0; k < sets[j].cards.length; k++) if (sets[j].cards[k].id === id) return sets[j].cards[k];
      }
    }
    return null;
  }
  function art(c, cls) {
    const tint = c.tint ? ' style="filter:hue-rotate(' + Number(c.tint) + 'deg)"' : "";
    return '<img class="' + (cls || "") + '" src="' + esc(c.art) + '" alt="" width="96" height="96" loading="lazy" decoding="async"' + tint + ">";
  }

  /* ---- badges (lobby button, home banner) from the wallet snapshot ---- */
  function setBadges(b) {
    if (!b) return;
    const n = Number(b.unseen) || 0;
    const label = n ? String(n > 9 ? "9+" : n) : (b.daily ? "1" : "");
    if (label) ensureCss();
    $$(".js-album-badge").forEach((el) => {
      el.textContent = label;
      el.hidden = !label;
      el.setAttribute("aria-label", n ? n + " new card" + (n === 1 ? "" : "s") : (b.daily ? "Free daily cards ready" : ""));
    });
  }
  window.addEventListener("crystal:albums", (e) => setBadges(e.detail));

  /* ---- album page ---- */
  async function load() {
    ensureCss();
    const data = await api("/api/albums");
    state = data;
    render();
    try { window.scrollTo(0, 0); } catch (e) { /* layout only */ }
    if (state && state.unseen && state.unseen.length) reveal(state.unseen);
    return data;
  }

  function rewardBtn(rid, r, label) {
    if (!r) return "";
    if (r.claimed) return '<span class="album-claimed">Claimed ' + num(r.amount) + " free coins</span>";
    if (r.complete) return '<button type="button" class="btn btn-gold js-album-claim" data-reward="' + esc(rid) + '">Claim ' + num(r.amount) + " free coins</button>";
    return '<span class="album-reward-note">' + esc(label) + ": " + num(r.amount) + " free coins</span>";
  }

  function cardHtml(c, owned) {
    const n = owned[c.id] || 0;
    const spare = n > 1 ? '<span class="album-spare" title="Spare copies you can swap">+' + (n - 1) + "</span>" : "";
    return '<li class="album-card rarity-' + esc(c.rarity) + (n ? " is-owned" : " is-missing") + '">' +
      '<div class="album-art">' + art(c) + (n ? "" : '<span class="album-q" aria-hidden="true">?</span>') + spare + "</div>" +
      '<div class="album-name">' + esc(c.name) + "</div>" +
      '<div class="album-rarity">' + esc(c.label || c.rarity) + (n ? "" : " · missing") + "</div></li>";
  }

  function oddsHtml() {
    const o = cat().odds || {};
    const sw = cat().swaps || {};
    const rows = (o.rarities || []).map((r) =>
      "<tr><td>" + esc(r.label) + "</td><td>" + r.percent + "%</td><td>" + r.cards + "</td><td>" + r.per_card_percent + "%</td></tr>").join("");
    return '<details class="album-odds clubs-card" id="album-odds"><summary>Drop odds and rules</summary>' +
      "<p>" + esc(o.note || "") + "</p>" +
      '<table class="album-odds-table"><thead><tr><th>Rarity</th><th>Chance per card</th><th>Cards</th><th>Each card</th></tr></thead><tbody>' + rows + "</tbody></table>" +
      "<p>Complete a set for " + num((cat().albums && cat().albums[0] && cat().albums[0].sets[0].reward) || 0) + " free coins and a whole album for " +
      num((cat().albums && cat().albums[0] && cat().albums[0].reward) || 0) + " free coins, once per season. A new season starts a fresh album.</p>" +
      "<p>Swaps: " + esc(sw.rule || "") + " Up to " + esc(sw.daily_cap) + " swaps a day; offers last " + esc(sw.expiry_hours) + " hours.</p>" +
      "<p>Cards can't be bought or sold and have no cash value. There are no card packs for sale.</p></details>";
  }

  function render() {
    const root = $("#albums-body");
    if (!root || !state) return;
    if (state.available === false) {
      root.innerHTML = '<div class="clubs-card"><p class="hint">Card albums are not available on this database yet.</p></div>';
      return;
    }
    const owned = state.owned || {};
    const rewards = state.rewards || {};
    const albums = cat().albums || [];
    if (!albums.some((a) => a.id === tab) && albums.length) tab = albums[0].id;
    const tabs = albums.map((a) => {
      const all = a.sets.reduce((acc, s) => acc.concat(s.cards), []);
      const have = all.filter((c) => owned[c.id]).length;
      return '<button type="button" role="tab" class="album-tab' + (a.id === tab ? " is-on" : "") + '" data-album="' + esc(a.id) + '" aria-selected="' + (a.id === tab) + '">' +
        '<img src="' + esc(a.icon) + '" alt="" width="28" height="28"><span>' + esc(a.name) + "</span><small>" + have + "/" + all.length + "</small></button>";
    }).join("");
    const album = albums.filter((a) => a.id === tab)[0];
    let body = "";
    if (album) {
      const sets = album.sets.map((s) => {
        const have = s.cards.filter((c) => owned[c.id]).length;
        const rid = "set:" + s.id;
        return '<section class="album-set clubs-card" aria-labelledby="set-' + esc(s.id) + '">' +
          '<div class="album-set-head"><h3 id="set-' + esc(s.id) + '">' + esc(s.name) + "</h3>" +
          '<span class="album-count">' + have + "/" + s.cards.length + "</span></div>" +
          '<div class="album-track" role="progressbar" aria-valuemin="0" aria-valuemax="' + s.cards.length + '" aria-valuenow="' + have + '"><span style="width:' + Math.round(have / s.cards.length * 100) + '%"></span></div>' +
          '<ul class="album-grid">' + s.cards.map((c) => cardHtml(c, owned)).join("") + "</ul>" +
          '<div class="album-set-foot">' + rewardBtn(rid, rewards[rid], "Set reward") + "</div></section>";
      }).join("");
      const arid = "album:" + album.id;
      body = sets + '<div class="clubs-card album-complete"><h3>' + esc(album.name) + " album</h3>" +
        "<p class=\"hint\">Fill all three sets to finish the album.</p>" + rewardBtn(arid, rewards[arid], "Album reward") + "</div>";
    }
    const daily = state.daily || {};
    const dailyHtml = daily.available
      ? '<button type="button" class="btn btn-gold" id="btn-album-daily">Get today\'s ' + esc(daily.cards) + " free cards</button>"
      : '<p class="hint album-daily-done">Today\'s free cards are collected. The next free drop is after midnight, Australia/Perth.</p>';
    const s = state.season || {};
    const sw = state.swaps || {};
    root.innerHTML =
      '<div class="clubs-card album-hero">' +
        '<div class="album-hero-top"><div><h3>' + esc(s.title || "Season") + "</h3>" +
        '<p class="club-meta">Album ends ' + esc(s.ends_at_label || "") + "</p></div>" +
        '<div class="album-total"><strong>' + esc(state.collected) + "</strong>/" + esc(state.total) + "<small>cards</small></div></div>" +
        dailyHtml +
        '<p class="club-meta">Cards from play today: ' + esc(state.play_drops_today) + "/" + esc((cat().odds || {}).play_daily_cap) + ". " +
        (sw.in_club ? '<a href="#/clubs">Swap spares with your club</a>' : '<a href="#/clubs">Join a club to swap spare cards</a>') + "</p>" +
      "</div>" +
      '<div class="album-tabs" role="tablist" aria-label="Albums">' + tabs + "</div>" +
      body + oddsHtml() +
      '<p class="club-legal">' + esc(cat().legal || "") + "</p>";
    bind(root);
  }

  function bind(root) {
    $$(".album-tab", root).forEach((b) => b.addEventListener("click", () => { tab = b.getAttribute("data-album"); render(); }));
    const d = $("#btn-album-daily", root);
    if (d) d.addEventListener("click", () => onDaily(d));
    $$(".js-album-claim", root).forEach((b) => b.addEventListener("click", () => onClaim(b)));
  }

  async function call(path, body, btn) {
    if (busy) return null;
    busy = true;
    if (btn) btn.disabled = true;
    try {
      const res = await api(path, { method: "POST", body: JSON.stringify(body || {}) });
      applySnap(res);
      if (res && res.catalog) state = res;
      return res;
    } catch (e) {
      if (e && e.data && e.data.catalog) state = e.data;
      toast((e && e.message) || "Something went wrong", true);
      return null;
    } finally {
      busy = false;
      if (btn) btn.disabled = false;
    }
  }

  async function onDaily(btn) {
    const res = await call("/api/albums/daily", {}, btn);
    render();
    if (res && res.unseen && res.unseen.length) reveal(res.unseen);
    else if (res && res.already_claimed) toast("Today's free cards are already collected.");
  }

  async function onClaim(btn) {
    const res = await call("/api/albums/claim", { reward_id: btn.getAttribute("data-reward") }, btn);
    render();
    if (res) toast(res.awarded ? num(res.awarded) + " free coins added. Virtual coins, no cash value." : "Already claimed.");
  }

  /* ---- reveal: one card at a time, a short flip; static when motion is reduced ---- */
  function reveal(items) {
    let host = $("#album-reveal");
    if (!host) {
      host = document.createElement("div");
      host.id = "album-reveal";
      host.className = "album-reveal";
      host.setAttribute("role", "dialog");
      host.setAttribute("aria-modal", "true");
      host.setAttribute("aria-label", "New album cards");
      document.body.appendChild(host);
    }
    const list = items.slice(0, 30);
    let i = 0;
    const still = lowMotion();
    function show() {
      const it = list[i];
      const c = cardById(it.card_id);
      if (!c) { done(); return; }
      const src = { play: "From play", daily: "Free daily cards", swap: "From a club swap" }[it.source] || "New card";
      host.hidden = false;
      host.innerHTML =
        '<div class="album-reveal-box">' +
          '<p class="album-reveal-src">' + esc(src) + " · " + (i + 1) + " of " + list.length + "</p>" +
          '<div class="album-flip' + (still ? " is-still" : "") + '"><div class="album-flip-inner">' +
            '<div class="album-face album-back" aria-hidden="true"></div>' +
            '<div class="album-face album-front rarity-' + esc(c.rarity) + '">' + art(c) +
              "<strong>" + esc(c.name) + "</strong><span>" + esc(c.label || c.rarity) + (it.new ? " · New!" : " · Spare for swaps") + "</span></div>" +
          "</div></div>" +
          '<div class="clubs-actions">' +
            (i < list.length - 1 ? '<button type="button" class="btn btn-gold js-reveal-next">Next card</button>' : "") +
            '<button type="button" class="btn ' + (i < list.length - 1 ? "btn-outline" : "btn-gold") + ' js-reveal-done">' + (i < list.length - 1 ? "Skip" : "Done") + "</button>" +
          "</div>" +
        "</div>";
      const flip = $(".album-flip", host);
      if (!still && flip) requestAnimationFrame(() => requestAnimationFrame(() => flip.classList.add("is-open")));
      else if (flip) flip.classList.add("is-open");
      const next = $(".js-reveal-next", host);
      if (next) { next.addEventListener("click", () => { i += 1; show(); }); next.focus(); }
      const fin = $(".js-reveal-done", host);
      fin.addEventListener("click", done);
      if (!next) fin.focus();
    }
    function done() {
      host.hidden = true;
      host.innerHTML = "";
      const upto = list.length ? list[list.length - 1].id : 0;
      api("/api/albums/seen", { method: "POST", body: JSON.stringify({ upto: upto }) })
        .then((b) => setBadges(b)).catch(() => { /* badge only */ });
      if (state) state.unseen = [];
    }
    host.onkeydown = (e) => { if (e.key === "Escape") done(); };
    show();
  }

  /* ---- swaps inside Clubs ---- */
  function swapRow(sw, owned) {
    const g = cardById(sw.give), w = cardById(sw.want);
    if (!g || !w) return "";
    const pair = '<div class="swap-pair"><span class="swap-card rarity-' + esc(g.rarity) + '">' + art(g) + esc(g.name) + "</span>" +
      '<span class="swap-arrow" aria-hidden="true">&#8644;</span>' +
      '<span class="swap-card rarity-' + esc(w.rarity) + '">' + art(w) + esc(w.name) + "</span></div>";
    if (sw.mine) {
      return '<li class="swap-item">' + '<div class="club-meta">Your offer: you give ' + esc(g.name) + ", you want " + esc(w.name) + "</div>" + pair +
        '<button type="button" class="btn btn-outline js-swap-cancel" data-id="' + esc(sw.id) + '">Withdraw</button></li>';
    }
    const why = sw.can_accept ? "" : '<div class="club-meta">You need a spare ' + esc(w.name) + " to accept.</div>";
    return '<li class="swap-item">' + '<div class="club-meta">' + esc(sw.from) + " offers " + esc(g.name) + (sw.need_it ? " (you need it)" : "") + " for your " + esc(w.name) + "</div>" + pair + why +
      '<button type="button" class="btn btn-gold js-swap-accept" data-id="' + esc(sw.id) + '"' + (sw.can_accept ? "" : " disabled") + ">Swap</button></li>";
  }

  function swapsHtml() {
    const st = state || {};
    if (st.available === false) return "";
    const owned = st.owned || {};
    const sw = st.swaps || {};
    const rules = (cat().swaps || {});
    const spares = Object.keys(st.spares || {}).map(cardById).filter(Boolean);
    const giveOpts = spares.map((c) => '<option value="' + esc(c.id) + '" data-rarity="' + esc(c.rarity) + '">' + esc(c.name) + " (" + esc(c.label) + ", +" + st.spares[c.id] + ")</option>").join("");
    const offers = (sw.club || []).map((x) => swapRow(x, owned)).join("") || '<li class="hint">No swap offers from clubmates right now.</li>';
    const mine = (sw.mine || []).map((x) => swapRow(x, owned)).join("");
    return '<div class="clubs-card swaps-card" id="club-swaps">' +
      "<h3>Album card swaps</h3>" +
      '<p class="hint">Swap a spare card for one you need with a clubmate. Free, spare cards only, same rarity. ' +
      "Up to " + esc(rules.daily_cap) + " swaps a day. Cards have no cash value and can't be bought or sold. " +
      '<a href="#/albums">Open albums</a></p>' +
      '<ul class="swap-list">' + offers + "</ul>" +
      (mine ? '<h4>Your open offers</h4><ul class="swap-list">' + mine + "</ul>" : "") +
      "<h4>Offer a spare</h4>" +
      (giveOpts
        ? '<label for="swap-give">Give</label><select id="swap-give">' + giveOpts + "</select>" +
          '<label for="swap-want">Ask for</label><select id="swap-want"></select>' +
          '<div class="clubs-actions"><button type="button" class="btn btn-gold" id="btn-swap-offer">Post offer</button></div>'
        : '<p class="hint">You have no spare cards yet. Spares come from play and the free daily cards.</p>') +
      "</div>";
  }

  function fillWant(root) {
    const give = $("#swap-give", root), want = $("#swap-want", root);
    if (!give || !want) return;
    const g = cardById(give.value);
    const owned = (state && state.owned) || {};
    const opts = [];
    (cat().albums || []).forEach((a) => a.sets.forEach((s) => s.cards.forEach((c) => {
      if (g && c.rarity === g.rarity && c.id !== g.id) opts.push({ c: c, need: !owned[c.id] });
    })));
    opts.sort((x, y) => (y.need ? 1 : 0) - (x.need ? 1 : 0));
    want.innerHTML = opts.map((o) => '<option value="' + esc(o.c.id) + '">' + esc(o.c.name) + (o.need ? " (missing)" : "") + "</option>").join("");
  }

  async function renderSwaps(slot) {
    if (!slot) return;
    ensureCss();
    try {
      state = await api("/api/albums");
    } catch (e) {
      slot.innerHTML = "";
      return;
    }
    if (!state || !state.swaps || !state.swaps.in_club) { slot.innerHTML = ""; return; }
    rerender(slot);
  }
  function rerender(slot) {
    slot.innerHTML = swapsHtml();
    renderSwapsBind(slot);
  }
  function renderSwapsBind(slot) {
    // Bind after a local re-render (no extra network round trip).
    fillWant(slot);
    const give = $("#swap-give", slot);
    if (give) give.addEventListener("change", () => fillWant(slot));
    const offer = $("#btn-swap-offer", slot);
    if (offer) offer.addEventListener("click", async () => {
      const res = await call("/api/albums/swaps/offer", { give: $("#swap-give", slot).value, want: $("#swap-want", slot).value, key: offerKey }, offer);
      if (res) { offerKey = newKey(); toast(res.replayed ? "Offer already posted." : "Swap offer posted to your club."); }
      rerender(slot);
    });
    $$(".js-swap-accept", slot).forEach((b) => b.addEventListener("click", async () => {
      const res = await call("/api/albums/swaps/accept", { swap_id: b.getAttribute("data-id") }, b);
      if (res) toast("Swap done. Check your album.");
      rerender(slot);
      if (res && res.unseen && res.unseen.length) reveal(res.unseen);
    }));
    $$(".js-swap-cancel", slot).forEach((b) => b.addEventListener("click", async () => {
      const res = await call("/api/albums/swaps/cancel", { swap_id: b.getAttribute("data-id") }, b);
      if (res) toast("Offer withdrawn.");
      rerender(slot);
    }));
  }

  /* Opening #/albums directly: the router may run before this deferred script, so load once the page is ready. */
  function autoload() {
    if ((location.hash || "").replace(/^#/, "") === "/albums" && !state) load().catch(() => { /* toasts on action */ });
  }
  if (document.readyState === "complete") setTimeout(autoload, 0);
  else window.addEventListener("load", () => setTimeout(autoload, 0));

  window.CrystalAlbums = { load: load, render: render, renderSwaps: renderSwaps, setBadges: setBadges };
})();
