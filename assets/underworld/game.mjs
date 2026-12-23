// Underworld Empire: an interactive story video slot with its own screen, reels, sound and server engine
// (server/underworld.py). Nothing here is shared with the other slots.
//
// 5 reels x 4 rows, 10/25/50 paylines, Safehouse free spins (wins x2, retriggers), the Empire Token vault
// bonus and three Empire Jackpots (Mini, Major, Grand) paid from server-held progressive pools.
// The server decides every outcome (POST /api/side/underworld); this module only presents the result it
// returns, and the balance shown is always the server's.

import { UnderworldReels, REELS, ROWS } from "./reels.mjs";
import { createUnderworldSound } from "./sound.mjs";
import { createStory, CHAPTERS, seenChapters } from "./story.mjs";

const GAME = "underworld";
const ART = new URL("./art/", import.meta.url).href;
const CC = () => window.CrystalCasino;
const fmt = (n) => Number(n || 0).toLocaleString();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const reducedMotion = () => document.documentElement.classList.contains("reduce-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches;
const newPlayId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
function quality() {
  try {
    const S = window.CrystalSettings;
    if (S && S.resolveGraphics) { const st = S.load ? S.load() : {}; return S.resolveGraphics(st.graphics || "auto"); }
  } catch (e) { /* fall back */ }
  return document.documentElement.dataset.crystalQuality || "medium";
}
const TIERS = [["grand", "Grand"], ["major", "Major"], ["mini", "Mini"]];
const SYMBOL_ART = ["boss", "detective", "singer", "car", "ring", "dice", "chips", "wild", "safehouse"];

let current = null;

async function api(path, opts = {}) {
  if (CC() && CC().api) return CC().api(path, opts);
  const res = await fetch(path, { credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(data.error || `HTTP ${res.status}`); err.status = res.status; throw err; }
  return data;
}

function screenHtml() {
  const seen = seenChapters();
  return `<div class="uw-game" data-quality="${quality()}">
    <div class="uw-backdrop" aria-hidden="true" style="background-image:url('${ART}backdrop.webp')"></div>
    <header class="uw-top">
      <button type="button" class="uw-round" data-act="back" aria-label="Back to the lobby">←</button>
      <h1 class="uw-title"><span>Underworld</span> <b>Empire</b></h1>
      <button type="button" class="uw-round" data-act="info" aria-label="Pay table and rules">?</button>
    </header>
    <section class="uw-jackpots" aria-label="Empire Jackpots (virtual coins)">
      ${TIERS.map(([id, label]) => `<div class="uw-jp uw-jp-${id}"><span>${label}</span><strong data-pool="${id}">…</strong></div>`).join("")}
    </section>
    <div class="uw-cabinet">
      <div class="uw-reels">
        <canvas class="uw-canvas" role="img" aria-label="Reels"></canvas>
        <div class="uw-banner" data-bind="banner" hidden></div>
      </div>
      <div class="uw-feature" data-bind="feature" hidden>
        <span data-bind="fs-count"></span><span data-bind="fs-win"></span>
        <button type="button" class="uw-link" data-act="skip-free">Skip to total</button>
      </div>
    </div>
    <p class="uw-result" data-bind="result" aria-live="polite">Choose your lines and line bet, then spin.</p>
    <div class="uw-controls">
      <div class="uw-meter"><span>Coins</span><strong data-bind="coins">…</strong></div>
      <div class="uw-meter"><span>Return</span><strong data-bind="return">0</strong></div>
      <fieldset class="uw-lines"><legend>Lines</legend>
        <div class="uw-seg" role="radiogroup" aria-label="Paylines">
          ${[10, 25, 50].map((n) => `<button type="button" role="radio" data-lines="${n}" aria-checked="false">${n}</button>`).join("")}
        </div>
      </fieldset>
      <div class="uw-bet" role="group" aria-label="Line bet">
        <span>Line bet</span>
        <div class="uw-step">
          <button type="button" data-act="less" aria-label="Lower line bet">−</button>
          <output data-bind="line-bet" aria-live="polite">0</output>
          <button type="button" data-act="more" aria-label="Raise line bet">+</button>
        </div>
        <small>Total stake <b data-bind="stake">0</b></small>
      </div>
      <button type="button" class="uw-spin" data-act="spin">Spin</button>
    </div>
    <nav class="uw-chapters" aria-label="Story chapters">${CHAPTERS.map(([id, label]) =>
      `<button type="button" class="uw-chapter" data-act="chapter" data-scene="${id}"${seen.has(id) ? ' data-seen="1"' : ""}>${esc(label)}</button>`).join("")}</nav>
    <p class="uw-small">Virtual coins only · no cash value · 18+. Jackpot pools hold virtual coins.</p>
    <dialog class="uw-dialog" aria-labelledby="uw-rules-title"><div class="uw-dialog-card">
      <header><h2 id="uw-rules-title">Underworld Empire rules</h2><button type="button" class="uw-round" data-act="close-info" aria-label="Close">✕</button></header>
      <div class="uw-dialog-body"></div>
    </div></dialog>
  </div>`;
}

function rulesHtml(r) {
  if (!r) return "<p>The rules could not be loaded. Check your connection and open this again.</p>";
  const name = Object.fromEntries(r.symbols.map((s) => [s.id, s.name]));
  const pays = Object.entries(r.pays).map(([id, t]) => `<tr><th scope="row"><span class="uw-sym" data-sym="${id}"></span>${esc(name[id])}</th>
    <td>${t["3"]}×</td><td>${t["4"]}×</td><td>${t["5"]}×</td></tr>`).join("");
  const vault = r.vault.map((v) => `<li>${v.jackpot ? `${esc(v.prize)} Empire Jackpot` : `${v.mult}× your stake`}: ${(v.chance * 100).toFixed(v.chance < 0.05 ? 1 : 0)}%</li>`).join("");
  const jp = TIERS.map(([id, label]) => `<li><b>${label}</b>: seeded at ${fmt(r.jackpots[id].seed)} coins; ${(r.jackpots[id].contribution * 100).toFixed(1)}% of every stake.</li>`).join("");
  const lines = r.paylines.map((rows, i) => `<li><svg viewBox="0 0 50 40" aria-hidden="true"><polyline points="${rows.map((row, c) => `${c * 10 + 5},${row * 10 + 5}`).join(" ")}"/></svg><span>${i + 1}</span></li>`).join("");
  return `<p>Line wins pay left to right from reel 1 on active lines, as multiples of your <b>line bet</b>. Only the highest win per line is paid. ${esc(name.wild)} substitutes for every line symbol (not the ${esc(name.safehouse)} or ${esc(name.token)}); five ${esc(name.wild)}s pay as ${esc(name.boss)}.</p>
    <table class="uw-pays"><thead><tr><th scope="col">Symbol</th><th scope="col">3</th><th scope="col">4</th><th scope="col">5</th></tr></thead><tbody>${pays}</tbody></table>
    <h3>Free spins</h3>
    <p>3, 4 or 5 ${esc(name.safehouse)}s anywhere pay ${r.scatter_pays["3"]}×, ${r.scatter_pays["4"]}× or ${r.scatter_pays["5"]}× your total stake and award ${r.free_spins["3"]}, ${r.free_spins["4"]} or ${r.free_spins["5"]} free spins on the same lines and bet. Free-spin wins are multiplied by ${r.free_mult}. Free spins can retrigger, up to ${r.free_cap} in one feature. About 1 paid spin in ${r.odds.free_spins} starts free spins.</p>
    <h3>Vault bonus</h3>
    <p>An ${esc(name.token)} on reels 1, 3 and 5 in the same paid spin opens the vault (about 1 spin in ${r.odds.vault}). The server picks one prize when the bonus triggers; choosing a deposit box only picks which lid opens.</p>
    <ul>${vault}</ul>
    <h3>Empire Jackpots</h3>
    <p>Three progressive pools of virtual coins, held on the server. ${(r.rtp.jackpots).toFixed(1)}% of every stake is added to them:</p>
    <ul>${jp}</ul>
    <p>A jackpot pays your share of its pool: the full pool at the maximum stake of ${fmt(r.max_stake)} coins, otherwise in proportion to your stake. After a win the pool keeps what is left, topped up to at least its seed. Jackpots can only be won in the vault bonus, never in free spins.</p>
    <h3>Return to player</h3>
    <p>${r.rtp.total}% over the long run (${r.rtp.base_game}% from lines, free spins and fixed vault prizes, plus ${r.rtp.jackpots}% returned through the jackpots). This is a high-variance game: most spins return nothing, and a large part of the return comes from features.</p>
    <h3>${r.paylines.length} paylines</h3>
    <p>With 10 or 25 lines, the first 10 or 25 below are active.</p>
    <ol class="uw-paylines">${lines}</ol>`;
}

function setText(root, key, v) { const el = root.querySelector(`[data-bind="${key}"]`); if (el) el.textContent = v; }

function syncBet(ctx) {
  const { root, rules } = ctx;
  root.querySelectorAll("[data-lines]").forEach((b) => b.setAttribute("aria-checked", String(Number(b.dataset.lines) === ctx.lines)));
  setText(root, "line-bet", fmt(ctx.lineBet));
  setText(root, "stake", fmt(ctx.lines * ctx.lineBet));
  const bets = rules ? rules.line_bets : [ctx.lineBet];
  root.querySelector('[data-act="less"]').disabled = ctx.busy || bets.indexOf(ctx.lineBet) <= 0;
  root.querySelector('[data-act="more"]').disabled = ctx.busy || bets.indexOf(ctx.lineBet) >= bets.length - 1;
}

function setPools(ctx, pools) {
  if (!pools) return;
  for (const [id] of TIERS) {
    const el = ctx.root.querySelector(`[data-pool="${id}"]`);
    if (el && pools[id] != null) el.textContent = fmt(pools[id]);
  }
}

function banner(ctx, html, ms) {
  const el = ctx.root.querySelector('[data-bind="banner"]');
  el.innerHTML = html; el.hidden = false;
  return wait(reducedMotion() ? Math.min(ms, 900) : ms).then(() => { el.hidden = true; });
}

// Show one evaluated grid (base or free spin) with its wins marked.
async function showGrid(ctx, ev, { fast = false } = {}) {
  await ctx.reels.spin(ev.grid, { fast });
  const extra = [];
  if (ev.scatter_cells) extra.push({ cells: ev.scatter_cells, colour: "#ffd36b" });
  if (ev.token_cells) extra.push({ cells: ev.token_cells, colour: "#f0b03a" });
  ctx.reels.mark(ev.wins || [], ctx.rules ? ctx.rules.paylines : [], extra);
  if (ev.scatters >= 3) ctx.sound.scatter();
}

function describeWins(ctx, ev, mult = 1) {
  const names = ctx.rules ? Object.fromEntries(ctx.rules.symbols.map((s) => [s.id, s.name])) : {};
  const parts = (ev.wins || []).map((w) => `line ${w.line}: ${w.count} × ${names[w.symbol] || w.symbol} pays ${fmt(w.amount)}`);
  if (ev.scatter_win) parts.push(`${ev.scatters} Safehouses pay ${fmt(ev.scatter_win)}`);
  return parts.length ? parts.join("; ") + (mult > 1 ? ` (×${mult})` : "") : "";
}

async function post(body) { return api(`/api/side/${GAME}`, { method: "POST", body: JSON.stringify(body) }); }

async function resyncBalance(ctx) {
  try {
    const snap = await api("/api/balance");
    if (snap && CC() && CC().applySnapshot) CC().applySnapshot(snap);
    if (window.CrystalShell && window.CrystalShell.refreshHud) window.CrystalShell.refreshHud(snap);
    if (snap && snap.coins != null) setText(ctx.root, "coins", fmt(snap.coins));
  } catch (e) { /* still offline */ }
}

async function spin(ctx) {
  const { root } = ctx;
  if (ctx.busy || !ctx.rules) return;
  ctx.busy = true;
  root.classList.add("is-spinning");
  const btn = root.querySelector('[data-act="spin"]');
  btn.disabled = true; syncBet(ctx);
  ctx.reels.clearMarks();
  const result = root.querySelector('[data-bind="result"]');
  result.dataset.outcome = "";
  result.textContent = "Spinning…";
  const body = { lines: ctx.lines, line_bet: ctx.lineBet, play_id: newPlayId() };
  let res;
  try {
    try { res = await post(body); } catch (err) {
      // Network failure: retry once with the SAME play_id. The server replays a settled spin instead of
      // charging again, so this can never double-debit or double-pay.
      if (err && err.status) throw err;
      await wait(1200);
      res = await post(body);
    }
  } catch (err) {
    const msg = err && err.status ? err.message
      : (navigator.onLine === false ? "You're offline. No spin was played from this device; reconnect and try again."
        : "Connection problem. If the spin reached the server, your balance below is already up to date.");
    result.textContent = msg; result.dataset.outcome = "error";
    if (CC() && CC().toast) CC().toast(msg);
    if (!(err && err.status)) await resyncBalance(ctx);
    ctx.busy = false; btn.disabled = false; root.classList.remove("is-spinning"); syncBet(ctx);
    return;
  }
  if (current !== ctx) return;
  const r = res.result || res;
  ctx.sound.spinStart();
  await showGrid(ctx, r.base);
  const lines = [];
  const baseText = describeWins(ctx, r.base);
  if (baseText) lines.push(baseText);

  if (r.free_spins && r.free_spins.length) {
    ctx.sound.freeSpins();
    const first = ctx.rules.free_spins[String(Math.min(r.base.scatters, 5))] || r.free_spins.length;
    await banner(ctx, `<b>${first} free spins</b><span>All wins ×${ctx.rules.free_mult}</span>`, 1600);
    const feat = root.querySelector('[data-bind="feature"]');
    feat.hidden = false;
    ctx.skipFree = false;
    let won = 0;
    const total = r.free_spins.length;
    for (let i = 0; i < total; i++) {
      if (current !== ctx) return;
      const fs = r.free_spins[i];
      won += fs.win;
      if (!ctx.skipFree && !reducedMotion()) {
        setText(root, "fs-count", `Free spin ${i + 1} of ${total}`);
        await showGrid(ctx, fs, { fast: true });
        setText(root, "fs-win", `Feature win ${fmt(won)}`);
        if (fs.retrigger) await banner(ctx, `<b>+${fs.retrigger} free spins</b>`, 1100);
        else await wait(fs.win ? 650 : 220);
      }
    }
    if (ctx.skipFree || reducedMotion()) {
      const last = r.free_spins[total - 1];
      ctx.reels.setGrid(last.grid);
      ctx.reels.mark(last.wins || [], ctx.rules.paylines);
    }
    setText(root, "fs-count", `${total} free spins played`);
    setText(root, "fs-win", `Feature win ${fmt(r.free_win)}`);
    lines.push(`${total} free spins won ${fmt(r.free_win)}`);
  }

  if (r.vault) {
    ctx.sound.vault();
    if (ctx.story && !reducedMotion()) await ctx.story.vaultBonus(r.vault);
    else await banner(ctx, `<b>Vault: ${r.vault.jackpot ? `${esc(r.vault.prize)} Empire Jackpot` : `${r.vault.mult}× stake`}</b><span>${fmt(r.vault.coins)} coins</span>`, 2200);
    lines.push(r.vault.jackpot ? `${r.vault.prize} Empire Jackpot paid ${fmt(r.vault.coins)}` : `vault prize ${fmt(r.vault.coins)}`);
    if (r.jackpot) ctx.sound.jackpot();
  }
  if (current !== ctx) return;

  // Settle the display from the server's snapshot.
  if (CC() && CC().applySnapshot) CC().applySnapshot(res);
  if (window.CrystalShell && window.CrystalShell.refreshHud) window.CrystalShell.refreshHud(res);
  setText(root, "coins", fmt(res.coins ?? (CC() && CC().coins)));
  setText(root, "return", fmt(r.payout));
  setPools(ctx, r.pools);
  const net = r.payout - r.bet;
  let text, cls;
  if (net > 0) { text = `You won ${fmt(r.payout)} coins (${fmt(net)} more than your stake).`; cls = "win"; }
  else if (r.payout > 0) { text = `Returned ${fmt(r.payout)} of your ${fmt(r.bet)} stake. Net ${net === 0 ? "even" : `−${fmt(-net)}`}.`; cls = "partial"; }
  else { text = "No win this spin."; cls = "loss"; }
  result.textContent = text + (lines.length ? ` ${lines.join(". ")}.` : "") + (r.replayed ? " (recovered after a connection drop)" : "");
  result.dataset.outcome = cls;
  ctx.sound.win(r.payout / r.bet, net); // silent on a net loss
  if (net > 0 && r.payout >= r.bet * 20 && CC() && CC().celebrate && !reducedMotion()) CC().celebrate(r.payout);
  root.classList.remove("is-spinning");
  ctx.busy = false; btn.disabled = false; syncBet(ctx);
}

async function refreshPools(ctx) {
  if (document.hidden || current !== ctx) return;
  try {
    const data = await api(`/api/progressive/${GAME}`, { method: "GET" });
    if (current !== ctx) return;
    if (!ctx.rules && data.rules) { ctx.rules = data.rules; afterRules(ctx); }
    setPools(ctx, data.pools);
  } catch (e) { /* meters only */ }
}

function afterRules(ctx) {
  const r = ctx.rules;
  if (!r.lines.includes(ctx.lines)) ctx.lines = r.lines[r.lines.length - 1];
  if (!r.line_bets.includes(ctx.lineBet)) ctx.lineBet = r.line_bets[1] || r.line_bets[0];
  syncBet(ctx);
}

export function open() {
  close();
  const stage = document.getElementById("uw-stage");
  if (!stage) return false;
  stage.innerHTML = screenHtml();
  stage.hidden = false;
  const root = stage.querySelector(".uw-game");
  const canvas = root.querySelector(".uw-canvas");
  const reels = new UnderworldReels(canvas, { reduced: reducedMotion, quality });
  const sound = createUnderworldSound();
  reels.onStop = (r) => sound.reelStop(r);
  const side = (CC() && CC().config && CC().config.side) || {};
  const ctx = { root, reels, sound, rules: side.underworld || null, lines: 25, lineBet: 4, busy: false, timers: [] };
  current = ctx;
  reels.resize();
  reels.load(`${ART}symbols.webp`).then((ok) => { if (current === ctx) root.dataset.artwork = ok ? "ready" : "fallback"; });
  if (ctx.rules) afterRules(ctx); else syncBet(ctx);
  setText(root, "coins", fmt(CC() && CC().coins));
  refreshPools(ctx);
  ctx.timers.push(setInterval(() => refreshPools(ctx), 30000));

  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act],[data-lines]");
    if (!t) return;
    if (t.dataset.lines) { if (!ctx.busy) { ctx.lines = Number(t.dataset.lines); syncBet(ctx); } return; }
    const act = t.dataset.act;
    if (act === "spin") spin(ctx);
    else if (act === "skip-free") ctx.skipFree = true;
    else if (act === "chapter" && ctx.story) ctx.story.play(t.dataset.scene);
    else if (act === "back") { if (window.CrystalShell) window.CrystalShell.go("/lobby"); else location.hash = "#/lobby"; }
    else if (act === "info") {
      const dlg = root.querySelector(".uw-dialog");
      dlg.querySelector(".uw-dialog-body").innerHTML = rulesHtml(ctx.rules);
      dlg.querySelectorAll(".uw-sym").forEach((s) => { const i = SYMBOL_ART.indexOf(s.dataset.sym); s.style.backgroundPosition = `${(i % 3) * 50}% ${Math.floor(i / 3) * 50}%`; s.style.backgroundImage = `url('${ART}symbols.webp')`; });
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    } else if (act === "close-info") { const dlg = root.querySelector(".uw-dialog"); if (dlg.close) dlg.close(); else dlg.removeAttribute("open"); }
    else if ((act === "less" || act === "more") && !ctx.busy && ctx.rules) {
      const bets = ctx.rules.line_bets;
      const i = bets.indexOf(ctx.lineBet) + (act === "more" ? 1 : -1);
      ctx.lineBet = bets[Math.max(0, Math.min(bets.length - 1, i))];
      syncBet(ctx);
    }
  });
  ctx.onKey = (e) => {
    if (e.target && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) return;
    if ((ctx.story && ctx.story.isOpen()) || root.querySelector(".uw-dialog[open]")) return;
    if (e.code === "Space" || e.key === "Enter") { e.preventDefault(); spin(ctx); }
  };
  document.addEventListener("keydown", ctx.onKey);
  ctx.onGraphics = () => { root.dataset.quality = quality(); reels.sizeCache.w = 0; reels.resize(); };
  window.addEventListener("crystal:graphics", ctx.onGraphics);
  ctx.onVisible = () => { if (document.hidden) sound.stopRain(); else if (ctx.ambience && !(ctx.story && ctx.story.isOpen())) sound.startRain(); };
  document.addEventListener("visibilitychange", ctx.onVisible);
  root.addEventListener("pointerdown", () => { ctx.ambience = true; if (!(ctx.story && ctx.story.isOpen())) sound.startRain(); }, { once: true });

  ctx.story = createStory({
    reduced: reducedMotion,
    onOpen: () => sound.stopRain(),
    onClose: () => {
      if (current !== ctx) return;
      const seen = seenChapters();
      root.querySelectorAll(".uw-chapter").forEach((b) => { if (seen.has(b.dataset.scene)) b.dataset.seen = "1"; });
      if (ctx.ambience) sound.startRain();
    },
  });
  // First visit: the trailer, then the Boss's introduction (skippable; with reduced motion nothing autoplays).
  if (!seenChapters().has("trailer")) ctx.timers.push(setTimeout(() => { if (current === ctx && !ctx.busy) ctx.story.play("trailer"); }, 600));
  return true;
}

export function close() {
  if (!current) return;
  const ctx = current;
  current = null;
  ctx.reels.dispose();
  ctx.sound.stopRain();
  ctx.timers.forEach((t) => { clearInterval(t); clearTimeout(t); });
  if (ctx.story) ctx.story.dispose();
  document.removeEventListener("keydown", ctx.onKey);
  document.removeEventListener("visibilitychange", ctx.onVisible);
  window.removeEventListener("crystal:graphics", ctx.onGraphics);
  const stage = document.getElementById("uw-stage");
  if (stage) { stage.innerHTML = ""; stage.hidden = true; }
}

export function handles(path) { return String(path || "").replace(/^\//, "") === GAME; }
export function stats() { return current ? { game: GAME, rules: !!current.rules, lines: current.lines, lineBet: current.lineBet, busy: current.busy } : null; }

window.CrystalUnderworld = { open, close, handles, stats, REELS, ROWS };
// Deferred module: if the shell routed before this loaded (cold start on #/underworld), route again.
if (window.CrystalShell && window.CrystalShell.apply && handles((location.hash || "").replace(/^#/, ""))) window.CrystalShell.apply();
