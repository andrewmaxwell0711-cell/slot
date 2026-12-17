// V52.1 regression: the Low graphics preset (what Auto picks on weak phones and the CI emulator)
// must leave the idle home screen with no infinite decorative CSS animations. Before this fix
// seven ambient loops kept the WebView compositing at 60 fps: ~130% CPU under software GL,
// which starved adbd in the 2-core emulator and made the smoke test's `adb shell` time out.
// Event-driven feedback (spins, wins) is not covered here and is unaffected.
// Usage: npm run build:web && node tools/test_idle_render.mjs   (needs playwright or playwright-core)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const root = path.resolve(process.argv[2] || "dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split("?")[0]);
  if (p.startsWith("/api")) { r.writeHead(503, { "content-type": "application/json" }); return r.end("{}"); } // offline backend
  let f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, "index.html");
  r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(r);
});
await new Promise((ok) => server.listen(0, ok));
const base = `http://127.0.0.1:${server.address().port}`;
const launch = { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
const browser = await pw.chromium.launch(launch);
let failed = false;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed = true; };
async function idle(graphics) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript((g) => {
    localStorage.setItem("crystal-casino-age-ok-v1", "1");
    localStorage.setItem("crystal-casino-settings-v12", JSON.stringify({ graphics: g }));
    const raf = window.requestAnimationFrame.bind(window);
    window.__rafCalls = 0;
    window.requestAnimationFrame = (cb) => { window.__rafCalls++; return raf(cb); };
  }, graphics);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/", { waitUntil: "load" });
  await page.waitForTimeout(3000);
  await page.waitForSelector("#home-features .feature-tile", { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
  const rafPerSec = await page.evaluate(() => new Promise((ok) => { const n = window.__rafCalls; setTimeout(() => ok((window.__rafCalls - n) / 3), 3000); }));
  const state = await page.evaluate(() => ({
    quality: document.documentElement.dataset.crystalQuality,
    loops: document.getAnimations()
      .filter((a) => a.playState === "running" && a.effect && a.effect.getTiming().iterations === Infinity)
      .map((a) => { const t = a.effect.target; return (t && (t.id || String(t.className) || t.tagName)) + (a.effect.pseudoElement || "") + ":" + (a.animationName || ""); }),
  }));
  await ctx.close();
  return { ...state, rafPerSec, errors };
}
try {
  const low = await idle("low");
  check(low.quality === "low", `Low preset applied to <html data-crystal-quality> (got ${low.quality})`);
  check(low.loops.length === 0, `Low preset idle home has no infinite decorative animations (running: ${low.loops.join(", ") || "none"})`);
  check(low.rafPerSec < 2, `Low preset idle home runs no animation-frame loop (${low.rafPerSec} rAF/s)`);
  check(low.errors.length === 0, `no uncaught page errors (${low.errors.join(" | ") || "none"})`);
  const high = await idle("high");
  check(high.quality === "high", `High preset applied (got ${high.quality})`);
  check(high.rafPerSec < 2, `High preset idle home: no sparkle loop for the hidden slot cabinet (${high.rafPerSec} rAF/s)`);
  check(high.loops.length > 0, `High preset keeps its ambient animation (${high.loops.length} loops)`);
} finally {
  await browser.close();
  server.close();
}
if (failed) process.exit(1);
console.log("idle render tests ok");
