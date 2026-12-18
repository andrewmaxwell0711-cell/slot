// V65 audio measurement. Renders every physical sound and the reel-game outcome cues in an
// OfflineAudioContext inside Chromium and checks what was actually produced:
//   * each sound is audible, never clips, and is silent again when it should be;
//   * the roulette impacts land on the wheel animation's timeline;
//   * a reel motor falls silent once the last reel stops;
//   * a loss is silent, a partial return is only a quiet neutral tick, a net win is the loud cue;
//   * a muted host renders nothing.
// Usage: BASE=http://127.0.0.1:8799 node tools/test_audio_render.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }

const BASE = process.env.BASE || "http://127.0.0.1:8799";
const browser = await pw.chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(BASE + "/assets/audio/physical.mjs");
let failed = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };

const r = await page.evaluate(async () => {
  const P = await import("/assets/audio/physical.mjs");
  const SR = 22050;
  const stats = (buf, from = 0, to = buf.length / SR) => {
    const d = buf.getChannelData(0), a = Math.floor(from * SR), b = Math.min(d.length, Math.floor(to * SR));
    let peak = 0, sum = 0;
    for (let i = a; i < b; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += v * v; }
    return { peak, rms: Math.sqrt(sum / Math.max(1, b - a)) };
  };
  // peak envelope in 10 ms windows, for locating impacts
  const W = 220; // ~10 ms (integer sample window)
  const env = (buf) => { const d = buf.getChannelData(0), w = W, out = []; for (let i = 0; i < d.length; i += w) { let p = 0; for (let j = i; j < i + w && j < d.length; j++) p = Math.max(p, Math.abs(d[j])); out.push(p); } return out; };
  async function render(seconds, play, { silent = false } = {}) {
    const ctx = new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
    const phys = P.createPhysical(() => ({ ctx, sfx: ctx.destination, silent: () => silent }));
    await play(phys, ctx);
    return ctx.startRendering();
  }
  const out = {};
  for (const name of ["chip", "cardDeal", "cardFlip", "ballSettle", "kenoBall"]) {
    const b = await render(1.2, (p) => p[name]());
    out[name] = { ...stats(b), tail: stats(b, 0.6).peak };
  }
  const rb = await render(7, (p) => p.roulette(5200));
  const e = env(rb);
  const impacts = P.rouletteImpacts().filter((x) => x.kind !== "rattle").map((x) => x.t * 5.2 + 0.01);
  // each impact should be a local peak in its 60 ms neighbourhood, louder than the 60 ms before it
  out.roulette = {
    ...stats(rb), roll: stats(rb, 0.5, 2.5).rms, afterRoll: stats(rb, 3.45, 3.55).rms,
    tail: stats(rb, 6.6).peak,
    hits: impacts.map((t) => { const i = Math.floor((t * SR) / W); const at = Math.max(...e.slice(i, i + 6)); const before = Math.max(...e.slice(i - 8, i - 2)); return at > before * 1.5; }),
  };
  // motor for 5 reels; reels stop at 0.6, 0.75, 0.9, 1.05, 1.2 s
  {
    const ctx = new OfflineAudioContext(1, Math.ceil(2.5 * SR), SR);
    const phys = P.createPhysical(() => ({ ctx, sfx: ctx.destination, silent: () => false }));
    const m = phys.reelMotor("mechanical", 5);
    [0.6, 0.75, 0.9, 1.05, 1.2].forEach((t) => ctx.suspend(t).then(() => { m.reelStopped(); ctx.resume(); }));
    const b = await ctx.startRendering();
    out.motor = { spinning: stats(b, 0.2, 0.55).rms, afterLast: stats(b, 1.8, 2.5).peak };
  }
  const muted = await render(1, (p) => { p.chip(); p.cardDeal(); p.roulette(5200); }, { silent: true });
  out.muted = stats(muted).peak;
  // Reel-game outcome cues through the real game audio module, on an offline host.
  const A = await import("/assets/nextgen/reels/audio.mjs");
  async function outcome(result) {
    const ctx = new OfflineAudioContext(1, Math.ceil(3 * SR), SR);
    window.CrystalCasino = { audioHost: { ensure() {}, context: () => ctx, sfxBus: () => ctx.destination, musicBus: () => ctx.destination, silent: () => false } };
    const g = A.createGameAudio("pharaohfortune");
    g.outcome(result);
    const b = await ctx.startRendering();
    g.dispose();
    return stats(b).peak;
  }
  out.loss = await outcome({ bet: 100, payout: 0 });
  out.partial = await outcome({ bet: 100, payout: 40 });
  out.win = await outcome({ bet: 100, payout: 600 });
  return out;
});

for (const n of ["chip", "cardDeal", "cardFlip", "ballSettle", "kenoBall"]) {
  const s = r[n];
  check(s.peak > 0.01 && s.peak < 0.9 && s.tail < 0.001, `${n}: audible, no clipping, silent after (peak ${s.peak.toFixed(3)}, tail ${s.tail.toFixed(4)})`);
}
check(r.roulette.peak < 0.9, `roulette: no clipping (peak ${r.roulette.peak.toFixed(3)})`);
check(r.roulette.roll > 0.004, `roulette: ball roll audible while on the track (rms ${r.roulette.roll.toFixed(4)})`);
check(r.roulette.hits.every(Boolean), `roulette: deflector and pocket bounces land on the wheel timeline (${JSON.stringify(r.roulette.hits)})`);
check(r.roulette.tail < 0.002, `roulette: silent after the wheel settles (tail ${r.roulette.tail.toFixed(4)})`);
check(r.motor.spinning > 0.003, `reel motor audible while spinning (rms ${r.motor.spinning.toFixed(4)})`);
check(r.motor.afterLast < 0.001, `reel motor silent after the last reel stops (peak ${r.motor.afterLast.toFixed(4)})`);
check(r.muted === 0, "muted host renders nothing");
check(r.loss === 0, "net loss: silence (no consolation sound)");
check(r.partial > 0 && r.partial < r.win * 0.5, `partial return: only a quiet neutral tick (${r.partial.toFixed(3)} vs win ${r.win.toFixed(3)})`);
check(r.win > 0.02, `net win: win cue plays (peak ${r.win.toFixed(3)})`);
check(errors.length === 0, `no page errors (${errors.join(" | ") || "none"})`);
console.log(JSON.stringify(r));
await browser.close();
if (failed) { console.log(`${failed} audio check(s) failed`); process.exit(1); }
console.log("audio checks passed");
