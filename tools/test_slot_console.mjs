// Classic slot console on phones: every bet stepper button must sit inside its meter and be the element
// that receives a tap at its centre (a user's + button was half hidden under the WAYS meter at 412px).
// Checks Crystal Slots, Dragon, Pharaoh and Neon in Megaways and 25-lines modes at 360-768px wide.
// Usage: BASE=http://127.0.0.1:8799 node tools/test_slot_console.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const launch = {};
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = 0, checks = 0;
for (const [w, h] of [[360, 780], [384, 854], [412, 915], [768, 1024]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    localStorage.setItem("crystal-casino-age-ok-v1", "1");
    localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
    sessionStorage.setItem("crystal-lobby-doors-v1", "1");
  });
  const p = await ctx.newPage();
  await p.goto(BASE + "/#/home", { waitUntil: "load" });
  await p.waitForTimeout(2000);
  const skip = await p.$("#tutorial:not([hidden]) #tut-skip");
  if (skip && await skip.isVisible()) await skip.click();
  for (const route of ["slots", "dragon", "pharaoh", "neon"]) {
    await p.evaluate((r) => { location.hash = "#/" + r; }, route);
    await p.waitForTimeout(1800);
    for (const mode of ["megaways", "classic"]) {
      const toggle = await p.$(`#mode-toggle [data-mode="${mode}"]`);
      if (toggle && await toggle.isVisible()) { await toggle.click(); await p.waitForTimeout(600); }
      const res = await p.evaluate(() => {
        const out = [];
        for (const btn of document.querySelectorAll(".console .meter.stepper .step-btn")) {
          if (!btn.offsetParent) continue;
          btn.scrollIntoView({ block: "center" });
          const r = btn.getBoundingClientRect(), m = btn.closest(".meter").getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          out.push({ id: btn.id, size: Math.round(Math.min(r.width, r.height)),
            inside: r.left >= m.left - 1 && r.right <= m.right + 1 && r.top >= m.top - 1 && r.bottom <= m.bottom + 1,
            onTop: hit === btn || btn.contains(hit), onScreen: r.left >= 0 && r.right <= innerWidth });
        }
        const s = document.querySelector("#btn-spin").getBoundingClientRect();
        return { buttons: out, spinOnScreen: s.left >= 0 && s.right <= innerWidth };
      });
      const tag = `${w}px ${route} ${mode}`;
      checks++;
      if (res.buttons.length < 2) { failed++; console.log(`FAIL ${tag}: no visible bet steppers`); }
      if (!res.spinOnScreen) { failed++; console.log(`FAIL ${tag}: spin button off screen`); }
      for (const b of res.buttons) {
        checks++;
        const ok = b.inside && b.onTop && b.onScreen && b.size >= 44;
        if (!ok) { failed++; console.log(`FAIL ${tag} #${b.id}: ${JSON.stringify(b)}`); }
      }
    }
  }
  await ctx.close();
}
await browser.close();
console.log(`slot console: ${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
