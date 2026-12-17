import { test } from "node:test";
import assert from "node:assert/strict";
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
