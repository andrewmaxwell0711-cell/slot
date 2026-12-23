// Records real Underworld Empire spins against a running Crystal Casino server, for the trailer's "The Game" act.
// Usage: BASE=http://127.0.0.1:8799 node tools/capture_gameplay.mjs <outDir>   (then ffmpeg -f concat -i <outDir>/list.txt)
// Every outcome is the server's; the script only presses Spin and logs what the server returned.
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
const pw = require("playwright");
const OUT = process.argv[2];
const browser = await pw.chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => {
  localStorage.setItem("crystal-casino-age-ok-v1", "1");
  localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" }));
  localStorage.setItem("uw-story-seen", JSON.stringify(["trailer", "boss"]));
  const s = JSON.parse(localStorage.getItem("crystal-casino-settings-v12") || "{}"); s.graphics = "high"; localStorage.setItem("crystal-casino-settings-v12", JSON.stringify(s));
});
const page = await ctx.newPage();
await page.goto((process.env.BASE || "http://127.0.0.1:8799") + "/#/lobby", { waitUntil: "load" });
await page.waitForTimeout(1500);
await page.evaluate(() => { location.hash = "#/underworld"; });
await page.waitForSelector('#uw-stage .uw-game[data-artwork="ready"]', { timeout: 15000 });
await page.waitForTimeout(2500);
for (let i = 0; i < 3; i++) { const b = await page.$("#tutorial:not([hidden]) #tut-skip"); if (b && await b.isVisible()) await b.click(); await page.waitForTimeout(400); }
await page.evaluate(() => { const n = document.querySelector(".site-notice-copy"); const box = n && n.parentElement; const b = box && box.querySelector("button"); if (b) b.click(); window.scrollTo(0, 0); });
await page.waitForTimeout(500);
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => { frames.push({ t: f.metadata.timestamp, data: f.data }); await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 810, maxHeight: 1440, everyNthFrame: 1 });
const log = [];
const t0 = Date.now();
while (Date.now() - t0 < 15000) {
  await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector("#uw-stage .uw-spin").click(); });
  await page.waitForFunction(() => { const s = document.querySelector(".uw-story:not([hidden]) [data-uw='close']"); if (s) s.click(); const k = document.querySelector('#uw-stage [data-act="skip-free"]'); if (k && k.offsetParent) k.click(); const b = document.querySelector("#uw-stage .uw-spin"); return b && !b.disabled; }, null, { timeout: 30000 });
  log.push(await page.$eval('[data-bind="result"]', (e) => `${e.dataset.outcome}: ${e.textContent}`));
  await page.waitForTimeout(700);
}
await cdp.send("Page.stopScreencast");
let list = "";
frames.forEach((f, i) => { const n = `${OUT}/f${String(i).padStart(5, "0")}.jpg`; fs.writeFileSync(n, Buffer.from(f.data, "base64")); const d = i + 1 < frames.length ? frames[i + 1].t - f.t : 0.04; list += `file '${n}'\nduration ${Math.max(0.001, d).toFixed(4)}\n`; });
fs.writeFileSync(`${OUT}/list.txt`, list);
console.log(frames.length, "frames over", (frames.at(-1).t - frames[0].t).toFixed(2), "s");
console.log(log.join("\n"));
await browser.close();
