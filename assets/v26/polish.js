/* Crystal Casino V26 polish. Presentation only.
   Win light-sweep and a small spark burst fire only after a paying result is already
   on screen. No fetch, no RNG, no balance writes. Chrome 83: classic script, no
   optional chaining, no top-level await. */
(function (root) {
  "use strict";

  var MAX_SPARKS = 10;
  var sweepTimer = 0;
  var lastWinAt = 0;

  function reduced() {
    try {
      if (root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) {}
    var html = root.document && root.document.documentElement;
    if (!html) return false;
    if (html.classList.contains("reduce-motion") || html.classList.contains("reduce-effects")) return true;
    if (html.getAttribute("data-crystal-quality") === "low") return true;
    if (html.getAttribute("data-graphics") === "low") return true;
    return false;
  }

  function hostForWin() {
    var cabinet = root.document.querySelector(".cabinet");
    if (cabinet && root.document.body.classList.contains("view-slots")) return cabinet;
    var felt = root.document.querySelector(".game-stage .felt-table, .game-stage .rl-table");
    if (felt) return felt;
    return root.document.querySelector(".game-stage") || cabinet;
  }

  function clearHost(host) {
    if (!host) return;
    var old = host.querySelectorAll(".v26-win-sweep, .v26-spark");
    for (var i = 0; i < old.length; i++) {
      if (old[i].parentNode) old[i].parentNode.removeChild(old[i]);
    }
  }

  function celebrate(host) {
    if (!host || reduced()) return;
    var now = Date.now();
    if (now - lastWinAt < 700) return;
    lastWinAt = now;
    if (host.className.indexOf("v26-win-host") < 0) host.className += " v26-win-host";
    clearHost(host);
    var sweep = root.document.createElement("div");
    sweep.className = "v26-win-sweep";
    sweep.setAttribute("aria-hidden", "true");
    host.appendChild(sweep);
    var n = MAX_SPARKS;
    for (var i = 0; i < n; i++) {
      var spark = root.document.createElement("span");
      spark.className = "v26-spark";
      spark.setAttribute("aria-hidden", "true");
      spark.style.left = 12 + Math.round(Math.random() * 76) + "%";
      spark.style.top = 18 + Math.round(Math.random() * 58) + "%";
      spark.style.setProperty("--dx", Math.round((Math.random() - 0.5) * 46) + "px");
      spark.style.setProperty("--dy", Math.round(-18 - Math.random() * 36) + "px");
      spark.style.animationDelay = Math.round(Math.random() * 120) + "ms";
      host.appendChild(spark);
    }
    if (sweepTimer) root.clearTimeout(sweepTimer);
    sweepTimer = root.setTimeout(function () { clearHost(host); }, 1100);
  }

  function slotWinVisible() {
    return !!root.document.querySelector(".symbol.win, .mw-cell.win, .win-strip.punch, .cabinet.shake, .cabinet.shake-heavy");
  }

  function tableWinVisible() {
    var toast = root.document.getElementById("table-win-toast");
    return !!(toast && !toast.hidden && (toast.textContent || "").replace(/\s+/g, ""));
  }

  function maybeCelebrate() {
    if (reduced()) return;
    if (root.document.body.classList.contains("view-slots") && slotWinVisible()) {
      celebrate(hostForWin());
      return;
    }
    if (root.document.body.classList.contains("view-table") && tableWinVisible()) {
      celebrate(hostForWin());
    }
  }

  function start() {
    if (!root.document || !root.MutationObserver) return;
    var queued = false;
    var obs = new root.MutationObserver(function () {
      if (queued) return;
      queued = true;
      root.setTimeout(function () { queued = false; maybeCelebrate(); }, 90);
    });
    obs.observe(root.document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden"] });
    root.document.addEventListener("visibilitychange", function () {
      if (root.document.hidden) clearHost(hostForWin());
    });
  }

  if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", start);
  else start();
})(window);
