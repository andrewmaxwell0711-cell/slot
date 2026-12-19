// V68 accessibility pass: runs axe-core (WCAG 2.0/2.1 A and AA rules) on every screen at phone size and
// fails on any serious or critical violation. Also checks reduced motion and the responsible-play screen.
// Usage: BASE=http://127.0.0.1:8799 AXE=<path to axe.min.js> node tools/test_a11y.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const AXE = process.env.AXE || require.resolve("axe-core/axe.min.js");
const axeSrc = fs.readFileSync(AXE, "utf8");
const SCREENS = ["home", "slots", "games", "settings", "lucky777", "pharaohfortune", "crystalcrown", "underworld", "reactorx",
  "blackjack", "baccarat", "roulette", "war", "highcard", "threecard", "videopoker", "dice", "mines", "scratch", "keno"];
const launch = {};
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, reducedMotion: process.env.REDUCED ? "reduce" : "no-preference" });
await ctx.addInitScript(() => {
  localStorage.setItem("crystal-casino-age-ok-v1", "1");
  localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
  sessionStorage.setItem("crystal-lobby-doors-v1", "1");
});
const page = await ctx.newPage();
await page.goto(BASE + "/#/home", { waitUntil: "load" });
await page.waitForTimeout(2500);
const report = {};
for (const s of SCREENS) {
  await page.evaluate((s) => { location.hash = "#/" + s; }, s);
  await page.waitForTimeout(2200);
  const res = await page.evaluate(async (src) => {
    if (!window.axe) { const el = document.createElement("script"); el.textContent = src; document.head.appendChild(el); }
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help,
      targets: v.nodes.slice(0, 4).map((n) => n.target.join(" ")), summary: v.nodes[0] && v.nodes[0].failureSummary }));
  }, axeSrc);
  report[s] = res;
  const bad = res.filter((v) => v.impact === "serious" || v.impact === "critical");
  check(bad.length === 0, `${s}: no serious/critical WCAG violations${bad.length ? " -> " + bad.map((v) => `${v.id}(${v.n}) ${v.targets.join(" , ")}`).join(" | ") : ""}`);
}
// Responsible-play page: reachable from the footer, readable, and clean under the same rules.
{
  const rp = await ctx.newPage();
  const r = await rp.goto(BASE + "/responsible-play", { waitUntil: "load" });
  check(r && r.status() === 200, "responsible-play page loads");
  const v = await rp.evaluate(async (src) => {
    const el = document.createElement("script"); el.textContent = src; document.head.appendChild(el);
    const res = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
    return { bad: res.violations.filter((x) => x.impact === "serious" || x.impact === "critical").map((x) => x.id + " " + x.nodes.map((n) => n.html.slice(0, 160)).join(" ; ")), text: document.body.innerText };
  }, axeSrc);
  check(v.bad.length === 0, `responsible-play: no serious/critical WCAG violations ${v.bad.join(",")}`);
  check(/break|limit|reminder/i.test(v.text), "responsible-play page explains breaks, limits or reminders");
  await rp.close();
}
// Reduced motion: with the OS setting on, screens run no never-ending animations.
{
  const rctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await rctx.addInitScript(() => {
    localStorage.setItem("crystal-casino-age-ok-v1", "1");
    localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
  });
  const rp = await rctx.newPage();
  await rp.goto(BASE + "/#/home", { waitUntil: "load" });
  await rp.waitForTimeout(2500);
  for (const s of ["home", "slots", "lucky777", "blackjack", "keno"]) {
    await rp.evaluate((s) => { location.hash = "#/" + s; }, s);
    await rp.waitForTimeout(2000);
    const loops = await rp.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect && a.effect.getTiming().iterations === Infinity)
      .map((a) => (a.effect.target && (a.effect.target.id || a.effect.target.className || a.effect.target.tagName)) + ":" + (a.animationName || "")).slice(0, 5));
    check(loops.length === 0, `reduced motion /${s}: no endless animations (${loops.join(", ") || "none"})`);
  }
  await rctx.close();
}
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(report, null, 2));
await browser.close();
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("a11y ok");
