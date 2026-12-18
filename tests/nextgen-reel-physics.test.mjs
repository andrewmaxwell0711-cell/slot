// V62 reel realism: drum projection and spin travel. These guard that the realism layer never changes
// where a reel stops (always exactly the server's grid) and treats every spin the same way.
import test from "node:test";
import assert from "node:assert/strict";
import { drumY, drumArc, reelTravel, reelSpeed, CRUISE } from "../assets/nextgen/reels/engine.mjs";

test("drum projection keeps the window edges and centre fixed", () => {
  for (let rows = 2; rows <= 7; rows++) {
    assert.ok(Math.abs(drumY(rows, 0)) < 1e-9);
    assert.ok(Math.abs(drumY(rows, rows) - 1) < 1e-9);
    assert.ok(Math.abs(drumY(rows, rows / 2) - 0.5) < 1e-9);
  }
});

test("drum projection is monotonic and symmetric; centre rows are tallest", () => {
  for (let rows = 2; rows <= 7; rows++) {
    let prev = -Infinity;
    for (let q = -1; q <= rows + 1; q += 0.25) { const y = drumY(rows, q); assert.ok(y > prev); prev = y; }
    for (let q = 0; q <= rows; q += 0.5) assert.ok(Math.abs(drumY(rows, q) + drumY(rows, rows - q) - 1) < 1e-9);
    const h = (i) => drumY(rows, i + 1) - drumY(rows, i);
    // the edge row stays readable: at least 55% of the tallest row
    const hs = Array.from({ length: rows }, (_, i) => h(i));
    assert.ok(Math.min(...hs) / Math.max(...hs) > 0.55, `rows=${rows} edge row too small`);
  }
  assert.ok(drumArc(7) < drumArc(3));
});

test("spin travel ends exactly on the result and never reverses while spinning", () => {
  assert.equal(reelTravel(0), 0);
  assert.ok(Math.abs(reelTravel(1) - 1) < 1e-12);
  let prev = 0;
  for (let u = 0; u <= 1.0001; u += 0.01) { const t = reelTravel(u); assert.ok(t >= prev - 1e-12); prev = t; }
  assert.equal(reelSpeed(1), 0);
  assert.equal(reelSpeed(0.1), reelSpeed(CRUISE)); // constant cruise speed
});
