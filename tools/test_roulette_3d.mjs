// V67 browser test for the 3D roulette wheel: idle cost, spin rendering and settlement.
//  - At rest the wheel requests no animation frames (it used to tick 60 empty frames/s, keeping the CPU awake).
//  - During a spin it renders continuously; afterwards it shows the server's number and balance.
// THREE_DIR=<node_modules/three> serves three@0.170.0 from disk where the CDN is unreachable.
// Usage: BASE=http://127.0.0.1:8799 node tools/test_roulette_3d.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const launch = { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
await ctx.addInitScript(() => {
  localStorage.setItem("crystal-casino-age-ok-v1", "1");
  localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
  const s = JSON.parse(localStorage.getItem("crystal-casino-settings-v12") || "{}"); s.graphics = "high";
  localStorage.setItem("crystal-casino-settings-v12", JSON.stringify(s));
  const raf = window.requestAnimationFrame.bind(window);
  window.__raf = 0;
  window.requestAnimationFrame = (cb) => { window.__raf++; return raf(cb); };
});
if (process.env.THREE_DIR) {
  const CDN = "https://cdn.jsdelivr.net/npm/three@0.170.0/";
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\//, (route) => {
    let rel = route.request().url().slice(CDN.length).replace(/\/\+esm$/, "");
    if (rel === "+esm" || rel === "") rel = "build/three.module.js";
    const file = process.env.THREE_DIR.replace(/\/?$/, "/") + rel;
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
    const body = fs.readFileSync(file, "utf8").replace(/from\s*['"]three['"]/g, `from '${CDN}+esm'`);
    return route.fulfill({ status: 200, contentType: "application/javascript", body, headers: { "access-control-allow-origin": "*" } });
  });
}
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let serverResult = null;
page.on("response", async (r) => { if (r.url().endsWith("/api/side/roulette") && r.request().method() === "POST") { try { serverResult = (await r.json()).result; } catch {} } });
await page.goto(BASE + "/#/home", { waitUntil: "load" });
await page.waitForTimeout(2500);
await page.evaluate(() => { location.hash = "#/roulette"; });
const live = await page.waitForFunction(() => document.querySelector(".wheel-box.premium-active"), null, { timeout: 45000 }).then(() => true).catch(() => false);
check(live, "the 3D wheel loaded (premium-active)");
const rate = async (ms) => { await page.evaluate(() => { window.__raf = 0; }); await page.waitForTimeout(ms); return (await page.evaluate(() => window.__raf)) / (ms / 1000); };
await page.waitForTimeout(3000); // camera settles
const idle = await rate(3000);
check(idle < 2, `idle wheel requests ${idle.toFixed(1)} frames/s (needs < 2)`);
const before = await page.evaluate(async () => (await (await fetch("/api/balance")).json()).coins);
await page.evaluate(() => {
  const red = [...document.querySelectorAll("#felt button")].find((b) => /^red$/i.test(b.textContent.trim()) || /red/i.test(b.getAttribute("aria-label") || ""))
    || document.querySelector("#felt button");
  red.click();
  document.getElementById("rl-spin").click();
});
const spinning = await rate(2000);
check(spinning > 4, `the wheel keeps rendering while spinning (software GL in CI is slow; idle is 0) (${spinning.toFixed(1)} frames/s)`);
await page.waitForFunction(() => /Winning number/.test((document.getElementById("side-msg") || {}).textContent || ""), null, { timeout: 20000 }).catch(() => {});
const msg = await page.evaluate(() => (document.getElementById("side-msg") || {}).textContent || "");
check(serverResult && msg.includes(`Winning number ${serverResult.number}`), `the result shown is the server's number (${serverResult && serverResult.number}): "${msg}"`);
const shown = await page.$eval('#game-stage [data-bind="coins"]', (e) => Number(e.textContent.replace(/[^0-9]/g, "")));
const after = await page.evaluate(async () => (await (await fetch("/api/balance")).json()).coins);
check(shown === Math.round(after), `balance shown ${shown} equals server ${after} (was ${before})`);
await page.waitForTimeout(4000);
const rest = await rate(3000);
check(rest < 2, `after the spin the wheel goes back to sleep (${rest.toFixed(1)} frames/s)`);
check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(" | ") || "none"})`);
await browser.close();
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("roulette 3d ok");
