// V65 physical audio: the roulette model must follow the wheel animation's fixed timeline (never the
// outcome), and every reel game must have a defined motor.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rouletteImpacts, ballRate, ROULETTE, MOTORS } from "../assets/audio/physical.mjs";

test("roulette impacts are ordered, after the ball leaves the track and before it rests", () => {
  const ev = rouletteImpacts();
  assert.equal(ev[0].kind, "deflector");
  for (let i = 1; i < ev.length; i++) assert.ok(ev[i].t > ev[i - 1].t);
  for (const e of ev) { assert.ok(e.t > ROULETTE.leave && e.t < 1); assert.ok(e.s > 0 && e.s <= 1); }
  const frets = ev.filter((e) => e.kind === "fret");
  assert.ok(frets.length >= 2 && frets.every((e) => e.t < ROULETTE.bounceEnd));
  for (let i = 1; i < frets.length; i++) assert.ok(frets[i].s < frets[i - 1].s, "bounces lose energy");
  assert.deepEqual(rouletteImpacts(), ev, "same timeline every spin (no outcome input)");
});

test("ball slows continuously to rest", () => {
  let prev = Infinity;
  for (let t = 0; t <= 1; t += 0.05) { const r = ballRate(t, 7.5, 5.2); assert.ok(r <= prev); prev = r; }
  assert.equal(ballRate(1, 7.5, 5.2), 0);
});

test("roulette sound timeline matches the wheel animation in casino.js", () => {
  const src = fs.readFileSync(new URL("../casino.js", import.meta.url), "utf8");
  assert.match(src, /const dur = 5200;/, "wheel spin length (physical roulette(5200) assumes it)");
  assert.match(src, new RegExp(`t > ${ROULETTE.leave}\\b`), "ball leaves the track at the same point");
  assert.match(src, new RegExp(`t < ${ROULETTE.bounceEnd} \\? Math.sin\\(u \\* Math.PI \\* ${ROULETTE.bounces}\\)`), "same bounce pattern");
  const bridge = fs.readFileSync(new URL("../assets/audio/crystalAudio.js", import.meta.url), "utf8");
  assert.match(bridge, /phys\.roulette\(5200\)/);
});

test("every next-gen reel game has a motor identity", () => {
  const src = fs.readFileSync(new URL("../assets/nextgen/reels/audio.mjs", import.meta.url), "utf8");
  const kinds = [...src.matchAll(/motor: "(\w+)"/g)].map((m) => m[1]);
  // Four shared-engine games; Underworld Empire has its own sound module (assets/underworld/sound.mjs).
  assert.equal(kinds.length, 4);
  assert.equal(new Set(kinds).size, 4, "each game sounds different");
  for (const k of kinds) assert.ok(MOTORS[k], k);
});
