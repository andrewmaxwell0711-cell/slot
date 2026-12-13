/* Chrome 83 fallback for CSS aspect-ratio (needs Chrome 88).
   Old Android WebViews ignore aspect-ratio, which collapsed the Mines tiles to thin lines,
   flattened Scratch cards and halved the 3D roulette viewport. This file does nothing on
   browsers that support aspect-ratio. On older ones it reads the aspect-ratio rules from the
   loaded stylesheets (the CSSOM drops them, so the build copies them here) and sets a height
   from the element's width, honouring min-height / max-height. No game logic lives here. */
(function () {
  "use strict";
  if (window.CSS && CSS.supports && CSS.supports("aspect-ratio", "1 / 1")) return;
  var RULES = [[".tile-media",[],"8/5"],[".hero-carousel .hero,.hero",[],"16/9"],[".mini-line .g span",[],"1"],[".celebrate-tea",[],"1"],[".pick-tile",[],"1"],[".wheel-wrap",[],"1"],[".wheel-scene",[],"1 / 0.62"],[".wheel-stage",[],"1"],[".pcard.crystal-card",[],"512 / 720"],[".crystal-keno-ball",[],"1"],[".crystal-v14-stage",[],"16/9"],[".crystal-v14-stage",["(max-width:600px)"],"4/3"],["#slot-gem-showcase.crystal-v14-stage",[],"16/7"],["#slot-gem-showcase.crystal-v14-stage",["(max-width:720px)"],"16/6"],[".celebrate-tea",[],"1"],["body.view-lobby .lobby-tile .tile-media, body.view-lobby .feature-tile .tile-media",["(max-width: 800px) and (max-height: 920px)"],"16 / 8"],["body.view-lobby .lobby-tile .tile-media, body.view-lobby .feature-tile .tile-media",["(max-width: 800px) and (max-height: 700px)"],"16 / 6.2"],[".hero",[],"16 / 9"],[".celebrate-table",[],"1"],[".art-die",[],"1"],[".tile-media",[],"16 / 10"],[".crystal-lobby-stage",[],"16 / 9"],[".crystal-lobby-v15 .crystal-lobby-stage",[],"16 / 8"],[".crystal-lobby-v15 .crystal-lobby-stage",["(max-width: 800px)"],"16 / 9"],[".hold-cell",[],"1"],[".mines-grid button, .scratch-grid button",[],"1"],[".keno-ball",[],"1"],[".wheel-scene",["(max-width: 800px)"],"1 / 0.6"],[".rl-table[data-rl-view=\"wheel\"] .wheel-scene",["(max-width: 800px)"],"1 / 0.72"],[".rl-table[data-rl-view=\"split\"] .wheel-scene",["(max-width: 800px) and (max-height: 700px)"],"1 / 0.72"],[".rl-table .wheel-scene",[],"1 / 0.78"],[".premium-wheel-host",[],"1.15"],[".premium-wheel-host",["(max-width: 800px)"],"1.25"],[".premium-wheel-host",[],"1.15"],[".premium-wheel-host",["(max-width: 800px)"],"1.2"],[".rl-v6 .premium-wheel-host",[],"2.05"],[".rl-v6 .premium-wheel-host",["(max-width: 800px)"],"1.02"],[".rl-v6 .premium-wheel-host",["(max-width: 800px) and (max-height: 700px)"],"1.4"]];
  var MARK = "data-cc-ar";
  var pending = false;

  function ratioOf(text) {
    var parts = String(text).split("/");
    var w = parseFloat(parts[0]);
    var h = parts.length > 1 ? parseFloat(parts[1]) : 1;
    if (!(w > 0) || !(h > 0)) return 0;
    return w / h;
  }
  function mediaOk(list) {
    for (var i = 0; i < list.length; i++) {
      try { if (!window.matchMedia(list[i]).matches) return false; } catch (e) { return false; }
    }
    return true;
  }
  function px(v) {
    if (!v || v === "none" || v === "auto") return null;
    var n = parseFloat(v);
    return isNaN(n) || !/px$/.test(v) ? null : n;
  }
  function apply() {
    pending = false;
    var chosen = [];
    var index = typeof Map === "function" ? new Map() : null;
    var keys = [];
    for (var r = 0; r < RULES.length; r++) {
      var rule = RULES[r];
      if (!mediaOk(rule[1])) continue;
      var els;
      try { els = document.querySelectorAll(rule[0]); } catch (e) { continue; }
      var ratio = ratioOf(rule[2]);
      if (!ratio) continue;
      for (var k = 0; k < els.length; k++) {
        var el = els[k];
        if (index) index.set(el, ratio);
        else { var at = keys.indexOf(el); if (at < 0) { keys.push(el); chosen.push(ratio); } else chosen[at] = ratio; }
      }
    }
    var list = index ? Array.from(index.keys()) : keys;
    for (var i = 0; i < list.length; i++) {
      var node = list[i];
      var rr = index ? index.get(node) : chosen[i];
      var rect = node.getBoundingClientRect();
      if (!rect.width) continue;
      var cs = getComputedStyle(node);
      var width = rect.width;
      if (cs.boxSizing !== "border-box") {
        width = width - (parseFloat(cs.borderLeftWidth) || 0) - (parseFloat(cs.borderRightWidth) || 0) - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      }
      var target = width / rr;
      if (cs.boxSizing === "border-box") {
        // rect.height is border box; target computed from border-box width, ok
      } else {
        // content box height; add nothing
      }
      var minH = px(cs.minHeight), maxH = px(cs.maxHeight);
      if (minH !== null && target < minH) target = minH;
      if (maxH !== null && target > maxH) target = maxH;
      var want = Math.round(target * 100) / 100 + "px";
      if (node.style.height !== want) node.style.height = want;
      node.setAttribute(MARK, "1");
    }
  }
  function schedule() {
    if (pending) return;
    pending = true;
    (window.requestAnimationFrame || window.setTimeout)(apply, 16);
  }
  function start() {
    apply();
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    window.addEventListener("hashchange", schedule);
    if (window.MutationObserver) {
      new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "data-rl-view", "style"] });
    }
    document.addEventListener("load", function (e) { if (e.target && e.target.tagName === "LINK") schedule(); }, true);
    setInterval(schedule, 1500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
