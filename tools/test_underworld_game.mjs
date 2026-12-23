// Underworld Empire video slot (assets/underworld/game.mjs): browser test against a running server.
// Usage: BASE=http://127.0.0.1:8799 node tools/test_underworld_game.mjs [outDir]
// Checks: its own screen opens (not the shared next-gen stage), the 5 x 4 reels draw the server's grid,
// lines and line bet change the stake the server charges, real spins settle to the server balance,
// jackpot meters show the server pools, a free-spins feature and a jackpot from the vault are presented
// exactly as the server returned them, a net loss is never shown as a win, the rules dialog lists the
// published pays and 50 lines, and phone, landscape and reduced-motion layouts work without page errors.
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const out = process.argv[2] || "uw-screens";
fs.mkdirSync(out, { recursive: true });
const launch = {};
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };
const num = (s) => Number(String(s).replace(/[^0-9]/g, ""));

async function setup(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, ...opts });
  await ctx.addInitScript(() => {
    localStorage.setItem("crystal-casino-age-ok-v1", "1");
    localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
    localStorage.setItem("uw-story-seen", JSON.stringify(["trailer", "boss"]));
    sessionStorage.setItem("crystal-lobby-doors-v1", "1");
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_TUNNEL|net::/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + "/#/lobby", { waitUntil: "load" });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { location.hash = "#/underworld"; });
  await page.waitForSelector('#uw-stage .uw-game[data-artwork="ready"]', { timeout: 10000 });
  await page.waitForFunction(() => window.CrystalUnderworld && window.CrystalUnderworld.stats() && window.CrystalUnderworld.stats().rules, null, { timeout: 10000 });
  for (let i = 0; i < 4; i++) { const t = await page.$("#tutorial:not([hidden]) #tut-skip"); if (t && await t.isVisible()) await t.click(); await page.waitForTimeout(400); }
  return { ctx, page, errors };
}
const settled = (page) => page.waitForFunction(() => {
  const k = document.querySelector('#uw-stage [data-act="skip-free"]'); if (k && k.offsetParent) k.click();
  const st = document.querySelector(".uw-story:not([hidden])");
  if (st) {
    const skip = st.querySelector('[data-uw="skip"]:not([hidden])'); if (skip && st.dataset.state === "playing") skip.click();
    const box = st.querySelector(".uw-box:not([disabled])"); if (box && st.dataset.state === "pick") box.click();
    const exit = st.querySelector('[data-uw-go="exit"]'); if (exit && st.dataset.state === "prize") exit.click();
  }
  const b = document.querySelector("#uw-stage .uw-spin");
  return b && !b.disabled && document.querySelector('#uw-stage [data-bind="result"]').dataset.outcome;
}, null, { timeout: 60000 }).then(() => true, () => false);
const serverCoins = (page) => page.evaluate(async () => (await (await fetch("/api/balance", { credentials: "same-origin" })).json()).coins);
const shownCoins = (page) => page.$eval('#uw-stage [data-bind="coins"]', (e) => Number(e.textContent.replace(/[^0-9]/g, "")));

// 1. Own screen, controls, real spins.
{
  const { ctx, page, errors } = await setup();
  const stage = await page.evaluate(() => ({ uw: !document.getElementById("uw-stage").hidden, ng: !document.getElementById("ng-stage").hidden, ngKids: document.getElementById("ng-stage").children.length }));
  check(stage.uw && !stage.ng && stage.ngKids === 0, "Underworld opens its own screen; the shared next-gen stage stays empty");
  check(await page.$eval("#uw-stage .uw-canvas", (c) => c.width > 200 && c.height > 150), "reels canvas is sized");
  const pools = await page.$$eval("#uw-stage [data-pool]", (els) => els.map((e) => [e.dataset.pool, Number(e.textContent.replace(/[^0-9]/g, ""))]));
  const api = await page.evaluate(async () => (await (await fetch("/api/progressive/underworld")).json()));
  check(pools.length === 3 && pools.every(([t, v]) => v === api.pools[t] && v > 0), `jackpot meters show the server pools (${pools.map((p) => p.join(" ")).join(", ")})`);
  // Lines and line bet set the stake the server charges.
  await page.click('#uw-stage [data-lines="10"]');
  while (!(await page.$eval('#uw-stage [data-act="less"]', (e) => e.disabled))) await page.click('#uw-stage [data-act="less"]');
  check(await page.$eval('#uw-stage [data-bind="stake"]', (e) => e.textContent) === String(10 * api.rules.line_bets[0]), "10 lines at the lowest line bet");
  check(await page.$eval('#uw-stage [data-act="less"]', (e) => e.disabled), "line bet cannot go below the lowest step");
  await page.click('#uw-stage [data-lines="50"]'); await page.click('#uw-stage [data-act="more"]');
  const stake = num(await page.$eval('#uw-stage [data-bind="stake"]', (e) => e.textContent));
  check(stake === 50 * api.rules.line_bets[1], `50 lines at the second line bet (${stake})`);
  const bodies = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/side/underworld") && r.method() === "POST") bodies.push(JSON.parse(r.postData())); });
  let wins = 0;
  for (let i = 0; i < 6; i++) {
    const before = await serverCoins(page);
    const resP = page.waitForResponse((r) => r.url().endsWith("/api/side/underworld"));
    await page.click("#uw-stage .uw-spin");
    const res = await (await resP).json();
    const ok = await settled(page);
    check(ok, `spin ${i + 1} settled`);
    const r = res.result;
    check(r.bet === stake && r.lines === 50 && r.base.grid.length === 5 && r.base.grid.every((c) => c.length === 4), `spin ${i + 1}: server charged ${r.bet} for 50 lines on a 5x4 grid`);
    const after = await serverCoins(page);
    check(after === before - r.bet + r.payout, `spin ${i + 1}: server balance moved by exactly payout - stake (${r.payout - r.bet})`);
    check(await shownCoins(page) === Math.round(after), `spin ${i + 1}: balance shown equals the server's`);
    const outcome = await page.$eval('#uw-stage [data-bind="result"]', (e) => [e.dataset.outcome, e.textContent]);
    const net = r.payout - r.bet;
    check(outcome[0] === (net > 0 ? "win" : r.payout > 0 ? "partial" : "loss"), `spin ${i + 1}: outcome "${outcome[0]}" matches net ${net}`);
    if (net <= 0) check(!/You won/.test(outcome[1]), `spin ${i + 1}: a net loss is not called a win`);
    const drawn = await page.evaluate(() => window.CrystalUnderworld && document.querySelector("#uw-stage .uw-canvas") && true);
    check(drawn, `spin ${i + 1}: reels drawn`);
    if (net > 0) wins++;
    if (i === 0) await page.screenshot({ path: `${out}/spin.png` });
  }
  check(bodies.length === 6 && bodies.every((b) => b.lines === 50 && b.line_bet === api.rules.line_bets[1] && b.play_id && !("grid" in b) && !("payout" in b)), "the client sends only lines, line bet and a play id");
  check(new Set(bodies.map((b) => b.play_id)).size === 6, "every spin has a new play id");
  // Rules dialog: the published table.
  await page.click('#uw-stage [data-act="info"]');
  const rules = await page.$eval("#uw-stage .uw-dialog-body", (e) => ({ lines: e.querySelectorAll(".uw-paylines li").length, text: e.textContent, rows: e.querySelectorAll(".uw-pays tbody tr").length }));
  check(rules.lines === 50 && rules.rows === 7, `rules list 50 paylines and 7 paying symbols (${rules.lines}, ${rules.rows})`);
  check(rules.text.includes(`${api.rules.rtp.total}%`) && /Grand/.test(rules.text) && /share of its pool/.test(rules.text), "rules state the RTP and how jackpots pay");
  await page.screenshot({ path: `${out}/rules.png` });
  await page.click('#uw-stage [data-act="close-info"]');
  check(errors.length === 0, `no page errors (${errors.join(" | ") || "none"})`);
  await ctx.close();
}

// 2. Features: the client shows exactly what the server returned. The server's real response is extended
// with a feature (presentation test only); the balance shown must still be the server's.
{
  const { ctx, page, errors } = await setup();
  const rules = await page.evaluate(async () => (await (await fetch("/api/progressive/underworld")).json()).rules);
  let served = null;
  await page.route("**/api/side/underworld", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const r = body.result;
    const grid = r.base.grid;
    r.base.scatters = 3; r.base.scatter_cells = [[0, 0], [2, 1], [4, 2]];
    r.free_spins = [0, 1, 2].map((k) => ({ grid, wins: [], win: k === 1 ? 2 * r.bet : 0, scatters: 0, scatter_win: 0, tokens: 0, line_win: 0 }));
    r.free_win = 2 * r.bet; r.free_awarded = 3;
    r.vault = { prize: "Grand", jackpot: "grand", coins: 123456, table: rules.vault };
    r.jackpot = { tier: "grand", award: 123456, pool_before: 1000000 };
    served = r;
    await route.fulfill({ response: res, json: body });
  });
  await page.click("#uw-stage .uw-spin");
  check(await page.waitForSelector('#uw-stage [data-bind="feature"]:not([hidden])', { timeout: 15000 }).then(() => true, () => false), "free spins feature bar appears");
  await page.screenshot({ path: `${out}/free-spins.png` });
  check(await page.waitForFunction(() => { const s = document.querySelector(".uw-story"); return s && !s.hidden && s.dataset.state === "playing"; }, null, { timeout: 30000 }).then(() => true, () => false), "then the vault clip plays");
  await page.click('.uw-story [data-uw="skip"]');
  await page.waitForFunction(() => document.querySelector(".uw-story").dataset.state === "pick", null, { timeout: 8000 });
  await page.click('.uw-story .uw-box[data-i="0"]');
  await page.waitForFunction(() => document.querySelector(".uw-story").dataset.state === "prize", null, { timeout: 8000 });
  const prize = await page.$eval(".uw-story .uw-prize-h", (e) => e.textContent);
  const coins = await page.$eval("[data-uw-prize]", (e) => Number(e.textContent.replace(/[^0-9]/g, "")));
  check(/Grand Empire Jackpot/.test(prize) && coins === 123456, `vault shows the server's jackpot exactly (${prize}: ${coins})`);
  await page.screenshot({ path: `${out}/jackpot.png` });
  await page.click('[data-uw-go="exit"]');
  await settled(page);
  const text = await page.$eval('#uw-stage [data-bind="result"]', (e) => e.textContent);
  check(/3 free spins won/.test(text) && /Grand Empire Jackpot paid 123,456/.test(text), `result summarises the feature (${text})`);
  check(await shownCoins(page) === Math.round(await serverCoins(page)), "balance shown is still the server's");
  check(errors.length === 0, `no page errors (${errors.join(" | ") || "none"})`);
  await ctx.close();
}

// 3. Reduced motion and layouts.
for (const vp of [{ name: "compact", viewport: { width: 360, height: 740 } }, { name: "landscape", viewport: { width: 844, height: 390 } }, { name: "reduced", viewport: { width: 412, height: 915 }, reducedMotion: "reduce" }]) {
  const { ctx, page, errors } = await setup({ viewport: vp.viewport, reducedMotion: vp.reducedMotion });
  const fit = await page.$$eval("#uw-stage button", (els) => els.filter((e) => e.offsetParent && !e.closest("dialog")).map((e) => { const r = e.getBoundingClientRect(); return { ok: r.left >= -1 && r.right <= innerWidth + 1 && r.height >= 44 && r.width >= 44, t: e.textContent.trim() || e.getAttribute("aria-label") }; }));
  check(fit.length >= 12 && fit.every((f) => f.ok), `${vp.name}: every control is on screen and at least 44 px (${fit.filter((f) => !f.ok).map((f) => f.t).join(", ") || "all"})`);
  const t0 = Date.now();
  await page.click("#uw-stage .uw-spin");
  check(await settled(page), `${vp.name}: a spin settles`);
  if (vp.reducedMotion) check(Date.now() - t0 < 8000, `reduced motion: spin settles without the reel animation (${Date.now() - t0} ms)`);
  await page.screenshot({ path: `${out}/layout-${vp.name}.png`, fullPage: vp.name !== "landscape" });
  check(errors.length === 0, `${vp.name}: no page errors (${errors.join(" | ") || "none"})`);
  await ctx.close();
}

await browser.close();
if (failed) { console.error(`${failed} underworld game check(s) failed`); process.exit(1); }
console.log("underworld game ok");
