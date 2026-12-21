// V52 lobby entrance browser test. Usage: BASE=http://127.0.0.1:8799 node tools/test_lobby_entrance.mjs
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

async function session(name, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, reducedMotion: opts.reducedMotion || "no-preference" });
  await ctx.addInitScript((g) => {
    localStorage.setItem("crystal-casino-age-ok-v1", "1");
    localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
    const o = window.requestAnimationFrame; window.__entranceRaf = 0;
    window.__sceneRaf = 0;
    window.requestAnimationFrame = function (cb) { const st = new Error().stack || "";
      if (/lobby\/entrance/.test(st)) window.__entranceRaf++; if (/nextgen\/scene\.mjs/.test(st)) window.__sceneRaf++; return o.call(window, cb); };
    const k = "crystal-casino-settings-v12"; const s = JSON.parse(localStorage.getItem(k) || "{}"); s.graphics = g; localStorage.setItem(k, JSON.stringify(s));
  }, opts.graphics || "high");
  if (process.env.THREE_DIR) { // serve three@0.170.0 from disk so the 3D lobby hall loads as it does in CI
    const CDN = "https://cdn.jsdelivr.net/npm/three@0.170.0/";
    await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\//, (route) => {
      let rel = route.request().url().slice(CDN.length).replace(/\/\+esm$/, "");
      if (rel === "+esm" || rel === "") rel = "build/three.module.js";
      const file = process.env.THREE_DIR.replace(/\/?$/, "/") + rel;
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ status: 200, contentType: "application/javascript", headers: { "access-control-allow-origin": "*" },
        body: fs.readFileSync(file, "utf8").replace(/from\s*['"]three['"]/g, `from '${CDN}+esm'`) });
    });
  }
  const page = await ctx.newPage();
  if (process.env.CPU_THROTTLE) { const cdp = await ctx.newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.CPU_THROTTLE) }); }
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/#/home", { waitUntil: "load" });
  await page.waitForTimeout(2500);
  const sk = await page.$("#tut-skip"); if (sk && await sk.isVisible()) { await sk.click(); await page.waitForTimeout(400); }
  const enter = () => page.evaluate(() => new Promise((res) => {
    location.hash = "#/lobby";
    setTimeout(() => res({
      running: window.CrystalLobbyEntrance.state().running,
      doors: document.querySelectorAll("body > .ng-doors").length,
      indexed: document.querySelectorAll("#lobby [data-ng-i]").length,
    }), 60);
  }));
  const settled = () => page.evaluate(() => ({
    running: window.CrystalLobbyEntrance.state().running,
    doors: document.querySelectorAll(".ng-doors").length,
    indexed: document.querySelectorAll("#lobby [data-ng-i]").length,
    hidden: [...document.querySelectorAll("#lobby .lobby-tile")].filter((t) => Number(getComputedStyle(t).opacity) < 0.99).length,
    loops: document.getAnimations().filter((a) => a.animationName && a.animationName.startsWith("ng-")).length,
  }));
  return { ctx, page, errors, enter, settled };
}

// 1. First visit: doors + cascade, then nothing left behind.
{
  const s = await session("first");
  const a = await s.enter();
  check(a.running && a.doors === 1 && a.indexed > 4, `first visit plays doors and cascade (${JSON.stringify(a)})`);
  // Wait for the entrance to say it has finished (its own timer, ~2.6 s), not a fixed sleep: a starved CI runner
  // once fired that timer more than 5 s late. The cleanup checks below are unchanged. Long main-thread tasks are
  // logged so a slow run shows whether the page or the machine was busy.
  const t0 = Date.now();
  await s.page.evaluate(() => { window.__lt = []; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({ type: "longtask", buffered: true }); } catch (e) { /* unsupported */ } });
  const done = await s.page.waitForFunction(() => !window.CrystalLobbyEntrance.state().running, null, { timeout: 10000 }).then(() => true, () => false);
  const lt = await s.page.evaluate(() => window.__lt || []);
  console.log(`   entrance finished after ${Date.now() - t0} ms of waiting; long tasks: ${lt.length ? lt.join(", ") + " ms" : "none"}`);
  check(done, "entrance finishes on its own");
  await s.page.waitForTimeout(200);
  const b = await s.settled();
  check(!b.running && b.doors === 0 && b.indexed === 0, `entrance cleans up (${JSON.stringify(b)})`);
  check(b.hidden === 0, "every card fully visible afterwards");
  check(b.loops === 0, "no entrance animation left running");
  // The entrance itself never requests frames (CSS only). Other lobby layers are measured elsewhere.
  check(await s.page.evaluate(() => window.__entranceRaf === 0), "entrance requested no animation frames");
  // V51 lobby scene battery cap (V60.1): at most ~12 paints a second on High while the lobby sits idle.
  const sceneRate = await s.page.evaluate(() => new Promise((res) => { const a = window.__sceneRaf; setTimeout(() => res((window.__sceneRaf - a) / 3), 3000); }));
  check(sceneRate > 0 && sceneRate <= 14, `idle lobby scene paints ${sceneRate.toFixed(1)}/s on High (cap 12)`);
  // 2. Second visit in the same session: no doors, cascade only.
  await s.page.evaluate(() => { location.hash = "#/home"; }); await s.page.waitForTimeout(500);
  const c = await s.enter();
  check(c.running && c.doors === 0 && c.indexed > 4, `return visit: cascade without doors (${JSON.stringify(c)})`);
  // 3. A tap finishes it at once.
  await s.page.mouse.click(5, 300);
  // The finish is deferred by one task after pointerup (so a tapped card still opens); allow that
  // task to run, but no more than 500 ms, so "at once" is still enforced.
  await s.page.waitForFunction(() => !window.CrystalLobbyEntrance.state().running, null, { timeout: 500 }).catch(() => {});
  const d = await s.settled();
  check(!d.running && d.indexed === 0 && d.hidden === 0, `a tap finishes the entrance (${JSON.stringify(d)})`);
  check(s.errors.length === 0, `no page errors (${s.errors.join(" | ") || "none"})`);
  await s.ctx.close();
}
// 4. Doors never block a game choice.
{
  const s = await session("tap-through");
  const a = await s.enter();
  check(a.doors === 1, "doors showing");
  // Tap the card where a player would see it: mid-screen. (At the bottom edge the fixed tab bar covers
  // it, and a forced click there lands on the tab bar instead - CI run 50342877080.) Still during the doors.
  const tile = s.page.locator('#lobby .lobby-tile[data-game="lucky777"]').first();
  // Tap the card where a player would see it: mid-screen. (At the bottom edge the fixed tab bar covers
  // it and a forced click lands on the tab bar - CI run 50342877080.) Scrolling takes time on a slow
  // runner, so scroll first, then replay the doors in place and tap at once (CI run 50425009996 had the
  // doors finish before the tap, which would not test a tap during the doors at all).
  await s.page.waitForFunction(() => !window.CrystalLobbyEntrance.state().running, null, { timeout: 6000 });
  await tile.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const at = await tile.evaluate((el) => {
    sessionStorage.removeItem("crystal-lobby-doors-v1");
    window.CrystalLobbyEntrance.play();
    const r = el.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { running: window.CrystalLobbyEntrance.state().running, doors: document.querySelectorAll(".ng-doors").length, hit: !!t && el.contains(t) ? true : t && t.className };
  });
  check(at.running && at.doors === 1, `doors replayed and running at the tap (${JSON.stringify(at)})`);
  check(at.hit === true, `the card is the topmost element under the tap (${at.hit})`);
  await tile.click({ force: true });
  await s.page.waitForTimeout(800);
  const where = await s.page.evaluate(() => location.hash);
  check(where === "#/lucky777", `a game opens while the doors are opening (at ${where})`);
  check(await s.page.evaluate(() => document.querySelectorAll(".ng-doors").length === 0), "doors removed on leaving the lobby");
  await s.ctx.close();
}
// 5. Reduced motion and Low: nothing plays, nothing is hidden.
for (const [label, opts] of [["reduced motion", { reducedMotion: "reduce" }], ["Low preset", { graphics: "low" }]]) {
  const s = await session(label, opts);
  const a = await s.enter();
  const b = await s.settled();
  check(!a.running && a.doors === 0 && a.indexed === 0 && b.hidden === 0, `${label}: no entrance, all cards visible (${JSON.stringify(a)})`);
  await s.ctx.close();
}
await browser.close();
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log("lobby entrance ok");
