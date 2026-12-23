/* Crystal Customs - cosmetic cabinet skins and table felts. Server-authoritative:
   ownership, prices and the equipped item all come from /api/customs. Buying needs a
   confirm step and spends virtual coins only. No timers, no random rewards, no pressure.
   Chrome 83 WebView safe: plain script, no top-level await, no optional chaining. */
(function () {
  "use strict";
  var LS_KEY = "cc-customs-equipped";
  var state = null;
  var busy = false;
  var pending = null; // { item, key }

  function CC() { return window.CrystalCasino; }
  function tr(k, p) { return typeof window.t === "function" ? window.t(k, p) : k; }
  function msg(s) { return window.CCI18N && window.CCI18N.msg ? window.CCI18N.msg(s) : s; }
  function num(n) { return window.CCI18N ? window.CCI18N.num(Math.round(Number(n) || 0)) : Math.round(Number(n) || 0).toLocaleString("en-US"); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function toast(msg, err) {
    var st = document.getElementById("cc-status");
    if (st && el && !el.hidden) { st.textContent = msg; st.className = "cc-status" + (err ? " is-error" : ""); }
    if (CC() && CC().toast) CC().toast(msg, !!err);
  }
  function newKey() {
    if (window.crypto && window.crypto.getRandomValues) {
      var a = new Uint8Array(16); window.crypto.getRandomValues(a);
      return "cust-" + Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    }
    return "cust-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12); // key only, not an outcome
  }
  function api(path, opts) {
    if (CC() && CC().api) return CC().api(path, opts);
    return fetch(path, Object.assign({ credentials: "same-origin" }, opts || {})).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) { var e = new Error(msg((d && d.error) || tr("customs.request_failed"))); e.data = d; throw e; }
        return d;
      });
    });
  }

  // ---- apply the equipped look ------------------------------------------------------
  function apply(eq) {
    var root = document.documentElement;
    if (!eq) return;
    if (eq.cabinet) root.setAttribute("data-cabinet-skin", eq.cabinet);
    if (eq.table_felt) root.setAttribute("data-table-felt", eq.table_felt);
    try { localStorage.setItem(LS_KEY, JSON.stringify({ cabinet: eq.cabinet, table_felt: eq.table_felt })); } catch (e) {}
  }
  try { apply(JSON.parse(localStorage.getItem(LS_KEY) || "null")); } catch (e) {}

  function refresh() {
    return api("/api/customs").then(function (d) {
      state = d;
      apply(d && d.equipped);
      render();
      return d;
    });
  }

  // ---- screen ----------------------------------------------------------------------
  var el = null;
  function ensureEl() {
    if (el) return el;
    el = document.createElement("div");
    el.className = "cc-customs";
    el.id = "cc-customs";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "cc-customs-title");
    el.innerHTML =
      '<div class="cc-customs-panel">' +
      '<div class="cc-customs-head"><h2 id="cc-customs-title">' + esc(tr("customs.title")) + '</h2>' +
      '<span class="cc-customs-coins" id="cc-customs-coins"></span>' +
      '<button type="button" class="cc-customs-close" data-cc-close aria-label="' + esc(tr("ui.close")) + '">\u2715</button></div>' +
      '<p class="cc-customs-note" id="cc-customs-legal"></p>' +
      '<p class="cc-status" id="cc-status" role="status" aria-live="polite"></p>' +
      '<ul class="cc-rarity-key" id="cc-rarity-key"></ul>' +
      '<div id="cc-customs-body"><p class="cc-customs-note">' + esc(tr("customs.loading")) + '</p></div>' +
      '</div>' +
      '<div class="cc-confirm" id="cc-confirm" hidden><div class="cc-confirm-box" role="alertdialog" aria-labelledby="cc-confirm-title">' +
      '<h3 id="cc-confirm-title"></h3><p id="cc-confirm-text"></p>' +
      '<p class="cc-customs-note">' + esc(tr("customs.confirm_note")) + '</p>' +
      '<div class="cc-confirm-actions"><button type="button" class="cc-btn" data-cc-cancel>' + esc(tr("customs.cancel")) + '</button>' +
      '<button type="button" class="cc-btn primary" data-cc-confirm>' + esc(tr("customs.buy")) + '</button></div></div></div>';
    document.body.appendChild(el);
    el.addEventListener("click", onClick);
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || el.hidden) return;
      if (!document.getElementById("cc-confirm").hidden) closeConfirm(); else close();
    });
    return el;
  }

  function card(it) {
    var style = "--rc:" + it.rarity_color + ";--acc:" + it.accent;
    var thumb = it.preview
      ? '<img src="' + esc(it.preview) + '" alt="" loading="lazy" decoding="async" width="190" height="600">'
      : '<span class="cc-swatch cc-felt-' + esc(it.id) + '"></span>';
    var action;
    if (it.equipped) action = '<button type="button" class="cc-btn" disabled>' + esc(tr("customs.equipped")) + '</button>';
    else if (it.owned) action = '<button type="button" class="cc-btn primary" data-cc-equip="' + esc(it.id) + '">' + esc(tr("customs.equip")) + '</button>';
    else if (it.for_sale && it.affordable) action = '<button type="button" class="cc-btn primary" data-cc-buy="' + esc(it.id) + '">' + esc(tr("customs.buy_price", { n: num(it.price) })) + '</button>';
    else if (it.for_sale) action = '<button type="button" class="cc-btn" disabled>' + esc(tr("customs.not_enough", { n: num(it.price) })) + '</button>';
    else action = '<button type="button" class="cc-btn" disabled>' + esc(tr("customs.locked")) + '</button>';
    return '<article class="cc-card' + (it.owned ? "" : " is-locked") + (it.equipped ? " is-equipped" : "") + '" style="' + style + '" data-item="' + esc(it.id) + '">' +
      '<div class="cc-thumb">' + thumb + '<span class="cc-rarity">' + esc(it.rarity_label) + '</span>' +
      (it.owned ? "" : '<span class="cc-lock">' + esc(tr(it.for_sale ? "customs.shop" : "customs.locked")) + '</span>') + '</div>' +
      '<div class="cc-body"><div class="cc-name">' + esc(it.name) + '</div>' +
      '<div class="cc-how">' + esc(howText(it)) + '</div>' + action + '</div></article>';
  }

  function howText(it) {
    if (!it.owned) return it.how;
    var lead = tr(it.equipped ? "customs.lead_equipped" : "customs.lead_owned");
    if (it.unlock === "shop") return lead + " " + tr("customs.yours");
    return lead + " " + it.how;
  }

  var SECTIONS = [["cabinet", "customs.sec_cabinets"], ["table_felt", "customs.sec_felts"]];
  function render() {
    if (!el || !state) return;
    document.getElementById("cc-customs-coins").textContent = tr("customs.coins", { n: num(state.coins) });
    document.getElementById("cc-customs-legal").textContent = state.legal || "";
    document.getElementById("cc-rarity-key").innerHTML = (state.rarities || []).map(function (r) {
      return '<li style="--rc:' + r.color + '"><b>' + esc(r.label) + '</b> \u00b7 ' + esc(msg(r.unlock)) + '</li>';
    }).join("");
    var body = document.getElementById("cc-customs-body");
    if (!state.available) { body.innerHTML = '<p class="cc-customs-note">' + esc(tr("customs.unavailable")) + '</p>'; return; }
    body.innerHTML = SECTIONS.map(function (s) {
      var items = (state.items || []).filter(function (i) { return i.type === s[0]; });
      if (!items.length) return "";
      return '<h3 class="cc-section-title">' + esc(tr(s[1])) + '</h3><div class="cc-grid">' + items.map(card).join("") + '</div>';
    }).join("");
  }

  function find(id) {
    var items = (state && state.items) || [];
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
    return null;
  }

  function openConfirm(id) {
    var it = find(id);
    if (!it || !it.for_sale) return;
    pending = { item: id, key: newKey() }; // one key per confirm: a double tap can't charge twice
    document.getElementById("cc-confirm-title").textContent = tr("customs.confirm_title", { name: it.name });
    document.getElementById("cc-confirm-text").textContent =
      tr("customs.confirm_text", { price: num(it.price), after: num((state.coins || 0) - it.price) });
    document.getElementById("cc-confirm").hidden = false;
    var b = el.querySelector("[data-cc-confirm]"); if (b) b.focus();
  }
  function closeConfirm() { pending = null; document.getElementById("cc-confirm").hidden = true; }

  function doBuy() {
    if (!pending || busy) return;
    busy = true;
    var p = pending;
    // Only the item and the idempotency key are sent; the server sets the price.
    api("/api/customs/buy", { method: "POST", body: JSON.stringify({ item: p.item, key: p.key }) })
      .then(function (d) {
        state = d; apply(d.equipped);
        if (d.snapshot && CC() && CC().applySnapshot) CC().applySnapshot(d.snapshot);
        closeConfirm(); render();
        var it = find(p.item);
        toast(tr("customs.is_yours", { name: it ? it.name : tr("customs.item") }));
      })
      .catch(function (e) { closeConfirm(); toast(e.message || tr("customs.purchase_failed"), true); return refresh(); })
      .then(function () { busy = false; });
  }

  function doEquip(id) {
    if (busy) return;
    busy = true;
    api("/api/customs/equip", { method: "POST", body: JSON.stringify({ item: id }) })
      .then(function (d) { state = d; apply(d.equipped); render(); var it = find(id); toast(tr("customs.now_equipped", { name: it ? it.name : tr("customs.item") })); })
      .catch(function (e) { toast(e.message || tr("customs.equip_failed"), true); })
      .then(function () { busy = false; });
  }

  function onClick(e) {
    var t = e.target;
    if (!(t instanceof Element)) return;
    if (t === el || t.closest("[data-cc-close]")) { close(); return; }
    if (t.closest("[data-cc-cancel]") || t.id === "cc-confirm") { closeConfirm(); return; }
    if (t.closest("[data-cc-confirm]")) { doBuy(); return; }
    var b = t.closest("[data-cc-buy]"); if (b) { openConfirm(b.getAttribute("data-cc-buy")); return; }
    var q = t.closest("[data-cc-equip]"); if (q) { doEquip(q.getAttribute("data-cc-equip")); return; }
  }

  var lastFocus = null;
  function open() {
    ensureEl();
    lastFocus = document.activeElement;
    el.hidden = false;
    render();
    refresh().catch(function (e) { toast(e.message || tr("customs.unavailable_err"), true); });
    var c = el.querySelector("[data-cc-close]"); if (c) c.focus();
  }
  function close() {
    if (!el) return;
    closeConfirm();
    el.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  window.CrystalCustoms = { open: open, close: close, refresh: refresh, apply: apply };

  function boot() {
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (t instanceof Element && t.closest("[data-open-customs]")) { e.preventDefault(); open(); }
    });
    var tries = 0;
    (function sync() {
      if (CC() && CC().api) { refresh().catch(function () {}); return; }
      if (++tries < 40) setTimeout(sync, 250);
    })();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
