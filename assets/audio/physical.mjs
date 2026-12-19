// V65 physical sound models. Original, synthesised at runtime with WebAudio (no recordings, nothing to
// download; the only buffer is a shared 1 s noise buffer).
//
// Each sound is built the way the real object makes it:
//  * impacts (clay chips, the ball on metal deflectors and pocket frets, reel brakes) are modal: a short
//    noise transient exciting a few inharmonic resonances that decay at their own rates;
//  * friction (a card sliding off the shoe, the ball rolling on the track, reel motors) is filtered noise
//    whose band and level follow the object's speed.
//
// Honesty rules: nothing here knows or receives a game outcome. The roulette model follows the wheel
// animation's fixed 5.2 s timeline (same bounces on every spin, whichever pocket wins); reel motors follow
// the reels' fixed stop cadence. Win and loss cues stay in the callers, which only celebrate a net gain.

export const MAX_VOICES = 64;

let noiseBuf = null;
function noise(ctx) {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

const jitter = (v, amount) => v * (1 + (Math.random() * 2 - 1) * amount);

// ------------------------------------------------------------------ roulette timeline (pure, tested)
// Mirrors the wheel animation in casino.js (spinRoulette): ball eased with easeOutCubic over `dur`,
// leaves the track at t = 0.62, bounces |sin(5πu)| until t = 0.86, rests at t = 1.
export const ROULETTE = { leave: 0.62, bounceEnd: 0.86, bounces: 5 };

/** Ball revolutions per second at normalised time t (derivative of easeOutCubic over the spin). */
export function ballRate(t, revs, durS) { const u = Math.min(1, Math.max(0, t)); return (3 * (1 - u) * (1 - u) * revs) / durS; }

/** Impact times (0..1 of the spin) and strengths: deflector hit, pocket bounces, then the settle rattle. */
export function rouletteImpacts() {
  const { leave, bounceEnd, bounces } = ROULETTE;
  const span = 1 - leave;
  const out = [{ t: leave + 0.012, kind: "deflector", s: 1 }];
  for (let k = 1; k < bounces; k++) {
    const t = leave + (span * k) / bounces;
    if (t >= bounceEnd) break;
    out.push({ t, kind: "fret", s: Math.pow(0.62, k) });
  }
  // small rattle as the ball loses its last energy in the pocket
  [0.885, 0.915, 0.94, 0.958].forEach((t, i) => out.push({ t, kind: "rattle", s: 0.22 * Math.pow(0.6, i) }));
  return out;
}

// ------------------------------------------------------------------ voices
export function createPhysical(getHost) {
  const live = new Set();
  const H = () => {
    const h = getHost();
    if (!h || !h.ctx || h.silent() || h.ctx.state === "closed") return null;
    if (h.ctx.state === "suspended") h.ctx.resume().catch(() => {});
    return h;
  };
  const track = (src, nodes) => {
    live.add(src);
    src.onended = () => { live.delete(src); for (const n of nodes) { try { n.disconnect(); } catch (e) { /* gone */ } } };
  };
  const full = () => live.size >= MAX_VOICES;

  // One decaying resonance.
  function mode(h, out, t, f, decay, amp) {
    const { ctx } = h;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp), t + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + decay + 0.02);
    track(o, [o, g]);
  }
  // Filtered noise burst; optional sweep of the band centre.
  function burst(h, out, t, { dur, freq, to = null, q = 1, type = "bandpass", gain, attack = 0.001 }) {
    const { ctx } = h;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise(ctx);
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.02);
    track(s, [s, f, g]);
  }
  function output(h, pan = 0, level = 1) {
    const { ctx } = h;
    const g = ctx.createGain(); g.gain.value = level;
    if (ctx.createStereoPanner && pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(h.sfx); }
    else g.connect(h.sfx);
    return g;
  }
  // Modal impact: transient + resonances. partials: [[freq, decay s, amp], ...]
  function impact(h, t, partials, { click = 0.4, clickFreq = 3500, clickQ = 1.2, gain = 0.1, pan = 0, spread = 0.03 } = {}) {
    const out = output(h, pan, gain);
    if (click) burst(h, out, t, { dur: 0.012, freq: clickFreq, q: clickQ, gain: click });
    for (const [f, d, a] of partials) mode(h, out, t, jitter(f, spread), d, a);
  }

  const voices = {
    /** Clay composition chip landing on felt / on another chip. */
    chip(pan = 0) {
      const h = H(); if (!h || full()) return;
      const t = h.ctx.currentTime + 0.005;
      impact(h, t, [[2950, 0.05, 0.7], [4700, 0.035, 0.45], [6900, 0.022, 0.25]], { click: 0.5, clickFreq: 4200, gain: 0.11, pan, spread: 0.05 });
      // settles against the stack a moment later, softer
      impact(h, t + jitter(0.032, 0.25), [[3150, 0.03, 0.5], [5100, 0.02, 0.3]], { click: 0.25, clickFreq: 5000, gain: 0.05, pan, spread: 0.05 });
    },
    /** A card slides out of the shoe across the felt and lands. */
    cardDeal(pan = 0) {
      const h = H(); if (!h || full()) return;
      const t = h.ctx.currentTime + 0.005, out = output(h, pan, 0.12);
      const slide = jitter(0.085, 0.15);
      burst(h, out, t, { dur: slide, freq: 1600, to: 4200, q: 0.9, gain: 0.35, attack: slide * 0.6 });
      burst(h, out, t + slide, { dur: 0.03, freq: 2600, type: "highpass", gain: 0.55 });
      mode(h, out, t + slide, 170, 0.045, 0.25); // the felt-damped thump of the card landing
    },
    /** Turning a card face up: a quick paper snap. */
    cardFlip(pan = 0) {
      const h = H(); if (!h || full()) return;
      const t = h.ctx.currentTime + 0.005, out = output(h, pan, 0.11);
      burst(h, out, t, { dur: 0.05, freq: 4200, to: 1500, q: 1.4, gain: 0.45 });
      burst(h, out, t + 0.045, { dur: 0.022, freq: 3200, type: "highpass", gain: 0.6 });
    },
    /**
     * Roulette spin following the wheel animation: rotor rumble, the ball rolling on the track (band and
     * level follow its speed, with a once-per-revolution swell), the deflector hit, pocket bounces and the
     * final rattle. The pocket settle itself is ballSettle(), played when the animation lands.
     */
    roulette(durMs = 5200, revs = 7.5) {
      const h = H(); if (!h) return;
      const { ctx } = h, d = durMs / 1000, t0 = ctx.currentTime + 0.01;
      const N = 48;
      // rotor: low rumble that slowly decays across the spin
      {
        const out = output(h, 0, 1), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = noise(ctx); s.loop = true;
        f.type = "lowpass"; f.frequency.value = 170;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.4);
        g.gain.setTargetAtTime(0.012, t0 + 0.5, d * 0.45); g.gain.setTargetAtTime(0.0001, t0 + d, 0.25);
        s.connect(f); f.connect(g); g.connect(out); s.start(t0); s.stop(t0 + d + 1.2);
        track(s, [s, f, g, out]);
      }
      // ball roll on the track, until it leaves at ROULETTE.leave
      {
        const leaveS = d * ROULETTE.leave;
        const out = output(h, 0, 1), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        const swell = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
        s.buffer = noise(ctx); s.loop = true;
        f.type = "bandpass"; f.Q.value = 2.2;
        const fc = new Float32Array(N), lv = new Float32Array(N), rate = new Float32Array(N);
        const v0 = ballRate(0, revs, d);
        for (let i = 0; i < N; i++) {
          const t = (i / (N - 1)) * ROULETTE.leave;
          const v = ballRate(t, revs, d) / v0; // 1 -> slower
          fc[i] = 700 + 2100 * v;
          lv[i] = 0.02 + 0.1 * v;
          rate[i] = Math.max(0.3, ballRate(t, revs, d));
        }
        f.frequency.setValueCurveAtTime(fc, t0, leaveS);
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(lv[0], t0 + 0.12);
        g.gain.setValueCurveAtTime(lv, t0 + 0.13, leaveS - 0.13);
        g.gain.setTargetAtTime(0.0001, t0 + leaveS + 0.002, 0.04); // after the curve ends (no overlap)
        lfo.frequency.setValueCurveAtTime(rate, t0, leaveS); depth.gain.value = 0.35; swell.gain.value = 0.75;
        lfo.connect(depth); depth.connect(swell.gain);
        s.connect(f); f.connect(swell); swell.connect(g); g.connect(out);
        s.start(t0); lfo.start(t0); s.stop(t0 + leaveS + 0.4); lfo.stop(t0 + leaveS + 0.4);
        track(s, [s, f, g, swell, depth, out]); track(lfo, [lfo]);
      }
      for (const e of rouletteImpacts()) {
        const t = t0 + e.t * d, pan = (Math.random() - 0.5) * 0.3;
        if (e.kind === "deflector") impact(h, t, [[2350, 0.09, 0.8], [3900, 0.06, 0.5], [6100, 0.035, 0.3]], { click: 0.7, clickFreq: 5200, gain: 0.12, pan });
        else impact(h, t, [[1650, 0.05, 0.7], [2750, 0.035, 0.45], [4300, 0.02, 0.25]], { click: 0.6, clickFreq: 3800, gain: 0.12 * e.s, pan, spread: 0.06 });
      }
    },
    /** Ball comes to rest in its pocket (played by the caller when the wheel animation lands). */
    ballSettle() {
      const h = H(); if (!h || full()) return;
      const t = h.ctx.currentTime + 0.005;
      impact(h, t, [[1500, 0.04, 0.6], [2600, 0.03, 0.35]], { click: 0.35, clickFreq: 3000, gain: 0.07 });
      impact(h, t + 0.07, [[1550, 0.03, 0.5]], { click: 0.2, clickFreq: 3000, gain: 0.03 });
    },
    /** Keno ball dropping out of the blower into the rack. */
    kenoBall(pan = 0) {
      const h = H(); if (!h || full()) return;
      const t = h.ctx.currentTime + 0.005, out = output(h, pan, 0.1);
      burst(h, out, t, { dur: 0.12, freq: 900, to: 2400, q: 1.1, gain: 0.3, attack: 0.07 });
      impact(h, t + 0.12, [[820, 0.08, 0.6], [1900, 0.05, 0.3]], { click: 0.3, clickFreq: 2500, gain: 0.08, pan });
    },
  };

  /**
   * Reel motor for a spin: a loop whose character is per game (kind), quieter as each reel stops,
   * silent after the last. Returns { reelStopped(), stop() }.
   */
  function reelMotor(kind, reels) {
    const h = H(); if (!h) return { reelStopped() {}, stop() {} };
    const { ctx } = h, t = ctx.currentTime + 0.005;
    const spec = MOTORS[kind] || MOTORS.mechanical;
    const out = output(h, 0, 1), g = ctx.createGain(), f = ctx.createBiquadFilter(), am = ctx.createGain();
    const s = ctx.createBufferSource(); s.buffer = noise(ctx); s.loop = true;
    f.type = spec.type; f.frequency.value = spec.freq; f.Q.value = spec.q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(spec.gain, t + 0.12);
    am.gain.value = 1 - spec.click;
    const nodes = [s, f, g, am, out];
    let lfo = null;
    if (spec.click > 0) {
      // symbols passing the window: a pulse train at the symbol rate
      lfo = ctx.createOscillator(); lfo.type = "square"; lfo.frequency.value = spec.rate;
      const dg = ctx.createGain(); dg.gain.value = spec.click; lfo.connect(dg); dg.connect(am.gain); nodes.push(dg);
      lfo.start(t);
    }
    let hum = null;
    if (spec.hum) {
      hum = ctx.createOscillator(); hum.type = "triangle"; hum.frequency.setValueAtTime(spec.hum, t);
      if (spec.humTo) hum.frequency.exponentialRampToValueAtTime(spec.humTo, t + 0.6);
      const hg = ctx.createGain(); hg.gain.value = 0.25; hum.connect(hg); hg.connect(g); nodes.push(hg);
      hum.start(t);
    }
    s.connect(f); f.connect(am); am.connect(g); g.connect(out); s.start(t);
    let left = Math.max(1, reels), done = false;
    const end = () => {
      if (done) return; done = true;
      const n = ctx.currentTime;
      g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0.0001, n, 0.03);
      for (const src of [s, lfo, hum]) if (src) { try { src.stop(n + 0.25); } catch (e) { /* stopped */ } }
    };
    track(s, nodes); if (lfo) track(lfo, [lfo]); if (hum) track(hum, [hum]);
    return {
      reelStopped() {
        if (done) return;
        left--;
        if (left <= 0) return end();
        const n = ctx.currentTime;
        g.gain.setTargetAtTime(spec.gain * (left / reels), n, 0.02);
      },
      stop: end,
    };
  }

  /** Reel brake: the solenoid drops the stop arm into the reel's notch. */
  function reelBrake(kind, r = 0, reels = 5) {
    const h = H(); if (!h || full()) return;
    const pan = reels > 1 ? ((r / (reels - 1)) * 2 - 1) * 0.5 : 0;
    const t = h.ctx.currentTime + 0.003;
    const spec = MOTORS[kind] || MOTORS.mechanical;
    impact(h, t, spec.brake, { click: spec.brakeClick, clickFreq: 2800, gain: spec.brakeGain, pan, spread: 0.04 });
  }

  function stopAll() { for (const s of live) { try { s.stop(); } catch (e) { /* ended */ } } live.clear(); }

  return { ...voices, reelMotor, reelBrake, stopAll, activeVoices: () => live.size };
}

// Per-game reel mechanics (V65 sound identities): the spinning reels and their brakes.
export const MOTORS = {
  // Lucky 777: electro-mechanical three-reel; clicky symbol detents and a hard brake arm.
  mechanical: { type: "bandpass", freq: 1500, q: 1.6, gain: 0.05, click: 0.75, rate: 19, hum: 95, brake: [[118, 0.14, 0.9], [310, 0.07, 0.5], [2300, 0.03, 0.35]], brakeClick: 0.5, brakeGain: 0.16 },
  // Pharaoh's Fortune: heavy stone drums grinding.
  stone: { type: "lowpass", freq: 420, q: 0.8, gain: 0.07, click: 0.25, rate: 11, hum: 55, brake: [[82, 0.2, 1], [205, 0.09, 0.4]], brakeClick: 0.3, brakeGain: 0.15 },
  // Crown Jewels: glass cylinders, a high airy whir.
  glass: { type: "bandpass", freq: 5200, q: 2.5, gain: 0.025, click: 0.3, rate: 22, hum: 0, brake: [[1900, 0.12, 0.6], [3100, 0.08, 0.4], [5300, 0.05, 0.25]], brakeClick: 0.25, brakeGain: 0.07 },
  // Underworld Empire: a vintage film projector's shutter clatter (noir cinema), light latch on stop.
  projector: { type: "bandpass", freq: 2300, q: 1.3, gain: 0.04, click: 0.6, rate: 24, hum: 0, brake: [[1250, 0.05, 0.6], [2900, 0.03, 0.35]], brakeClick: 0.45, brakeGain: 0.09 },
  // Reactor X: magnetic turbine spinning up.
  turbine: { type: "bandpass", freq: 2400, q: 3, gain: 0.03, click: 0, rate: 0, hum: 120, humTo: 340, brake: [[140, 0.09, 0.8], [520, 0.05, 0.35]], brakeClick: 0.45, brakeGain: 0.12 },
};

/** Adapter for the app-wide host exposed by app.js (CrystalCasino.audioHost). */
export function appHost(audioHost) {
  return () => {
    if (!audioHost || !audioHost.context) return null;
    try { audioHost.ensure && audioHost.ensure(); } catch (e) { /* unavailable */ }
    const ctx = audioHost.context(), sfx = audioHost.sfxBus && audioHost.sfxBus();
    return ctx && sfx ? { ctx, sfx, silent: () => !!(audioHost.silent && audioHost.silent()) || document.hidden } : null;
  };
}
