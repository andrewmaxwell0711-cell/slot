// Renders the V53-V57 lobby tile art (800x500 and 400x250 WebP) from the games' own scene and symbol
// painters, so tiles match the games exactly. Usage: node tools/render_ng_tiles.mjs
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(200, { "content-type": "text/html" }); return r.end("<!doctype html><body></body>"); }
  r.writeHead(200, { "content-type": f.endsWith(".mjs") ? "text/javascript" : "application/octet-stream" });
  fs.createReadStream(f).pipe(r);
});
await new Promise((ok) => server.listen(0, ok));
const browser = await pw.chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/blank`);
const out = await page.evaluate(async () => {
  const { SCENES } = await import("/assets/nextgen/reels/scenes.mjs");
  const { draw, SYMBOL_IDS } = await import("/assets/nextgen/reels/art.mjs");
  const hero = { lucky777: ["seven", "bar3", "cherry"], pharaohfortune: ["mask", "wild", "scarab"], crystalcrown: ["crown", "diamond", "wild"], underworld: ["boss", "car", "wild"], reactorx: ["omega", "wild", "plasma"] };
  const res = {};
  for (const [gid, syms] of Object.entries(hero)) {
    for (const [W, H, suffix] of [[800, 500, ""], [400, 250, "-sm"]]) {
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      const ctx = c.getContext("2d");
      SCENES[gid].paintScene(ctx, W, H, 1000, { parallax: true, particles: 110 });
      const s = Math.round(H * 0.46);
      syms.forEach((id, i) => {
        ctx.save();
        const x = W / 2 + (i - 1) * s * 1.02 - s / 2, y = H * 0.56 - s / 2 + (i === 1 ? -H * 0.04 : 0);
        ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = H * 0.05; ctx.translate(x, y);
        draw(ctx, gid, id, i === 1 ? s * 1.08 : s);
        ctx.restore();
      });
      ctx.fillStyle = "rgba(0,0,0,.0)";
      res[gid + suffix] = c.toDataURL("image/webp", 0.86);
    }
    if (!SYMBOL_IDS[gid].length) throw new Error("no symbols");
  }
  return res;
});
for (const [name, url] of Object.entries(out)) {
  const file = path.join(root, "assets/tiles", `${name}.webp`);
  fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
  console.log("wrote", path.relative(root, file), fs.statSync(file).size, "bytes");
}
await browser.close();
server.close();
