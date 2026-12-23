// Underworld Empire story mode (assets/underworld/story.mjs): end-to-end browser test against a running Crystal Casino server.
// Usage: BASE=http://127.0.0.1:8799 node tools/test_underworld_story.mjs [outDir]
// Checks: the owner's clips really play (time advances, audio track present), skip / mute / replay work,
// every branch of the story graph reaches its scene, story choices make no server calls, sealed boxes stay
// sealed outside the bonus, the vault bonus shows exactly the server result's prize, reduced motion never
// autoplays, Escape closes and returns focus, and phone portrait / landscape layouts fit.
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const out = process.argv[2] || "story-screens";
fs.mkdirSync(out, { recursive: true });
const launch = { args: ["--autoplay-policy=no-user-gesture-required"] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };

async function setup(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, ...opts });
  await ctx.addInitScript(() => { localStorage.setItem("crystal-casino-age-ok-v1", "1"); localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" })); });
  const page = await ctx.newPage();
  const errors = [], api = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_TUNNEL|net::/.test(m.text())) errors.push(m.text()); });
  page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/") && r.method() !== "GET") api.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await page.goto(BASE + "/#/lobby", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const t = await page.$("#tutorial:not([hidden]) #tut-skip"); if (t && await t.isVisible()) await t.click();
  return { ctx, page, errors, api };
}
const state = (page) => page.$eval(".uw-story", (e) => ({ hidden: e.hidden, scene: e.dataset.scene, clip: e.dataset.clip, state: e.dataset.state }));
const waitState = (page, s, timeout = 8000) => page.waitForFunction((s) => { const e = document.querySelector(".uw-story"); return e && !e.hidden && e.dataset.state === s; }, s, { timeout }).then(() => true, () => false);
const choices = (page) => page.$$eval(".uw-story [data-uw-go]", (els) => els.map((e) => e.textContent.trim()));
async function clipPlays(page, name) {
  const ok = await page.waitForFunction((n) => { const e = document.querySelector(".uw-story"); const v = document.querySelector(".uw-video"); return e.dataset.clip === n && v.currentTime > 0.8 && !v.paused; }, name, { timeout: 10000 }).then(() => true, () => false);
  const info = await page.$eval(".uw-video", (v) => ({ src: v.currentSrc.split("/").pop(), w: v.videoWidth, h: v.videoHeight, t: v.currentTime, dur: v.duration, audio: v.mozHasAudio || (v.webkitAudioDecodedByteCount > 0) || (v.audioTracks ? v.audioTracks.length > 0 : null) }));
  check(ok, `clip ${name} plays (${info.src} ${info.w}x${info.h}, t=${info.t.toFixed(1)} of ${(info.dur || 0).toFixed(1)} s)`);
  return info;
}
const skip = (page) => page.click('.uw-story [data-uw="skip"]');

// 1. First visit: the Boss introduction opens by itself, and the whole story graph is walkable.
{
  const { ctx, page, errors, api } = await setup();
  await page.evaluate(() => { location.hash = "#/underworld"; });
  await page.waitForSelector('#uw-stage .uw-canvas', { timeout: 8000 });
  check(await waitState(page, "playing"), "first visit opens the story");
  check((await state(page)).scene === "trailer", "the introduction starts with the trailer");
  api.length = 0; // from here on, nothing the story does may reach the server
  const tr = await clipPlays(page, "trailer");
  check(tr.dur > 59.5 && tr.dur < 60.5, `trailer is 60 s (${(tr.dur || 0).toFixed(2)} s, ${tr.w}x${tr.h})`);
  await page.waitForFunction(() => document.querySelector(".uw-video").currentTime > 5.6, null, { timeout: 12000 }).catch(() => {});
  const trSr = await page.$eval(".uw-sr", (e) => e.textContent), trCap = await page.$eval(".uw-cap", (e) => e.hidden);
  check(/Welcome to my city/.test(trSr) && trCap, `trailer: burned-in line reaches screen readers without a second caption (${trSr})`);
  await page.screenshot({ path: `${out}/trailer.png` });
  await skip(page);
  check(await waitState(page, "playing") && (await state(page)).scene === "boss", "skipping the trailer goes straight to the Boss");
  const boss = await clipPlays(page, "boss");
  check(boss.dur > 17.8 && boss.dur < 18.3, `Boss clip is the owner's clip cut before the repeat (${(boss.dur || 0).toFixed(2)} s)`);
  await page.waitForFunction(() => document.querySelector(".uw-video").currentTime > 3.2, null, { timeout: 10000 }).catch(() => {});
  const bossCap = await page.$eval(".uw-cap", (e) => (e.hidden ? "" : e.textContent));
  check(/looking for an opportunity/.test(bossCap), `the Boss's spoken line is captioned (${bossCap.trim()})`);
  await page.waitForTimeout(400);
  const audible = await page.$eval(".uw-video", (v) => v.webkitAudioDecodedByteCount);
  check(audible > 0, `Boss clip decodes its own audio (${audible} bytes)`);
  await page.screenshot({ path: `${out}/boss-playing.png` });
  // mute toggles the clip and is remembered
  await page.click('.uw-story [data-uw="mute"]');
  check(await page.$eval(".uw-video", (v) => v.muted) && await page.evaluate(() => localStorage.getItem("uw-story-muted") === "1"), "Mute silences the clip and is remembered");
  await page.click('.uw-story [data-uw="mute"]');
  check(!(await page.$eval(".uw-video", (v) => v.muted)), "Unmute restores the sound");
  // replay restarts the scene
  await page.click('.uw-story [data-uw="replay"]');
  await page.waitForTimeout(700);
  check(await page.$eval(".uw-video", (v) => v.currentTime < 1.5), "Replay restarts the clip");
  await skip(page);
  check(await waitState(page, "choices"), "Skip jumps to the Boss's choices");
  check(JSON.stringify(await choices(page)) === JSON.stringify(["Visit the Underground Club", "Explore the Vault", "Take a drive through the city", "Return to the slots"]), `Boss choices: ${(await choices(page)).join(" / ")}`);
  await page.screenshot({ path: `${out}/boss-choices.png` });

  // Boss -> Club: the stage performance (with its own audio), then the singer's encounter.
  await page.click('[data-uw-go="club"]');
  await clipPlays(page, "stage");
  await page.screenshot({ path: `${out}/club-stage.png` });
  await skip(page);
  await clipPlays(page, "club");
  await page.waitForFunction(() => document.querySelector(".uw-video").currentTime > 5, null, { timeout: 10000 }).catch(() => {});
  const cap = await page.$eval(".uw-cap", (e) => (e.hidden ? "" : e.textContent));
  check(/Perhaps we can help each other/.test(cap), `singer's line is captioned (${cap.trim()})`);
  await page.screenshot({ path: `${out}/club-singer.png` });
  await skip(page);
  await waitState(page, "choices");
  check(JSON.stringify(await choices(page)) === JSON.stringify(["Ask about the Boss", "Explore the Vault", "Continue the storyline", "Return to the slots"]), `Club choices: ${(await choices(page)).join(" / ")}`);

  // Club -> Ask about the Boss: a dialogue scene of its own.
  await page.click('[data-uw-go="ask"]');
  check(await waitState(page, "lines"), "Ask about the Boss opens a dialogue scene");
  const firstLine = await page.$eval(".uw-line", (e) => e.textContent);
  for (let i = 0; i < 3; i++) await page.click('.uw-story [data-uw="next"]');
  check(await waitState(page, "choices") && /He built this city/.test(firstLine), "dialogue steps through to its own choices");
  await page.screenshot({ path: `${out}/club-ask.png` });
  // -> Continue the storyline -> Take the car -> the Getaway
  await page.click('[data-uw-go="onward"]');
  check(await waitState(page, "lines"), "Continue the storyline opens the matchbook scene");
  await skip(page);
  await waitState(page, "choices");
  await page.click('[data-uw-go="getaway"]');
  const g = await clipPlays(page, "getaway");
  check(g.w === 960 && g.h === 960, `Getaway clip keeps its full resolution (${g.w}x${g.h})`);
  await page.screenshot({ path: `${out}/getaway.png` });
  await skip(page);
  await waitState(page, "choices");
  check(JSON.stringify(await choices(page)) === JSON.stringify(["Return to the Boss", "Visit the Underground Club", "Return to the slots"]), `Getaway choices: ${(await choices(page)).join(" / ")}`);

  // Getaway -> Boss -> Vault (story): boxes are sealed outside the bonus.
  await page.click('[data-uw-go="boss"]');
  await clipPlays(page, "boss");
  await skip(page); await waitState(page, "choices");
  await page.click('[data-uw-go="vault"]');
  await clipPlays(page, "vault");
  await skip(page); await waitState(page, "choices");
  const sealed = await page.$$eval(".uw-story .uw-box", (els) => els.map((e) => e.disabled));
  check(sealed.length === 3 && sealed.every(Boolean), "story Vault: three deposit boxes, all sealed");
  check(/Empire Tokens on reels 1, 3 and 5/.test(await page.$eval(".uw-prompt", (e) => e.textContent)), "story Vault says how the boxes really open");
  await page.screenshot({ path: `${out}/vault-sealed.png` });

  check(api.length === 0, `story choices made no server calls (${api.join(", ") || "none"})`);
  // Return to the slots, and the chapter strip remembers what was seen.
  await page.click('[data-uw-go="exit"]');
  check((await state(page)).hidden, "Return to the slots closes the story");
  const seen = await page.$$eval(".uw-chapters .uw-chapter", (els) => els.map((e) => `${e.dataset.scene}:${e.dataset.seen || 0}`));
  check(seen.join(",") === "trailer:1,boss:1,club:1,vault:1,getaway:1", `chapter strip marks chapters seen (${seen.join(",")})`);
  // Escape closes and returns focus to the chapter that opened it.
  await page.focus('.uw-chapter[data-scene="getaway"]');
  await page.keyboard.press("Enter");
  await waitState(page, "playing");
  await page.keyboard.press("Escape");
  check((await state(page)).hidden && await page.evaluate(() => document.activeElement && document.activeElement.dataset.scene === "getaway"), "Escape closes the story and returns focus");
  // Revisit: no automatic introduction the second time.
  await page.evaluate(() => { location.hash = "#/lobby"; }); await page.waitForTimeout(600);
  await page.evaluate(() => { location.hash = "#/underworld"; }); await page.waitForTimeout(1500);
  check((await state(page)).hidden, "the introduction does not reopen on later visits");
  check(errors.length === 0, `no page errors (${errors.join(" | ") || "none"})`);
  await ctx.close();
}

// 2. Vault bonus: the server's prize, exactly. The spin response is the real server's, with a vault bonus
// added to its result only (presentation test); the balance shown must still equal the server's balance.
{
  const { ctx, page, errors } = await setup();
  await page.addInitScript(() => localStorage.setItem("uw-story-seen", JSON.stringify(["trailer", "boss"])));
  await page.evaluate(() => localStorage.setItem("uw-story-seen", JSON.stringify(["trailer", "boss"])));
  // The server's own vault table (rules) so the screen lists the real prizes.
  const RULES = await page.evaluate(async () => (await (await fetch("/api/progressive/underworld")).json()).rules);
  const VAULT = { prize: "20x", mult: 20, table: RULES.vault };
  let served = null;
  await page.route("**/api/side/underworld", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const r = body.result || body;
    r.vault = { prize: VAULT.prize, mult: VAULT.mult, coins: r.bet * VAULT.mult, table: VAULT.table };
    served = r.vault;
    await route.fulfill({ response: res, json: body });
  });
  await page.evaluate(() => { location.hash = "#/underworld"; });
  await page.waitForSelector('#uw-stage .uw-game[data-artwork="ready"]', { timeout: 8000 });
  await page.waitForTimeout(1800);
  check((await state(page)).hidden, "no introduction once the trailer was seen");
  await page.click("#uw-stage .uw-spin");
  check(await waitState(page, "playing", 20000) && (await state(page)).clip === "vault", "vault bonus opens with the vault clip");
  await clipPlays(page, "vault");
  await page.screenshot({ path: `${out}/bonus-vault-clip.png` });
  await skip(page);
  check(await waitState(page, "pick"), "then three deposit boxes to pick from");
  await page.screenshot({ path: `${out}/bonus-pick.png` });
  check(/fixed by the server/.test(await page.$eval(".uw-prompt", (e) => e.textContent)), "the pick says the prize is already fixed");
  await page.click('.uw-story .uw-box[data-i="1"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/bonus-opening.png` });
  check(await waitState(page, "prize", 5000), "the chosen box opens");
  const shown = await page.$eval("[data-uw-prize]", (e) => Number(e.textContent.replace(/[^0-9]/g, "")));
  check(served && shown === served.coins, `prize shown ${shown} equals the result's vault coins ${served && served.coins}`);
  const others = await page.$$eval(".uw-story .uw-box", (els) => els.map((e) => e.classList.contains("is-open")));
  check(JSON.stringify(others) === "[false,true,false]", "only the picked box opens; the others are not revealed");
  await page.screenshot({ path: `${out}/bonus-prize.png` });
  await page.waitForFunction(() => { const b = document.querySelector("#uw-stage .uw-spin"); return b && !b.disabled; }, null, { timeout: 8000 });
  const detail = await page.$eval('#uw-stage [data-bind="result"]', (e) => e.textContent);
  check(detail.includes(`vault prize ${served.coins.toLocaleString("en-US")}`), `the spin result records the same vault prize (${detail})`);
  const coins = await page.$eval('[data-bind="coins"]', (e) => Number(e.textContent.replace(/[^0-9]/g, "")));
  const server = await page.evaluate(async () => (await (await fetch("/api/balance", { credentials: "same-origin" })).json()).coins);
  check(coins === Math.round(server), `balance shown ${coins} equals the server's ${server}`);
  // Continue: the getaway follows the vault.
  await page.click('[data-uw-go="getaway"]');
  await clipPlays(page, "getaway");
  await skip(page); await waitState(page, "choices");
  await page.click('[data-uw-go="exit"]');
  check((await state(page)).hidden, "back to the slots after the getaway");
  check(errors.length === 0, `no page errors (${errors.join(" | ") || "none"})`);
  await ctx.close();
}

// 3. Reduced motion: nothing plays on its own.
{
  const { ctx, page, errors } = await setup({ reducedMotion: "reduce" });
  await page.evaluate(() => { location.hash = "#/underworld"; });
  await page.waitForSelector('#uw-stage .uw-canvas', { timeout: 8000 });
  await page.waitForTimeout(1500);
  await page.click('.uw-chapter[data-scene="club"]').catch(async () => { await page.click('.uw-story [data-uw="close"]'); await page.click('.uw-chapter[data-scene="club"]'); });
  await page.waitForTimeout(1200);
  const v = await page.$eval(".uw-video", (v) => ({ paused: v.paused, t: v.currentTime }));
  check(v.paused && v.t === 0, "reduced motion: the clip does not autoplay");
  check(await page.locator('.uw-story [data-uw="play"]').isVisible(), "reduced motion: a Play button is offered");
  await page.screenshot({ path: `${out}/reduced-motion.png` });
  await skip(page); await skip(page);
  check(await waitState(page, "choices"), "reduced motion: choices are reachable without watching");
  check(errors.length === 0, `no page errors (${errors.join(" | ") || "none"})`);
  await ctx.close();
}

// 4. Layout: controls and choices fit on a small phone and in landscape.
for (const vp of [{ name: "compact", viewport: { width: 360, height: 740 } }, { name: "landscape", viewport: { width: 844, height: 390 } }]) {
  const { ctx, page } = await setup({ viewport: vp.viewport });
  await page.evaluate(() => { location.hash = "#/underworld"; });
  await waitState(page, "playing");
  await skip(page); // trailer -> Boss
  await page.waitForFunction(() => { const e = document.querySelector(".uw-story"), v = document.querySelector(".uw-video"); return e.dataset.scene === "boss" && e.dataset.state === "playing" && e.dataset.clip === "boss" && v.currentTime > 0.3; }, null, { timeout: 10000 }).catch(() => {});
  // During playback the header carries Mute, Replay, Skip and Close: all of them must stay on screen.
  const bar = await page.$$eval(".uw-bar button:not([hidden])", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { ok: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.height >= 44, t: e.textContent.trim() }; }));
  check(bar.length === 4 && bar.every((b) => b.ok), `${vp.name}: playback controls fit (${bar.filter((b) => !b.ok).map((b) => b.t).join(", ") || "all"})`);
  await page.screenshot({ path: `${out}/layout-${vp.name}-playing.png` });
  await skip(page); await waitState(page, "choices");
  const fit = await page.$$eval(".uw-story button:not([hidden])", (els) => els.filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { ok: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.height >= 44, t: e.textContent.trim() }; }));
  check(fit.length >= 7 && fit.every((f) => f.ok), `${vp.name}: every story control is on screen and at least 44 px tall (${fit.filter((f) => !f.ok).map((f) => f.t).join(", ") || "all"})`);
  await page.screenshot({ path: `${out}/layout-${vp.name}.png` });
  await ctx.close();
}

await browser.close();
if (failed) { console.error(`${failed} story check(s) failed`); process.exit(1); }
console.log("underworld story ok");
