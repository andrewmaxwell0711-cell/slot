// V53-V57 end-to-end browser test against a running Crystal Casino server.
// Usage: BASE=http://127.0.0.1:8799 node tools/test_ng_games_e2e.mjs [outDir]
// For each game and viewport: open the route, spin several times, check the server result is shown,
// the balance shown equals the server balance, no page errors, and save a screenshot.
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const out = process.argv[2] || "ng-screens";
fs.mkdirSync(out, { recursive: true });
const GAMES = ["lucky777", "pharaohfortune", "crystalcrown", "underworld", "reactorx"];
const VIEWPORTS = [
  { name: "phone", viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: "desktop", viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 },
];
const launch = { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ ...vp, viewport: vp.viewport });
  await ctx.addInitScript(() => { localStorage.setItem("crystal-casino-age-ok-v1", "1"); localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" })); });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_TUNNEL|net::/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + "/#/lobby", { waitUntil: "load" });
  await page.waitForTimeout(2500);
  // First-run tutorial: dismiss it the way a player would.
  const skipTutorial = async () => { const b = await page.$("#tutorial:not([hidden]) #tut-skip"); if (b && await b.isVisible()) await b.click(); };
  await skipTutorial();
  await page.evaluate(() => { location.hash = "#/lobby"; });
  await page.waitForSelector("#lobby:not([hidden]) .lobby-tile[data-game]", { timeout: 8000 }).catch(() => {});
  const tiles = await page.$$eval(".lobby-tile[data-game]", (els) => els.map((e) => e.dataset.game));
  check(GAMES.every((g) => tiles.includes(g)), `${vp.name}: lobby lists all five next-gen games`);
  if (vp.name === "phone") await page.screenshot({ path: `${out}/lobby-${vp.name}.png` });
  for (const gid of GAMES) {
    await page.evaluate((g) => { location.hash = "#/" + g; }, gid);
    await page.waitForSelector(`#ng-stage[data-game="${gid}"] .ng-canvas`, { timeout: 8000 });
    await page.waitForTimeout(1900); // intro
    await skipTutorial();
    const outcomes = [];
    for (let i = 0; i < 4; i++) {
      await page.click(`#ng-stage .ng-spin`);
      // vault bonus needs a pick
      const done = await page.waitForFunction(() => {
        const safe = document.querySelector(".ng-overlay:not([hidden]) .ng-safe");
        if (safe) safe.click();
        const b = document.querySelector("#ng-stage .ng-spin");
        return b && !b.disabled && document.querySelector('[data-bind="result"]').dataset.outcome;
      }, null, { timeout: 60000 }).then(() => true).catch(() => false);
      check(done, `${vp.name}/${gid}: spin ${i + 1} settled`);
      outcomes.push(await page.$eval('[data-bind="result"]', (e) => `${e.dataset.outcome}: ${e.textContent}`));
    }
    const shown = await page.$eval('[data-bind="coins"]', (e) => Number(e.textContent.replace(/[^0-9]/g, "")));
    const server = await page.evaluate(async () => (await (await fetch("/api/balance", { credentials: "same-origin" })).json()).coins);
    check(shown === Math.round(server), `${vp.name}/${gid}: balance shown ${shown} equals server ${server}`);
    console.log(`   ${gid}: ${outcomes.join(" | ")}`);
    await page.screenshot({ path: `${out}/${gid}-${vp.name}.png` });
    const box = await page.$eval(".ng-cabinet", (e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, right: r.right }; });
    check(box.w > 200 && box.h > 150 && box.right <= vp.viewport.width + 1, `${vp.name}/${gid}: cabinet fits viewport (${Math.round(box.w)}x${Math.round(box.h)})`);
  }
  // paytable dialog opens and shows the exact RTP
  await page.click('#ng-stage [data-act="info"]');
  const rtp = await page.$eval(".ng-dialog[open]", (d) => d.textContent.includes("Long-run return to player"));
  check(rtp, `${vp.name}: paytable shows return-to-player`);
  await page.keyboard.press("Escape");
  // leaving disposes the engine (no frames afterwards)
  await page.evaluate(() => { location.hash = "#/home"; });
  await page.waitForTimeout(800);
  check(await page.evaluate(() => window.CrystalNextGen.stats() === null && document.getElementById("ng-stage").hidden), `${vp.name}: leaving a game disposes it`);
  check(errors.length === 0, `${vp.name}: no page errors (${errors.slice(0, 3).join(" | ") || "none"})`);
  await ctx.close();
}
await browser.close();
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("next-gen e2e ok");
