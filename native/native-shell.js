/*
 * Crystal Casino - native (Capacitor) shell. Only copied into the app bundle by tools/build_web.mjs;
 * the website served from Render never loads this file, so web behaviour is unchanged.
 *
 * Runs before app.js. When inside Capacitor it:
 *   - sets window.CC_NATIVE and window.CC_API_BASE (the live API; app.js/errors.js prefix /api/... with it)
 *   - hides the Stripe coin shop (Google Play requires Play Billing for digital goods - later step)
 *   - routes Privacy/Terms links to the live site (they are server-rendered pages, not bundled)
 * The 18+ age gate and the social-casino disclaimers are untouched.
 */
(function () {
  "use strict";
  var C = window.Capacitor;
  var native = !!(C && ((C.isNativePlatform && C.isNativePlatform()) || (C.getPlatform && C.getPlatform() !== "web")));
  if (!native) return;

  window.CC_NATIVE = true;
  window.CC_PLATFORM = C.getPlatform ? C.getPlatform() : "native";
  var base = String(window.__CC_API_BASE__ || "https://slot-yqoa.onrender.com").replace(/\/$/, "");
  window.CC_API_BASE = base;
  document.documentElement.classList.add("cc-native");

  var css = [
    /* Stripe coin purchase UI is not allowed in the store build */
    ".cc-native #btn-wallet,.cc-native #btn-deposit,.cc-native .shop-actions,.cc-native .js-shop,",
    ".cc-native #bnav-shop,.cc-native #modal-shop{display:none!important}",
    ".cc-native .bottom-nav{grid-template-columns:repeat(3,1fr)!important}"
  ].join("");
  var st = document.createElement("style");
  st.setAttribute("data-native", "1");
  st.textContent = css;
  (document.head || document.documentElement).appendChild(st);

  var NOTE = "Account sign-in is not available in the app yet. Your progress is saved on this device.";
  document.addEventListener("DOMContentLoaded", function () {
    ["google-unavailable", "signin-unavailable"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = NOTE;
    });
    var hint = document.querySelector(".wallet-panel .hint");
    if (hint) hint.textContent = "Free to play · claim free daily and hourly coins";
  });

  /* /privacy and /terms are served by the Flask app - open them on the live site. */
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (/^\/(privacy|terms)(\/|$|\?|#)/.test(href)) {
      e.preventDefault();
      window.open(base + href, "_blank");
    }
  }, true);
})();
