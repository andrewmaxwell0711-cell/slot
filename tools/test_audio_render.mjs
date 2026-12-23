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
  // Both audio modules fill a shared 1 s noise buffer from Math.random() the first time any sound needs it,
  // so an unseeded first render made every later "seeded" render use different noise (CI: closest identity
  // pair 0.20-0.28 run to run). Seed Math.random before anything renders: the whole test is then repeatable.
  let seedState = 12345;
  Math.random = () => ((seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0) / 4294967296);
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
  // Game sound identities: render each game's spin (motor + identity cue) and five reel stops, then
  // compare log-band spectra. Distinct identities must not have near-identical spectra.
  async function identity(game) {
    const ctx = new OfflineAudioContext(1, Math.ceil(2.2 * SR), SR);
    window.CrystalCasino = { audioHost: { ensure() {}, context: () => ctx, sfxBus: () => ctx.destination, musicBus: () => ctx.destination, silent: () => false } };
    // The game resumes a "suspended" context on every sound (right for live playback). Here that would restart
    // the offline render while the reel stop is still being scheduled, so the stop landed a variable number of
    // render blocks late. Only the test resumes, after the stop is scheduled.
    const realResume = ctx.resume.bind(ctx);
    ctx.resume = () => Promise.resolve();
    const g = A.createGameAudio(game);
    g.spinStart(5);
    [0.7, 0.85, 1.0, 1.15, 1.3].forEach((t, r) => ctx.suspend(t).then(() => { g.reelStop(r); realResume(); }));
    const b = await ctx.startRendering();
    g.dispose();
    return bands(b.getChannelData(0));
  }
  // 12 log-spaced bands, 80 Hz - 10 kHz, from 1024-point frames (radix-2 FFT), normalised to sum 1.
  function bands(x) {
    const N = 1024, edges = Array.from({ length: 13 }, (_, i) => 80 * Math.pow(10000 / 80, i / 12));
    const acc = new Float64Array(12);
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let off = 0; off + N <= x.length; off += N / 2) {
      for (let i = 0; i < N; i++) { re[i] = x[off + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1))); im[i] = 0; }
      for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
      for (let len = 2; len <= N; len <<= 1) {
        const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
        for (let i = 0; i < N; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
      }
      for (let k = 1; k < N / 2; k++) { const f = (k * SR) / N, p = re[k] * re[k] + im[k] * im[k]; for (let b = 0; b < 12; b++) if (f >= edges[b] && f < edges[b + 1]) { acc[b] += p; break; } }
    }
    const sum = acc.reduce((a, v) => a + v, 0) || 1;
    return Array.from(acc, (v) => v / sum);
  }
  const games = ["lucky777", "pharaohfortune", "crystalcrown", "reactorx"]; // Underworld has its own sound module
  const spec = {};
  // The sounds use random noise and pitch jitter, so one render is a noisy sample of a game's identity
  // (CI saw the closest pair move between 0.16 and 0.30 run to run). Average four renders per game, each
  // with a fixed seed, so the comparison is the designed sound and repeatable on every machine.
  const realRandom = Math.random;
  for (const g of games) {
    const acc = new Array(12).fill(0);
    for (let seed = 1; seed <= 4; seed++) {
      let st = seed * 2654435761 >>> 0;
      Math.random = () => ((st = (Math.imul(st, 1664525) + 1013904223) >>> 0) / 4294967296);
      (await identity(g)).forEach((v, k) => { acc[k] += v / 4; });
    }
    spec[g] = acc;
  }
  Math.random = realRandom;
  const pairs = [];
  for (let i = 0; i < games.length; i++) for (let j = i + 1; j < games.length; j++) {
    // total-variation distance between the two spectra (0 = identical, 1 = no overlap)
    const d = spec[games[i]].reduce((a, v, k) => a + Math.abs(v - spec[games[j]][k]), 0) / 2;
    pairs.push({ a: games[i], b: games[j], d });
  }
  out.identity = { pairs, centroidBand: Object.fromEntries(games.map((g) => [g, spec[g].reduce((a, v, k) => a + v * k, 0)])) };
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
console.log("   identity distances: " + r.identity.pairs.map((p) => `${p.a}/${p.b} ${p.d.toFixed(2)}`).join(", "));
console.log("   spectral centroid (band 0-11): " + Object.entries(r.identity.centroidBand).map(([g, c]) => `${g} ${c.toFixed(2)}`).join(", "));
const minPair = r.identity.pairs.reduce((m, p) => (p.d < m.d ? p : m));
check(minPair.d >= 0.2, `five slot sound identities are spectrally distinct (closest pair ${minPair.a}/${minPair.b}: ${minPair.d.toFixed(2)} of 1)`);

// Settings on a phone: effects, music and ambience volume sliders are visible and drive the audio.
{
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { localStorage.setItem("crystal-casino-age-ok-v1", "1"); localStorage.setItem("crystal-casino-tutorial-v1", JSON.stringify({ status: "skipped" })); });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(BASE + "/#/home", { waitUntil: "load" });
  await p.waitForTimeout(2000);
  const skip = await p.$("#tutorial:not([hidden]) #tut-skip"); if (skip && await skip.isVisible()) await skip.click();
  await p.click("#btn-settings");
  await p.waitForSelector("#modal-settings:not([hidden])");
  const vis = await p.evaluate(() => ["set-sfx-vol", "set-music-vol", "set-ambience-vol"].map((id) => { const el = document.getElementById(id); const r = el && el.getBoundingClientRect(); return !!r && r.width >= 80 && r.height >= 24 && getComputedStyle(el).display !== "none"; }));
  check(vis.every(Boolean), `phone: effects, music and ambience volume sliders are shown and touch-sized (${JSON.stringify(vis)})`);
  const set = (id, v) => p.$eval("#" + id, (el, v) => { el.value = String(v); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }, v);
  await set("set-sfx-vol", 30);
  await set("set-music-vol", 0);
  await p.evaluate(() => { window.__amb = []; window.addEventListener("crystal:ambience", (e) => window.__amb.push(e.detail.gain)); });
  await set("set-ambience-vol", 80);
  const st = await p.evaluate(() => ({
    header: document.getElementById("vol").value, headerMusic: document.getElementById("music-vol").value,
    prefs: JSON.parse(localStorage.getItem("crystal-reels-prefs-v3") || "{}"),
    amb: window.CrystalSettings.load().ambienceVolume, ev: window.__amb,
    outs: ["set-sfx-vol-out", "set-music-vol-out", "set-ambience-vol-out"].map((id) => document.getElementById(id).textContent),
  }));
  check(st.header === "30" && st.prefs.volume === 30 && !st.prefs.muted, `effects volume slider sets the shared effects volume (header ${st.header}, saved ${st.prefs.volume})`);
  check(st.headerMusic === "0" && st.prefs.musicVolume === 0 && st.prefs.musicMuted === true, `music volume 0 mutes music (saved ${st.prefs.musicVolume}, muted ${st.prefs.musicMuted})`);
  check(st.amb === 80 && st.ev.length === 1 && st.ev[0] === 2, `ambience volume saved and applied live (saved ${st.amb}, gain ${st.ev})`);
  check(st.outs.join(",") === "30,0,80", `slider values shown (${st.outs})`);
  // reopening Settings repaints from the saved state
  await p.click("#btn-settings-done");
  await p.click("#btn-settings");
  const again = await p.evaluate(() => ["set-sfx-vol", "set-music-vol", "set-ambience-vol"].map((id) => document.getElementById(id).value));
  check(again.join(",") === "30,0,80", `values persist when Settings reopens (${again})`);
  await ctx.close();
}
check(errors.length === 0, `no page errors (${errors.join(" | ") || "none"})`);
console.log(JSON.stringify(r));
await browser.close();
if (failed) { console.log(`${failed} audio check(s) failed`); process.exit(1); }
console.log("audio checks passed");
