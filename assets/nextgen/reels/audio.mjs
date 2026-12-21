// V59 premium audio engine for the next-generation reel games.
//
// * Every sound is synthesised at runtime (WebAudio): original, nothing to download, no decoded buffers
//   held in memory beyond a 1 s shared noise buffer.
// * Routed through the app's existing audio host when present (window.CrystalCasino.audioHost), so the
//   Settings master / effects / music volumes and mute switches apply; otherwise a private context with
//   its own effects and music buses.
// * Each game has its own identity: reel-start, per-reel stop, win voice and ambience.
// * Outcome honesty: loss -> silence; partial return (payout below stake) -> one neutral tick, never a
//   fanfare; win sounds scale with the net gain only.
// * Lifecycle: ambience stops when the page is hidden (Android pause / app switch) and resumes on return;
//   the context is suspended when no game is open.

import { createPhysical } from "../../audio/physical.mjs";

let own = null;
function host() {
  const h = window.CrystalCasino && window.CrystalCasino.audioHost;
  if (h && h.context) {
    try { h.ensure && h.ensure(); } catch (e) { /* host unavailable */ }
    const ctx = h.context();
    if (ctx) return { ctx, sfx: h.sfxBus() || ctx.destination, music: h.musicBus() || ctx.destination, silent: () => !!(h.silent && h.silent()) };
  }
  if (!own) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    const sfx = ctx.createGain(), music = ctx.createGain();
    sfx.gain.value = 0.8; music.gain.value = 0.45;
    sfx.connect(ctx.destination); music.connect(ctx.destination);
    own = { ctx, sfx, music, silent: () => false };
  }
  return own;
}

let noiseBuf = null;
function noise(ctx) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function env(ctx, g, t, a, peak, d) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}

function makeVoice(H) {
  const { ctx } = H;
  const tone = (freq, { type = "sine", t = 0, a = 0.005, d = 0.25, gain = 0.2, to = null, bus = H.sfx, detune = 0 } = {}) => {
    const now = ctx.currentTime + t;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, now); o.detune.value = detune;
    if (to) o.frequency.exponentialRampToValueAtTime(to, now + a + d);
    env(ctx, g, now, a, gain, d);
    o.connect(g); g.connect(bus);
    o.start(now); o.stop(now + a + d + 0.05);
  };
  const hiss = ({ t = 0, d = 0.1, gain = 0.15, freq = 1500, q = 1, type = "bandpass", bus = H.sfx } = {}) => {
    const now = ctx.currentTime + t;
    const s = ctx.createBufferSource(); s.buffer = noise(ctx);
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(ctx, g, now, 0.003, gain, d);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(now, Math.random() * 0.5); s.stop(now + d + 0.05);
  };
  return { tone, hiss };
}

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
// V65: Settings > Ambience volume scales each game's atmosphere (1 = the level it was mixed at).
const AMBIENCE_LEVEL = 0.06;
const ambienceGain = () => { try { return window.CrystalSettings && window.CrystalSettings.ambienceGain ? window.CrystalSettings.ambienceGain() : 1; } catch (e) { return 1; } };

// ------------------------------------------------------------------ per-game identities
const IDENTITIES = {
  lucky777: {
    spin(v) { for (let i = 0; i < 10; i++) v.hiss({ t: i * 0.05, d: 0.02, gain: 0.07, freq: 2600, q: 6 }); },
    motor: "mechanical",
    stop() { /* the mechanical brake (physical model) is the whole stop sound */ },
    win(v, tier) { const n = 2 + tier * 3; for (let i = 0; i < n; i++) [1, 2.76, 5.4].forEach((p, k) => v.tone(1046 * p, { t: i * 0.16, d: 0.6 - k * 0.15, gain: 0.12 / (k + 1) })); },
    ambience: { wind: true }, // low casino-floor room tone
  },
  pharaohfortune: {
    motor: "stone",
    spin(v) { v.hiss({ d: 0.5, gain: 0.05, freq: 6000, q: 0.7, type: "highpass" }); },
    stop(v) { v.tone(110, { d: 0.25, gain: 0.32, to: 70 }); v.hiss({ d: 0.08, gain: 0.05, freq: 7000, type: "highpass" }); },
    win(v, tier) { const scale = [52, 53, 56, 57, 59, 60, 62, 64]; const n = 4 + tier * 4; for (let i = 0; i < n; i++) v.tone(midi(scale[i % scale.length] + 12 * Math.floor(i / scale.length)), { type: "triangle", t: i * 0.09, d: 0.35, gain: 0.14 }); },
    feature(v) { [40, 47, 52, 56, 59, 64].forEach((n, i) => v.tone(midi(n), { type: "sawtooth", t: i * 0.12, d: 1.2, gain: 0.05 })); },
    ambience: { drone: [40, 47], wind: true },
  },
  crystalcrown: {
    motor: "glass",
    spin(v) { v.tone(1800, { d: 0.6, gain: 0.03, to: 2600 }); },
    stop(v, r) { v.tone(2093 + r * 180, { d: 0.35, gain: 0.1 }); v.tone(4186 + r * 360, { d: 0.2, gain: 0.04 }); },
    win(v, tier) { const chord = [72, 76, 79, 83, 86]; const n = 5 + tier * 3; for (let i = 0; i < n; i++) { const f = midi(chord[i % chord.length] + 12 * Math.floor(i / chord.length)); v.tone(f, { t: i * 0.07, d: 0.9, gain: 0.08 }); v.tone(f, { t: i * 0.07, d: 0.9, gain: 0.05, detune: 9 }); } },
    feature(v) { for (let i = 0; i < 24; i++) v.tone(midi(84 + (i % 8) * 2), { t: i * 0.06, d: 1.2, gain: 0.05 }); },
    ambience: { drone: [60, 67, 71], pad: true },
  },
  underworld: {
    motor: "projector",
    spin(v) { v.hiss({ d: 0.3, gain: 0.04, freq: 3000, q: 0.5 }); },
    // upright-bass pluck (A minor, an octave above the old drone notes) with a brushed-snare swish
    stop(v, r) { v.tone(midi([45, 48, 50, 52, 55][r % 5]), { type: "triangle", d: 0.22, gain: 0.16 }); v.hiss({ d: 0.12, gain: 0.07, freq: 3200, q: 0.8 }); },
    win(v, tier) { const stab = [57, 60, 64, 67, 71]; const reps = 1 + tier; for (let k = 0; k < reps; k++) stab.forEach((n) => v.tone(midi(n), { type: "sawtooth", t: k * 0.32, d: 0.22, gain: 0.04 })); },
    feature(v) { [45, 48, 52, 55, 58].forEach((n, i) => v.tone(midi(n), { type: "square", t: i * 0.18, d: 0.5, gain: 0.04 })); },
    ambience: { rain: true, drone: [33] },
  },
  reactorx: {
    motor: "turbine",
    // Electric, not mechanical: a buzzing square-wave charge on spin and a falling electrical zap on each stop,
    // pitched in the 0.6-2 kHz range that the other four games leave open (Lucky 777 is clicks and a mechanical brake).
    spin(v) { v.tone(440, { type: "square", d: 0.7, gain: 0.03, to: 1320 }); },
    stop(v) { v.tone(1500, { type: "sawtooth", d: 0.09, gain: 0.07, to: 380 }); v.hiss({ d: 0.05, gain: 0.07, freq: 1100, q: 3 }); },
    win(v, tier) { v.tone(220, { type: "sawtooth", d: 0.5 + tier * 0.3, gain: 0.08, to: 880 * (1 + tier) }); for (let i = 0; i < 3 + tier * 3; i++) v.tone(midi(72 + i * 2), { type: "square", t: 0.2 + i * 0.06, d: 0.1, gain: 0.05 }); },
    ambience: { drone: [31, 43], hum: true },
  },
};

export function createGameAudio(gameId) {
  const id = IDENTITIES[gameId] || IDENTITIES.lucky777;
  let amb = null;
  let H = null;
  // V65: reel motors and brakes (physical models), on the same effects bus and controls.
  const phys = createPhysical(() => { const h = H || host(); return h ? { ctx: h.ctx, sfx: h.sfx, silent: () => h.silent() || document.hidden } : null; });
  let motor = null, reelCount = 0;
  const stopMotor = () => { if (motor) { motor.stop(); motor = null; } };
  const ready = () => {
    H = H || host();
    if (!H) return null;
    if (H.ctx.state === "suspended") H.ctx.resume().catch(() => {});
    return H.silent() ? null : H;
  };
  const voice = () => { const h = ready(); return h ? makeVoice(h) : null; };

  function startAmbience() {
    const h = ready();
    if (!h || amb || !id.ambience || document.hidden) return;
    const { ctx } = h;
    const level = AMBIENCE_LEVEL * ambienceGain();
    if (level <= 0) return; // ambience volume at 0: build nothing
    const out = ctx.createGain(); out.gain.value = 0.0001; out.connect(h.music);
    out.gain.exponentialRampToValueAtTime(level, ctx.currentTime + 1.5);
    const nodes = [];
    (id.ambience.drone || []).forEach((n, i) => {
      const o = ctx.createOscillator(); o.type = id.ambience.pad ? "triangle" : "sawtooth"; o.frequency.value = midi(n); o.detune.value = i * 6;
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = id.ambience.pad ? 1200 : 420;
      o.connect(f); f.connect(out); o.start(); nodes.push(o);
    });
    if (id.ambience.wind || id.ambience.rain) {
      const s = ctx.createBufferSource(); s.buffer = noise(ctx); s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = id.ambience.rain ? "highpass" : "bandpass"; f.frequency.value = id.ambience.rain ? 2500 : 500; f.Q.value = 0.4;
      const g = ctx.createGain(); g.gain.value = id.ambience.rain ? 0.5 : 0.35;
      s.connect(f); f.connect(g); g.connect(out); s.start(); nodes.push(s);
    }
    if (id.ambience.hum) { const o = ctx.createOscillator(); o.frequency.value = 50; const g = ctx.createGain(); g.gain.value = 0.4; o.connect(g); g.connect(out); o.start(); nodes.push(o); }
    amb = { out, nodes };
  }
  function stopAmbience() {
    if (!amb || !H) return;
    const { ctx } = H, a = amb; amb = null;
    a.out.gain.cancelScheduledValues(ctx.currentTime);
    a.out.gain.setValueAtTime(Math.max(a.out.gain.value, 0.0001), ctx.currentTime);
    a.out.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    setTimeout(() => { a.nodes.forEach((n) => { try { n.stop(); } catch (e) { /* already stopped */ } }); a.out.disconnect(); }, 500);
  }
  const onPause = () => { stopAmbience(); stopMotor(); };
  const onLevel = (e) => {
    const g = e && e.detail && Number.isFinite(e.detail.gain) ? e.detail.gain : ambienceGain();
    if (amb && H) {
      if (g <= 0) return stopAmbience();
      amb.out.gain.cancelScheduledValues(H.ctx.currentTime);
      amb.out.gain.setTargetAtTime(AMBIENCE_LEVEL * g, H.ctx.currentTime, 0.08);
    } else if (g > 0 && wantAmbience) startAmbience();
  };
  let wantAmbience = false;
  window.addEventListener("crystal:ambience", onLevel);
  const onVis = () => (document.hidden ? onPause() : null);
  document.addEventListener("visibilitychange", onVis);
  document.addEventListener("pause", onPause); // Capacitor / Cordova app pause

  return {
    spinStart(reels = 5) {
      stopMotor();
      reelCount = reels;
      const v = voice(); if (!v) return;
      id.spin(v);
      motor = phys.reelMotor(id.motor, reels);
    },
    reelStop(r) {
      if (motor) { motor.reelStopped(); if (r >= reelCount - 1) motor = null; }
      const v = voice(); if (!v) return;
      phys.reelBrake(id.motor, r, reelCount);
      id.stop(v, r);
    },
    /** Outcome sound from the server result: only a net gain is celebrated. */
    outcome(result) {
      const v = voice(); if (!v) return;
      const bet = result.bet || 1, payout = result.payout || 0;
      if (payout > bet) {
        const x = payout / bet;
        id.win(v, x >= 20 ? 3 : x >= 5 ? 2 : x >= 2 ? 1 : 0);
      } else if (payout > 0) {
        v.tone(660, { d: 0.08, gain: 0.05 }); // neutral "returned" tick, no fanfare
      }
    },
    feature() { const v = voice(); v && id.feature && id.feature(v); },
    startAmbience() { wantAmbience = true; startAmbience(); },
    stopAmbience() { wantAmbience = false; stopAmbience(); },
    dispose() {
      stopAmbience();
      stopMotor();
      phys.stopAll();
      window.removeEventListener("crystal:ambience", onLevel);
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("pause", onPause);
      if (own && own.ctx.state === "running") own.ctx.suspend().catch(() => {});
    },
  };
}
