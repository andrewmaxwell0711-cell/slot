// V67: Android WebView compatibility and asset budgets for everything that ships in the APK.
// minSdk 26 devices can run Android System WebView versions older than 88, which drop any CSS rule
// using :is() or :where(); the Low graphics preset is aimed at exactly those devices.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "_src") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const shipped = [...walk(path.join(ROOT, "assets")), ...walk(path.join(ROOT, "css")),
  ...fs.readdirSync(ROOT).filter((f) => /\.(css|js|html)$/.test(f)).map((f) => path.join(ROOT, f))];

test("no CSS selector that old Android WebViews drop (:is, :where)", () => {
  const bad = [];
  for (const f of shipped.filter((p) => p.endsWith(".css"))) {
    const css = fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of css.matchAll(/:(is|where)\(/g)) bad.push(`${path.relative(ROOT, f)} @${m.index}`);
  }
  assert.deepEqual(bad, [], "expand with: python3 tools/expand_is.py <file>");
});

test("asset budgets: no shipped file over 1 MB, all assets under 24 MB", () => {
  const big = [];
  let total = 0;
  for (const f of shipped) {
    const n = fs.statSync(f).size;
    if (f.includes(`${path.sep}assets${path.sep}`)) total += n;
    if (n > 1024 * 1024) big.push(`${path.relative(ROOT, f)} ${(n / 1048576).toFixed(2)} MB`);
  }
  assert.deepEqual(big, []);
  assert.ok(total < 24 * 1024 * 1024, `assets total ${(total / 1048576).toFixed(1)} MB`);
});

test("images ship as compressed formats", () => {
  // App and PWA icons must stay PNG (launcher and manifest requirements).
  const heavy = shipped.filter((f) => /\.(png|bmp|tiff?)$/i.test(f) && !f.includes(`${path.sep}icons${path.sep}`) && fs.statSync(f).size > 200 * 1024)
    .map((f) => `${path.relative(ROOT, f)} ${(fs.statSync(f).size / 1024).toFixed(0)} KB`);
  assert.deepEqual(heavy, [], "convert large PNGs to WebP");
});
