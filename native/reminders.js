/*
 * Crystal Casino - optional "free coins are ready" reminders (Android app only).
 *
 * Copied into the app bundle by tools/build_web.mjs and loaded after native-shell.js. The website
 * never loads this file, so the web build has no reminder toggle and no behaviour change.
 *
 * How it works (no push server, nothing leaves the phone):
 *   - The player opts in from Settings. Off by default. Android 13+ shows its own permission prompt;
 *     if it is declined the toggle stays off.
 *   - After each sync (app start, coming back to the app, a bonus or gift claim, leaving the app) the
 *     app asks the live API what is waiting and schedules AT MOST ONE local notification:
 *       * the free daily coins (ready again at the next Perth midnight, the server's day boundary), and/or
 *       * club gifts that were waiting the last time the app looked.
 *     The free hourly bonus is NOT reminded about (it is always ready again an hour after a claim).
 *   - Never during a Take-a-break cool-off: scheduled reminders are cancelled when a break starts and
 *     none is planned while a break is active. The end of a break is not announced either.
 *   - One reminder per local calendar day, only between 09:00 and 21:00 local time, plain wording.
 *
 * Pure planning logic is exported for tests (tools/test_reminders.js).
 */
(function (root) {
  "use strict";

  var KEY = "crystal-casino-reminders-v1";
  var NOTIFICATION_ID = 7101;
  var CHANNEL_ID = "free-coins";
  var HOUR = 3600 * 1000;
  var DAY = 24 * HOUR;
  var PERTH_OFFSET_MIN = 480; // Australia/Perth is UTC+8 all year (no daylight saving); the server's day boundary
  var MIN_DELAY_MS = 4 * HOUR; // never remind sooner than this after the app last looked
  var WINDOW_START_HOUR = 9; // local time: no reminders before 09:00 ...
  var WINDOW_END_HOUR = 21; // ... or from 21:00
  var HORIZON_MS = 72 * HOUR; // never schedule further out than this
  var TITLE = "Crystal Casino";
  var TEXT = {
    daily: "Your free daily coins are ready.",
    gift: "A club gift is waiting for you.",
    both: "Your free daily coins and a club gift are ready."
  };

  // ---------------------------------------------------------------- time helpers (pure)

  function defaultOffset(t) { return new Date(t).getTimezoneOffset(); } // minutes, UTC minus local

  function localParts(t, offFn) {
    var off = (offFn || defaultOffset)(t);
    var d = new Date(t - off * 60000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() };
  }

  function localDayKey(t, offFn) {
    var p = localParts(t, offFn);
    return p.y + "-" + String(p.m + 1).padStart(2, "0") + "-" + String(p.d).padStart(2, "0");
  }

  // Local wall-clock time -> UTC ms. Re-checks the offset at the result so a daylight-saving change is honoured.
  function localToUtc(y, m, d, h, mi, offFn) {
    var f = offFn || defaultOffset;
    var wall = Date.UTC(y, m, d, h, mi, 0, 0);
    var guess = wall + f(wall) * 60000;
    return wall + f(guess) * 60000;
  }

  // Next Perth midnight strictly after t.
  function nextPerthMidnight(t) {
    var shifted = t + PERTH_OFFSET_MIN * 60000;
    return (Math.floor(shifted / DAY) + 1) * DAY - PERTH_OFFSET_MIN * 60000;
  }

  // First moment at or after t that is inside the local 09:00-21:00 window.
  function nextAllowed(t, offFn) {
    var p = localParts(t, offFn);
    if (p.h >= WINDOW_START_HOUR && p.h < WINDOW_END_HOUR) return t;
    if (p.h < WINDOW_START_HOUR) return localToUtc(p.y, p.m, p.d, WINDOW_START_HOUR, 0, offFn);
    return localToUtc(p.y, p.m, p.d + 1, WINDOW_START_HOUR, 0, offFn);
  }

  // If a reminder already went out on the local day of t, move to 09:00 the next local day.
  function afterDailyCap(t, lastNotifyDay, offFn) {
    if (lastNotifyDay && localDayKey(t, offFn) === lastNotifyDay) {
      var p = localParts(t, offFn);
      return nextAllowed(localToUtc(p.y, p.m, p.d + 1, WINDOW_START_HOUR, 0, offFn), offFn);
    }
    return t;
  }

  // ---------------------------------------------------------------- planning (pure)
  /*
   * in:  { now, dailyAvailable, giftExpiries: [ms,...], onBreak, lastNotifyDay, offFn? }
   * out: { at, kinds, title, body } or { none: reason }
   */
  function plan(input) {
    var now = Number(input.now);
    var offFn = input.offFn;
    if (input.onBreak) return { none: "break" };
    var last = input.lastNotifyDay || null;
    var cands = [];

    var dailyReady = input.dailyAvailable ? now : nextPerthMidnight(now);
    var dailyAt = afterDailyCap(nextAllowed(Math.max(input.dailyAvailable ? now + MIN_DELAY_MS : dailyReady, now + 1), offFn), last, offFn);
    cands.push({ kind: "daily", at: dailyAt });

    var expiries = (input.giftExpiries || []).filter(function (x) { return Number.isFinite(x); });
    if (expiries.length) {
      var giftAt = afterDailyCap(nextAllowed(now + MIN_DELAY_MS, offFn), last, offFn);
      if (expiries.some(function (x) { return x > giftAt; })) cands.push({ kind: "gift", at: giftAt });
    }

    cands.sort(function (a, b) { return a.at - b.at; });
    var at = cands[0].at;
    if (at - now > HORIZON_MS) return { none: "too-far" };
    var hasDaily = dailyReady <= at; // true for the daily candidate by construction
    var hasGift = expiries.some(function (x) { return x > at; });
    var kinds = [];
    if (hasDaily) kinds.push("daily");
    if (hasGift) kinds.push("gift");
    var body = hasDaily && hasGift ? TEXT.both : hasGift ? TEXT.gift : TEXT.daily;
    return { at: at, kinds: kinds, title: TITLE, body: body };
  }

  // A scheduled reminder whose time has passed counts as delivered (the app cannot see delivery directly).
  function settleFired(saved, now, offFn) {
    var out = { enabled: !!saved.enabled, pending: saved.pending || null, lastNotifyDay: saved.lastNotifyDay || null };
    if (out.pending && Number(out.pending.at) <= now) {
      out.lastNotifyDay = localDayKey(Number(out.pending.at), offFn);
      out.pending = null;
    }
    return out;
  }

  var api = {
    KEY: KEY, NOTIFICATION_ID: NOTIFICATION_ID, CHANNEL_ID: CHANNEL_ID, TEXT: TEXT, TITLE: TITLE,
    MIN_DELAY_MS: MIN_DELAY_MS, WINDOW_START_HOUR: WINDOW_START_HOUR, WINDOW_END_HOUR: WINDOW_END_HOUR,
    plan: plan, settleFired: settleFired, nextPerthMidnight: nextPerthMidnight, nextAllowed: nextAllowed,
    localDayKey: localDayKey, afterDailyCap: afterDailyCap, localToUtc: localToUtc
  };
  root.CrystalReminders = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;

  // ---------------------------------------------------------------- app controller (native only)
  if (!root.CC_NATIVE || !root.document) return;
  var C = root.Capacitor;
  var LN = C && C.Plugins && C.Plugins.LocalNotifications;
  var doc = root.document;
  if (!LN) return;

  var origFetch = root.fetch ? root.fetch.bind(root) : null;
  var apiBase = String(root.CC_API_BASE || "").replace(/\/$/, "");
  var saved = { enabled: false, pending: null, lastNotifyDay: null };
  var chain = Promise.resolve();
  var debounce = 0;
  var noteText = "";

  function load() {
    try {
      var raw = JSON.parse(root.localStorage.getItem(KEY) || "{}") || {};
      saved = { enabled: raw.enabled === true, pending: raw.pending && Number(raw.pending.at) ? { at: Number(raw.pending.at) } : null, lastNotifyDay: typeof raw.lastNotifyDay === "string" ? raw.lastNotifyDay : null };
    } catch (e) { saved = { enabled: false, pending: null, lastNotifyDay: null }; }
  }
  function store() { try { root.localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* private mode */ } }

  function getJson(path) {
    return origFetch(apiBase + path, { credentials: "include" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
  }

  function cancelPending() {
    // A reminder whose time already passed was delivered: remember its day so the one-a-day cap holds.
    saved = Object.assign(saved, settleFired(saved, Date.now()));
    saved.pending = null;
    store();
    return Promise.resolve(LN.cancel({ notifications: [{ id: NOTIFICATION_ID }] })).catch(function () {});
  }

  function permissionGranted() {
    return Promise.resolve(LN.checkPermissions()).then(function (r) { return r && r.display === "granted"; }).catch(function () { return false; });
  }

  function ensureChannel() {
    return Promise.resolve(LN.createChannel({
      id: CHANNEL_ID, name: "Free coin reminders",
      description: "Optional reminders that free daily coins or a club gift are ready.",
      importance: 2, visibility: 0, vibration: false, lights: false
    })).catch(function () {});
  }

  async function runSync() {
    if (!saved.enabled) return;
    if (!(await permissionGranted())) {
      saved.enabled = false; saved.pending = null; store();
      await cancelPending();
      noteText = "Notifications are turned off for Crystal Casino in your phone's settings, so reminders are off.";
      paint();
      return;
    }
    var now = Date.now();
    saved = Object.assign(saved, settleFired(saved, now));
    store();
    var pt, bal, gifts;
    try {
      pt = await getJson("/api/playtime");
    } catch (e) { return; } // offline: keep whatever is scheduled; the next sync decides
    if (pt && pt.on_break) {
      await cancelPending();
      noteText = "Paused while you are on a break.";
      paint();
      return;
    }
    try {
      bal = await getJson("/api/balance");
      try { gifts = await getJson("/api/clubs/gifts"); } catch (e) { gifts = null; }
    } catch (e) { return; }
    var expiries = [];
    if (gifts && gifts.available && Array.isArray(gifts.inbox)) {
      expiries = gifts.inbox.map(function (g) { return Date.parse(g && g.expires_at); });
    }
    var p = plan({
      now: Date.now(),
      dailyAvailable: !!(bal && bal.bonuses && bal.bonuses.daily_available),
      giftExpiries: expiries,
      onBreak: false,
      lastNotifyDay: saved.lastNotifyDay
    });
    if (p.none) { await cancelPending(); noteText = ""; paint(); return; }
    await ensureChannel();
    await Promise.resolve(LN.cancel({ notifications: [{ id: NOTIFICATION_ID }] })).catch(function () {});
    await LN.schedule({
      notifications: [{
        id: NOTIFICATION_ID, title: p.title, body: p.body, channelId: CHANNEL_ID,
        smallIcon: "ic_stat_crystal", iconColor: "#7b4dff", autoCancel: true,
        schedule: { at: new Date(p.at), allowWhileIdle: true },
        isExactNotification: false // inexact on purpose: no exact-alarm permission needed
      }]
    });
    saved.pending = { at: p.at };
    store();
    noteText = "";
    paint();
  }

  function sync() {
    chain = chain.then(runSync).catch(function () {});
    return chain;
  }
  function syncSoon(ms) { clearTimeout(debounce); debounce = setTimeout(sync, ms == null ? 2000 : ms); }

  // ---------------------------------------------------------------- Settings toggle
  function paint() {
    var sw = doc.getElementById("set-reminders");
    var note = doc.getElementById("reminders-note");
    if (sw) sw.checked = !!saved.enabled;
    if (note) note.textContent = noteText;
  }

  async function setEnabled(on) {
    if (!on) {
      saved.enabled = false; store();
      await cancelPending();
      noteText = "";
      paint();
      return;
    }
    var granted = await permissionGranted();
    if (!granted) {
      var r = null;
      try { r = await LN.requestPermissions(); } catch (e) { r = null; }
      granted = !!(r && r.display === "granted");
    }
    if (!granted) {
      saved.enabled = false; store();
      noteText = "Reminders stay off. You can allow notifications for Crystal Casino in your phone's settings, then turn this on.";
      paint();
      return;
    }
    saved.enabled = true; store();
    noteText = "";
    paint();
    await ensureChannel();
    sync();
  }

  function buildToggle() {
    var done = doc.getElementById("btn-settings-done");
    if (!done || doc.getElementById("set-reminders")) return;
    var sec = doc.createElement("section");
    sec.className = "casino-graphics-settings";
    sec.setAttribute("aria-labelledby", "reminders-title");
    sec.innerHTML =
      '<h3 id="reminders-title">Reminders</h3>' +
      '<div class="settings-row"><label for="set-reminders">Free coin reminders</label>' +
      '<input id="set-reminders" class="switch" type="checkbox" /></div>' +
      '<p class="hint graphics-hint">Off by default. When on, you get at most one reminder a day, only while free daily coins or a club gift are waiting, and never during a break. Your phone may ask for permission to show notifications.</p>' +
      '<p class="hint graphics-hint" id="reminders-note" role="status" aria-live="polite"></p>';
    done.parentNode.insertBefore(sec, done);
    doc.getElementById("set-reminders").addEventListener("change", function (e) { setEnabled(!!e.target.checked); });
    paint();
  }

  // Watch the app's own API calls: claims and break changes re-plan the reminder straight away.
  function watchFetch() {
    if (!origFetch) return;
    var prev = root.fetch;
    root.fetch = function (input, init) {
      var method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
      var path = "";
      try { path = new URL(typeof input === "string" ? input : (input && input.url) || "", root.location.href).pathname; } catch (e) { path = ""; }
      var p = prev.call(root, input, init);
      if (method !== "POST" || path.indexOf("/api/") !== 0) return p;
      var isBreak = path === "/api/playtime/break";
      var isDelete = path === "/api/auth/delete";
      var relevant = isBreak || isDelete || /^\/api\/(bonus\/|clubs\/gifts\/(claim|claim-all|send)|auth\/)/.test(path);
      if (!relevant) return p;
      return p.then(function (res) {
        if (res && res.ok) {
          if (isBreak) { cancelPending().then(function () { noteText = "Paused while you are on a break."; paint(); }); syncSoon(1500); }
          else if (isDelete) { saved = { enabled: false, pending: null, lastNotifyDay: null }; store(); cancelPending(); paint(); }
          else syncSoon();
        }
        return res;
      });
    };
  }

  function start() {
    load();
    buildToggle();
    watchFetch();
    doc.addEventListener("visibilitychange", function () { if (doc.hidden) sync(); else syncSoon(1000); });
    var gear = doc.getElementById("btn-settings");
    if (gear) gear.addEventListener("click", paint);
    paint();
    // First look a few seconds after launch, once the app has loaded its own data.
    setTimeout(sync, 4000);
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start);
  else start();
})(typeof window !== "undefined" ? window : globalThis);
