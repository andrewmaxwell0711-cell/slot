/* Crystal Casino - responsible play: session reminder + "Take a break" (cool-off).
 *
 * All rules live on the server (server/playtime.py). This file only
 *  - shows the optional check-in the server says is due,
 *  - drives the Settings controls and the break confirmation,
 *  - shows when a break ends in the player's local time,
 *  - explains a refusal when a game / shop / bonus call is rejected during a break.
 * Wording is deliberately neutral: no upsell, no countdown, both buttons equal.
 * Pure helpers are exported for tests/test_playtime.js.
 */
(function (root) {
  "use strict";

  // ---- pure helpers ----
  function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
    if (h > 0) return m > 0 ? plural(h, "hour") + " " + plural(m, "minute") : plural(h, "hour");
    return plural(Math.max(1, m), "minute");
  }

  function formatNet(net) {
    const n = Math.round(Number(net) || 0);
    const fmt = (v) => Math.abs(v).toLocaleString("en-US");
    if (n > 0) return "This session: " + fmt(n) + " coins up.";
    if (n < 0) return "This session: " + fmt(n) + " coins down.";
    return "This session: even (0 coins up or down).";
  }

  function formatLocal(iso, locale) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleString(locale, {
      weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short",
    });
  }

  // End time of a break chosen now. Never earlier than the break already running.
  function projectedEnd(currentIso, seconds, nowMs) {
    const proposed = nowMs + seconds * 1000;
    const cur = currentIso ? new Date(currentIso).getTime() : 0;
    return new Date(Math.max(proposed, isNaN(cur) ? 0 : cur)).toISOString();
  }

  const helpers = { formatDuration, formatNet, formatLocal, projectedEnd };
  if (typeof module !== "undefined" && module.exports) module.exports = helpers;
  if (!root.document) return;

  // ---- browser ----
  const doc = root.document;
  const $ = (id) => doc.getElementById(id);
  const POLL_MS = 30000;
  const QUIET_MS = 4000; // wait for play to pause before showing a check-in
  const PLAY_RE = /^\/api\/(spin|gamble|side\/(?!cancel$)[^/]+)$/;

  let state = null;
  let inflight = 0;
  let lastPlayAt = 0;
  let refreshTimer = 0;
  let promptTimer = 0;
  let confirmMode = "start";
  let lastFocus = null;
  let lastNoticeAt = 0;

  const origFetch = root.fetch ? root.fetch.bind(root) : null;
  function pathOf(input) {
    try {
      const u = typeof input === "string" ? input : (input && input.url) || "";
      return new URL(u, root.location.href).pathname;
    } catch (e) { return ""; }
  }

  async function getJson(path, body) {
    // Native app (Capacitor): the API lives on the live site, not the local bundle origin.
    const apiBase = root.CC_NATIVE && root.CC_API_BASE ? String(root.CC_API_BASE).replace(/\/$/, "") : "";
    const opts = { credentials: apiBase ? "include" : "same-origin", headers: {} };
    if (apiBase && path.charAt(0) === "/") path = apiBase + path;
    if (body !== undefined) {
      opts.method = "POST";
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await origFetch(path, opts);
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      const err = new Error((data && data.error) || "Request failed (" + res.status + ")");
      err.status = res.status; err.data = data;
      throw err;
    }
    return data;
  }

  // ---- modals ----
  function openModal(id) {
    const m = $(id);
    if (!m || !m.hidden) return;
    lastFocus = doc.activeElement;
    m.hidden = false;
    const first = m.querySelector("button, input");
    if (first) setTimeout(() => { try { first.focus(); } catch (e) { /* ignore */ } }, 30);
  }
  function closeModal(id) {
    const m = $(id);
    if (!m || m.hidden) return;
    m.hidden = true;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* ignore */ } }
  }
  const isOpen = (id) => { const m = $(id); return !!m && !m.hidden; };

  // ---- banner ----
  function ensureBanner() {
    let b = $("playtime-banner");
    if (b) return b;
    b = doc.createElement("div");
    b.id = "playtime-banner";
    b.className = "playtime-banner";
    b.setAttribute("role", "status");
    b.hidden = true;
    const text = doc.createElement("span");
    text.id = "playtime-banner-text";
    const link = doc.createElement("a");
    link.href = "/responsible-play";
    link.textContent = "Responsible play";
    b.append(text, doc.createTextNode(" "), link);
    // Just before <main>, so the app's fixed mobile header never covers it.
    const main = doc.querySelector("main.layout");
    if (main && main.parentNode) main.parentNode.insertBefore(b, main);
    else doc.body.insertBefore(b, doc.body.firstChild);
    return b;
  }

  // ---- render ----
  function render() {
    if (!state) return;
    const banner = ensureBanner();
    const sw = $("set-break"), status = $("rp-break-status"), extend = $("rp-extend"), sel = $("set-reminder");
    const rp = $("rp-settings");
    if (rp) rp.hidden = !state.available;
    if (sel && doc.activeElement !== sel) sel.value = String(state.reminder_minutes);
    if (state.on_break) {
      const when = formatLocal(state.break_until);
      banner.hidden = false;
      $("playtime-banner-text").textContent = "You're on a break until " + when + ". Games, the coin shop and free bonuses are paused.";
      if (sw) { sw.checked = true; sw.disabled = true; }
      if (status) status.textContent = "On a break until " + when + ". It can't be cancelled early, but you can make it longer.";
      if (extend) extend.hidden = false;
    } else {
      banner.hidden = true;
      if (sw) { sw.checked = false; sw.disabled = false; }
      if (status) status.textContent = "Pause games, the coin shop and free bonuses for 24 hours or 7 days. A break cannot be cancelled early.";
      if (extend) extend.hidden = true;
    }
    schedulePrompt();
  }

  async function refresh() {
    if (!origFetch) return;
    try {
      state = await getJson("/api/playtime");
      render();
    } catch (e) { /* offline or unavailable: keep the last state */ }
  }
  function scheduleRefresh(ms) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, ms == null ? 1500 : ms);
  }

  // ---- reminder ----
  function schedulePrompt() {
    clearTimeout(promptTimer);
    if (!state || !state.reminder_due || state.on_break || doc.hidden) return;
    if (isOpen("modal-playtime-reminder")) return;
    promptTimer = setTimeout(maybeShowReminder, 800);
  }
  function maybeShowReminder() {
    if (!state || !state.reminder_due || state.on_break) return;
    if (inflight > 0 || Date.now() - lastPlayAt < QUIET_MS || isOpen("modal-playtime-confirm")) {
      promptTimer = setTimeout(maybeShowReminder, 1500);
      return;
    }
    const s = state.session || { seconds: 0, net_coins: 0 };
    $("pt-reminder-duration").textContent = "You've been playing for " + formatDuration(s.seconds) + " this session.";
    $("pt-reminder-net").textContent = formatNet(s.net_coins);
    openModal("modal-playtime-reminder");
  }
  async function answerReminder(action) {
    closeModal("modal-playtime-reminder");
    if (state) state.reminder_due = false;
    try { state = await getJson("/api/playtime/ack", { action }); render(); } catch (e) { /* ignore */ }
    if (action === "break") openConfirm("start");
  }

  // ---- break confirmation ----
  function selectedLength() {
    const r = doc.querySelector('input[name="pt-length"]:checked');
    return r ? r.value : "24h";
  }
  function updateConfirmText() {
    const key = selectedLength();
    const opt = ((state && state.break_options) || []).find((o) => o.id === key);
    const secs = opt ? opt.seconds : (key === "7d" ? 7 * 86400 : 86400);
    const end = projectedEnd(state && state.on_break ? state.break_until : null, secs, Date.now());
    const t = $("pt-confirm-text");
    if (state && state.on_break) {
      t.textContent = "Your break will end on " + formatLocal(end) + ". It is running until " + formatLocal(state.break_until) + " now. A break can only be made longer.";
    } else {
      t.textContent = "Your break will end on " + formatLocal(end) + ".";
    }
  }
  function openConfirm(mode) {
    confirmMode = mode;
    $("pt-confirm-title").textContent = mode === "extend" ? "Extend your break" : "Take a break";
    $("pt-confirm-yes").textContent = mode === "extend" ? "Extend break" : "Start break";
    $("pt-confirm-error").hidden = true;
    updateConfirmText();
    openModal("modal-playtime-confirm");
  }
  async function confirmBreak() {
    const btn = $("pt-confirm-yes");
    btn.disabled = true;
    try {
      state = await getJson("/api/playtime/break", { duration: selectedLength(), confirm: true });
      closeModal("modal-playtime-confirm");
      render();
    } catch (e) {
      const err = $("pt-confirm-error");
      err.textContent = e.message || "Could not start the break.";
      err.hidden = false;
    } finally { btn.disabled = false; }
  }
  function cancelConfirm() {
    closeModal("modal-playtime-confirm");
    render(); // puts the Settings switch back to its real state
  }

  // ---- refusal explanation ----
  function showOnBreakNotice(data) {
    if (data && data.break_until && state) { state.on_break = true; state.break_until = data.break_until; render(); }
    else scheduleRefresh(0);
    if (Date.now() - lastNoticeAt < 4000 || isOpen("modal-playtime-onbreak")) return;
    lastNoticeAt = Date.now();
    const when = data && data.break_until ? formatLocal(data.break_until) : "";
    $("pt-onbreak-text").textContent = "Games, the coin shop and free bonuses are paused" + (when ? " until " + when : "") + ".";
    openModal("modal-playtime-onbreak");
  }

  // ---- watch API traffic (no change to the games' own code) ----
  if (origFetch) {
    root.fetch = function (input, init) {
      const path = pathOf(input);
      const method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
      const play = method === "POST" && PLAY_RE.test(path);
      const watched = path.indexOf("/api/") === 0;
      const p = origFetch(input, init);
      if (!watched) return p;
      if (play) { inflight++; lastPlayAt = Date.now(); }
      return p.then((res) => {
        if (play) { inflight = Math.max(0, inflight - 1); lastPlayAt = Date.now(); scheduleRefresh(); }
        if (method === "POST" && res.status === 403 && path.indexOf("/api/playtime") !== 0) {
          res.clone().json().then((d) => { if (d && d.on_break) showOnBreakNotice(d); }).catch(() => {});
        }
        return res;
      }, (err) => {
        if (play) inflight = Math.max(0, inflight - 1);
        throw err;
      });
    };
  }

  // ---- wiring ----
  function bind() {
    ensureBanner();
    const sel = $("set-reminder");
    if (sel) sel.addEventListener("change", async () => {
      const status = $("rp-break-status");
      try {
        state = await getJson("/api/playtime/settings", { reminder_minutes: Number(sel.value) });
        render();
      } catch (e) {
        if (status) status.textContent = e.message || "Could not save that.";
        refresh();
      }
    });
    const sw = $("set-break");
    if (sw) sw.addEventListener("change", () => {
      if (sw.checked && state && !state.on_break) openConfirm("start");
      else render();
    });
    const ext = $("rp-extend");
    if (ext) ext.addEventListener("click", () => openConfirm("extend"));
    doc.querySelectorAll('input[name="pt-length"]').forEach((r) => r.addEventListener("change", updateConfirmText));
    $("pt-keep").addEventListener("click", () => answerReminder("continue"));
    $("pt-take-break").addEventListener("click", () => answerReminder("break"));
    $("pt-confirm-yes").addEventListener("click", confirmBreak);
    $("pt-confirm-no").addEventListener("click", cancelConfirm);
    $("pt-onbreak-ok").addEventListener("click", () => closeModal("modal-playtime-onbreak"));
    doc.querySelectorAll('[data-close="playtime-confirm"]').forEach((el) => el.addEventListener("click", cancelConfirm));
    doc.querySelectorAll('[data-close="playtime-onbreak"]').forEach((el) => el.addEventListener("click", () => closeModal("modal-playtime-onbreak")));
    doc.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (isOpen("modal-playtime-confirm")) cancelConfirm();
      else if (isOpen("modal-playtime-onbreak")) closeModal("modal-playtime-onbreak");
      else if (isOpen("modal-playtime-reminder")) answerReminder("continue"); // Esc = keep playing
    });
    const gear = $("btn-settings");
    if (gear) gear.addEventListener("click", refresh);
    doc.addEventListener("visibilitychange", () => { if (!doc.hidden) refresh(); });
    setInterval(() => { if (!doc.hidden) refresh(); }, POLL_MS);
    refresh();
  }

  root.CrystalPlaytime = Object.assign({ refresh, getState: () => state }, helpers);
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", bind);
  else bind();
})(typeof window !== "undefined" ? window : globalThis);
