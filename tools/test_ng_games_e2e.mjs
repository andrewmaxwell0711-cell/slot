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
  { name: "compact", viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: "desktop", viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 },
];
const launch = { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };
const fingerprints = {};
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
  // V61: filter real lobby links without changing their navigation, stake, or server state.
  {
    check(!!(await page.$("#v61-catalogue")), `${vp.name}: catalogue exists`);
    const select = "#v61-category", search = "#v61-search";
    const shown = () => page.$$eval("#lobby-grid .lobby-cat .lobby-tile[data-game]:not([hidden])", els => els.map(e=>e.dataset.game));
    await page.fill(search,"pharaoh");
    await page.selectOption(select,"Next-Gen Slots");
    await page.waitForFunction(() => document.querySelector("#v61-count").textContent.startsWith("1 of "));
    check((await shown()).join(",") === "pharaohfortune", `${vp.name}: combined lobby filters select the right original route`);
    await page.fill(search,"not-a-game-xyz");
    check(await page.locator("#v61-empty").isVisible(), `${vp.name}: catalogue empty state`);
    await page.click("#v61-clear");
    check((await shown()).length === new Set(tiles).size, `${vp.name}: clear restores full catalogue`);
    check(await page.$eval(search, e => e === document.activeElement), `${vp.name}: clear returns keyboard focus`);
    const toolbar = await page.$eval("#v61-catalogue", e => ({ width:e.clientWidth, scroll:e.scrollWidth }));
    check(toolbar.scroll <= toolbar.width + 2, `${vp.name}: catalogue controls fit viewport`);
  }
  for (const gid of GAMES) {
    await page.evaluate((g) => { location.hash = "#/" + g; }, gid);
    await page.waitForSelector(`#ng-stage[data-game="${gid}"] .ng-canvas`, { timeout: 8000 });
    const artReady = await page.waitForSelector(`#ng-stage[data-game="${gid}"][data-artwork="premium"]`, { timeout: 8000 }).then(() => true, () => false);
    check(artReady, `${vp.name} ${gid}: rendered artwork atlas loaded`);
    await page.waitForTimeout(1900); // intro
    await skipTutorial();
    // V71: Underworld opens its story on the first visit; close it the way a player would.
    if (gid === "underworld") {
      const opened = await page.waitForSelector(".uw-story:not([hidden])", { timeout: 4000 }).then(() => true, () => false);
      check(opened, `${vp.name}/underworld: story introduction opens on first visit`);
      if (opened) { await page.click('.uw-story [data-uw="close"]'); check(await page.$eval(".uw-story", (e) => e.hidden), `${vp.name}/underworld: story closes back to the reels`); }
    }
    // V63: verify compact HUD geometry and distinct cabinet trim before playing.
    const layout = await page.$eval("#ng-stage", stage => {
      const controls = stage.querySelector(".ng-controls");
      const cabinet = stage.querySelector(".ng-cabinet");
      const rect = e => { const r = e.getBoundingClientRect(); return { left:r.left, right:r.right, top:r.top, bottom:r.bottom }; };
      return { controls:rect(controls), children:Array.from(controls.children).filter(e=>e.getClientRects().length).map(rect), border:getComputedStyle(cabinet).borderTopStyle, radius:getComputedStyle(cabinet).borderTopLeftRadius };
    });
    // V71: each cabinet is its own layered design artwork (environment, cabinet, symbol tiles), not CSS trim.
    const design = await page.waitForSelector(`#ng-stage[data-game="${gid}"][data-design="ready"]`, { timeout: 8000 }).then(() => true, () => false);
    check(design, `${vp.name}/${gid}: game's own cabinet artwork loaded`);
    const shot = await page.evaluate(() => { const c = document.querySelector("#ng-stage .ng-canvas"); const t = document.createElement("canvas"); t.width = 8; t.height = 8; t.getContext("2d").drawImage(c, 0, 0, 8, 8); return Array.from(t.getContext("2d").getImageData(0, 0, 8, 8).data); });
    fingerprints[vp.name] = fingerprints[vp.name] || {};
    for (const [other, fp] of Object.entries(fingerprints[vp.name])) {
      const diff = fp.reduce((s, v, k) => s + Math.abs(v - shot[k]), 0) / fp.length;
      check(diff > 12, `${vp.name}/${gid}: cabinet differs from ${other} (mean pixel difference ${diff.toFixed(1)})`);
    }
    fingerprints[vp.name][gid] = shot;
    check(layout.children.every(r=>r.left >= layout.controls.left-2 && r.right <= layout.controls.right+2), `${vp.name}/${gid}: HUD children fit controls`);
    // V71: the design consoles place meters side by side, so check that no two controls' boxes intersect.
    if (vp.name === "compact") check(layout.children.every((a,i,all)=>all.every((b,j)=>i===j || a.bottom<=b.top+1 || b.bottom<=a.top+1 || a.right<=b.left+1 || b.right<=a.left+1)), `${vp.name}/${gid}: compact HUD controls do not overlap`);
    const outcomes = [];
    for (let i = 0; i < 4; i++) {
      await page.click(`#ng-stage .ng-spin`);
      // vault bonus needs a pick
      const done = await page.waitForFunction(() => {
        const safe = document.querySelector(".ng-overlay:not([hidden]) .ng-safe, .uw-story:not([hidden]) .uw-box:not([disabled])");
        if (safe) safe.click();
        // V71 Underworld vault: skip the clip, pick a box (above), then return to the slots.
        const skip = document.querySelector('.uw-story:not([hidden])[data-state="playing"] [data-uw="skip"]');
        if (skip) skip.click();
        const back = document.querySelector('.uw-story:not([hidden])[data-state="prize"] [data-uw-go="exit"]');
        if (back) back.click();
        const b = document.querySelector("#ng-stage .ng-spin");
        return b && !b.disabled && document.querySelector('[data-bind="result"]').dataset.outcome;
      }, null, { timeout: 60000 }).then(() => true).catch(() => false);
      check(done, `${vp.name}/${gid}: spin ${i + 1} settled`);
      // V62: inspect the accessible settled result, including the signed net.
      const detail = page.locator(".ng-result-details");
      if (!(await detail.evaluate(e => e.open))) await detail.locator("summary").click();
      const detailText = await detail.locator('[data-bind="details"]').innerText();
      const amounts = detailText.match(/Stake: ([0-9,]+) coins · Returned: ([0-9,]+) coins · Net: ([-+−]?[0-9,]+) coins/);
      const nums = amounts ? amounts.slice(1).map(s => Number(s.replace(/,/g, "").replace("−", "-"))) : [];
      check(nums.length === 3 && nums[0] > 0 && nums[1] - nums[0] === nums[2], `${vp.name}/${gid}: settled detail net reconciles (${detailText.split("\n")[0]})`);
      check(await detail.locator('[data-bind="details"] p').count() >= (gid === "lucky777" ? 4 : gid === "reactorx" ? 7 : 6), `${vp.name}/${gid}: reel text available`);
      await detail.locator("summary").click();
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
  const coinsNow = async () => (await page.evaluate(async () => (await (await fetch("/api/balance", { credentials: "same-origin" })).json()).coins));
  const settled = () => page.waitForFunction(() => { const b = document.querySelector("#ng-stage .ng-spin"); return b && !b.disabled; }, null, { timeout: 60000 });
  // Offline: no spin is played, the player is told so, and the button comes back.
  const before = await coinsNow();
  await ctx.setOffline(true);
  await page.click("#ng-stage .ng-spin");
  await settled();
  const offText = await page.$eval('[data-bind="result"]', (e) => `${e.dataset.outcome}|${e.textContent}`);
  await ctx.setOffline(false);
  check(offText.startsWith("error|") && /offline|Connection/.test(offText), `${vp.name}: offline spin reports the connection problem (${offText})`);
  check((await coinsNow()) === before, `${vp.name}: offline spin charged nothing`);
  // Lost reply: the first request reaches the server and settles, but its response is dropped.
  // The client retries with the same play_id and the server must replay, not charge twice.
  let seen = 0, ids = [];
  await page.route("**/api/side/*", async (route) => {
    seen += 1; ids.push(JSON.parse(route.request().postData() || "{}").play_id);
    if (seen === 1) { await route.fetch(); return route.abort("connectionreset"); }
    return route.continue();
  });
  const b2 = await coinsNow();
  await page.click("#ng-stage .ng-spin");
  await settled();
  await page.unroute("**/api/side/*");
  const lost = await page.$eval('[data-bind="result"]', (e) => e.textContent);
  const after = await coinsNow();
  const shownAfter = await page.$eval('[data-bind="coins"]', (e) => Number(e.textContent.replace(/[^0-9]/g, "")));
  check(seen === 2 && ids[0] && ids[0] === ids[1], `${vp.name}: lost reply retried once with the same play_id`);
  check(/recovered after a connection drop/.test(lost), `${vp.name}: retry received the server's replayed result`);
  check(shownAfter === Math.round(after), `${vp.name}: balance after recovery matches server (${shownAfter} vs ${after}, was ${b2})`);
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
