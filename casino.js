/**
 * Crystal Casino v7 shell: home, game floor, hash routing, and full-screen tables.
 * Outcomes come from the server; this file only animates them. Coins have no cash value.
 */
(() => {
  "use strict";

  function resLabel(r) {
    var k = "casino.res_" + String(r).toLowerCase();
    return window.CCI18N && window.CCI18N.has(k) ? window.t(k) : r;
  }

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const CC = () => window.CrystalCasino;

  const REDS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
  const WHEEL = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
  const CHIPS = [100, 500, 1000, 5000, 10000, 25000, 50000];
  const SUIT = { hearts: "♥", diamonds: "♦", clubs: "♣", spades: "♠" };

  const TILES = [
    // V53-V57 next-generation reel games (assets/nextgen/reels, server/reelgames.py)
    { id: "lucky777", name: "Lucky 777 Classic", cat: "Next-Gen Slots", tag: "3 mechanical reels · 5 lines · 94.5% RTP", glyph: "7", art: "/assets/tiles/lucky777.webp", artSm: "/assets/tiles/lucky777-sm.webp", ribbon: "new", ribbonLabel: "NEW" },
    { id: "pharaohfortune", name: "Pharaoh's Fortune", cat: "Next-Gen Slots", tag: "5 reels · 10 lines · free spins ×3 · 95.0% RTP", glyph: "☥", art: "/assets/tiles/pharaohfortune.webp", artSm: "/assets/tiles/pharaohfortune-sm.webp", ribbon: "new", ribbonLabel: "NEW" },
    { id: "crystalcrown", name: "Crown Jewels", cat: "Next-Gen Slots", tag: "Progressive · 20 lines · 95.0% RTP", glyph: "♛", art: "/assets/tiles/crystalcrown.webp", artSm: "/assets/tiles/crystalcrown-sm.webp", ribbon: "new", ribbonLabel: "NEW" },
    { id: "underworld", name: "Underworld Empire", cat: "Story Slots", tag: "Interactive story · 50 lines · free spins · Empire Jackpots · 95.1% RTP", glyph: "♠", art: "/assets/tiles/underworld.webp", artSm: "/assets/tiles/underworld-sm.webp", ribbon: "new", ribbonLabel: "NEW" },
    { id: "reactorx", name: "Reactor X", cat: "Next-Gen Slots", tag: "6 reels · 2–7 rows · up to 117,649 ways · 94.9% RTP", glyph: "Ω", art: "/assets/tiles/reactorx.webp", artSm: "/assets/tiles/reactorx-sm.webp", ribbon: "new", ribbonLabel: "NEW" },
    { id: "slots", name: t("ui.crystal_slots"), cat: t("casino.slots"), tag: t("casino.megaways_25_line_classic_95_rtp"), glyph: "💎", art: "/assets/tiles/slots.webp", artSm: "/assets/tiles/slots-sm.webp", ribbon: "hot", ribbonLabel: t("ui.hot") },
    { id: "dragon", name: t("ui.dragon_s_gold"), cat: t("casino.slots"), tag: t("casino.imperial_dragons_same_95_slot_engine"), glyph: "🐉", art: "/assets/tiles/dragon.webp", artSm: "/assets/tiles/dragon-sm.webp", ribbon: "new", ribbonLabel: t("ui.new") },
    { id: "pharaoh", name: t("casino.pharaoh_s_sun"), cat: t("casino.slots"), tag: t("casino.temple_of_ra_same_95_slot"), glyph: "☀", art: "/assets/tiles/pharaoh.webp", artSm: "/assets/tiles/pharaoh-sm.webp", ribbon: "new", ribbonLabel: t("ui.new") },
    { id: "neon", name: t("casino.neon_nights"), cat: t("casino.slots"), tag: t("casino.cyber_city_neon_same_95_slot"), glyph: "🌃", art: "/assets/tiles/neon.webp", artSm: "/assets/tiles/neon-sm.webp", ribbon: "new", ribbonLabel: t("ui.new") },
    { id: "baccarat", name: t("ui.baccarat"), cat: t("casino.table_games"), tag: t("casino.punto_banco_banker_5_commission"), glyph: "🎴", art: "/assets/tiles/baccarat.webp", artSm: "/assets/tiles/baccarat-sm.webp", ribbon: "new", ribbonLabel: t("ui.new") },
    { id: "keno", name: t("ui.keno"), cat: t("casino.instant_mini"), tag: t("casino.pick_1_10_20_drawn_92"), glyph: "🔮", art: "/assets/tiles/keno.webp", artSm: "/assets/tiles/keno-sm.webp", ribbon: "new", ribbonLabel: t("ui.new") },
    { id: "roulette", name: t("ui.european_roulette"), cat: t("casino.table_games"), tag: t("casino.single_zero_2_70_house_edge"), glyph: "🎡", art: "/assets/tiles/roulette.webp", artSm: "/assets/tiles/roulette-sm.webp" },
    { id: "blackjack", name: t("casino.blackjack"), cat: t("casino.card_games"), tag: t("casino.3_2_stand_soft_17_6"), glyph: "🂡", art: "/assets/tiles/blackjack.webp", artSm: "/assets/tiles/blackjack-sm.webp", ribbon: "hot", ribbonLabel: t("ui.hot") },
    { id: "poker", name: t("casino.poker"), cat: t("casino.card_games"), tag: t("casino.video_poker_three_card_poker"), glyph: "♠", art: "/assets/tiles/poker.webp", artSm: "/assets/tiles/poker-sm.webp" },
    { id: "war", name: t("casino.casino_war"), cat: t("casino.card_games"), tag: t("casino.higher_card_wins_war_on_a"), glyph: "⚔", art: "/assets/tiles/war.webp", artSm: "/assets/tiles/war-sm.webp", ribbon: "new", ribbonLabel: t("ui.new") },
    { id: "highcard", name: t("casino.high_card"), cat: t("casino.card_games"), tag: t("casino.higher_card_1_1_tie_push"), glyph: "🃏", art: "/assets/tiles/highcard.webp", artSm: "/assets/tiles/highcard-sm.webp" },
    { id: "mines", name: t("casino.crystal_mines"), cat: t("casino.instant_mini"), tag: t("casino.cash_out_anytime_4_house_edge"), glyph: "◆", art: "/assets/tiles/mines.webp", artSm: "/assets/tiles/mines-sm.webp" },
    { id: "scratch", name: t("casino.dragon_scratch"), cat: t("casino.instant_mini"), tag: t("casino.scratch_card_95_rtp"), glyph: "🐉", art: "/assets/tiles/scratch.webp", artSm: "/assets/tiles/scratch-sm.webp" },
    { id: "dice", name: t("casino.lucky_dice"), cat: t("casino.instant_mini"), tag: t("casino.2d6_duel_tie_is_a_push"), glyph: "🎲", art: "/assets/tiles/dice.webp", artSm: "/assets/tiles/dice-sm.webp", ribbon: "new", ribbonLabel: t("ui.new") },
  ];
  const CATS = ["Story Slots", "Next-Gen Slots", t("casino.slots"), t("casino.table_games"), t("casino.card_games"), t("casino.instant_mini")];
  const FEATURED = ["lucky777", "reactorx", "pharaohfortune", "crystalcrown"];

  const JOB_PAYS = [
    [t("casino.royal_flush"), "800×"], [t("casino.straight_flush"), "50×"], [t("casino.four_of_a_kind"), "25×"],
    [t("casino.full_house"), "9×"], [t("casino.flush"), "6×"], [t("casino.straight"), "4×"],
    [t("casino.three_of_a_kind"), "3×"], [t("casino.two_pair"), "2×"], [t("casino.jacks_or_better"), "1×"],
  ];

  let chip = 1000;
  let busy = false;
  let currentPath = "/home";
  let rouletteBets = [];
  let lastRoulette = [];
  let rouletteHistory = [];
  let lastBJ = 1000;
  let minesCount = 3;
  let vpHolds = [false, false, false, false, false];
  let tcpAnte = 1000;
  let tcpPP = 0;
  let baccaratBets = { player: 0, banker: 0, tie: 0, player_pair: 0, banker_pair: 0 };
  let baccaratRoad = [];
  let kenoPicks = [];
  let kenoCount = 5;

  function money(n) { return CC() ? CC().money(n) : String(n); }
  // V8: neutral presentation sounds (assets/audio). Called only after the server outcome is
  // revealed in the animation; the same 'result' sound plays for wins, losses and pushes.
  function audioPlay(name) { try { if (window.CrystalAudio) window.CrystalAudio.play(name); } catch (e) { /* sound only */ } }
  function sfx(name, ...a) { const s = CC() && CC().sfx; if (s && s[name]) s[name](...a); }
  function toast(msg, err) { if (CC() && CC().toast) CC().toast(msg, err); }
  async function api(path, body) {
    // V66: paid table actions go through playApi (play_id + one safe retry); other calls are plain posts.
    if (/^\/api\/side\/(?!cancel$)/.test(path) && CC().playApi) return CC().playApi(path, body);
    return CC().api(path, { method: "POST", body: JSON.stringify(body || {}) });
  }
  function applyCoins(res) { if (res && CC() && CC().applySnapshot) CC().applySnapshot(res); }

  function parsePath() {
    const raw = (location.hash || "").replace(/^#/, "");
    let path = raw.startsWith("/") ? raw : (raw ? "/" + raw : "");
    if (!path || path === "/") {
      const pn = (location.pathname || "/").replace(/\/+$/, "") || "/";
      if (pn && pn !== "/") path = pn;
    }
    if (!path || path === "/") return "/home";
    return path.replace(/\/+$/, "") || "/home";
  }

  function go(path) {
    if (!path.startsWith("/")) path = "/" + path;
    const hash = "#" + path;
    if (location.hash !== hash) location.hash = hash;
    else apply();
  }

  async function leaveTable() {
    if (CC()) {
      try { await CC().api("/api/side/cancel", { method: "POST", body: "{}" }); } catch (e) { /* none */ }
    }
    rouletteBets = [];
    vpHolds = [false, false, false, false, false];
    baccaratBets = { player: 0, banker: 0, tie: 0, player_pair: 0, banker_pair: 0 };
    kenoPicks = [];
  }

  async function apply() {
    const path = parsePath();
    const prev = currentPath;
    if (prev && prev !== path && window.CrystalFX) CrystalFX.viewTransition();
    if (prev && prev !== path && window.CrystalMotion) CrystalMotion.dispose(); // V13: stop this view's animations / particles
    if (prev && prev !== path && window.CrystalPreview) CrystalPreview.dispose(); // V14: drop the slots showcase WebGL context
    const tablePaths = new Set(["/roulette","/blackjack","/war","/highcard","/mines","/scratch","/dice","/videopoker","/threecard","/poker/video","/poker/three","/baccarat","/keno"]);
    if (prev === "/roulette" && path !== "/roulette") destroyPremiumWheel(); // release GPU resources
    if (tablePaths.has(prev) && prev !== path) {
      await leaveTable();
      // A newer navigation ran while we were waiting; it owns the screen now.
      if (parsePath() !== path) return;
    }
    currentPath = path;

    const SLOT_PATHS = { "/slots": "crystal", "/dragon": "dragon", "/pharaoh": "pharaoh", "/neon": "neon" };
    let view = "home";
    const NG = window.CrystalNextGen;
    const UW = window.CrystalUnderworld; // Underworld Empire has its own screen and engine
    if (path === "/underworld") view = "uw";
    else if (NG && NG.handles(path)) view = "ng";
    else if (SLOT_PATHS[path]) view = "slots";
    else if (path === "/lobby" || path === "/games") view = "lobby";
    else if (path === "/profile") view = "profile";
    else if (path === "/clubs") view = "clubs";
    else if (path === "/season") view = "season";
    else if (path === "/events") view = "events";
    else if (path === "/albums") view = "albums";
    else if (path === "/home" || path === "/") view = "home";
    else view = "table";

    document.body.classList.toggle("view-home", view === "home");
    document.body.classList.toggle("view-lobby", view === "lobby");
    document.body.classList.toggle("view-slots", view === "slots");
    document.body.classList.toggle("view-table", view === "table");
    document.body.classList.toggle("view-profile", view === "profile");
    document.body.classList.toggle("view-clubs", view === "clubs");
    document.body.classList.toggle("view-season", view === "season");
    document.body.classList.toggle("view-events", view === "events");
    document.body.classList.toggle("view-ng", view === "ng");
    document.body.classList.toggle("view-uw", view === "uw");
    document.body.classList.toggle("view-albums", view === "albums");
    const html = document.documentElement;
    html.classList.toggle("view-home", view === "home");
    html.classList.toggle("view-lobby", view === "lobby");
    html.classList.toggle("view-slots", view === "slots");
    html.classList.toggle("view-table", view === "table");
    html.classList.toggle("view-profile", view === "profile");
    html.classList.toggle("view-clubs", view === "clubs");
    html.classList.toggle("view-season", view === "season");
    html.classList.toggle("view-events", view === "events");
    html.classList.toggle("view-ng", view === "ng");
    html.classList.toggle("view-uw", view === "uw");
    html.classList.toggle("view-albums", view === "albums");
    if (window.loadViewCss && view !== "ng" && view !== "uw") window.loadViewCss(view);
    const gameId = (SLOT_PATHS[path] || (path || "").replace(/^\//, "")).replace(/[^a-z0-9-]/g, "");
    if (view === "slots") noteRecent({ "/slots": "slots", "/dragon": "dragon", "/pharaoh": "pharaoh", "/neon": "neon" }[path] || "slots");
    else if ((view === "table" || view === "ng" || view === "uw") && gameId && gameId !== "home") noteRecent(gameId);

    const home = $("#home"), lobby = $("#lobby"), stage = $("#game-stage"), profile = $("#profile-page"), clubsPage = $("#clubs-page"), seasonPage = $("#season-page"), eventsPage = $("#events-page"), albumsPage = $("#albums-page");
    if (home) home.hidden = view !== "home";
    if (lobby) lobby.hidden = view !== "lobby";
    if (stage) stage.hidden = view !== "table";
    if (profile) profile.hidden = view !== "profile";
    if (clubsPage) clubsPage.hidden = view !== "clubs";
    if (seasonPage) seasonPage.hidden = view !== "season";
    if (eventsPage) eventsPage.hidden = view !== "events";
    if (view === "ng") NG.open(path.replace(/^\//, ""));
    else if (NG) NG.close();
    if (view === "uw") { if (UW) UW.open(); }
    else if (UW) UW.close();
    if (window.CrystalTables) { if (view === "table") window.CrystalTables.open(path); else window.CrystalTables.close(); }
    if (albumsPage) albumsPage.hidden = view !== "albums";

    $$(".view-nav button").forEach((b) => {
      const r = b.dataset.route || b.dataset.view;
      b.classList.toggle("active", (r === "home" && view === "home") || (r === "lobby" && (view === "lobby" || view === "table" || view === "slots" || view === "ng" || view === "uw")));
    });
    $$(".bottom-nav [data-nav]").forEach((b) => {
      const r = b.dataset.nav;
      b.classList.toggle("active", (r === "home" && view === "home") || (r === "lobby" && (view === "lobby" || view === "table" || view === "slots" || view === "ng" || view === "uw")));
    });

    if (view === "clubs" && window.CrystalClubs && window.CrystalClubs.load) {
      window.CrystalClubs.load().catch(() => { /* clubs page will toast on action */ });
    }
    if (view === "season" && window.CrystalSeason && window.CrystalSeason.load) {
      window.CrystalSeason.load().catch(() => { /* season page will toast on action */ });
    }
    if (view === "albums" && window.CrystalAlbums && window.CrystalAlbums.load) {
      window.CrystalAlbums.load().catch(() => { /* albums page will toast on action */ });
    }
    if (view === "events" && window.CrystalEvents && window.CrystalEvents.load) {
      window.CrystalEvents.load().catch(() => { /* events page will toast on action */ });
    }
    if (view === "lobby") { renderLobby(); mountLobby3D(); if (window.CrystalLobbyEntrance) window.CrystalLobbyEntrance.play(); }
    else { disposeLobby3D(); if (window.CrystalLobbyEntrance) window.CrystalLobbyEntrance.stop(); }
    if (view === "home") {
      document.querySelectorAll("#hero-carousel img.hero-bg").forEach(function (img) {
        if (img.dataset.src && !img.getAttribute("src")) img.src = img.dataset.src;
      });
      renderHomeFeatures();
    }
    if (view === "table") {
      openRoute(path);
      if (path !== "/poker" && CC() && CC().maybeTableTutorial) {
        setTimeout(() => { try { CC().maybeTableTutorial(); } catch (e) { /* tutorial only */ } }, 450);
      }
    }
    if (view === "slots") {
      if (CC() && CC().applySlotTheme) CC().applySlotTheme(SLOT_PATHS[path] || "crystal");
      if (CC() && CC().relayout) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => { try { CC().relayout(); } catch (e) { /* layout only */ } });
        });
      }
      if (window.CrystalPreview) CrystalPreview.sync();
    } else {
      if (window.CrystalPreview) CrystalPreview.dispose();
      if (CC() && CC().applySlotTheme) CC().applySlotTheme("crystal");
    }
  }

  function openRoute(path) {
    if (window.CrystalFX) CrystalFX.viewTransition();
    if (path === "/roulette") paintRoulette({});
    else if (path === "/blackjack") paintBJ({});
    else if (path === "/poker") paintPokerMenu();
    else if (path === "/videopoker" || path === "/poker/video") paintVP(null);
    else if (path === "/threecard" || path === "/poker/three") paintTCP(null);
    else if (path === "/war") paintWar(null);
    else if (path === "/highcard") paintHigh(null);
    else if (path === "/mines") paintMines(null);
    else if (path === "/scratch") paintScratch(null);
    else if (path === "/dice") paintDice(null);
    else if (path === "/baccarat") paintBaccarat(null);
    else if (path === "/keno") paintKeno(null);
    else go("/lobby");
  }

  function start() {
    apply();
  }

  function refreshHud(s) {
    if (!s) return;
    if (s.profile) {
      const account = s.account || {};
      const nick = account.display_name || s.profile.nickname || "Hopper";
      const lvl = s.profile.level || 1;
      const vip = (s.profile.vip && s.profile.vip.name) || "Bronze";
      const vipId = (s.profile.vip && s.profile.vip.id) || "bronze";
      const nameEl = $("#hud-name");
      if (nameEl) nameEl.textContent = account.signed_in ? nick : t("ui.guest");
      const av = $("#hud-avatar");
      if (av) av.src = account.picture || "/assets/ui/avatar.webp";
      const homeAv = $("#home-avatar");
      if (homeAv) homeAv.src = account.picture || "/assets/ui/avatar.webp";
      const hn = $("#home-nick"); if (hn) hn.textContent = nick;
      const hl = $("#home-level"); if (hl) hl.textContent = t("app.lv_n", { n: lvl });
      const hudLvl = $("#hud-level"); if (hudLvl) hudLvl.textContent = String(lvl);
      const ring = $("#hud-level-ring");
      if (ring) {
        const need = s.profile.xp_needed || 80;
        const have = s.profile.xp || 0;
        ring.style.setProperty("--p", String(Math.max(0, Math.min(1, have / Math.max(1, need)))));
      }
      const hv = $("#home-vip");
      if (hv) { hv.textContent = String(vip).toUpperCase(); hv.className = "vip-badge " + vipId; }
    }
    if (s.bonuses) {
      const dailyReady = !!s.bonuses.daily_available;
      const hourlyReady = !!s.bonuses.hourly_available;
      $$(".js-daily").forEach((b) => { b.classList.toggle("ready", dailyReady); b.classList.toggle("claimed", !dailyReady); b.disabled = !dailyReady; });
      $$(".js-hourly").forEach((b) => { b.classList.toggle("ready", hourlyReady); b.classList.toggle("claimed", !hourlyReady); b.disabled = !hourlyReady; });
      $$(".daily-home-label").forEach((el) => { el.textContent = dailyReady ? t("ui.bonus") : t("app.claimed"); });
      $$(".hourly-home-label").forEach((el) => { el.textContent = hourlyReady ? t("ui.bonus") : t("casino.wait"); });
    }
  }

  const RECENT_KEY = "crystal-casino-recent-v12";
  function noteRecent(id) {
    if (!id) return;
    let list = [];
    try { list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch (e) { list = []; }
    if (!Array.isArray(list)) list = [];
    list = [id, ...list.filter((x) => x !== id)].slice(0, 8);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) { /* quota */ }
  }
  function recentIds() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch (e) { return []; }
  }
  const TILE_PREVIEWS = {
    slots: ["/assets/symbols/emerald.webp", "/assets/symbols/sapphire.webp", "/assets/symbols/greentea.webp"],
    dragon: ["/assets/themes/dragon/wild.webp", "/assets/themes/dragon/scatter.webp", "/assets/themes/dragon/emerald.webp"],
    pharaoh: ["/assets/themes/pharaoh/wild.webp", "/assets/themes/pharaoh/scatter.webp", "/assets/themes/pharaoh/emerald.webp"],
    neon: ["/assets/themes/neon/wild.webp", "/assets/themes/neon/scatter.webp", "/assets/themes/neon/emerald.webp"],
  };
  function tilePreview(g) {
    const srcs = TILE_PREVIEWS[g && g.id];
    if (!srcs) return "";
    return `<span class="tile-preview" aria-hidden="true">${srcs.map((s) => `<img src="${s}" width="22" height="22" alt="" loading="lazy" decoding="async" />`).join("")}</span>`;
  }
  function tileArt(g, cls) {
    if (!g) return "";
    const ribbon = g.ribbon ? `<span class="ribbon ${g.ribbon}">${g.ribbonLabel || g.ribbon.toUpperCase()}</span>` : "";
    const img = g.artSm || g.art
      ? `<img class="tile-art" src="${g.artSm || g.art}" srcset="${g.artSm ? g.artSm + " 400w" : g.art + " 800w"}" sizes="180px" width="400" height="250" alt="" loading="lazy" decoding="async" />`
      : `<span class="glyph">${g.glyph}</span>`;
    return `<a class="${cls}" href="#/${g.id}" data-game="${g.id}">
        <div class="tile-media">${img}<span class="tile-shine" aria-hidden="true"></span>${tilePreview(g)}${ribbon}</div>
        <div class="tile-copy"><h3>${g.name}</h3><p>${g.tag}</p></div>
      </a>`;
  }

  function renderHomeFeatures() {
    const row = $("#home-features");
    if (!row) return;
    row.innerHTML = FEATURED.map((id) => {
      const g = TILES.find((t) => t.id === id);
      return tileArt(g, "feature-tile lobby-tile");
    }).join("");
  }

  function renderLobby() {
    const grid = $("#lobby-grid");
    if (!grid) return;
    const rec = recentIds().map((id) => TILES.find((t) => t.id === id)).filter(Boolean);
    const recent = rec.length
      ? `<div class="recent-row"><h3>${t("casino.recently_played")}</h3><div class="recent-scroller">${rec.map((g) => tileArt(g, "lobby-card lobby-tile")).join("")}</div></div>`
      : `<div class="recent-row recent-empty"><h3>${t("casino.recently_played")}</h3><p>${t("casino.play_a_game_and_it_will")}</p></div>`;
    grid.innerHTML = recent + CATS.map((cat) => {
      const tiles = TILES.filter((t) => t.cat === cat).map((g) => tileArt(g, "lobby-card lobby-tile"));
      return `<div class="lobby-cat"><h3 class="cat-label">${cat}</h3><div class="lobby-grid">${tiles.join("")}</div></div>`;
    }).join("");
    bindLobbyPreviewPress();
  }

  // V9/V15 3D lobby above the tiles (skipped on reduced motion, Save-Data and Low; the tiles
  // remain the accessible navigation). All 14 games map to their real routes.
  let lobby3D = null, lobby3DLoad = 0;
  let lobbyLowMemory = false; // set by the Android shell (onTrimMemory) so the 3D hall is not rebuilt this session
  async function mountLobby3D() {
    disposeLobby3D();
    const host = $("#lobby-3d");
    if (!host || lobbyLowMemory) return;
    const load = ++lobby3DLoad;
    try {
      // V15 cinematic hall (procedural marble hall, 14 rooms) upgrades the V9 lobby; if that module cannot load the
      // V9 showcase is used instead. Both share the one Three.js instance and never run together.
      let mount = null;
      try { mount = (await import("/assets/graphics/cinematicLobby.js")).mountCinematicLobby; }
      catch (error) { console.warn(t("casino.cinematic_lobby_unavailable_trying_the_v9"), error); }
      if (!mount) mount = (await import("/assets/graphics/lobby.js")).mountCasinoLobby;
      if (load !== lobby3DLoad || parsePath() !== "/lobby" && parsePath() !== "/games") return;
      lobby3D = mount(host, {
        games: TILES.map((t) => ({ id: t.id, label: t.name })).filter((g, i, a) => a.findIndex((x) => x.id === g.id) === i),
        onSelect: (id) => go("/" + id),
      });
      const tiles = $("#lobby-grid");
      if (tiles && !tiles.dataset.lobby3d) {
        tiles.dataset.lobby3d = "1";
        const focus = (e) => { const a = e.target.closest && e.target.closest("[data-game]"); if (a && lobby3D) lobby3D.focus(a.dataset.game); };
        tiles.addEventListener("pointerover", focus);
        tiles.addEventListener("focusin", focus);
      }
    } catch (error) { console.warn(t("casino.3d_lobby_unavailable_using_the_game"), error); }
  }
  function disposeLobby3D() {
    lobby3DLoad++;
    if (lobby3D) { lobby3D.dispose(); lobby3D = null; }
    const host = $("#lobby-3d");
    if (host) host.hidden = true;
  }
  window.addEventListener("crystal:graphics", () => { if (document.body.classList.contains("view-lobby")) mountLobby3D(); });
  // Android sends TRIM_MEMORY_RUNNING_CRITICAL (15) when the whole device is nearly out of memory; the next step is the
  // system killing the WebView renderer. Free the 3D hall's GPU memory and stay on the game tiles for this session.
  window.addEventListener("cc-low-memory", (e) => {
    const level = (e && e.detail && e.detail.level) | 0;
    if (level < 15) return;
    lobbyLowMemory = true;
    disposeLobby3D();
  });

  let lobbyPreviewBound = false;
  function bindLobbyPreviewPress() {
    const root = $("#lobby") || $("#lobby-grid");
    if (!root || lobbyPreviewBound) return;
    lobbyPreviewBound = true;
    const mark = (el, on) => {
      const tile = el && el.closest && el.closest(".lobby-tile, .lobby-card");
      if (tile) tile.classList.toggle("is-press", !!on);
    };
    root.addEventListener("pointerdown", (e) => mark(e.target, true));
    root.addEventListener("pointerup", (e) => mark(e.target, false));
    root.addEventListener("pointerleave", (e) => mark(e.target, false));
    root.addEventListener("pointercancel", (e) => mark(e.target, false));
  }

  function stage(title, html, backHref) {
    const t = $("#stage-title"); if (t) t.textContent = title;
    const back = $("#btn-stage-back");
    if (back) back.setAttribute("href", backHref || "#/lobby");
    const body = $("#stage-body");
    destroyPremiumWheel(); // free the 3D wheel before its page is replaced
    if (body) body.innerHTML = html;
    return body;
  }

  // V6 unified graphics (assets/graphics/crystalGraphics.js): canvas-drawn Crystal card faces
  // and backs when available, the existing DOM cards otherwise. Court cards keep our royal art.
  const CG = () => window.CrystalGraphics || null;
  const ART = () => (window.CrystalArt && window.CrystalArt.flat() ? window.CrystalArt : null);
  function cardBackSrc() {
    const A = ART(), G = CG();
    return A ? A.cardBack() : G ? G.cardGraphic(null, null, true) : "/assets/cards/back.webp";
  }
  function cardHTML(c, i) {
    const G = CG();
    const A = ART(); // V12 "Crystal flat" art set, or null for Premium
    if (!c || c.hidden || c.suit === "back") {
      // Face-down: the shared back only. Nothing about the hidden card reaches the DOM.
      const back = A ? A.cardBack() : G ? G.cardGraphic(null, null, true) : "/assets/cards/back.webp";
      return `<div class="pcard back crystal-card${A ? " art-flat" : ""} fx-deal" style="--deal-i:${i||0};animation-delay:${(i||0)*70}ms"><img class="card-back-art" src="${back}" alt="${t("casino.face_down_card")}" draggable="false" /></div>`;
    }
    const red = c.colour === "red" || c.suit === "hearts" || c.suit === "diamonds";
    const suit = SUIT[c.suit] || c.suit;
    const rank = String(c.rank);
    const court = ["J", "Q", "K", "A"].includes(rank);
    const flatFace = A ? A.card(rank, c.suit) : null; // revealed cards only: hidden ones returned above
    if (flatFace) {
      return `<div class="pcard crystal-card art-flat fx-deal ${red ? "red" : "black"}" style="--deal-i:${i||0};animation-delay:${(i||0)*70}ms" role="img" aria-label="${t("casino.of", { rank: rank, suit: c.suit })}">
        <img class="card-face-art" src="${flatFace}" alt="" draggable="false" /></div>`;
    }
    if (G && !court && G.suitKey(c.suit)) {
      return `<div class="pcard crystal-card fx-deal ${red ? "red" : "black"}" style="--deal-i:${i||0};animation-delay:${(i||0)*70}ms" role="img" aria-label="${t("casino.of", { rank: rank, suit: c.suit })}">
        <img class="card-face-art" src="${G.cardGraphic(rank, c.suit)}" alt="" draggable="false" /></div>`;
    }
    const mid = court
      ? `<img class="court-art" src="/assets/cards/royal-${rank}.webp" alt="" />`
      : `<span class="pip">${suit}</span>`;
    return `<div class="pcard fx-deal ${red ? "red" : "black"}${court ? " court" : ""}${G ? " crystal-card crystal-dom" : ""}" style="--deal-i:${i||0};animation-delay:${(i||0)*70}ms">
      <span class="corner tl"><b class="r">${rank}</b><i class="s">${suit}</i></span>
      ${mid}
      <span class="corner br"><b class="r">${rank}</b><i class="s">${suit}</i></span>
    </div>`;
  }

  function chipLabel(n) {
    if (n >= 1000) return (n / 1000) + "K";
    return String(n);
  }

  // Chip colours for the V6 drawn chips (value + "COINS" on every chip).
  const CHIP_COLOURS = { 100: "#e7e2d6", 500: "#1d4ed8", 1000: "#0b7a3b", 5000: "#c2410c", 10000: "#9b1622", 25000: "#6d28d9", 50000: "#b8860b" };
  function chipRack(extra) {
    const G = CG();
    const A = ART(); // V12 chips have no number: the value and COINS are drawn over them
    return `<div class="chip-rack${G || A ? " has-art" : ""}${A ? " art-flat" : ""}" role="group" aria-label="${t("casino.chip_denominations")}">
      ${CHIPS.map((n) => `<button type="button" class="chip c${n} ${n === chip ? "on" : ""}" data-chip="${n}" aria-label="${chipLabel(n)} ${t("ui.coins")} (${n.toLocaleString(window.CCI18N.tag())})">
        ${A && A.chip(n) ? `<img class="chip-art" src="${A.chip(n)}" alt="" draggable="false" />${A.chipFaceHTML(n)}` : G ? `<img class="chip-art" src="${G.chipGraphic(chipLabel(n), CHIP_COLOURS[n] || "#141414")}" alt="" draggable="false" />` : ""}
        <span class="chip-edge" aria-hidden="true"></span>
        <span class="chip-inlay">${chipLabel(n)}</span>
      </button>`).join("")}
    </div>${extra || ""}`;
  }

  function bindChips(root) {
    root.querySelectorAll("[data-chip]").forEach((b) => b.addEventListener("click", () => {
      chip = Number(b.dataset.chip);
      sfx("chip");
      if (window.CrystalFX) CrystalFX.vibrate(CrystalFX.HAPTIC.chip);
      root.querySelectorAll("[data-chip]").forEach((x) => x.classList.toggle("on", Number(x.dataset.chip) === chip));
    }));
  }

  function tossFromChip(toEl) {
    if (!toEl || !window.CrystalFX || !CrystalFX.tossChip) return;
    const from = document.querySelector(".chip-rack .chip.on, .chip.on");
    if (from) CrystalFX.tossChip(from, toEl);
  }

  function infoPanel(id, title, body) {
    return `<button type="button" class="info-btn" data-open-info="${id}" aria-label="${t("casino.rules")}">?</button>
      <div class="game-info" id="${id}" hidden>
        <div class="game-info-card">
          <header><h3>${title}</h3><button type="button" class="icon-btn" data-close-info="${id}" aria-label="${t("ui.close")}">✕</button></header>
          <div class="game-info-body">${body}</div>
        </div>
      </div>`;
  }

  function bindInfo(root) {
    root.querySelectorAll("[data-open-info]").forEach((b) => b.addEventListener("click", () => {
      const el = document.getElementById(b.dataset.openInfo);
      if (el) el.hidden = false;
    }));
    root.querySelectorAll("[data-close-info]").forEach((b) => b.addEventListener("click", () => {
      const el = document.getElementById(b.dataset.closeInfo);
      if (el) el.hidden = true;
    }));
    root.querySelectorAll(".game-info").forEach((el) => el.addEventListener("click", (e) => {
      if (e.target === el) el.hidden = true;
    }));
  }


  function isTableNatural(st) {
    if (!st) return false;
    if (st.natural) return true;
    if (Array.isArray(st.hands) && st.hands.some((h) => h && (h.result === "blackjack" || (h.blackjack && Number(h.payout) > Number(h.bet || 0))))) return true;
    return false;
  }

  function maybeTableWinBeat(st, title) {
    if (!st) return;
    audioPlay("result"); // round finished and revealed: one neutral cue, win or lose
    const payout = Number(st.payout || 0);
    const spent = Number(st.bet != null ? st.bet : 0) + Number(st.ante || 0) + Number(st.play || 0) + Number(st.pair_plus || 0);
    const net = st.net != null ? Number(st.net) : (payout - spent);
    if (!(net > 0 && payout > 0)) return; // never celebrate a loss or a push
    // V13: a small particle burst, only when the round paid more than the stake (CrystalMotion re-checks).
    if (window.CrystalMotion) CrystalMotion.tableBurst(document.querySelector(".felt-table, #stage-body"), { payout, bet: spent });
    if (window.CrystalCasino && typeof CrystalCasino.tableWinBeat === "function") {
      CrystalCasino.tableWinBeat({
        amountAud: payout,
        net,
        bet: spent,
        title: title || t("app.you_win"),
        game: st.game || "",
        natural: isTableNatural(st),
      });
    }
  }

  function resultBanner(text, kind, sub) {
    if (!text) return "";
    return `<div class="result-banner ${kind || ""}" id="result-banner">${text}${sub ? `<small>${sub}</small>` : ""}</div>`;
  }

  function breakdownTable(rows, net) {
    const body = rows.map((r) =>
      `<tr class="${r.status || ""}"><th>${r.name}</th><td class="st">${r.statusLabel}</td><td class="amt">${r.amount}</td></tr>`
    ).join("");
    const netCls = net > 0 ? "win" : net < 0 ? "lose" : "push";
    const netLab = net > 0 ? "+" + money(net) : net < 0 ? "−" + money(-net) : money(0);
    return `<table class="bet-break"><tbody>${body}</tbody>
      <tfoot><tr class="${netCls}"><th>${t("casino.net")}</th><td></td><td class="amt">${netLab}</td></tr></tfoot></table>`;
  }

  function statusWord(s) {
    return ({ win: t("casino.win"), lose: t("casino.lose"), push: t("casino.push"), folded: t("casino.folded"), "—": "—" }[s] || s || "—");
  }

  // ---- Poker submenu ----
  function paintPokerMenu() {
    stage(t("casino.poker"), `
      <div class="poker-menu">
        <a class="lobby-tile poker-pick" href="#/videopoker">
          <div class="tile-media">
            <img class="tile-art" src="/assets/tiles/poker-sm.webp" srcset="/assets/tiles/poker-sm.webp 400w, /assets/tiles/poker.webp 800w" sizes="(max-width: 720px) 100vw, 480px" alt="" loading="lazy" decoding="async" />
            <span class="tile-shine" aria-hidden="true"></span>
          </div>
          <div class="tile-copy">
            <h3>${t("casino.video_poker")}</h3>
            <p>${t("casino.jacks_or_better_9_6_full")}</p>
          </div>
        </a>
        <a class="lobby-tile poker-pick" href="#/threecard">
          <div class="tile-media">
            <img class="tile-art" src="/assets/tiles/blackjack-sm.webp" srcset="/assets/tiles/blackjack-sm.webp 400w, /assets/tiles/blackjack.webp 800w" sizes="(max-width: 720px) 100vw, 480px" alt="" loading="lazy" decoding="async" />
            <span class="tile-shine" aria-hidden="true"></span>
          </div>
          <div class="tile-copy">
            <h3>${t("casino.three_card_poker")}</h3>
            <p>${t("casino.ante_play_pair_plus_dealer_qualifies")}</p>
          </div>
        </a>
      </div>`, "#/lobby");
  }

  // ---- Blackjack ----
  let bjHoleHidden = false;
  function paintBJ(state) {
    const holeWasHidden = bjHoleHidden;
    bjHoleHidden = (state.dealer || []).some((c) => !c || c.hidden || c.suit === "back");
    const hands = (state.hands || []).map((h, i) => {
      const act = state.active === i && !state.done ? " active" : "";
      return `<div class="bj-hand${act}">
        <div class="hand-meta">${t("casino.you_bet", { p2: act ? " · " + t("casino.bj_playing") : "", p3: h.total || "", p4: h.result ? " · " + resLabel(h.result) : "", bet: money(h.bet) })}</div>
        <div class="hand">${(h.cards || []).map((c, n) => cardHTML(c, n)).join("")}</div>
      </div>`;
    }).join("");
    const can = new Set(state.can || []);
    const acts = ["hit","stand","double","split","insurance","no_insurance"]
      .filter((a) => can.has(a))
      .map((a) => `<button type="button" class="btn ${a==="hit"||a==="stand"?"btn-gold":"btn-outline"}" data-act="${a}">${a.replace("_", " ")}</button>`)
      .join("");
    const idle = state.done || !state.hands;
    const banner = state.done ? resultBanner(
      (state.payout || 0) > (state.bet || 0) ? t("app.you_win") : (state.payout === (state.bet || 0) ? t("casino.push_2") : t("casino.dealer_wins")),
      (state.payout || 0) > (state.bet || 0) ? "win" : (state.payout === (state.bet || 0) ? "push" : "lose"),
      t("casino.payout") + money(state.payout || 0)
    ) : "";
    const root = stage(t("casino.blackjack"), `
      <div class="felt-table bj-table">
        <div class="dealer-spot">
          <div class="seat-label">${t("casino.dealer")}</div>
          <div class="hand-meta">${state.dealer_total != null ? t("casino.total") + state.dealer_total : " "}</div>
          <div class="hand" id="dealer-hand">${(state.dealer || []).map((c, n) => cardHTML(c, n)).join("")}</div>
        </div>
        <div class="player-spot"><div class="seat-label">${t("casino.you")}</div>${hands || `<div class="bj-hand"><div class="hand-meta"> </div><div class="hand"></div></div>`}</div>
        <div class="bet-circle" id="bj-circle"><span>${money(idle ? chip : (state.bet || lastBJ))}</span><small>${t("casino.ante")}</small></div>
        ${banner}
        <div class="table-msg" id="side-msg">${state.done ? t("casino.payout") + money(state.payout || 0) : (state.hands ? t("casino.hit_stand_or_double") : t("casino.place_chips_then_deal"))}</div>
        ${chipRack(`<div class="actions-row">
          ${idle ? `<button type="button" class="btn btn-gold" id="bj-deal">${t("casino.deal")}</button>
                    <button type="button" class="btn btn-outline" id="bj-rebet">${t("casino.rebet")}</button>` : acts}
        </div>`)}
      </div>`);
    bindChips(root);
    // V13: the server just revealed the dealer's hole card: turn it over (back -> face). Everything is already rendered.
    if (holeWasHidden && !bjHoleHidden && window.CrystalMotion && (state.dealer || []).length >= 2) {
      const hole = document.querySelector("#dealer-hand .pcard:nth-child(2)");
      if (hole) CrystalMotion.revealFlip(hole, cardBackSrc()).catch(() => {});
    }
    const deal = $("#bj-deal");
    if (deal) deal.addEventListener("click", () => bjAct("deal", chip));
    const rebet = $("#bj-rebet");
    if (rebet) rebet.addEventListener("click", () => bjAct("deal", lastBJ));
    root.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => bjAct(b.dataset.act)));
  }

  async function bjAct(action, betAmt) {
    if (busy) return;
    busy = true;
    try {
      sfx(action === "deal" ? "chip" : "card");
      const body = action === "deal" ? { action: "deal", bet: betAmt || chip } : { action };
      const res = await api("/api/side/blackjack", body);
      applyCoins(res);
      if (action === "deal") lastBJ = betAmt || chip;
      const bjSt = res.result || res.session || res;
      if (action === "deal") tossFromChip(document.getElementById("bj-circle") || document.querySelector(".bj-table"));
      paintBJ(bjSt);
      if (bjSt && bjSt.done) maybeTableWinBeat(bjSt, t("casino.blackjack_2"));
    } catch (err) { toast(err.message || t("casino.failed"), true); }
    finally { busy = false; }
  }

  // ---- Roulette: 3D wheel + responsive felt ----
  let wheelAngle = 0;
  let ballAngle = 0;

  // Optional Three.js roulette wheel. If WebGL or the module fails to load, the SVG wheel stays visible.
  let premiumWheel = null;
  let premiumHost = null;
  let premiumLoadId = 0;
  let rlDealerTimer = 0;

  // V4 dealer gestures. Presentation only: the server has already decided the outcome.
  function dealerAction(name, loop = false) {
      premiumWheel?.dealerAction?.(name, loop);
  }

  // V5 cinematic camera shots (no-ops with reduced motion or on the SVG wheel).
  function cameraShot(name, duration) {
      premiumWheel?.cameraShot?.(name, duration);
  }

  // V5 graphics preset from Settings (Auto picks Low/Medium on phones, High on desktop).
  function graphicsQuality() {
      const S = window.CrystalSettings;
      if (!S || !S.resolveGraphics) return "medium";
      return S.resolveGraphics(S.load().graphics);
  }

  // V7: Auto lets the performance engine step the preset (never above the device's Auto
  // level); a preset picked in Settings switches that off. The last automatic level is kept
  // for this browser session so a slow device does not restart on a preset it couldn't hold.
  const AUTO_LEVEL_KEY = "crystal-graphics-auto-v7";
  const LEVEL_ORDER = ["low", "medium", "high", "ultra"];
  function graphicsMode() {
      const S = window.CrystalSettings;
      const pref = S && S.load ? S.load().graphics : "auto";
      const automatic = S && S.graphicsAutomatic ? S.graphicsAutomatic(pref) : true;
      const ceiling = graphicsQuality();
      let quality = ceiling;
      if (automatic) {
          let saved = null;
          try { saved = sessionStorage.getItem(AUTO_LEVEL_KEY); } catch (_) { /* private mode */ }
          if (LEVEL_ORDER.indexOf(saved) >= 0 && LEVEL_ORDER.indexOf(saved) < LEVEL_ORDER.indexOf(ceiling)) quality = saved;
      }
      return { quality, automatic, ceiling };
  }
  function markGraphicsLevel(level) {
      document.documentElement.dataset.graphics = level || "";
  }
  markGraphicsLevel(graphicsQuality());

  // Settings changed the preset: rebuild the 3D wheel at the new quality (pose is preserved).
  window.addEventListener("crystal:graphics", () => {
      try { sessionStorage.removeItem(AUTO_LEVEL_KEY); } catch (_) { /* private mode */ }
      markGraphicsLevel(graphicsQuality());
      if (!premiumHost && !premiumWheel) return;
      const mode = graphicsMode();
      if (premiumWheel && premiumWheel.quality === mode.quality && premiumWheel.performance) {
          // Same base preset (same antialias): switch automatic changes on/off (manual preset ->
          // setAutomatic(false)) and, if Auto had stepped it, put the preset back live.
          const perf = premiumWheel.performance;
          perf.setAutomatic(mode.automatic);
          perf.setCeiling(mode.ceiling);
          if (premiumWheel.liveQuality !== mode.quality) perf.setQuality(mode.quality);
          markGraphicsLevel(mode.quality);
          return;
      }
      if (document.querySelector(".rl-table .wheel-box")) mountPremiumWheel();
  });

  function destroyPremiumWheel() {
      premiumLoadId++;
      clearTimeout(rlDealerTimer);
      rlDealerTimer = 0;

      if (premiumWheel) {
          premiumWheel.dispose();
          premiumWheel = null;
      }

      if (premiumHost) {
          premiumHost.remove();
          premiumHost = null;
      }

      document.querySelectorAll(".wheel-box")
          .forEach(el => {
              el.classList.remove("premium-active");
          });
  }

  async function mountPremiumWheel(opts) {
      const quiet = !!(opts && opts.quiet);

      destroyPremiumWheel();

      const box = document.querySelector(
          ".rl-table .wheel-box"
      );

      if (!box) return;

      const loadId = premiumLoadId;

      let host = null;

      try {

          const module = await import(
              "/assets/graphics/roulette3d.js"
          );

          if (
              loadId !== premiumLoadId ||
              !box.isConnected
          ) return;

          host = document.createElement("div");
          host.className = "premium-wheel-host is-loading";

          box.prepend(host);

          const mode = graphicsMode();
          const wheel = module.createRoulette3D(host, {
              quality: mode.quality,
              automatic: mode.automatic,
              ceiling: mode.ceiling,
              onQualityChange: (level) => {
                  markGraphicsLevel(level);
                  try { sessionStorage.setItem(AUTO_LEVEL_KEY, level); } catch (_) { /* private mode */ }
              },
              // GPU context lost: show the SVG wheel. setWheelPose keeps it on the server result.
              onContextLost: () => {
                  if (premiumWheel !== wheel) return;
                  box.classList.remove("premium-active");
                  host.hidden = true;
              },
              // Context back: rebuild a fresh 3D wheel at the current pose.
              onContextRestored: () => {
                  if (premiumWheel !== wheel || !box.isConnected) return;
                  mountPremiumWheel({ quiet: true });
              }
          });
          premiumWheel = wheel;
          premiumHost = host;
          markGraphicsLevel(mode.quality);

          const radial = document.querySelector("#ball-rad");
          const transform = radial?.getAttribute("transform") || "";
          const match = transform.match(
              /translate\(\s*220[,\s]+([-\d.]+)\s*\)/
          );

          premiumWheel.setPose(
              wheelAngle,
              ballAngle,
              match ? Number(match[1]) : 40
          );

          // Keep the SVG wheel on screen until the 3D scene has its assets and compiled shaders.
          const ok = await premiumWheel.ready;
          if (!ok || loadId !== premiumLoadId || !box.isConnected || wheel.isContextLost?.()) return;
          host.classList.remove("is-loading");
          box.classList.add("premium-active");
          if (quiet) return; // rebuilt after a GPU reset: no welcome shot
          dealerAction("welcome"); // roulette page opened
          cameraShot("dealer", 1.4);
          clearTimeout(rlDealerTimer);
          rlDealerTimer = setTimeout(() => { rlDealerTimer = 0; cameraShot("overview", 1.2); }, 2600);

      } catch (error) {

          console.warn(
              t("casino.premium_graphics_unavailable_using_svg"),
              error
          );

          if (premiumWheel) premiumWheel.dispose();
          premiumWheel = null;

          if (host) host.remove();
          premiumHost = null;

          box.classList.remove("premium-active");
      }
  }
  let wheelAnim = 0;

  const WHEEL_CX = 220, WHEEL_CY = 220;
  // Land the winning pocket at the near (bottom) edge, facing the player.
  const LAND_DEG = 180;
  const TRACK_Y = 40;   // SVG y: distance from top of viewBox = 180 from centre
  const POCKET_Y = 72;  // 148 from centre

  function bowlRingsHTML() {
    const layers = 16;
    const parts = [];
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const z = (2 + t * 48).toFixed(1);
      const size = (92 + t * 8.5).toFixed(2);
      const isLip = t > 0.82;
      const cls = isLip ? "bowl-ring lip" : "bowl-ring";
      parts.push(`<div class="${cls}" style="width:${size}%;height:${size}%;transform:translate(-50%,-50%) translateZ(${z}px)"></div>`);
    }
    return `<div class="bowl-3d" aria-hidden="true">${parts.join("")}</div>`;
  }

  function turretHTML() {
    const discs = [
      { s: 49, z: 6, c: "base" },
      { s: 44, z: 14, c: "dark" },
      { s: 38, z: 22, c: "mid" },
      { s: 30, z: 30, c: "dark" },
      { s: 24, z: 38, c: "mid" },
      { s: 16, z: 46, c: "dark" },
      { s: 13, z: 54, c: "top" },
      { s: 6, z: 62, c: "cap" },
      { s: 3.2, z: 72, c: "spindle" },
    ];
    const discsH = discs.map((d) =>
      `<div class="t-disc ${d.c}" style="width:${d.s}%;height:${d.s}%;transform:translate(-50%,-50%) translateZ(${d.z}px)"></div>`
    ).join("");
    return `<div class="rl-turret" id="rl-turret" aria-hidden="true">
      ${discsH}
      <div class="t-handle a"></div>
      <div class="t-handle b"></div>
    </div>`;
  }

  function wheelHTML() {
    const cx = WHEEL_CX, cy = WHEEL_CY, n = WHEEL.length;
    const pockets = [];
    const frets = [];
    const numbers = [];
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
      const num = WHEEL[i];
      const fill = num === 0 ? "url(#rlGreen)" : (REDS.has(num) ? "url(#rlRed)" : "url(#rlBlack)");
      const p = (a, rad) => [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
      const R = 168, r = 114;
      const p0 = p(a0, R), p1 = p(a1, R), i0 = p(a0, r), i1 = p(a1, r);
      pockets.push(`<path d="M${i0[0].toFixed(2)},${i0[1].toFixed(2)} L${p0[0].toFixed(2)},${p0[1].toFixed(2)} A${R},${R} 0 0 1 ${p1[0].toFixed(2)},${p1[1].toFixed(2)} L${i1[0].toFixed(2)},${i1[1].toFixed(2)} A${r},${r} 0 0 0 ${i0[0].toFixed(2)},${i0[1].toFixed(2)}" fill="${fill}"/>`);
      frets.push(`<line x1="${i0[0].toFixed(2)}" y1="${i0[1].toFixed(2)}" x2="${p0[0].toFixed(2)}" y2="${p0[1].toFixed(2)}" stroke="url(#rlBrass)" stroke-width="1.6" stroke-linecap="round"/>`);
      const mid = (a0 + a1) / 2;
      const tx = cx + Math.cos(mid) * 147;
      const ty = cy + Math.sin(mid) * 147;
      const deg = mid * 180 / Math.PI + 90;
      numbers.push(`<text transform="rotate(${deg.toFixed(2)} ${tx.toFixed(2)} ${ty.toFixed(2)})" x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" text-anchor="middle" dominant-baseline="middle" font-size="13" font-weight="800" fill="#fff" font-family="Inter, sans-serif">${num}</text>`);
    }
    const diamonds = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(a) * 180;
      const y = cy + Math.sin(a) * 180;
      const rot = a * 180 / Math.PI;
      diamonds.push(`<path transform="rotate(${rot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" d="M${x.toFixed(1)},${(y-6).toFixed(1)} L${(x+4.2).toFixed(1)},${y.toFixed(1)} L${x.toFixed(1)},${(y+6).toFixed(1)} L${(x-4.2).toFixed(1)},${y.toFixed(1)} Z" fill="url(#rlBrass)" stroke="#6b4a14" stroke-width=".4"/>`);
    }
    return `<div class="wheel-scene" id="wheel-scene">
      <div class="wheel-stage" id="wheel-stage">
        <div class="wheel-table-shadow"></div>
        ${bowlRingsHTML()}
        <div class="wheel-face">
          <svg viewBox="0 0 440 440" class="rl-wheel-svg" aria-hidden="true">
            <defs>

                <!-- POLISHED MAHOGANY -->

                <radialGradient id="rlWood"
                    cx="34%" cy="24%" r="80%">

                    <stop offset="0%" stop-color="#d19a5b"/>
                    <stop offset="15%" stop-color="#92501e"/>
                    <stop offset="35%" stop-color="#4d230d"/>
                    <stop offset="50%" stop-color="#a0602d"/>
                    <stop offset="68%" stop-color="#351507"/>
                    <stop offset="85%" stop-color="#170904"/>
                    <stop offset="100%" stop-color="#080301"/>

                </radialGradient>

                <!-- REFLECTIVE GOLD -->

                <linearGradient id="rlBrass"
                    x1="0%" y1="0%"
                    x2="100%" y2="100%">

                    <stop offset="0%" stop-color="#fffbe6"/>
                    <stop offset="12%" stop-color="#f5db92"/>
                    <stop offset="27%" stop-color="#a87724"/>
                    <stop offset="40%" stop-color="#63400d"/>
                    <stop offset="52%" stop-color="#e5bd68"/>
                    <stop offset="63%" stop-color="#fff0b6"/>
                    <stop offset="77%" stop-color="#b08331"/>
                    <stop offset="90%" stop-color="#59390d"/>
                    <stop offset="100%" stop-color="#d8ac54"/>

                </linearGradient>

                <!-- DARK POLISHED BALL TRACK -->

                <radialGradient id="rlTrack"
                    cx="48%" cy="38%" r="65%">

                    <stop offset="0%" stop-color="#17100a"/>
                    <stop offset="55%" stop-color="#352418"/>
                    <stop offset="75%" stop-color="#6e4b2a"/>
                    <stop offset="84%" stop-color="#ad8250"/>
                    <stop offset="92%" stop-color="#382418"/>
                    <stop offset="100%" stop-color="#080604"/>

                </radialGradient>

                <!-- RUBY RED POCKETS -->

                <radialGradient id="rlRed"
                    cx="30%" cy="20%" r="90%">

                    <stop offset="0%" stop-color="#ed5358"/>
                    <stop offset="25%" stop-color="#c72a34"/>
                    <stop offset="65%" stop-color="#850e19"/>
                    <stop offset="100%" stop-color="#39050b"/>

                </radialGradient>

                <!-- OBSIDIAN BLACK POCKETS -->

                <radialGradient id="rlBlack"
                    cx="30%" cy="20%" r="90%">

                    <stop offset="0%" stop-color="#505054"/>
                    <stop offset="25%" stop-color="#303034"/>
                    <stop offset="65%" stop-color="#121214"/>
                    <stop offset="100%" stop-color="#020203"/>

                </radialGradient>

                <!-- EMERALD ZERO -->

                <radialGradient id="rlGreen"
                    cx="30%" cy="20%" r="90%">

                    <stop offset="0%" stop-color="#4dcc83"/>
                    <stop offset="25%" stop-color="#199858"/>
                    <stop offset="65%" stop-color="#086036"/>
                    <stop offset="100%" stop-color="#032719"/>

                </radialGradient>

                <!-- GOLD TURRET -->

                <radialGradient id="rlTurret"
                    cx="30%" cy="20%" r="90%">

                    <stop offset="0%" stop-color="#fff9dc"/>
                    <stop offset="20%" stop-color="#f7d68b"/>
                    <stop offset="40%" stop-color="#c4963e"/>
                    <stop offset="60%" stop-color="#77501b"/>
                    <stop offset="80%" stop-color="#d4a64f"/>
                    <stop offset="100%" stop-color="#362005"/>

                </radialGradient>

                <!-- IVORY ROULETTE BALL -->

                <radialGradient id="rlBall"
                    cx="28%" cy="22%" r="78%">

                    <stop offset="0%" stop-color="#ffffff"/>
                    <stop offset="15%" stop-color="#fffdf6"/>
                    <stop offset="40%" stop-color="#eee7d6"/>
                    <stop offset="65%" stop-color="#c4bcae"/>
                    <stop offset="85%" stop-color="#80786c"/>
                    <stop offset="100%" stop-color="#49443d"/>

                </radialGradient>

            </defs>
            <circle cx="220" cy="220" r="214" fill="url(#rlWood)"/>
            <circle cx="220" cy="220" r="202" fill="none" stroke="url(#rlBrass)" stroke-width="10"/>
            <circle cx="220" cy="220" r="194" fill="none" stroke="#3a2400" stroke-width="2" opacity=".6"/>
            <circle cx="220" cy="220" r="186" fill="url(#rlTrack)"/>
            <circle cx="220" cy="220" r="170" fill="none" stroke="#d4a017" stroke-width="3"/>
            <g class="deflectors">${diamonds.join("")}</g>
            <g class="rl-rotor" id="rl-rotor">
              <circle cx="220" cy="220" r="168" fill="#1a1008"/>
              ${pockets.join("")}
              ${frets.join("")}
              ${numbers.join("")}
              <circle cx="220" cy="220" r="114" fill="none" stroke="url(#rlBrass)" stroke-width="3"/>
              <circle cx="220" cy="220" r="108" fill="#2a1800"/>
            </g>
            <g id="ball-arm" transform="rotate(0 220 220)">
              <g id="ball-rad" transform="translate(220, 40)">
                <circle r="8" fill="url(#rlBall)" stroke="#888" stroke-width=".4"/>
                <circle r="2.3" cx="-2" cy="-2.2" fill="#fff" opacity=".85"/>
              </g>
            </g>
          </svg>
        </div>
        ${turretHTML()}
        <div class="rl-pointer" aria-hidden="true"><span class="rl-pointer-fin"></span></div>
        <div class="wheel-light" aria-hidden="true"></div>
      </div>
    </div>`;
  }

  function normDeg(d) {
    const x = d % 360;
    return x < 0 ? x + 360 : x;
  }

  function setWheelPose(wDeg, bDeg, radius) {
    const rotor = $("#rl-rotor");
    const arm = $("#ball-arm");
    const rad = $("#ball-rad");
    const turret = $("#rl-turret");
    // Keep the SVG attribute in [0, 360) so CSS/SVG compositing stays stable.
    if (rotor) rotor.setAttribute("transform", `rotate(${normDeg(wDeg)} 220 220)`);
    if (arm) arm.setAttribute("transform", `rotate(${normDeg(bDeg)} 220 220)`);
    if (rad) rad.setAttribute("transform", `translate(220, ${radius})`);
    if (turret) turret.style.transform = `rotateZ(${normDeg(wDeg)}deg)`;
    wheelAngle = wDeg;
    ballAngle = bDeg;
    if (premiumWheel) premiumWheel.setPose(wDeg, bDeg, radius); // keep the 3D wheel in lockstep
  }

  function pocketWorldAngle(idx, wheelDeg) {
    const step = 360 / WHEEL.length;
    const local = (idx + 0.5) * step;
    return local + wheelDeg;
  }

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  function reduceMotion() {
    const html = document.documentElement;
    return html.classList.contains("reduce-motion")
      || html.classList.contains("reduce-effects")
      || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function winningWheelAngle(result) {
    const idx = result.pocket != null ? result.pocket : WHEEL.indexOf(result.number);
    const step = 360 / WHEEL.length;
    return LAND_DEG - ((idx + 0.5) * step);
  }

  function showResultBadge(result) {
    const el = $("#rl-result");
    if (!el || !result || result.number == null) return;
    const col = result.colour || (result.number === 0 ? "green" : REDS.has(result.number) ? "red" : "black");
    el.className = "rl-result " + col + " show";
    el.hidden = false;
    el.innerHTML = `<span class="rl-num">${result.number}</span><small>${col.toUpperCase()}</small>`;
    const stage = $("#wheel-stage");
    if (stage && !reduceMotion()) stage.classList.add("settled");
  }

  function dealerSettle() {
    dealerAction("result");
    cameraShot("result", 0.8);
    clearTimeout(rlDealerTimer);
    // Round resets a few seconds after the result is announced.
    rlDealerTimer = setTimeout(() => {
      rlDealerTimer = 0;
      dealerAction("idle", true);
      cameraShot("overview", 1.2);
    }, 3200);
  }

  function landRouletteImmediate(result) {
    setWheelPose(winningWheelAngle(result), LAND_DEG, POCKET_Y);
    showResultBadge(result);
  }

  function animateRoulette(result) {
    return new Promise((resolve) => {
      const finalLocal = winningWheelAngle(result);
      const stage = $("#wheel-stage");
      if (stage) stage.classList.remove("settled");
      if (reduceMotion()) {
        setWheelPose(finalLocal, LAND_DEG, POCKET_Y);
        showResultBadge(result);
        dealerSettle();
        if (window.CrystalFX && result && result.number != null) CrystalFX.highlightRoulette(result.number);
        resolve();
        return;
      }
      const startW = wheelAngle;
      let travel = finalLocal - startW;
      while (travel > -360 * 5) travel -= 360;
      const endW = startW + travel;
      const startB = ballAngle;
      let bTravel = LAND_DEG - startB;
      while (bTravel < 360 * 7) bTravel += 360;
      const endB = startB + bTravel;
      const dur = 5200;
      const t0 = performance.now();
      if (wheelAnim) cancelAnimationFrame(wheelAnim);
      sfx("roulette");
      dealerAction("spin"); // wheel animation starts
      cameraShot("wheel", 1.0);
      let observed = false, framed = false;
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        const we = easeOutCubic(t);
        const be = easeOutCubic(Math.min(1, t * 1.02));
        const w = startW + (endW - startW) * we;
        const b = startB + (endB - startB) * be;
        let y = TRACK_Y;
        if (t > 0.62) {
          const u = (t - 0.62) / 0.38;
          const bounce = t < 0.86 ? Math.sin(u * Math.PI * 5) * (1 - u) * 10 : 0;
          y = TRACK_Y + (POCKET_Y - TRACK_Y) * easeInOut(u) + bounce;
        }
        setWheelPose(w, b, y);
        if (!observed && t > 0.3) { observed = true; dealerAction("observe"); cameraShot("closeup", 1.2); }
        // Frame the landing pocket (always the front, LAND_DEG) before the ball drops in.
        if (!framed && t > 0.66) { framed = true; cameraShot("result", 1.3); }
        if (t < 1) wheelAnim = requestAnimationFrame(tick);
        else {
          setWheelPose(endW, endB, POCKET_Y);
          audioPlay("ball"); // the ball has dropped into its pocket
          showResultBadge(result);
          dealerSettle(); // wheel settles
          if (window.CrystalFX && result && result.number != null) CrystalFX.highlightRoulette(result.number);
          resolve();
        }
      };
      wheelAnim = requestAnimationFrame(tick);
    });
  }

  function feltHTML() {
    // --dc/--dr = desktop column/row; --mc/--mr = mobile (portrait) column/row
    const nums = [];
    for (let n = 1; n <= 36; n++) {
      const colD = 1 + Math.ceil(n / 3);
      const rowD = 3 - ((n - 1) % 3);
      const colM = ((n - 1) % 3) + 1;
      const rowM = 1 + Math.ceil(n / 3);
      const cls = REDS.has(n) ? "nr" : "nb";
      nums.push(`<button type="button" class="${cls} felt-num" style="--dc:${colD};--dr:${rowD};--mc:${colM};--mr:${rowM}" data-kind="straight" data-n="${n}" aria-label="${t("casino.bet_on", { n: n })}">${n}</button>`);
    }
    return `<div class="felt-eu" id="felt">
      <button type="button" class="n0" style="--dc:1;--dr:1;--mc:1;--mr:1" data-kind="straight" data-n="0" aria-label="${t("casino.bet_on_0")}">0</button>
      ${nums.join("")}
      <button type="button" class="ncol c3" style="--dc:14;--dr:1;--mc:1;--mr:14" data-kind="column" data-n="3" data-label="col3">2:1<span class="col-hint">3–36</span></button>
      <button type="button" class="ncol c2" style="--dc:14;--dr:2;--mc:2;--mr:14" data-kind="column" data-n="2">2:1<span class="col-hint">2–35</span></button>
      <button type="button" class="ncol c1" style="--dc:14;--dr:3;--mc:3;--mr:14" data-kind="column" data-n="1">2:1<span class="col-hint">1–34</span></button>
      <button type="button" class="nout d1" style="--dc:2;--dr:4;--mc:1;--mr:15" data-kind="dozen" data-n="1">${t("casino.1st_12")}<span class="col-hint">1–12</span></button>
      <button type="button" class="nout d2" style="--dc:6;--dr:4;--mc:2;--mr:15" data-kind="dozen" data-n="2">${t("casino.2nd_12")}<span class="col-hint">13–24</span></button>
      <button type="button" class="nout d3" style="--dc:10;--dr:4;--mc:3;--mr:15" data-kind="dozen" data-n="3">${t("casino.3rd_12")}<span class="col-hint">25–36</span></button>
      <button type="button" class="nout ev" style="--dc:2;--dr:5;--mc:1;--mr:16" data-kind="low">1–18</button>
      <button type="button" class="nout ev" style="--dc:4;--dr:5;--mc:2;--mr:16" data-kind="even">${t("casino.even")}</button>
      <button type="button" class="nout ev nr" style="--dc:6;--dr:5;--mc:3;--mr:16" data-kind="red">${t("casino.red")}</button>
      <button type="button" class="nout ev nb" style="--dc:8;--dr:5;--mc:1;--mr:17" data-kind="black">${t("casino.black")}</button>
      <button type="button" class="nout ev" style="--dc:10;--dr:5;--mc:2;--mr:17" data-kind="odd">${t("casino.odd")}</button>
      <button type="button" class="nout ev" style="--dc:12;--dr:5;--mc:3;--mr:17" data-kind="high">19–36</button>
    </div>`;
  }

  function historyHTML() {
    if (!rouletteHistory.length) return `<div class="rl-history empty">${t("ui.no_spins_yet")}</div>`;
    return `<div class="rl-history" role="list" aria-label="Recent roulette results, newest first">${rouletteHistory.map((h) =>
      `<span role="listitem" aria-label="${Number(h.number)} ${h.colour === "red" ? "red" : h.colour === "black" ? "black" : "green"}" title="${Number(h.number)} ${h.colour === "red" ? "red" : h.colour === "black" ? "black" : "green"}" class="${h.colour === "red" ? "nr" : h.colour === "black" ? "nb" : "ng"}">${Number(h.number)}</span>`
    ).join("")}</div>`;
  }

  // ---- V6 roulette chrome (all values are real: history from this session's server results,
  // limits from the server's roulette stake list, balance from the ledger) ----
  const colourClass = (c) => (c === "red" ? "nr" : c === "black" ? "nb" : "ng");

  // Ring with the last winning number; the arc is the share of recent spins (up to 16) that
  // landed on the same colour.
  function lastNumberHTML() {
    const last = rouletteHistory[0];
    const R = 26, C = 2 * Math.PI * R;
    if (!last) {
      return `<div class="rl-last empty" role="img" aria-label="${t("ui.no_spins_yet")}">
        <svg viewBox="0 0 64 64" aria-hidden="true"><circle class="rl-last-track" cx="32" cy="32" r="${R}"/></svg>
        <span class="rl-last-num">–</span><small>${t("casino.last")}</small></div>`;
    }
    const same = rouletteHistory.filter((h) => h.colour === last.colour).length;
    const share = same / rouletteHistory.length;
    return `<div class="rl-last ${colourClass(last.colour)}" role="img"
        aria-label="${t("casino.last_number_of_the_last_spins", { number: last.number, colour: last.colour, same: same, length: rouletteHistory.length, colour2: last.colour })}"
        title="${t("casino.of_the_last_spins", { same: same, length: rouletteHistory.length, colour: last.colour })}">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle class="rl-last-track" cx="32" cy="32" r="${R}"/>
        <circle class="rl-last-arc" cx="32" cy="32" r="${R}" stroke-dasharray="${(C * share).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/>
      </svg>
      <span class="rl-last-num">${last.number}</span><small>${t("casino.last")}</small></div>`;
  }

  function statsHTML() {
    const h = rouletteHistory;
    if (!h.length) return `<p class="rl-stats-empty">${t("casino.stats_appear_after_your_first_spin")}</p>`;
    const count = (f) => h.filter(f).length;
    const n = (x) => x.number;
    const rows = [
      [t("casino.red"), count((x) => x.colour === "red"), "nr"],
      [t("casino.black"), count((x) => x.colour === "black"), "nb"],
      [t("casino.zero"), count((x) => n(x) === 0), "ng"],
      [t("casino.odd"), count((x) => n(x) > 0 && n(x) % 2 === 1), ""],
      [t("casino.even"), count((x) => n(x) > 0 && n(x) % 2 === 0), ""],
      ["1–18", count((x) => n(x) >= 1 && n(x) <= 18), ""],
      ["19–36", count((x) => n(x) >= 19), ""]
    ];
    return `<p class="rl-stats-title">${t("app.last_spins_session", { count: h.length })}</p>
      <ul>${rows.map(([label, c, cls]) => `<li><span class="${cls}">${label}</span>
        <i style="--w:${Math.round((c / h.length) * 100)}%"></i><b>${c}</b></li>`).join("")}</ul>`;
  }

  // Server stake list (side.BETS via /api/config). The server checks each bet is a positive
  // amount and the balance covers the spin; it has no separate table maximum, so MAX shows the
  // largest single stake the table offers.
  function rouletteLimits() {
    const side = (CC() && CC().config && CC().config.side) || {};
    const bets = Array.isArray(side.bets) && side.bets.length ? side.bets.map(Number).filter((x) => x > 0) : CHIPS;
    return { min: Math.min(...bets), max: Math.max(...bets) };
  }

  const coinIcon = `<img class="rl-coin-ico" src="/assets/symbols/coin.webp" width="22" height="22" alt="" />`;
  const ICON_X = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
  const ICON_UNDO = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12h-2" transform="translate(0 -6)"/></svg>`;
  const ICON_REBET = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>`;
  const ICON_BARS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/></svg>`;
  const CROWN = `<svg class="rl-crown" viewBox="0 0 64 34" aria-hidden="true"><defs><linearGradient id="rl-crown-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".55" stop-color="#d4af37"/><stop offset="1" stop-color="#8a6320"/></linearGradient></defs><path fill="url(#rl-crown-g)" d="M6 30h52l3-21-13 9-16-16-16 16-13-9z"/><circle cx="32" cy="3.5" r="3" fill="#fff0b8"/><circle cx="3" cy="8" r="2.4" fill="#fff0b8"/><circle cx="61" cy="8" r="2.4" fill="#fff0b8"/><path fill="#9b1622" d="M32 14l4 6-4 6-4-6z"/></svg>`;

  function dozenNumbers(d) {
    const lo = (d - 1) * 12 + 1;
    return Array.from({ length: 12 }, (_, i) => lo + i);
  }

  function markFelt(root) {
    const scope = root || document;
    scope.querySelectorAll("#felt button").forEach((btn) => {
      const kind = btn.dataset.kind;
      const n = btn.dataset.n != null ? Number(btn.dataset.n) : null;
      const total = rouletteBets.filter((b) => {
        if (b.kind !== kind) return false;
        if (kind === "straight") return b.number === n;
        if (kind === "dozen") return b.dozen === n;
        if (kind === "column") return b.column === n;
        return true;
      }).reduce((s, b) => s + b.amount, 0);
      btn.classList.toggle("on", total > 0);
      let badge = btn.querySelector(".chip-badge");
      if (total > 0) {
        if (!badge) { badge = document.createElement("span"); badge.className = "chip-badge"; btn.appendChild(badge); }
        badge.textContent = chipLabel(total) === String(total) ? String(total) : chipLabel(total);
      } else if (badge) badge.remove();
    });
  }

  function buildRouletteBet(btn) {
    const kind = btn.dataset.kind;
    const n = btn.dataset.n != null ? Number(btn.dataset.n) : undefined;
    const bet = { kind, amount: chip };
    if (kind === "straight") bet.number = n;
    if (kind === "dozen") { bet.dozen = n; bet.numbers = dozenNumbers(n); }
    if (kind === "column") bet.column = n;
    return bet;
  }

  function paintRoulette(result, opts) {
    const keepWheel = opts && opts.keepWheel;
    const stake = rouletteBets.reduce((s, b) => s + b.amount, 0);
    const msg = result && result.number != null
      ? t("casino.winning_number") + result.number + " · payout " + money(result.payout || 0)
      : (stake ? money(stake) + t("casino.on_the_table") : t("casino.place_chips_then_spin"));
    if (keepWheel && $("#rl-rotor")) {
      const m = $("#side-msg"); if (m) m.textContent = msg;
      markFelt(document);
      historyMount();
      if (result && result.number != null && !opts.animating) showResultBadge(result);
      return $("#stage-body");
    }
    const limits = rouletteLimits();
    const balance = CC() && CC().coins != null ? Math.round(CC().coins).toLocaleString(window.CCI18N.tag()) : "0";
    const root = stage(t("ui.european_roulette"), `
      <div class="felt-table rl-table rl-v6" data-rl-view="split">
        <header class="rl-head">
          ${lastNumberHTML()}
          <div class="rl-title">${CROWN}<h3>${t("ui.european_roulette")}</h3><span class="rl-title-rule" aria-hidden="true"></span></div>
        </header>
        <div class="rl-view-toggle" role="tablist" aria-label="${t("casino.roulette_views")}">
          <button type="button" class="on" data-rl-view="split" role="tab" aria-selected="true">${t("casino.both")}</button>
          <button type="button" data-rl-view="wheel" role="tab" aria-selected="false">${t("casino.wheel")}</button>
          <button type="button" data-rl-view="table" role="tab" aria-selected="false">${t("casino.table")}</button>
        </div>
        <div class="roulette-wrap">
          <div class="wheel-box" id="rl-wheel-box">${wheelHTML()}
            <div class="rl-result" id="rl-result" role="status" aria-live="polite" hidden></div>
          </div>
          <div class="rl-board">
            <aside class="rl-side rl-side-left" aria-label="${t("casino.balance_and_table_limits")}">
              <div class="rl-panel rl-coins">${coinIcon}<small>${t("ui.coins")}</small><strong data-bind="coins">${balance}</strong></div>
              <div class="rl-panel"><small>${t("casino.min_bet")}</small><strong>${coinIcon}${limits.min.toLocaleString(window.CCI18N.tag())}</strong></div>
              <div class="rl-panel" title="${t("casino.largest_single_stake_on_this_table")}"><small>${t("ui.max_bet")}</small><strong>${coinIcon}${limits.max.toLocaleString(window.CCI18N.tag())}</strong></div>
              <button type="button" class="rl-panel rl-stats-btn" id="rl-stats-btn" aria-expanded="false" aria-controls="rl-stats" aria-label="${t("casino.stats")} — ${t("casino.session_statistics")}">${ICON_BARS}<small>${t("casino.stats")}</small></button>
            </aside>
            <div class="felt-col">
              ${feltHTML()}
              <div class="table-msg" id="side-msg">${msg}</div>
              <div class="rl-stats" id="rl-stats" hidden>${statsHTML()}</div>
            </div>
            <aside class="rl-side rl-side-right" aria-label="${t("casino.last_numbers")}">
              <small class="rl-side-title">${t("casino.last_numbers_2")}</small>
              ${historyHTML()}
            </aside>
          </div>
        </div>
        <div class="rl-bottom">
          <button type="button" class="rl-act" id="rl-clear">${ICON_X}<span>${t("casino.clear")}</span></button>
          <button type="button" class="rl-act" id="rl-undo">${ICON_UNDO}<span>${t("casino.undo")}</span></button>
          <div class="rl-chips">
            <button type="button" class="rl-chip-step" data-step="-1" aria-label="${t("casino.smaller_chip")}">‹</button>
            ${chipRack()}
            <button type="button" class="rl-chip-step" data-step="1" aria-label="${t("casino.larger_chip")}">›</button>
          </div>
          <button type="button" class="rl-act" id="rl-rebet">${ICON_REBET}<span>${t("casino.rebet")}</span></button>
          <button type="button" class="rl-spin-btn" id="rl-spin"><span>${t("casino.spin")}</span></button>
        </div>
      </div>`);
    bindChips(root);
    bindRlChrome(root);
    mountPremiumWheel();
    bindRlViews(root);
    bindFelt(root);
    markFelt(root);
    if (result && result.number != null) landRouletteImmediate(result);
    else setWheelPose(wheelAngle, ballAngle, 40);
    return root;
  }

  function historyMount() {
    const swap = (selector, html) => {
      const old = document.querySelector(selector);
      if (!old) return;
      const wrap = document.createElement("div");
      wrap.innerHTML = html;
      old.replaceWith(wrap.firstElementChild);
    };
    swap(".rl-history", historyHTML());
    swap(".rl-last", lastNumberHTML());
    const stats = $("#rl-stats"); if (stats) stats.innerHTML = statsHTML();
  }

  // Chip carousel arrows step through the denominations; the stats button toggles the panel.
  function bindRlChrome(root) {
    root.querySelectorAll(".rl-chip-step").forEach((btn) => btn.addEventListener("click", () => {
      const i = Math.max(0, CHIPS.indexOf(chip));
      const next = CHIPS[Math.min(CHIPS.length - 1, Math.max(0, i + Number(btn.dataset.step)))];
      const target = root.querySelector(`[data-chip="${next}"]`);
      if (!target) return;
      target.click();
      const rack = target.closest(".chip-rack");
      if (rack) rack.scrollTo({ left: target.offsetLeft - (rack.clientWidth - target.offsetWidth) / 2, behavior: reduceMotion() ? "auto" : "smooth" });
    }));
    const statsBtn = root.querySelector("#rl-stats-btn");
    const stats = root.querySelector("#rl-stats");
    if (statsBtn && stats) statsBtn.addEventListener("click", () => {
      stats.hidden = !stats.hidden;
      statsBtn.setAttribute("aria-expanded", stats.hidden ? "false" : "true");
    });
  }

  function setRlView(view) {
    const table = document.querySelector(".rl-table");
    if (!table || !view) return;
    table.setAttribute("data-rl-view", view);
    table.querySelectorAll(".rl-view-toggle [data-rl-view]").forEach((btn) => {
      const on = btn.getAttribute("data-rl-view") === view;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function bindRlViews(root) {
    root.querySelectorAll(".rl-view-toggle [data-rl-view]").forEach((btn) => {
      btn.addEventListener("click", () => setRlView(btn.getAttribute("data-rl-view")));
    });
  }

  function bindFelt(root) {
    root.querySelectorAll("#felt button").forEach((btn) => btn.addEventListener("click", () => {
      if (!rouletteBets.length && !busy) {
        // Betting opens for this round.
        clearTimeout(rlDealerTimer);
        rlDealerTimer = 0;
        dealerAction("place_bets");
        cameraShot("overview", 1.0); // keep the camera steady while betting
      }
      rouletteBets.push(buildRouletteBet(btn));
      sfx("chip");
      const chipBtn = root.querySelector(".chip.on") || document.querySelector(".chip.on");
      if (window.CrystalFX && CrystalFX.tossChip && chipBtn) CrystalFX.tossChip(chipBtn, btn);
      markFelt(root);
      const msg = $("#side-msg");
      if (msg) msg.textContent = money(rouletteBets.reduce((s, b) => s + b.amount, 0)) + t("casino.on_the_table");
    }));
    $("#rl-undo").addEventListener("click", () => {
      rouletteBets.pop();
      markFelt(root);
      const msg = $("#side-msg");
      if (msg) msg.textContent = rouletteBets.length ? money(rouletteBets.reduce((s, b) => s + b.amount, 0)) + t("casino.on_the_table") : t("casino.bets_cleared");
    });
    $("#rl-clear").addEventListener("click", () => {
      rouletteBets = [];
      markFelt(root);
      $("#side-msg").textContent = t("casino.bets_cleared");
    });
    $("#rl-rebet").addEventListener("click", () => {
      if (!lastRoulette.length) { toast(t("casino.no_previous_bets"), true); return; }
      rouletteBets = lastRoulette.map((b) => ({ ...b }));
      sfx("chip");
      markFelt(root);
    });
    $("#rl-spin").addEventListener("click", spinRoulette);
  }

  async function spinRoulette() {
    if (busy) return;
    if (!rouletteBets.length) { toast(t("casino.place_a_bet_first"), true); return; }
    busy = true;
    clearTimeout(rlDealerTimer);
    rlDealerTimer = 0;
    dealerAction("no_more_bets"); // spin accepted: betting closes
    try {
      lastRoulette = rouletteBets.map((b) => ({ ...b }));
      const res = await api("/api/side/roulette", { bets: rouletteBets });
      applyCoins(res);
      const st = res.result;
      const entry = { number: st.number, colour: st.colour || (st.number === 0 ? "green" : REDS.has(st.number) ? "red" : "black") };
      rouletteBets = [];
      const badge = $("#rl-result"); if (badge) { badge.hidden = true; badge.classList.remove("show"); }
      const stg = $("#wheel-stage"); if (stg) stg.classList.remove("settled");
      if (window.innerHeight < 760) setRlView("wheel");
      markFelt(document);
      const msg = $("#side-msg");
      if (msg) msg.textContent = t("casino.spinning");
      // V6: the last-number ring and LAST NUMBERS list only update once the ball has landed,
      // so they never give the result away mid-spin. (The entry is recorded either way.)
      try { await animateRoulette(st); }
      finally {
        rouletteHistory.unshift(entry);
        rouletteHistory = rouletteHistory.slice(0, 16);
        historyMount();
      }
      if (msg) msg.textContent = t("casino.winning_number") + st.number + " · payout " + money(st.payout || 0);
      maybeTableWinBeat(st, t("casino.roulette"));
    } catch (err) { dealerAction("idle", true); cameraShot("overview", 1.0); toast(err.message || t("casino.failed"), true); }
    finally { busy = false; }
  }

  function getRouletteBets() { return rouletteBets.slice(); }

  // ---- Video poker ----
  function paintVP(st) {
    const cards = (st && (st.cards || st.dealt)) || [null, null, null, null, null];
    const canDraw = st && !st.done && st.cards;
    const label = (st && (st.hand_label || (st.hand || "").replace(/_/g, " "))) || "";
    const banner = st && st.done ? resultBanner(
      st.result_banner || (st.result === "win" ? t("app.you_win") : st.result === "push" ? t("casino.push_2") : t("casino.no_win")),
      st.result === "win" ? "win" : st.result === "push" ? "push" : "lose",
      (label ? label + " · " : "") + money(st.payout || 0)
    ) : "";
    const breakRows = st && st.done ? breakdownTable([
      { name: t("casino.bet"), status: "", statusLabel: "", amount: money(st.bet) },
      { name: t("casino.returned"), status: st.result, statusLabel: (st.hand_label || label || "—") + (st.mult ? " · " + st.mult + "×" : ""), amount: money(st.payout || 0) },
    ], (st.net != null ? st.net : (st.payout || 0) - (st.bet || 0))) : "";
    const root = stage(t("casino.video_poker_jacks_or_better"), `
      <div class="felt-table vp-table">
        ${infoPanel("vp-info", t("casino.jacks_or_better_9_6"),
          `<p>${t("casino.five_card_draw_hold_any_cards")}</p>
           <table class="pay-mini">${JOB_PAYS.map(([n, p]) => `<tr><th>${n}</th><td>${p}</td></tr>`).join("")}</table>`)}
        <div class="vp-layout">
          <ol class="vp-pays">${JOB_PAYS.map(([n, p]) =>
            `<li class="${st && st.hand === n.toLowerCase().replace(/ /g, "_") ? "hit" : ""}"><span>${n}</span><b>${p}</b></li>`
          ).join("")}</ol>
          <div>
            <div class="hand vp-hand" id="vp-hand">${cards.map((c, i) => `
              <button type="button" class="vp-card ${vpHolds[i] ? "held" : ""}" data-i="${i}" ${canDraw ? "" : "disabled"}>
                ${cardHTML(c, i)}
                <span class="hold-tag">${vpHolds[i] ? t("app.hold") : t("casino.hold")}</span>
              </button>`).join("")}
            </div>
            <div class="hand-name">${st && !st.done && label ? label : ""}</div>
            ${banner}
            ${breakRows}
            <div class="table-msg step-prompt" id="side-msg">${st && st.done ? ""
              : (canDraw ? t("casino.tap_cards_to_hold_then_draw") : t("casino.choose_a_bet_and_deal"))}</div>
            ${chipRack(`<div class="actions-row">
              ${canDraw
                ? `<button type="button" class="btn btn-gold" id="vp-draw">${t("casino.draw")}</button>`
                : `<button type="button" class="btn btn-gold" id="vp-deal">${t("casino.deal")}</button>`}
            </div>`)}
          </div>
        </div>
      </div>`, "#/poker");
    bindChips(root);
    bindInfo(root);
    root.querySelectorAll(".vp-card").forEach((b) => b.addEventListener("click", () => {
      if (!canDraw) return;
      const i = Number(b.dataset.i);
      vpHolds[i] = !vpHolds[i];
      sfx("chip");
      paintVP(st);
    }));
    const deal = $("#vp-deal");
    if (deal) deal.addEventListener("click", vpDeal);
    const draw = $("#vp-draw");
    if (draw) draw.addEventListener("click", vpDraw);
  }

  async function vpDeal() {
    if (busy) return; busy = true;
    try {
      sfx("chip");
      vpHolds = [false, false, false, false, false];
      const res = await api("/api/side/videopoker", { action: "deal", bet: chip });
      applyCoins(res);
      sfx("card");
      tossFromChip(document.querySelector(".vp-table, .felt-table"));
      paintVP(res.result || res);
    } catch (err) { toast(err.message || t("casino.failed"), true); }
    finally { busy = false; }
  }

  async function vpDraw() {
    if (busy) return; busy = true;
    try {
      const res = await api("/api/side/videopoker", { action: "draw", holds: vpHolds });
      applyCoins(res);
      sfx("card");
      const vpSt = res.result || res;
      paintVP(vpSt);
      if (window.CrystalFX && CrystalFX.flipCard) {
        document.querySelectorAll(".vp-table .pcard, .felt-table .pcard").forEach((el, i) => {
          if (!vpHolds[i]) CrystalFX.flipCard(el);
        });
      }
      maybeTableWinBeat(vpSt, t("casino.video_poker_2"));
    } catch (err) { toast(err.message || t("casino.failed"), true); }
    finally { busy = false; }
  }

  // ---- Three Card Poker ----
  function paintTCP(st) {
    const waiting = st && !st.done && st.player;
    const done = st && st.done;
    const pLabel = st && (st.player_hand_label || (st.player_hand || "").replace(/_/g, " "));
    const dLabel = done && (st.dealer_hand_label || (st.dealer_hand || "").replace(/_/g, " "));
    let prompt = t("casino.place_ante_and_optional_pair_plus");
    if (waiting) prompt = t("casino.play_match_ante_or_fold");
    if (done) prompt = "";
    const hint = waiting
      ? (st.hint_play
        ? t("casino.hint_this_hand_meets_q_6")
        : t("casino.hint_below_q_6_4_typically"))
      : (!st ? t("casino.optional_hint_play_with_queen_6") : "");
    const qual = done ? `<div class="qual-badge ${st.dealer_qualifies ? "yes" : "no"}">
        ${st.dealer_qualifies ? t("casino.qualifies") : t("casino.does_not_qualify")}
        <small>${t("casino.dealer_qualifies_with_queen_high")}</small>
      </div>` : `<div class="qual-badge idle"><small>${t("casino.dealer_qualifies_with_queen_high")}</small></div>`;
    const kind = st && st.result === "lose" ? "lose" : st && st.result === "tie" ? "push" : st && st.result === "fold" ? "fold" : "win";
    const banner = done ? resultBanner(st.result_banner || t("casino.result"), kind, done && pLabel && dLabel ? t("casino.you_dealer", { pLabel: pLabel, dLabel: dLabel }) : "") : "";
    const rows = done ? breakdownTable([
      { name: t("casino.ante_2"), status: st.ante_status, statusLabel: statusWord(st.ante_status), amount: st.ante_payout != null ? money(st.ante_payout) : "—" },
      { name: t("casino.play"), status: st.play_status, statusLabel: statusWord(st.play_status), amount: st.played ? money(st.play_payout || 0) : "—" },
      { name: t("casino.pair_plus"), status: st.pair_plus_status, statusLabel: statusWord(st.pair_plus_status), amount: st.pair_plus ? money(st.pair_plus_payout || 0) : "—" },
      { name: t("casino.ante_bonus"), status: st.ante_bonus ? "win" : "", statusLabel: st.ante_bonus ? t("casino.win") : "—", amount: money(st.ante_bonus || 0) },
    ], st.net != null ? st.net : (st.payout || 0) - (st.ante || 0) - (st.pair_plus || 0) - (st.play || 0)) : "";
    const root = stage(t("casino.three_card_poker"), `
      <div class="felt-table tcp-table">
        ${infoPanel("tcp-info", t("casino.three_card_poker"),
          `<p>${t("casino.place_an_ante_and_an_optional")}</p>
           <p>${t("casino.the_dealer_qualifies_with_queen_high")}</p>
           <p>${t("casino.ante_bonus_if_you_play_straight")}</p>
           <p>${t("casino.pair_plus_pays_independently_pair_1")}</p>
           <p>${t("casino.strategy_hint_play_with_q_6")}</p>`)}
        <div class="seat dealer-spot">
          <div class="seat-label">${t("casino.dealer")}</div>
          ${qual}
          <div class="hand">${((st && st.dealer) || []).map((c, i) => cardHTML(c, i)).join("")}</div>
          <div class="hand-name">${dLabel || (waiting ? t("casino.waiting") : "")}</div>
        </div>
        ${banner}
        <div class="seat player-spot">
          <div class="seat-label">${t("casino.you")}</div>
          <div class="hand">${((st && st.player) || []).map((c, i) => cardHTML(c, i)).join("")}</div>
          <div class="hand-name">${pLabel || ""}</div>
        </div>
        <div class="tcp-spots">
          <div class="bet-circle ${tcpPP ? "on" : ""}" id="tcp-pp"><span>${money(tcpPP)}</span><small>${t("casino.pair_plus_2")}</small></div>
          <div class="bet-circle on" id="tcp-ante"><span>${money(tcpAnte)}</span><small>${t("casino.ante")}</small></div>
          <div class="bet-circle ${st && st.play ? "on" : ""}" id="tcp-play"><span>${st && st.play ? money(st.play) : "—"}</span><small>${t("casino.play_2")}</small></div>
        </div>
        ${rows}
        <div class="table-msg step-prompt" id="side-msg">${prompt}</div>
        ${hint ? `<p class="strategy-hint">${hint}</p>` : ""}
        ${chipRack(`<div class="actions-row">
          ${waiting
            ? `<button type="button" class="btn btn-gold" id="tcp-play-btn">${t("casino.play")}</button>
               <button type="button" class="btn btn-outline" id="tcp-fold">${t("casino.fold")}</button>`
            : `<button type="button" class="btn btn-gold" id="tcp-deal">${t("casino.deal")}</button>
               <button type="button" class="btn btn-outline" id="tcp-pp-toggle">${tcpPP ? t("casino.clear_pair_plus") : t("casino.add_pair_plus")}</button>`}
        </div>`)}
      </div>`, "#/poker");
    bindChips(root);
    bindInfo(root);
    const ante = $("#tcp-ante");
    if (ante && !waiting && !done) ante.addEventListener("click", () => { tcpAnte = chip; sfx("chip"); paintTCP(st); });
    const pp = $("#tcp-pp");
    if (pp && !waiting && !done) pp.addEventListener("click", () => { tcpPP = tcpPP ? 0 : chip; sfx("chip"); paintTCP(st); });
    const tog = $("#tcp-pp-toggle");
    if (tog) tog.addEventListener("click", () => { tcpPP = tcpPP ? 0 : chip; sfx("chip"); paintTCP(st); });
    const deal = $("#tcp-deal");
    if (deal) deal.addEventListener("click", () => tcpAct("deal"));
    const play = $("#tcp-play-btn");
    if (play) play.addEventListener("click", () => tcpAct("play"));
    const fold = $("#tcp-fold");
    if (fold) fold.addEventListener("click", () => tcpAct("fold"));
  }

  async function tcpAct(action) {
    if (busy) return; busy = true;
    try {
      sfx(action === "deal" ? "chip" : "card");
      const body = action === "deal" ? { action: "deal", ante: tcpAnte, pair_plus: tcpPP } : { action };
      const res = await api("/api/side/threecard", body);
      applyCoins(res);
      const st = res.result || res;
      if (action === "deal") tossFromChip(document.getElementById("tcp-ante") || document.querySelector(".tcp-table"));
      paintTCP(st);
      if (st.done) {
        document.querySelectorAll(".tcp-table .dealer-spot .pcard:not(.back)").forEach((el, i) => {
          el.classList.add("flip");
          el.style.animationDelay = (i * 90) + "ms";
          sfx("cardFlip");
          if (window.CrystalFX && CrystalFX.flipCard) CrystalFX.flipCard(el);
        });
        maybeTableWinBeat(st, t("casino.three_card"));
      }
    } catch (err) { toast(err.message || t("casino.failed"), true); }
    finally { busy = false; }
  }

  // ---- Casino War ----
  function warBanner(st) {
    if (!st) return "";
    if (st.awaiting_war) return resultBanner(t("casino.tie"), "push", t("casino.surrender_half_or_go_to_war"));
    const map = {
      win: [t("app.you_win"), "win"],
      lose: [t("casino.dealer_wins"), "lose"],
      war_win: [t("casino.you_win_the_war"), "win"],
      war_lose: [t("casino.dealer_wins_the_war"), "lose"],
      war_tie: [t("casino.push_2"), "push"],
      surrender: [t("casino.surrendered"), "fold"],
    };
    const pair = map[st.result] || [String(st.result || "").replace(/_/g, " ").toUpperCase(), ""];
    return resultBanner(pair[0], pair[1], money(st.payout || 0) + " returned");
  }

  function warBreakdown(st) {
    if (!st || (!st.done && !st.awaiting_war)) return "";
    const ante = st.bet || 0;
    const raise = st.raise || (st.war ? ante : 0);
    if (st.awaiting_war) {
      return breakdownTable([
        { name: t("casino.ante_2"), status: "push", statusLabel: t("casino.tie_2"), amount: money(ante) + t("casino.at_risk") },
      ], 0);
    }
    const rows = [];
    if (st.result === "win") rows.push({ name: t("casino.ante_2"), status: "win", statusLabel: t("casino.win_1_1"), amount: money(ante * 2) });
    else if (st.result === "lose") rows.push({ name: t("casino.ante_2"), status: "lose", statusLabel: t("casino.lose"), amount: money(0) });
    else if (st.result === "surrender") rows.push({ name: t("casino.ante_2"), status: "lose", statusLabel: t("casino.half_back"), amount: money(st.payout || 0) });
    else if (st.result === "war_win") {
      rows.push({ name: t("casino.ante_2"), status: "push", statusLabel: t("casino.push"), amount: money(ante) });
      rows.push({ name: t("casino.war_raise"), status: "win", statusLabel: t("casino.win_1_1"), amount: money(raise * 2) });
    } else if (st.result === "war_lose") {
      rows.push({ name: t("casino.ante_2"), status: "lose", statusLabel: t("casino.lose"), amount: money(0) });
      rows.push({ name: t("casino.war_raise"), status: "lose", statusLabel: t("casino.lose"), amount: money(0) });
    } else if (st.result === "war_tie") {
      rows.push({ name: t("casino.ante_2"), status: "push", statusLabel: t("casino.push"), amount: money(ante) });
      rows.push({ name: t("casino.war_raise"), status: "push", statusLabel: t("casino.push"), amount: money(raise) });
    }
    const spent = ante + (st.war ? raise : 0);
    const net = (st.payout || 0) - spent;
    return breakdownTable(rows, net);
  }

  function paintWar(st) {
    const root = stage(t("casino.casino_war"), `
      <div class="felt-table war-table">
        ${infoPanel("war-info", t("casino.casino_war"),
          `<p>${t("casino.you_and_the_dealer_each_get")}</p>
           <p>${t("casino.on_a_tie_surrender_half_the")}</p>`)}
        <div class="war-row">
          <div class="war-spot seat">
            <div class="seat-label">${t("casino.you")}</div>
            <div class="hand">${st && st.player ? cardHTML(st.player, 0) : ""}</div>
            <div class="hand-name">${st && st.player ? st.player.rank : ""}</div>
            ${st && st.player_war ? `<div class="hand-meta">${t("casino.war")}</div><div class="hand">${cardHTML(st.player_war, 1)}</div><div class="hand-name">${st.player_war.rank}</div>` : ""}
          </div>
          <div class="war-spot seat">
            <div class="seat-label">${t("casino.dealer")}</div>
            <div class="hand">${st && st.dealer ? cardHTML(st.dealer, 0) : ""}</div>
            <div class="hand-name">${st && st.dealer ? st.dealer.rank : ""}</div>
            ${st && st.dealer_war ? `<div class="hand-meta">${t("casino.war")}</div><div class="hand">${cardHTML(st.dealer_war, 1)}</div><div class="hand-name">${st.dealer_war.rank}</div>` : ""}
          </div>
        </div>
        <div class="bet-circle on"><span>${money(st && st.bet ? st.bet : chip)}</span><small>${t("casino.ante")}</small></div>
        ${warBanner(st)}
        ${warBreakdown(st)}
        <div class="table-msg step-prompt" id="side-msg">${st && st.awaiting_war ? t("casino.tie_surrender_half_or_go_to")
          : (st && st.done ? "" : t("casino.place_a_bet_and_deal_higher"))}</div>
        ${chipRack(`<div class="actions-row">
          ${st && st.awaiting_war
            ? `<button type="button" class="btn btn-gold" id="war-go">${t("casino.go_to_war")}</button>
               <button type="button" class="btn btn-outline" id="war-surrender">${t("casino.surrender")}</button>`
            : `<button type="button" class="btn btn-gold" id="war-deal">${t("casino.deal")}</button>`}
        </div>`)}
      </div>`);
    bindChips(root);
    bindInfo(root);
    const deal = $("#war-deal");
    if (deal) deal.addEventListener("click", () => warAct("deal"));
    const goBtn = $("#war-go");
    if (goBtn) goBtn.addEventListener("click", () => warAct("war"));
    const sur = $("#war-surrender");
    if (sur) sur.addEventListener("click", () => warAct("surrender"));
  }

  async function warAct(action) {
    if (busy) return; busy = true;
    try {
      sfx(action === "deal" ? "chip" : "card");
      const body = action === "deal" ? { action: "deal", bet: chip } : { action };
      const res = await api("/api/side/war", body);
      applyCoins(res);
      const warSt = res.result || res;
      if (action === "deal") tossFromChip(document.querySelector(".war-table .bet-circle, .felt-table"));
      paintWar(warSt);
      maybeTableWinBeat(warSt, t("casino.casino_war_2"));
    } catch (err) { toast(err.message || t("casino.failed"), true); }
    finally { busy = false; }
  }


    // ---- High card / mines / scratch / dice (full-stage versions) ----
  function paintHigh(st) {
    const root = stage(t("casino.high_card"), `
      <div class="felt-table">
        <div class="war-row">
          <div class="war-spot"><div class="hand-meta">${t("casino.you")}</div><div class="hand">${st && st.player ? cardHTML(st.player, 0) : ""}</div></div>
          <div class="war-spot"><div class="hand-meta">${t("casino.dealer")}</div><div class="hand">${st && st.dealer ? cardHTML(st.dealer, 0) : ""}</div></div>
        </div>
        <div class="table-msg">${st ? (st.result + " · " + money(st.payout || 0)) : t("casino.higher_card_wins_even_money_ties")}</div>
        ${chipRack(`<div class="actions-row">
          ${st && st.awaiting_war
            ? `<button type="button" class="btn btn-gold" id="hc-war">${t("casino.war")}</button><button type="button" class="btn btn-outline" id="hc-push">${t("casino.push")}</button>`
            : `<button type="button" class="btn btn-gold" id="hc-play">${t("casino.play")}</button>`}
        </div>`)}
      </div>`);
    bindChips(root);
    const play = $("#hc-play"); if (play) play.addEventListener("click", () => hcPlay("deal"));
    const war = $("#hc-war"); if (war) war.addEventListener("click", () => hcPlay("war"));
    const push = $("#hc-push"); if (push) push.addEventListener("click", () => hcPlay("push"));
  }

  async function hcPlay(action) {
    if (busy) return; busy = true;
    try {
      sfx("card");
      const body = action === "deal" ? { bet: chip, war_option: true } : { action };
      const res = await api("/api/side/highcard", body);
      applyCoins(res);
      paintHigh(res.result);
      maybeTableWinBeat(res.result, t("casino.high_card_2"));
    } catch (err) { toast(err.message || t("casino.failed"), true); }
    finally { busy = false; }
  }

  function paintDice(st) {
    const die = (n) => `<div class="die">${n || "?"}</div>`;
    const root = stage(t("casino.lucky_dice"), `
      <div class="felt-table">
        <div class="dice-pair">
          <div>${(st && st.player ? st.player : [0, 0]).map(die).join("")}<div class="hint">${t("casino.you_2", { p2: st && st.player_total != null ? st.player_total : "" })}</div></div>
          <div>${(st && st.dealer ? st.dealer : [0, 0]).map(die).join("")}<div class="hint">${t("casino.dealer_2", { p4: st && st.dealer_total != null ? st.dealer_total : "" })}</div></div>
        </div>
        <div class="table-msg">${st ? st.result + " · " + money(st.payout || 0) : t("casino.roll_2d6_against_the_dealer_higher")}</div>
        ${chipRack(`<div class="actions-row"><button type="button" class="btn btn-gold" id="dc-play">${t("casino.roll")}</button></div>`)}
      </div>`);
    bindChips(root);
    $("#dc-play").addEventListener("click", async () => {
      if (busy) return; busy = true;
      try {
        sfx("dice");
        const res = await api("/api/side/dice", { bet: chip });
        applyCoins(res);
        paintDice(res.result);
        maybeTableWinBeat(res.result, t("casino.lucky_dice_2"));
      } catch (err) { toast(err.message || t("casino.failed"), true); }
      finally { busy = false; }
    });
  }

  function paintMines(st) {
    const picks = new Set((st && st.picks) || []);
    const bombs = new Set((st && st.done && st.bombs) || []);
    const cells = Array.from({ length: 25 }, (_, i) => {
      const last = st && st.picks && st.picks[st.picks.length - 1];
      const cls = picks.has(i) ? (bombs.has(i) || (st && st.boom && i === last) ? "bomb" : "safe") : "";
      const G = CG();
      const gem = G ? G.GEM_TYPES[(i * 7) % G.GEM_TYPES.length] : null;
      const label = picks.has(i)
        ? (cls === "bomb" ? "💥" : (G ? `<img class="mine-gem" src="${G.gemstoneGraphic(gem)}" alt="${t("casino.safe_crystal")}" draggable="false" />` : "✦"))
        : "";
      const name = `Tile ${i + 1}: ${cls === "bomb" ? "mine" : cls === "safe" ? "safe crystal" : "covered"}`;
      return `<button type="button" class="${cls}" data-tile="${i}" aria-label="${name}" ${st && !st.done ? "" : "disabled"}>${label}</button>`;
    }).join("");
    const minePick = [1,2,3,4,5].map((n) => `<button type="button" data-mines="${n}" class="${n === minesCount ? "on" : ""}">${t("casino.mines", { n: n })}</button>`).join("");
    const root = stage(t("casino.crystal_mines"), `
      <div class="felt-table">
        <div class="mines-grid">${cells}</div>
        <div class="table-msg">${st ? (st.boom ? t("casino.mine") : (st.done ? t("casino.cashed_out") : t("casino.multiplier"))) + (st.done ? money(st.payout || 0) : (t("casino.mines_next", { mult: (st.multiplier || 1).toFixed(2), next: st.next_multiplier != null ? Number(st.next_multiplier).toFixed(2) : "—" }))) : t("casino.pick_safe_crystals_then_cash_out")}</div>
        ${chipRack(`<div class="bet-row" style="margin:.6rem 0">${minePick}</div>
          <div class="actions-row">${!st || st.done ? `<button type="button" class="btn btn-gold" id="mn-start">${t("app.start")}</button>` : `<button type="button" class="btn btn-gold" id="mn-cash">${t("casino.cash_out")}</button>`}</div>`)}
      </div>`);
    bindChips(root);
    root.querySelectorAll("[data-mines]").forEach((b) => b.addEventListener("click", () => {
      minesCount = Number(b.dataset.mines);
      root.querySelectorAll("[data-mines]").forEach((x) => x.classList.toggle("on", Number(x.dataset.mines) === minesCount));
    }));
    const startBtn = $("#mn-start"); if (startBtn) startBtn.addEventListener("click", () => minesAct("start"));
    const cash = $("#mn-cash"); if (cash) cash.addEventListener("click", () => minesAct("cashout"));
    root.querySelectorAll("[data-tile]").forEach((b) => b.addEventListener("click", () => minesAct("pick", Number(b.dataset.tile))));
  }

  async function minesAct(action, tile) {
    if (busy) return; busy = true;
    try {
      sfx("chip");
      const body = action === "start" ? { action: "start", bet: chip, mines: minesCount } : { action, tile };
      const res = await api("/api/side/mines", body);
      applyCoins(res);
      paintMines(res.result);
    } catch (err) { toast(err.message || t("casino.failed"), true); }
    finally { busy = false; }
  }

  function paintScratch(st) {
    const cells = Array.from({ length: 9 }, (_, i) => {
      const sym = st && st.grid ? st.grid[i] : "";
      return `<button type="button" data-i="${i}" class="${st ? "revealed" : ""}">${st ? (sym || "").slice(0, 8) : "✦"}</button>`;
    }).join("");
    const root = stage(t("casino.dragon_scratch"), `
      <div class="felt-table">
        <div class="scratch-grid" id="scratch-grid">${cells}</div>
        <div class="table-msg" id="side-msg">${st ? (t("casino.prize") + money(st.payout || 0) + (st.mult ? " · " + st.mult + "×" : "")) : t("casino.buy_a_card_and_scratch_prize")}</div>
        ${chipRack(`<div class="actions-row"><button type="button" class="btn btn-gold" id="sc-play">${t("casino.buy_card")}</button></div>`)}
      </div>`);
    bindChips(root);
    $("#sc-play").addEventListener("click", async () => {
      if (busy) return; busy = true;
      try {
        const res = await api("/api/side/scratch", { bet: chip });
        applyCoins(res);
        const r = res.result;
        const grid = $("#scratch-grid");
        grid.querySelectorAll("button").forEach((b) => { b.className = ""; b.textContent = "✦"; });
        for (const i of r.reveal_order || []) {
          sfx("scratch");
          const b = grid.querySelector(`[data-i="${i}"]`);
          if (b) { b.classList.add("revealed"); b.textContent = (r.grid[i] || "").slice(0, 8); }
          await sleep(160);
        }
        $("#side-msg").textContent = t("casino.prize") + money(r.payout || 0) + (r.mult ? " · " + r.mult + "×" : "");
      } catch (err) { toast(err.message || t("casino.failed"), true); }
      finally { busy = false; }
    });
  }


  function bacSpotLabel(spot) {
    return ({ player: t("casino.player"), banker: t("casino.banker"), tie: t("casino.tie_2"), player_pair: t("casino.player_pair"), banker_pair: t("casino.banker_pair") })[spot] || spot;
  }
  function bacPays(spot) {
    return ({ player: "1:1", banker: "0.95:1", tie: "8:1", player_pair: "11:1", banker_pair: "11:1" })[spot] || "";
  }
  function paintBacRoad(road) {
    const list = road || baccaratRoad || [];
    if (!list.length) return `<div class="bac-road" aria-label="${t("casino.bead_road")}"><span class="bac-road-empty">${t("casino.the_road_fills_with_honest_results")}</span></div>`;
    return `<div class="bac-road" aria-label="${t("casino.bead_road_of_the_last_hands", { length: list.length })}">${list.map((h) => {
      const w = h.winner || "tie";
      const marks = (h.player_pair ? "PP " : "") + (h.banker_pair ? "BP " : "") + (h.natural ? "N" : "");
      const title = `${w === "player" ? t("casino.player") : w === "banker" ? t("casino.banker") : t("casino.tie_2")} ${h.player_point ?? ""}–${h.banker_point ?? ""}${marks ? " · " + marks.trim() : ""}`;
      return `<span class="bead ${w}${h.natural ? " natural" : ""}${h.player_pair ? " pp" : ""}${h.banker_pair ? " bp" : ""}" title="${title}">${w === "player" ? "P" : w === "banker" ? "B" : "T"}</span>`;
    }).join("")}</div>`;
  }
  function paintBaccarat(st) {
    if (st && Array.isArray(st.road)) baccaratRoad = st.road;
    else if (!baccaratRoad.length) {
      const side = (CC() && CC().config && CC().config.side) || {};
      if (side.baccarat && Array.isArray(side.baccarat.road)) baccaratRoad = side.baccarat.road;
    }
    const bets = (st && st.bets) || baccaratBets;
    const winner = st && st.winner;
    const root = stage(t("ui.baccarat"), `
      <div class="felt-table bac-table">
        ${infoPanel("bac-info", t("casino.punto_banco_baccarat"),
          `<p>${t("casino.eight_deck_shoe_reshuffled_when_fewer")}</p>
           <p>${t("casino.naturals_8_or_9_stand_player")}</p>
           <p>${t("casino.player_pays_1_1_banker_pays")}</p>
           <p>${t("casino.the_bead_road_is_a_history")}</p>`)}
        ${paintBacRoad(baccaratRoad)}
        <div class="bac-seats">
          <div class="bac-seat ${winner === "player" ? "won" : winner === "tie" ? "push" : ""}">
            <div class="seat-label">${t("casino.player_2", { p4: st && st.player ? "· " + st.player_point : "" })}</div>
            <div class="hand">${(st && st.player ? st.player : []).map((c, i, arr) => cardHTML(c, i) /* squeeze last */.replace('class="pcard', i === arr.length-1 && st && st.done ? 'class="pcard fx-squeeze-pending' : 'class="pcard')).join("")}</div>
          </div>
          <div class="bac-seat ${winner === "banker" ? "won" : winner === "tie" ? "push" : ""}">
            <div class="seat-label">${t("casino.banker_2", { p7: st && st.banker ? "· " + st.banker_point : "" })}</div>
            <div class="hand">${(st && st.banker ? st.banker : []).map((c, i, arr) => cardHTML(c, i).replace('class="pcard', i === arr.length-1 && st && st.done ? 'class="pcard fx-squeeze-pending' : 'class="pcard')).join("")}</div>
          </div>
        </div>
        ${st && st.why ? resultBanner(st.why, winner === "tie" ? "push" : ((st.payout || 0) > (st.bet || 0) ? "win" : (st.payout || 0) === (st.bet || 0) && (st.bet || 0) > 0 ? "push" : "lose")) : ""}
        <div class="bac-spots">
          ${["player","banker","tie","player_pair","banker_pair"].map((spot) => `
            <button type="button" class="bac-spot ${spot} ${bets[spot] ? "on" : ""}" data-bac="${spot}">
              <strong>${bacSpotLabel(spot)}</strong>
              <small>${bacPays(spot)}</small>
              <span class="bac-amt">${bets[spot] ? money(bets[spot]) : "—"}</span>
            </button>`).join("")}
        </div>
        <div class="table-msg" id="side-msg">${st && st.done ? (st.why || "")
          : t("casino.tap_a_spot_to_place_the")}</div>
        ${chipRack(`<div class="actions-row">
          <button type="button" class="btn btn-gold" id="bac-deal">${t("casino.deal")}</button>
          <button type="button" class="btn btn-outline" id="bac-clear">${t("casino.clear_bets")}</button>
        </div>`)}
      </div>`);
    bindChips(root);
    bindInfo(root);
    root.querySelectorAll(".fx-squeeze-pending").forEach((el) => {
      const reveal = () => {
        el.classList.remove("fx-squeeze-pending");
        sfx("cardFlip");
        if (window.CrystalFX) CrystalFX.squeezeCard(el);
      };
      el.addEventListener("click", reveal, { once: true });
    });
    root.querySelectorAll("[data-bac]").forEach((b) => b.addEventListener("click", () => {
      const spot = b.dataset.bac;
      baccaratBets[spot] = (baccaratBets[spot] || 0) + chip;
      sfx("chip");
      tossFromChip(b);
      paintBaccarat(st && st.done ? null : st);
    }));
    const clear = $("#bac-clear");
    if (clear) clear.addEventListener("click", () => {
      baccaratBets = { player: 0, banker: 0, tie: 0, player_pair: 0, banker_pair: 0 };
      paintBaccarat(null);
    });
    const deal = $("#bac-deal");
    if (deal) deal.addEventListener("click", async () => {
      if (busy) return;
      const total = Object.values(baccaratBets).reduce((a, n) => a + n, 0);
      if (total <= 0) { toast(t("casino.place_at_least_one_baccarat_bet"), true); return; }
      busy = true;
      try {
        const res = await api("/api/side/baccarat", { bets: { ...baccaratBets } });
        applyCoins(res);
        const r = res.result || res;
        if (Array.isArray(r.road)) baccaratRoad = r.road;
        tossFromChip(document.querySelector(".bac-spot.on, .bac-spots"));
        paintBaccarat(r);
        maybeTableWinBeat(r, t("casino.baccarat"));
      } catch (err) { toast(err.message || t("casino.failed"), true); }
      finally { busy = false; }
    });
  }

  function kenoPayRows(count) {
    const side = (CC() && CC().config && CC().config.side && CC().config.side.keno) || {};
    const pays = (side.pays && side.pays[String(count)]) || {};
    const rtp = side.rtp && side.rtp[String(count)];
    const rows = Object.keys(pays).sort((a, b) => Number(b) - Number(a)).map((h) =>
      `<tr><td>${h} hit${h === "1" ? "" : "s"}</td><td>${Number(pays[h])}×</td></tr>`
    ).join("");
    const rtpLine = rtp != null ? `<p class="keno-rtp">${t("app.keno_rtp", { count: count, rtp: (Number(rtp) * 100).toFixed(2) })}</p>` : "";
    return `<table class="keno-pays"><thead><tr><th>${t("casino.hits")}</th><th>${t("casino.pays")}</th></tr></thead><tbody>${rows || `<tr><td colspan='2'>${t("casino.pick_numbers_to_see_pays")}</td></tr>`}</tbody></table>${rtpLine}`;
  }
  function paintKeno(st) {
    if (st && Array.isArray(st.picks)) kenoPicks = st.picks.slice();
    const drawn = new Set((st && st.drawn) || []);
    const hits = new Set((st && st.hits) || []);
    const count = kenoPicks.length || kenoCount;
    const root = stage(t("ui.keno"), `
      <div class="felt-table keno-table">
        ${infoPanel("keno-info", t("casino.crystal_keno"),
          `<p>${t("casino.choose_1_to_10_numbers_from")}</p>
           <p>${t("casino.pays_are_fixed_published_multipliers_of")}</p>
           <p>${t("casino.coins_have_no_cash_value_and")}</p>`)}
        <div class="keno-toolbar">
          <label>${t("casino.picks")} <select id="keno-count">${[1,2,3,4,5,6,7,8,9,10].map((n) =>
            `<option value="${n}" ${n === (kenoPicks.length || kenoCount) ? "selected" : ""}>${n}</option>`).join("")}</select></label>
          <button type="button" class="btn btn-outline" id="keno-quick">${t("casino.quick_pick")}</button>
          <button type="button" class="btn btn-outline" id="keno-clear">${t("casino.clear")}</button>
        </div>
        <div class="keno-board" id="keno-board">${Array.from({ length: 80 }, (_, i) => {
          const n = i + 1;
          const picked = kenoPicks.includes(n);
          const isDrawn = drawn.has(n);
          const isHit = hits.has(n);
          const drawIdx = (st && Array.isArray(st.drawn)) ? st.drawn.indexOf(n) : -1;
          const kenoStyle = drawIdx >= 0 ? ` style="--keno-i:${drawIdx}"` : "";
          return `<button type="button" class="keno-ball${picked ? " picked" : ""}${isDrawn ? " drawn fx-keno-ball" : ""}${isHit ? " hit" : ""}" data-n="${n}" aria-label="${t("casino.keno_number", { n: n, p6: picked ? t("casino.keno_selected") : "", p7: isDrawn ? t("casino.keno_drawn") : "", p8: isHit ? t("casino.keno_hit") : "" })}"${kenoStyle}>${n}</button>`;
        }).join("")}</div>
        <div class="keno-side">
          ${kenoPayRows(kenoPicks.length || kenoCount)}
        </div>
        ${st && Array.isArray(st.drawn) && st.drawn.length && CG() ? `<div class="crystal-keno-balls" id="keno-drawn" aria-label="${t("casino.drawn_numbers")}"></div>` : ""}
        ${st && st.done ? resultBanner(
          t("casino.caught_of", { caught: st.caught, pick_count: st.pick_count, multiplier: Number(st.multiplier), p4: st.payout ? t("casino.paid") + money(st.payout) : t("casino.no_win_2") }),
          st.payout > st.bet ? "win" : (st.payout === st.bet ? "push" : "lose")
        ) : ""}
        <div class="table-msg" id="side-msg">${st && st.done ? (st.result || "")
          : t("app.keno_select", { count: kenoPicks.length || kenoCount, chosen: kenoPicks.length })}</div>
        ${chipRack(`<div class="actions-row">
          <button type="button" class="btn btn-gold" id="keno-draw">${t("casino.draw")}</button>
        </div>`)}
      </div>`);
    bindChips(root);
    bindInfo(root);
    const drawnStrip = $("#keno-drawn");
    if (drawnStrip && CG()) CG().revealKenoBalls(drawnStrip, st.drawn, { hits: st.drawn.filter((n) => kenoPicks.includes(n)) });
    const syncCount = () => {
      const sel = $("#keno-count");
      kenoCount = Number(sel && sel.value) || kenoCount;
    };
    const countSel = $("#keno-count");
    if (countSel) countSel.addEventListener("change", () => {
      syncCount();
      if (kenoPicks.length > kenoCount) kenoPicks = kenoPicks.slice(0, kenoCount);
      paintKeno(null);
    });
    root.querySelectorAll(".keno-ball").forEach((b) => b.addEventListener("click", () => {
      if (st && st.done) { /* allow new card */ }
      const n = Number(b.dataset.n);
      const i = kenoPicks.indexOf(n);
      if (i >= 0) kenoPicks.splice(i, 1);
      else {
        syncCount();
        if (kenoPicks.length >= kenoCount) { toast(t("casino.clear_a_number_or_raise_the"), true); return; }
        kenoPicks.push(n);
        kenoPicks.sort((a, c) => a - c);
        tossFromChip(b);
      }
      paintKeno(null);
    }));
    const quick = $("#keno-quick");
    if (quick) quick.addEventListener("click", () => {
      syncCount();
      const pool = Array.from({ length: 80 }, (_, i) => i + 1);
      kenoPicks = [];
      for (let i = 0; i < kenoCount; i++) {
        const j = Math.floor(Math.random() * pool.length);
        kenoPicks.push(pool.splice(j, 1)[0]);
      }
      kenoPicks.sort((a, c) => a - c);
      sfx("chip");
      paintKeno(null);
    });
    const clr = $("#keno-clear");
    if (clr) clr.addEventListener("click", () => { kenoPicks = []; paintKeno(null); });
    const draw = $("#keno-draw");
    if (draw) draw.addEventListener("click", async () => {
      if (busy) return;
      syncCount();
      const useQuick = kenoPicks.length === 0;
      if (!useQuick && kenoPicks.length !== kenoCount) {
        toast(t("app.keno_exact", { count: kenoCount }), true);
        return;
      }
      busy = true;
      try {
        const body = { bet: chip, count: kenoCount };
        if (!useQuick) body.picks = kenoPicks.slice();
        const res = await api("/api/side/keno", body);
        applyCoins(res);
        const r = res.result || res;
        kenoPicks = (r.picks || []).slice();
        // Animate the draw: first show picks only, then reveal balls.
        const board = $("#keno-board");
        if (board && Array.isArray(r.drawn) && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
          paintKeno({ ...r, drawn: [], hits: [], done: false, result: t("casino.drawing") });
          const shown = [];
          for (const n of r.drawn) {
            shown.push(n);
            const el = document.querySelector(`.keno-ball[data-n="${n}"]`);
            if (el) {
              el.classList.add("drawn");
              if ((r.hits || []).includes(n)) el.classList.add("hit");
              if (window.CrystalFX && CrystalFX.kenoBall) CrystalFX.kenoBall(el, shown.length - 1);
            }
            audioPlay("kenoBall"); // one cue per drawn ball as it is revealed
            await sleep(70);
          }
        }
        paintKeno(r);
        maybeTableWinBeat(r, t("casino.keno"));
      } catch (err) { toast(err.message || t("casino.failed"), true); }
      finally { busy = false; }
    });
  }

  function startHeroCarousel() {
    const root = $("#hero-carousel");
    if (!root) return;
    const slides = $$(".hero", root);
    const dots = $$(".hero-dots button", root);
    if (slides.length < 2) return;
    let i = 0;
    const show = (n) => {
      i = (n + slides.length) % slides.length;
      slides.forEach((s, k) => s.classList.toggle("is-on", k === i));
      dots.forEach((d, k) => { d.classList.toggle("is-on", k === i); d.setAttribute("aria-current", k === i ? "true" : "false"); });
    };
    dots.forEach((d) => d.addEventListener("click", (e) => {
      e.preventDefault();
      show(Number(d.dataset.hero) || 0);
    }));
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) setInterval(() => show(i + 1), 5600);
  }

  function wireShell() {
    window.addEventListener("hashchange", () => apply());
    startHeroCarousel();
    $$(".view-nav button").forEach((b) => {
      // app.js also binds setView; that's fine — it calls go().
    });
    document.body.addEventListener("click", (e) => {
      const daily = e.target.closest(".js-daily");
      if (daily && CC() && CC().claimDaily) { e.preventDefault(); CC().claimDaily(); }
      const hourly = e.target.closest(".js-hourly");
      if (hourly && CC() && CC().claimHourly) { e.preventDefault(); CC().claimHourly(); }
      const shop = e.target.closest(".js-shop");
      if (shop && CC() && CC().openShop) { e.preventDefault(); CC().openShop(); }
      const prizes = e.target.closest(".js-prizes");
      if (prizes && CC() && CC().openPrizes) { e.preventDefault(); CC().openPrizes(); }
    });
  }

  // premiumPocket: QA read-out of the number under the 3D ball (null when the SVG wheel is in use).
  const premiumPocket = () => (premiumWheel && premiumWheel.pocketUnderBall ? premiumWheel.pocketUnderBall() : null);
  // premiumBallScreen: QA read-out of the 3D ball's position on screen (CSS px), to check the result plaque never covers it.
  const premiumBallScreen = () => (premiumWheel && premiumWheel.ballScreen ? premiumWheel.ballScreen() : null);
  const graphicsStats = () => (premiumWheel && premiumWheel.getStats ? premiumWheel.getStats() : null);
  // svgPocket: QA read-out of the number under the 2D (SVG) ball, from the same pose that drives
  // the 3D wheel. Used to check the fallback stays on the server result after a GPU reset.
  const svgPocket = () => {
      const step = 360 / WHEEL.length;
      const local = normDeg(ballAngle - wheelAngle);
      return WHEEL[Math.floor(local / step) % WHEEL.length];
  };
  // graphicsPerf: QA handle on the V7 performance engine of the live 3D wheel (or null).
  const graphicsPerf = () => (premiumWheel && premiumWheel.performance) || null;
  // lobby3D: QA read-out/handle for the V9/V15 lobby (null when it is skipped or not mounted).
  const lobby3DHandle = () => lobby3D;
  window.CrystalShell = { go, apply, start, refreshHud, renderLobby, getRouletteBets, buildRouletteBet, premiumPocket, premiumBallScreen, graphicsStats, svgPocket, graphicsPerf, lobby3D: lobby3DHandle };
  wireShell();
  // app.js finished loading the ledger before this script ran: start the router now (deep links).
  if (window.__crystalShellPending) { window.__crystalShellPending = false; start(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { /* start() is called from app.js after ledger load */ });
})();
