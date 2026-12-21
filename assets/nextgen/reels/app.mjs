// V53-V57 next-generation reel games: screen, controls, features and server integration.
// The server decides everything (POST /api/side/<game>); this module only presents the returned result.

import { ReelStage } from "./engine.mjs";
import { SCENES, clearScenes } from "./scenes.mjs";
import { SYMBOL_IDS, preloadPremiumArt } from "./art.mjs";
import { createGameAudio } from "./audio.mjs";
import { DESIGNS, designAspect, designTheme, loadDesign } from "./design.mjs";
import { createStory, CHAPTERS, seenChapters } from "./story.mjs";

export const GAMES = {
  lucky777: { title: "Lucky 777 Classic", short: "Lucky 777", reels: 3, rows: 3, aspect: "4 / 4.2", tagline: "Three mechanical reels · 5 lines · cherries pay from the left" },
  pharaohfortune: { title: "Pharaoh's Fortune", short: "Pharaoh's Fortune", reels: 5, rows: 3, aspect: "16 / 11", tagline: "Five reels · 10 lines · Temple Gate free spins ×3" },
  crystalcrown: { title: "Crown Jewels Progressive", short: "Crown Jewels", reels: 5, rows: 3, aspect: "16 / 11.5", tagline: "Five reels · 20 lines · shared progressive" },
  underworld: { title: "Underworld Empire", short: "Underworld Empire", reels: 5, rows: 3, aspect: "16 / 11", tagline: "Five reels · 20 lines · Safehouse vault bonus" },
  reactorx: { title: "Reactor X", short: "Reactor X", reels: 6, rows: 7, aspect: "16 / 12", variable: true, tagline: "Six reels · 2–7 rows each · up to 117,649 ways" },
};

const $ = (sel, el = document) => el.querySelector(sel);
const CC = () => window.CrystalCasino;
const fmt = (n) => Number(n || 0).toLocaleString();
const reducedMotion = () => document.documentElement.classList.contains("reduce-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches;
// V60: the player's resolved preset (Auto picks Low/Medium/High from device signals; Ultra only by choice).
// <html data-crystal-quality> folds Ultra into High for older CSS, so read Settings directly when available.
function quality() {
  try {
    const S = window.CrystalSettings;
    if (S && S.resolveGraphics) { const st = S.load ? S.load() : {}; return S.resolveGraphics(st.graphics || "auto"); }
  } catch (e) { /* fall back */ }
  return document.documentElement.dataset.crystalQuality || "medium";
}
// V60 battery-aware rendering: on battery below 20% the engine drops ambient motion and particles.
const power = { saver: false };
if (navigator.getBattery) {
  navigator.getBattery().then((b) => {
    const update = () => {
      const saver = !b.charging && b.level <= 0.2;
      if (saver !== power.saver) { power.saver = saver; if (current) current.stage.setPowerSaver(saver); }
    };
    update();
    b.addEventListener("levelchange", update);
    b.addEventListener("chargingchange", update);
  }).catch(() => {});
}
const newPlayId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

let current = null;

function rules(gid) {
  const side = (CC() && CC().config && CC().config.side) || {};
  return side[gid] || null;
}
function stakes() {
  const side = (CC() && CC().config && CC().config.side) || {};
  return side.bets || [100, 200, 500, 1000, 2000, 5000, 10000, 25000, 50000];
}

async function post(gid, body) {
  if (CC() && CC().api) return CC().api(`/api/side/${gid}`, { method: "POST", body: JSON.stringify(body) });
  const res = await fetch(`/api/side/${gid}`, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw Object.assign(new Error((data && data.error) || `Request failed (${res.status})`), { status: res.status });
  return data;
}

function paytableHtml(gid) {
  const r = rules(gid);
  if (!r) return "<p>Rules are loading. Check your connection and try again.</p>";
  const name = Object.fromEntries((r.symbols || []).map((s) => [s.id, s.name]));
  const rows = [];
  if (r.kind === "classic") {
    Object.entries(r.pays3).forEach(([s, m]) => rows.push([`3 × ${name[s]}`, `${m} × line bet`]));
    rows.push(["Any 3 BARs (mixed)", `${r.any_bar} × line bet`]);
    Object.entries(r.cherry).sort((a, b) => b[0] - a[0]).forEach(([n, m]) => rows.push([`${n} Cherr${n === "1" ? "y" : "ies"} from the left`, `${m} × line bet`]));
  } else if (r.kind === "lines") {
    Object.entries(r.pays).forEach(([s, t]) => rows.push([name[s], Object.entries(t).map(([k, m]) => `${k}× ${m}`).join(" · ")]));
    if (r.scatter) rows.push([`${name[r.scatter]} (anywhere)`, Object.entries(r.scatter_pays_total_bet || {}).map(([k, m]) => `${k}× ${m} × stake`).join(" · ")]);
  } else {
    Object.entries(r.pays_per_way_units).forEach(([s, t]) => rows.push([name[s], Object.entries(t).map(([k, m]) => `${k} reels ${m}`).join(" · ")]));
  }
  const extra = [];
  if (r.pay_unit) extra.push(`Pays are in ${r.pay_unit}.`);
  if (r.unit) extra.push(`Ways pays are per way, ${r.unit}. Each reel shows 2–7 symbols; ways = symbols per reel multiplied left to right.`);
  if (r.wild) extra.push(`${name[r.wild]} substitutes for every paying symbol${r.scatter ? ` except ${name[r.scatter]}` : ""}.`);
  if (r.free_spins) extra.push(`3/4/5+ ${name[r.scatter]} award ${Object.values(r.free_spins).join("/")} free spins with every win ×${r.free_mult}. Chance per spin: ${(r.p_free_spins * 100).toFixed(2)}%.`);
  if (r.vault) extra.push(`3+ ${name[r.scatter]} open the vault: one prize of ${r.vault.map((v) => `${v.mult}× (${v.chance_percent}%)`).join(", ")} of your stake. The prize is fixed by the server when the bonus triggers.`);
  if (r.jackpot_rules) { const j = r.jackpot_rules; extra.push(`Progressive: ${j.contribution_percent}% of every stake is added. ${j.trigger} ${j.award} ${j.after_award} Seed ${fmt(j.seed)} coins.`); }
  return `<table class="ng-pay"><tbody>${rows.map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join("")}</tbody></table>
    <ul class="ng-rules">${extra.map((e) => `<li>${e}</li>`).join("")}
      <li>Long-run return to player: <strong>${r.rtp_percent}%</strong> (exact, from the published weights).</li>
      <li>Every result is decided by the server before the reels move. Coins are virtual, have no cash value and cannot be redeemed.</li></ul>`;
}

const ratio = (a) => { const [w, h] = a.split("/").map(Number); return (w / h).toFixed(4); };

function render(gid) {
  const g = { ...GAMES[gid] };
  if (DESIGNS[gid]) g.aspect = designAspect(gid); // V71: the cabinet takes the design's proportions
  const stage = document.getElementById("ng-stage");
  stage.dataset.game = gid;
  stage.innerHTML = `
    <div class="ng-shell ng-${gid}${DESIGNS[gid] ? " ng-design" : ""}">
      <header class="ng-head">
        <button type="button" class="ng-btn ng-back" data-act="back" aria-label="Back to the games lobby">‹ Lobby</button>
        <h2 class="ng-title">${g.title}</h2>
        <button type="button" class="ng-btn" data-act="info" aria-haspopup="dialog">Paytable</button>
      </header>
      ${gid === "crystalcrown" ? `<div class="ng-jackpot" aria-live="off"><span>Progressive</span><strong data-bind="jackpot">—</strong></div>` : ""}
      <div class="ng-cabinet" style="aspect-ratio:${g.aspect};max-width:calc(var(--ng-cab-vh, 58vh) * ${ratio(g.aspect)})">
        <canvas class="ng-canvas" role="img" aria-label="${g.title} reels"></canvas>
        <div class="ng-overlay" hidden></div>
      </div>
      <p class="ng-result" aria-live="polite" data-bind="result">${g.tagline}</p>
      <div class="ng-controls">
        <div class="ng-meter ng-bet"><span id="ng-bet-l">Bet</span>
          <div class="ng-stake" role="group" aria-labelledby="ng-bet-l">
            <button type="button" class="ng-step" data-act="less" aria-label="Lower stake">−</button>
            <output data-bind="stake" aria-live="polite"></output>
            <button type="button" class="ng-step" data-act="more" aria-label="Raise stake">+</button>
          </div>
        </div>
        <div class="ng-meter ng-balance"><span>Coins</span><strong data-bind="coins">—</strong></div>
        <div class="ng-meter ng-return"><span>Return</span><strong data-bind="return">0</strong></div>
        <button type="button" class="ng-spin" data-act="spin" aria-keyshortcuts="Space">SPIN</button>
      </div>
      ${gid === "underworld" ? storyStrip() : ""}
      <details class="ng-result-details"><summary>Last settled spin details</summary><div data-bind="details">No settled spin yet.</div></details>
      <p class="ng-note">Virtual coins only · no cash value · 18+ · results decided by the server</p>
      <dialog class="ng-dialog" aria-label="${g.title} paytable"><div class="ng-dialog-body"></div><form method="dialog"><button class="ng-btn">Close</button></form></dialog>
    </div>`;
  return stage;
}

// V71 Underworld story chapters: each opens a cinematic scene; none of them touches coins or prizes.
function storyStrip() {
  const seen = seenChapters();
  return `<nav class="ng-story-strip" aria-label="Story chapters">${CHAPTERS.map(([id, label]) =>
    `<button type="button" class="ng-chapter" data-act="chapter" data-scene="${id}"${seen.has(id) ? ' data-seen="1"' : ""}>${label}</button>`).join("")}</nav>`;
}

function setText(root, key, value) { const el = root.querySelector(`[data-bind="${key}"]`); if (el) el.textContent = value; }

function describe(result) {
  const p = result.payout, b = result.bet;
  if (p > b) return { cls: "win", text: `Win ${fmt(p)} coins (+${fmt(p - b)})` };
  if (p === b) return { cls: "push", text: `Stake returned (${fmt(p)} coins)` };
  if (p > 0) return { cls: "partial", text: `Returned ${fmt(p)} of your ${fmt(b)} stake` };
  return { cls: "loss", text: "No win this spin" };
}

async function playFeature(ctx, result) {
  const { stage, root, audio, gid } = ctx;
  if (result.free_spins) {
    const fs = result.free_spins;
    audio.feature();
    setText(root, "result", `Temple Gate: ${fs.count} free spins, every win ×${fs.mult}`);
    await overlay(root, `<h3>${fs.count} Free Spins</h3><p>Every win ×${fs.mult}</p>`, reducedMotion() ? 400 : 1600);
    let total = 0;
    for (let i = 0; i < fs.spins.length; i++) {
      if (!current || current.gid !== gid) return;
      const s = fs.spins[i];
      await stage.spin({ grid: s.grid });
      stage.showWins(s.wins, { net: s.win, lines: ctx.lines });
      total += s.win;
      setText(root, "result", `Free spin ${i + 1} of ${fs.spins.length} · bonus total ${fmt(total)} coins`);
      await wait(reducedMotion() ? 150 : s.win ? 900 : 350);
    }
  }
  if (result.vault && ctx.story) {
    // V71: the owner's vault clip, then three deposit boxes; the prize shown is the server's result.vault.
    audio.feature();
    await ctx.story.vaultBonus(result.vault);
  } else if (result.vault) {
    audio.feature();
    const v = result.vault;
    await new Promise((resolve) => {
      const html = `<h3>The Vault</h3><p>Pick a safe. Your prize was fixed when the bonus triggered.</p>
        <div class="ng-safes">${[0, 1, 2].map((i) => `<button type="button" class="ng-safe" data-i="${i}" aria-label="Safe ${i + 1}">${i + 1}</button>`).join("")}</div>`;
      const ov = root.querySelector(".ng-overlay");
      ov.innerHTML = html; ov.hidden = false;
      ov.querySelectorAll(".ng-safe").forEach((b) => b.addEventListener("click", () => {
        ov.innerHTML = `<h3>${v.mult}× stake</h3><p>${fmt(v.coins)} coins</p><p class="ng-small">Possible prizes: ${v.table.map((m) => `${m}×`).join(" · ")}</p>`;
        setTimeout(() => { ov.hidden = true; resolve(); }, reducedMotion() ? 600 : 1800);
      }, { once: true }));
      ov.querySelector(".ng-safe").focus();
    });
  }
  if (result.jackpot_award) {
    await overlay(root, `<h3>Crown Jewels Progressive</h3><p>${fmt(result.jackpot_award)} coins</p>`, reducedMotion() ? 800 : 2600);
  }
}

function overlay(root, html, ms) {
  const ov = root.querySelector(".ng-overlay");
  ov.innerHTML = html; ov.hidden = false;
  return wait(ms).then(() => { ov.hidden = true; });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function resyncBalance(root) {
  try {
    const snap = CC() && CC().api ? await CC().api("/api/balance") : await (await fetch("/api/balance", { credentials: "same-origin" })).json();
    if (snap && CC() && CC().applySnapshot) CC().applySnapshot(snap);
    if (window.CrystalShell && window.CrystalShell.refreshHud) window.CrystalShell.refreshHud(snap);
    if (snap && snap.coins != null) setText(root, "coins", fmt(snap.coins));
  } catch (e) { /* still offline: the next successful request refreshes the HUD */ }
}

async function spin(ctx) {
  const { root, stage, audio, gid } = ctx;
  if (ctx.busy) return;
  ctx.busy = true;
  root.classList.add("is-spinning");
  const btn = root.querySelector('[data-act="spin"]');
  btn.disabled = true;
  stage.clearWins();
  const playId = newPlayId();
  const body = { bet: ctx.stake, play_id: playId };
  let res;
  try {
    try {
      res = await post(gid, body);
    } catch (err) {
      // Network failure: retry once with the SAME play_id. The server replays a settled result instead of
      // charging again, so this can never double-debit or double-pay.
      if (err && err.status) throw err;
      await wait(1200);
      res = await post(gid, body);
    }
  } catch (err) {
    // Server refusals (stake, cool-off, balance) carry a status and a message meant for the player.
    // Transport failures do not: say plainly what happened, then resync the balance, because the
    // stake may have settled on the server even though the reply was lost.
    const msg = err && err.status ? err.message
      : (navigator.onLine === false ? "You're offline. No spin was played from this device; reconnect and try again."
        : "Connection problem. If the spin reached the server, your balance below is already up to date.");
    setText(root, "result", msg);
    root.querySelector('[data-bind="result"]').dataset.outcome = "error";
    if (CC() && CC().toast) CC().toast(msg);
    if (!(err && err.status)) await resyncBalance(root);
    ctx.busy = false; btn.disabled = false; root.classList.remove("is-spinning");
    return;
  }
  const result = res.result || res;
  audio.spinStart((result.grid || []).length || 5);
  await stage.spin(result);
  const d = describe(result);
  stage.showWins(result.wins || [], { net: result.payout - result.bet, lines: ctx.lines });
  audio.outcome(result);
  await playFeature(ctx, result);
  if (CC() && CC().applySnapshot) CC().applySnapshot(res);
  if (window.CrystalShell && window.CrystalShell.refreshHud) window.CrystalShell.refreshHud(res);
  setText(root, "coins", fmt(res.coins ?? (CC() && CC().coins)));
  setText(root, "return", fmt(result.payout));
  if (typeof result.crown_progressive === "number") setText(root, "jackpot", fmt(result.crown_progressive));
  const r = root.querySelector('[data-bind="result"]');
  r.textContent = d.text + (result.replayed ? " (recovered after a connection drop)" : "");
  r.dataset.outcome = d.cls;
  const details = root.querySelector('[data-bind="details"]');
  details.replaceChildren();
  const add = (text) => { const p = document.createElement("p"); p.textContent = text; details.appendChild(p); };
  add(`Stake: ${fmt(result.bet)} coins · Returned: ${fmt(result.payout)} coins · Net: ${fmt(result.payout - result.bet)} coins`);
  const names = Object.fromEntries(((rules(gid) || {}).symbols || []).map(s => [s.id, s.name]));
  if (Array.isArray(result.grid)) result.grid.forEach((reel, i) => {
    if (Array.isArray(reel)) add(`Reel ${i + 1}: ${reel.map(id => names[id] || String(id)).join(", ")}`);
  });
  if (result.free_spins) add(`Includes ${result.free_spins.count} free spins.`);
  if (result.vault) add(`Vault return: ${fmt(result.vault.coins)} coins.`);
  if (result.jackpot_award) add(`Progressive return: ${fmt(result.jackpot_award)} coins.`);
  ctx.busy = false; btn.disabled = false; root.classList.remove("is-spinning");
}

function intro(root, gid) {
  const key = `ng-intro-${gid}`;
  if (reducedMotion() || sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, "1");
  const shell = root.querySelector(".ng-shell");
  shell.classList.add("ng-intro");
  setTimeout(() => shell.classList.remove("ng-intro"), 1700);
}

export function open(gid) {
  if (!GAMES[gid]) return false;
  if (current && current.gid === gid) return true;
  close();
  const g = GAMES[gid];
  const root = render(gid);
  root.hidden = false;
  window.scrollTo(0, 0);
  const canvas = root.querySelector(".ng-canvas");
  const audio = createGameAudio(gid);
  const r = rules(gid);
  const symbols = SYMBOL_IDS[gid];
  const theme = DESIGNS[gid] ? designTheme(gid, SCENES[gid]) : SCENES[gid];
  const stage = new ReelStage(canvas, {
    game: gid, theme, symbols, reels: g.reels, rows: g.rows, variable: !!g.variable,
    heights: g.variable ? [4, 5, 6, 6, 5, 4] : null,
    quality: quality(), reduced: reducedMotion(),
    onReelStop: (i) => audio.reelStop(i),
  });
  stage.setPowerSaver(power.saver);
  const list = stakes();
  stage.paylines = (r && r.lines) || null; // V70: cabinet payline lamps from the server's line definitions
  const ctx = { gid, root, stage, audio, lines: (r && r.lines) || null, stake: list[Math.min(3, list.length - 1)], busy: false, timers: [] };
  current = ctx;
  root.dataset.artwork = "loading";
  if (DESIGNS[gid]) loadDesign(gid).then((ok) => {
    if (current !== ctx) return;
    root.dataset.design = ok ? "ready" : "fallback";
    stage.wake();
  });
  preloadPremiumArt(gid).then(loaded => {
    // A completed load may belong to a game the player has already left.
    if (current !== ctx) return;
    root.dataset.artwork = loaded ? "premium" : "fallback";
    if (loaded) stage.wake();
  });
  setText(root, "stake", fmt(ctx.stake));
  setText(root, "coins", fmt(CC() && CC().coins));
  root.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]") && e.target.closest("[data-act]").dataset.act;
    if (!act) return;
    if (act === "spin") spin(ctx);
    else if (act === "chapter" && ctx.story) ctx.story.play(e.target.closest("[data-scene]").dataset.scene);
    else if (act === "back") { if (window.CrystalShell) window.CrystalShell.go("/lobby"); else location.hash = "#/lobby"; }
    else if (act === "info") { const dlg = root.querySelector(".ng-dialog"); dlg.querySelector(".ng-dialog-body").innerHTML = paytableHtml(gid); dlg.showModal ? dlg.showModal() : dlg.setAttribute("open", ""); }
    else if (act === "less" || act === "more") {
      if (ctx.busy) return;
      const i = list.indexOf(ctx.stake) + (act === "more" ? 1 : -1);
      ctx.stake = list[Math.max(0, Math.min(list.length - 1, i))];
      setText(root, "stake", fmt(ctx.stake));
    }
  });
  ctx.onKey = (e) => {
    if (e.target && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) return;
    if (ctx.story && ctx.story.isOpen()) return;
    if (e.code === "Space" || e.key === "Enter") { e.preventDefault(); spin(ctx); }
  };
  document.addEventListener("keydown", ctx.onKey);
  ctx.onGraphics = () => stage.setQuality(quality(), reducedMotion());
  window.addEventListener("crystal:graphics", ctx.onGraphics);
  if (gid === "crystalcrown") {
    const refresh = async () => {
      if (document.hidden || current !== ctx) return;
      try {
        const api = CC() && CC().api;
        const data = api ? await api("/api/progressive/crystalcrown", { method: "GET" }) : await (await fetch("/api/progressive/crystalcrown")).json();
        setText(root, "jackpot", fmt(data.amount));
      } catch (e) { /* ticker only */ }
    };
    refresh();
    ctx.timers.push(setInterval(refresh, 30000));
  }
  intro(root, gid);
  // Ambience starts on the first user gesture (autoplay policy), not on page load.
  root.addEventListener("pointerdown", () => { ctx.ambience = true; if (!(ctx.story && ctx.story.isOpen())) audio.startAmbience(); }, { once: true });
  if (gid === "underworld") {
    ctx.story = createStory({
      reduced: reducedMotion,
      onOpen: () => audio.stopAmbience(),
      onClose: () => {
        if (current !== ctx) return;
        // Mark chapters seen in place, so the button that opened the story keeps focus.
        const seen = seenChapters();
        root.querySelectorAll(".ng-story-strip .ng-chapter").forEach((b) => { if (seen.has(b.dataset.scene)) b.dataset.seen = "1"; });
        if (ctx.ambience) audio.startAmbience();
      },
    });
    // First visit: the trailer, then the Boss's introduction (both skippable; with reduced motion nothing autoplays).
    if (!seenChapters().has("trailer")) ctx.timers.push(setTimeout(() => { if (current === ctx && !ctx.busy) ctx.story.play("trailer"); }, 600));
  }
  return true;
}

export function close() {
  if (!current) return;
  const ctx = current;
  current = null;
  ctx.stage.dispose();
  ctx.audio.dispose();
  ctx.timers.forEach(clearInterval);
  ctx.timers.forEach(clearTimeout);
  if (ctx.story) ctx.story.dispose();
  document.removeEventListener("keydown", ctx.onKey);
  window.removeEventListener("crystal:graphics", ctx.onGraphics);
  clearScenes();
  const stage = document.getElementById("ng-stage");
  if (stage) { stage.innerHTML = ""; stage.hidden = true; }
}

export function handles(path) { return Object.prototype.hasOwnProperty.call(GAMES, String(path || "").replace(/^\//, "")); }
export function stats() { return current ? { game: current.gid, scale: current.stage.scale, quality: current.stage.quality } : null; }

window.CrystalNextGen = { open, close, handles, stats, GAMES };
// Deferred module: if the shell routed before this loaded (cold start on #/lucky777), route again.
if (window.CrystalShell && window.CrystalShell.apply && handles((location.hash || "").replace(/^#/, ""))) window.CrystalShell.apply();
