/*
 * Crystal Casino - native (Capacitor) shell. Only copied into the app bundle by tools/build_web.mjs;
 * the website served from Render never loads this file, so web behaviour is unchanged.
 *
 * Runs before app.js. When inside Capacitor it:
 *   - sets window.CC_NATIVE and window.CC_API_BASE (the live API; app.js/errors.js prefix /api/... with it)
 *   - hides the Stripe coin shop; app.js shows a Google Play Billing shop instead when Play is available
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
    /* No Stripe in the store build. The shop comes back (Google Play products) once app.js
       confirms Play Billing works and adds html.cc-play. */
    ".cc-native:not(.cc-play) #btn-wallet,.cc-native:not(.cc-play) #btn-deposit,.cc-native:not(.cc-play) .shop-actions,",
    ".cc-native:not(.cc-play) .js-shop,.cc-native:not(.cc-play) #bnav-shop,.cc-native:not(.cc-play) #modal-shop{display:none!important}",
    ".cc-native:not(.cc-play) .bottom-nav{grid-template-columns:repeat(3,1fr)!important}",
    ".cc-native #btn-signin,.cc-native .google-slot{display:none!important}"
  ].join("");
  var st = document.createElement("style");
  st.setAttribute("data-native", "1");
  st.textContent = css;
  (document.head || document.documentElement).appendChild(st);

  /* The bundle is local, so the web service worker (offline cache for the website) is not needed
     and must not intercept the app's own files. */
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function () { return Promise.resolve(undefined); };
      navigator.serviceWorker.getRegistrations().then(function (rs) { rs.forEach(function (r) { r.unregister(); }); }).catch(function () {});
    }
  } catch (e) { /* ignore */ }

  var NOTE = "Account sign-in is not available in the app yet. Your progress is saved on this device.";
  document.addEventListener("DOMContentLoaded", function () {
    ["google-unavailable", "signin-unavailable"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = NOTE;
    });
    var hint = document.querySelector(".wallet-panel .hint");
    if (hint) hint.textContent = "Free to play · claim free daily and hourly coins";
  });

  /* /privacy, /terms and /responsible-play are served by the Flask app - open them on the live site. */
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (/^\/(privacy|terms|responsible-play)(\/|$|\?|#)/.test(href)) {
      e.preventDefault();
      window.open(base + href, "_blank");
    }
  }, true);
})();
