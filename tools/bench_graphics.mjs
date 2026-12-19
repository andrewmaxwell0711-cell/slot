// V70 graphics benchmark: measures what the rebuilt scenes cost, rather than claiming it.
//   Slots: main-thread script time per animation frame while reels spin, and frames requested per second at
//          rest, for each next-gen slot at the Low and High presets.
//   Tables: time to paint each table's room and felt bitmaps (done once per table and size), and frames per
//          second an idle table requests.
// Usage: BASE=http://127.0.0.1:8799 node tools/bench_graphics.mjs [out.json]   (CPU_THROTTLE=4 for a slow phone)
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const SLOTS = ["lucky777", "pharaohfortune", "crystalcrown", "underworld", "reactorx"];
const TABLES = ["blackjack", "baccarat", "war", "highcard", "threecard", "videopoker", "dice", "mines", "scratch", "keno", "roulette"];
const launch = {};
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
const results = { cpuThrottle: Number(process.env.CPU_THROTTLE || 1), viewport: "412x915 @2x", slots: {}, tables: {} };

async function page(preset) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript((preset) => {
    localStorage.setItem("crystal-casino-age-ok-v1", "1");
    localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
    const s = JSON.parse(localStorage.getItem("crystal-casino-settings-v12") || "{}"); s.graphics = preset;
    localStorage.setItem("crystal-casino-settings-v12", JSON.stringify(s));
    // Time every animation-frame callback.
    const raf = window.requestAnimationFrame.bind(window);
    window.__bench = { frames: 0, ms: 0, worst: 0 };
    window.requestAnimationFrame = (cb) => raf((t) => { const a = performance.now(); try { cb(t); } finally { const d = performance.now() - a; const b = window.__bench; b.frames++; b.ms += d; if (d > b.worst) b.worst = d; } });
  }, preset);
  const p = await ctx.newPage();
  if (process.env.CPU_THROTTLE) { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.CPU_THROTTLE) }); }
  await p.goto(BASE + "/#/home", { waitUntil: "load" }); await p.waitForTimeout(2500);
  return { ctx, p };
}
const reset = (p) => p.evaluate(() => { window.__bench.frames = 0; window.__bench.ms = 0; window.__bench.worst = 0; });
const read = (p) => p.evaluate(() => ({ ...window.__bench }));
const r1 = (n) => Math.round(n * 10) / 10;

for (const preset of ["low", "high"]) {
  const { ctx, p } = await page(preset);
  for (const g of SLOTS) {
    await p.evaluate((g) => { location.hash = "#/" + g; }, g);
    await p.waitForSelector(`#ng-stage[data-game="${g}"] .ng-canvas`); await p.waitForTimeout(2500);
    await reset(p); await p.waitForTimeout(3000);
    const idle = await read(p);
    await reset(p);
    await p.evaluate(() => document.querySelector("#ng-stage .ng-spin").click());
    await p.waitForTimeout(2500);
    const spin = await read(p);
    await p.waitForTimeout(2500);
    (results.slots[g] ||= {})[preset] = {
      idleFps: r1(idle.frames / 3), spinFps: r1(spin.frames / 2.5),
      spinMsPerFrame: r1(spin.ms / Math.max(1, spin.frames)), spinWorstMs: r1(spin.worst),
    };
  }
  if (preset === "high") {
    for (const id of TABLES) {
      const t = await p.evaluate(async (id) => {
        const m = await import("/assets/nextgen/tables/tables.mjs");
        const w = Math.ceil(innerWidth / 64) * 64, h = Math.ceil(innerHeight / 64) * 64, fw = 832, fh = 1024;
        const a = performance.now(); m.paintRoom(document.createElement("canvas"), id, w, h);
        const b = performance.now(); if (m.TABLES[id].felt) m.paintFelt(document.createElement("canvas"), id, fw, fh, 20);
        const c = performance.now();
        return { roomMs: b - a, feltMs: c - b };
      }, id);
      await p.evaluate((id) => { location.hash = "#/" + id; }, id);
      await p.waitForTimeout(2500); await reset(p); await p.waitForTimeout(3000);
      const idle = await read(p);
      results.tables[id] = { roomPaintMs: r1(t.roomMs), feltPaintMs: r1(t.feltMs), idleFps: r1(idle.frames / 3) };
    }
  }
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(results, null, 2));
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(results, null, 2) + "\n");
