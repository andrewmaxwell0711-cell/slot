// V66 browser test: a paid play whose reply is lost is retried once with the same play_id, and the server
// settles it exactly once. The route lets the first request reach the server (so it settles) and then drops
// the reply, which is what a phone losing signal mid-request looks like.
// Usage: BASE=http://127.0.0.1:8799 node tools/test_network_recovery.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const launch = {};
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => {
  localStorage.setItem("crystal-casino-age-ok-v1", "1");
  localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(BASE + "/#/home", { waitUntil: "load" });
await page.waitForTimeout(2500);
const server = () => page.evaluate(async () => (await (await fetch("/api/balance", { credentials: "same-origin" })).json()));
const shownCoins = (sel) => page.$eval(sel, (e) => Number(e.textContent.replace(/[^0-9]/g, "")));

// Drop the reply of the first matching request after the server has handled it; record every play_id sent.
async function dropFirstReply(pattern) {
  const seen = [];
  let dropped = false;
  await page.route(pattern, async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.continue();
    try { seen.push(JSON.parse(req.postData() || "{}").play_id); } catch { seen.push(null); }
    const res = await route.fetch(); // reaches the server: the play settles
    if (!dropped) { dropped = true; return route.abort("connectionreset"); }
    return route.fulfill({ response: res });
  });
  return seen;
}

// 1. Classic slot spin (/api/spin)
{
  await page.evaluate(() => { location.hash = "#/slots"; });
  await page.waitForTimeout(2500);
  const before = await server();
  const ids = await dropFirstReply("**/api/spin");
  await page.evaluate(() => { document.getElementById("btn-spin").click(); });
  await page.waitForTimeout(9000);
  await page.unroute("**/api/spin");
  const after = await server();
  check(ids.length === 2 && ids[0] && ids[0] === ids[1], `slots: the lost spin was retried once with the same play_id (${ids.length} requests)`);
  check(after.stats.spins === before.stats.spins + 1, `slots: the server settled exactly one spin (${before.stats.spins} -> ${after.stats.spins})`);
}

// 2. Table game (/api/side/dice)
{
  await page.evaluate(() => { location.hash = "#/dice"; });
  await page.waitForTimeout(2500);
  const before = await server();
  const ids = await dropFirstReply("**/api/side/dice");
  await page.evaluate(() => document.getElementById("dc-play").click());
  await page.waitForTimeout(5000);
  await page.unroute("**/api/side/dice");
  const after = await server();
  check(ids.length === 2 && ids[0] && ids[0] === ids[1], `dice: the lost roll was retried once with the same play_id (${ids.length} requests)`);
  const moved = Math.abs(after.coins - before.coins);
  check(moved === 0 || moved === 1000, `dice: one roll settled (balance moved by ${after.coins - before.coins}, stake 1000)`);
  const shown = await shownCoins('#game-stage [data-bind="coins"]');
  check(shown === Math.round(after.coins), `dice: the table shows the server balance (${shown} vs ${after.coins})`);
}

// 3. Fully offline: nothing is charged and the player is told so.
{
  const before = await server();
  await ctx.setOffline(true);
  await page.evaluate(() => {
    window.__toasts = [];
    const t = document.getElementById("toast");
    new MutationObserver(() => { if (!t.hidden) window.__toasts.push(t.textContent); }).observe(t, { childList: true, characterData: true, subtree: true, attributes: true });
    document.getElementById("dc-play").click();
  });
  await page.waitForTimeout(3500);
  const toast = await page.evaluate(() => window.__toasts.join(" | "));
  await ctx.setOffline(false);
  await page.waitForTimeout(500);
  const after = await server();
  check(after.coins === before.coins, `offline: no coins moved (${before.coins} -> ${after.coins})`);
  check(/offline|connection problem/i.test(toast), `offline: the player is told the roll did not happen ("${toast.slice(0, 90)}")`);
}
check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(" | ") || "none"})`);
await browser.close();
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("network recovery ok");
