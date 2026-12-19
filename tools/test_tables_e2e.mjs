// V60 Phase 3 browser test: every table/instant game gets its own environment, still plays, and the
// environment adds no idle animation work. Usage: BASE=http://127.0.0.1:8799 node tools/test_tables_e2e.mjs [outDir]
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const out = process.argv[2] || "table-screens";
fs.mkdirSync(out, { recursive: true });
const TABLES = ["blackjack", "baccarat", "roulette", "war", "highcard", "threecard", "videopoker", "dice", "mines", "scratch", "keno"];
const PLAY = { dice: "Roll", highcard: "Play", war: "Deal" }; // one-button rounds played end to end
const VIEWPORTS = [
  { name: "phone", viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: "desktop", viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 },
];
const launch = { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ ...vp, viewport: vp.viewport });
  await ctx.addInitScript(() => {
    localStorage.setItem("crystal-casino-age-ok-v1", "1");
    localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
  });
  // THREE_DIR=<node_modules/three> serves three@0.170.0 from disk where the CDN is unreachable, so the real
  // 3D roulette wheel loads (and compiles its shaders) as it does in CI and on devices.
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
  // CPU_THROTTLE=6 reproduces a slow CI runner or phone (Chromium DevTools CPU throttling).
  if (process.env.CPU_THROTTLE) { const cdp = await ctx.newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.CPU_THROTTLE) }); }
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_TUNNEL|net::/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + "/#/home", { waitUntil: "load" });
  await page.waitForTimeout(2500);
  const skip = async () => { for (const s of ["#tutorial:not([hidden]) #tut-skip"]) { const b = await page.$(s); if (b && await b.isVisible()) await b.click(); } };
  await skip();
  const serverCoins = () => page.evaluate(async () => (await (await fetch("/api/balance", { credentials: "same-origin" })).json()).coins);
  const looks = new Set(), rooms = new Set();
  for (const id of TABLES) {
    await page.evaluate((g) => { location.hash = "#/" + g; }, id);
    const ready = await page.waitForFunction((g) => document.getElementById("game-stage").dataset.tableReady === g, id, { timeout: 8000 }).then(() => true).catch(() => false);
    check(ready, `${vp.name}/${id}: table environment applied`);
    const look = await page.evaluate(() => {
      const s = document.getElementById("game-stage"), cs = getComputedStyle(s);
      const f = s.querySelector(".felt-table:not(.rl-table)");
      return { room: cs.getPropertyValue("--tbl-room").trim(), felt: f ? getComputedStyle(f).backgroundImage : "", rail: cs.getPropertyValue("--tbl-rail-a").trim() };
    });
    check(/^url\(/.test(look.room), `${vp.name}/${id}: painted room backdrop`); rooms.add(look.room);
    if (id !== "roulette") { check(/^url\(/.test(look.felt), `${vp.name}/${id}: painted felt`); looks.add(look.felt); }
    if (PLAY[id]) {
      await skip();
      const btn = page.locator("#stage-body button", { hasText: new RegExp(`^${PLAY[id]}$`) }).first();
      await btn.click();
      await page.waitForTimeout(2500);
      // War can stop on a tie; surrender settles it.
      const sur = page.locator("#stage-body button", { hasText: /Surrender/ }).first();
      if (await sur.count() && await sur.isVisible()) { await sur.click(); await page.waitForTimeout(2000); }
      const shown = await page.$eval('#game-stage [data-bind="coins"]', (e) => Number(e.textContent.replace(/[^0-9]/g, "")));
      const srv = await serverCoins();
      check(shown === Math.round(srv), `${vp.name}/${id}: round settled, balance ${shown} equals server ${srv}`);
    }
    if (id === "dice") {
      const d = await page.$$eval("#game-stage .die", (els) => els.map((e) => ({ pips: e.dataset.pips, text: e.textContent.trim(), label: e.getAttribute("aria-label") })));
      check(d.length === 4 && d.every((x) => x.pips === x.text && x.label === `Die showing ${x.text}`), `${vp.name}/dice: every die shows the server's value as pips and keeps it for screen readers`);
    }
    if (id === "mines") {
      // V70: tiles are painted slabs; a mine hit shows the drawn mine, not an emoji
      await page.evaluate(() => document.getElementById("mn-start").click());
      await page.waitForFunction(() => document.querySelector("#game-stage [data-tile]:not(:disabled)"), null, { timeout: 5000 });
      for (let i = 0; i < 25; i++) {
        const t = page.locator(`#game-stage [data-tile="${i}"]:not(:disabled)`);
        if (!(await t.count())) break;
        await t.evaluate((e) => e.click()); await page.waitForTimeout(400);
        if (await page.locator("#game-stage .mines-grid button.bomb").count()) break;
      }
      const m = await page.evaluate(() => {
        const st = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e) : null; };
        const tile = st("#game-stage .mines-grid button:not(.safe):not(.bomb)"), bomb = st("#game-stage .mines-grid button.bomb");
        return { tile: tile && tile.backgroundImage, bomb: bomb && bomb.backgroundImage, bombFont: bomb && bomb.fontSize };
      });
      check(/url\(/.test(m.tile || ""), `${vp.name}/mines: covered tiles are painted slabs`);
      if (m.bomb) check(/url\(/.test(m.bomb) && m.bombFont === "0px", `${vp.name}/mines: a mine is the drawn mine, the emoji is hidden`);
      const cash = await page.$("#mn-cash"); if (cash) { await cash.evaluate((e) => e.click()); await page.waitForTimeout(800); }
      const shown = await page.$eval('#game-stage [data-bind="coins"]', (e) => Number(e.textContent.replace(/[^0-9]/g, "")));
      check(shown === Math.round(await serverCoins()), `${vp.name}/mines: round settled to the server balance`);
    }
    if (id === "scratch") {
      await page.evaluate(() => document.getElementById("sc-play").click());
      await page.waitForFunction(() => document.querySelectorAll("#game-stage .scratch-grid button.revealed[data-sym]").length === 9, null, { timeout: 6000 }).catch(() => {});
      const sc = await page.$$eval("#game-stage .scratch-grid button.revealed", (els) => els.map((e) => ({ sym: e.dataset.sym, text: e.textContent.trim().toLowerCase(), img: getComputedStyle(e).backgroundImage })));
      check(sc.length === 9 && sc.every((x) => x.sym === x.text && /url\(/.test(x.img)), `${vp.name}/scratch: every scratched panel prints the server's symbol (${sc.map((x) => x.sym).join(",")})`);
      const shown = await page.$eval('#game-stage [data-bind="coins"]', (e) => Number(e.textContent.replace(/[^0-9]/g, "")));
      check(shown === Math.round(await serverCoins()), `${vp.name}/scratch: card settled to the server balance`);
    }
    await page.screenshot({ path: `${out}/${id}-${vp.name}.png` });
  }
  check(rooms.size === TABLES.length, `${vp.name}: every room is its own (${rooms.size}), none left over from the previous table`);
  check(looks.size === TABLES.length - 1, `${vp.name}: every felt is distinct (${looks.size})`);
  // Idle cost: at Low the table environment must not start any frame loop or infinite animation of its own.
  await page.evaluate(() => { document.documentElement.dataset.crystalQuality = "low"; location.hash = "#/war"; });
  await page.waitForTimeout(1500);
  const idle = await page.evaluate(() => new Promise((res) => {
    let n = 0; const orig = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) => { n++; return orig.call(window, cb); };
    setTimeout(() => { window.requestAnimationFrame = orig; res({ raf: n / 3,
      loops: document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations === Infinity && a.effect.target && a.effect.target.closest && a.effect.target.closest("#game-stage")).length }); }, 3000);
  }));
  check(idle.raf < 2, `${vp.name}: idle table requests ${idle.raf.toFixed(1)} frames/s`);
  check(idle.loops === 0, `${vp.name}: no infinite animations on an idle Low table (${idle.loops})`);
  await page.evaluate(() => { location.hash = "#/home"; });
  await page.waitForTimeout(500);
  check(await page.evaluate(() => !document.getElementById("game-stage").dataset.table), `${vp.name}: leaving a table clears its environment`);
  check(errors.length === 0, `${vp.name}: no page errors (${errors.slice(0, 3).join(" | ") || "none"})`);
  await ctx.close();
}
await browser.close();
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("table e2e ok");
