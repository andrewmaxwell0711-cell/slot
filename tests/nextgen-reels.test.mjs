import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ATLAS_SYMBOLS, atlasCell, loadAtlas, drawPremium } from "../assets/nextgen/reels/premium-atlas.mjs";
import { execFileSync } from "node:child_process";
import { qualityBudget } from "../assets/nextgen/reels/engine.mjs";
import { SYMBOL_IDS } from "../assets/nextgen/reels/art.mjs";

test("quality presets scale monotonically from low to ultra", () => {
  const order = ["low", "medium", "high", "ultra"].map((q) => qualityBudget(q, false));
  for (let i = 1; i < order.length; i++) {
    assert.ok(order[i].dprCap >= order[i - 1].dprCap);
    assert.ok(order[i].particles >= order[i - 1].particles);
    assert.ok(order[i].ambientFps >= order[i - 1].ambientFps);
  }
  assert.equal(order[0].ambientFps, 0, "Low never animates idle scenes");
  assert.equal(order[0].particles, 0);
});

test("reduced motion uses the Low budget whatever the preset", () => {
  assert.deepEqual(qualityBudget("ultra", true), qualityBudget("low", false));
});

test("every symbol the server can return has original artwork", () => {
  const py = "import sys,json; sys.path.insert(0,'server'); import reelgames as r; print(json.dumps({g: r.GAMES[g]['symbols'] for g in r.GAME_IDS}))";
  const server = JSON.parse(execFileSync("python3", ["-c", py], { encoding: "utf8" }));
  for (const [gid, syms] of Object.entries(server)) {
    for (const s of syms) assert.ok(SYMBOL_IDS[gid] && SYMBOL_IDS[gid].includes(s), `${gid}/${s} has artwork`);
  }
});

test("original atlas covers every artwork ID except the intentionally blank classic symbol", () => {
  for (const [game, ids] of Object.entries(SYMBOL_IDS)) {
    assert.deepEqual(ATLAS_SYMBOLS[game], ids.filter(id => id !== "blank"));
    const cells = new Set();
    for (const id of ATLAS_SYMBOLS[game]) {
      const c = atlasCell(game, id);
      assert.ok(c.x + c.width <= 768 && c.y + c.height <= 768);
      cells.add(c.x + "/" + c.y);
    }
    assert.equal(cells.size, ATLAS_SYMBOLS[game].length);
    const webp = readFileSync(new URL("../assets/nextgen/reels/premium-art/" + game + ".webp", import.meta.url));
    assert.equal(webp.toString("ascii", 0, 4), "RIFF");
    assert.equal(webp.toString("ascii", 8, 12), "WEBP");
    assert.ok(webp.length < 300_000, game + " atlas size budget");
  }
  assert.equal(atlasCell("lucky777", "blank"), null);
  assert.equal(atlasCell("nonexistent", "wild"), null);
});

test("missing browser image or unknown atlas keeps the procedural painter available", async () => {
  assert.equal(await loadAtlas("missing"), false);
  assert.equal(await loadAtlas("lucky777"), false);
  assert.equal(drawPremium({}, "lucky777", "seven", 128), false);
});

test("successful image decode selects the exact requested atlas cell; invalid dimensions fall back", async () => {
  const previous = globalThis.Image;
  let loads = 0;
  globalThis.Image = class {
    set src(url) {
      loads++;
      this.naturalWidth = url.includes("reactorx") ? 1 : 768;
      this.naturalHeight = 768;
      queueMicrotask(() => this.onload());
    }
  };
  try {
    const [a, b] = await Promise.all([loadAtlas("lucky777"), loadAtlas("lucky777")]);
    assert.equal(a, true);
    assert.equal(b, true);
    assert.equal(loads, 1, "concurrent load shares one image");
    let args;
    assert.equal(drawPremium({ drawImage: (...values) => { args = values; } }, "lucky777", "cherry", 128), true);
    assert.deepEqual(args.slice(1), [0, 512, 256, 256, 0, 0, 128, 128]);
    assert.equal(drawPremium({}, "lucky777", "blank", 128), false);
    assert.equal(await loadAtlas("reactorx"), false);
    assert.equal(drawPremium({}, "reactorx", "omega", 128), false);
  } finally {
    if (previous === undefined) delete globalThis.Image;
    else globalThis.Image = previous;
  }
});
