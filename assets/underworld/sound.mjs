// Underworld Empire sound: its own synthesised voices (no recordings), used by this game only.
// Film-noir palette: brushed snare and upright-bass thump on reel stops, vibraphone wins, muted-brass
// stingers for features, soft rain ambience. Everything runs through the casino's effects and music buses,
// so mute, the volume sliders and background suspension apply. A net loss makes no sound.

export function createUnderworldSound() {
  const host = () => (window.CrystalCasino && window.CrystalCasino.audioHost) || null;
  const ready = () => {
    const h = host();
    if (!h || h.silent()) return null;
    h.ensure();
    const ctx = h.context();
    if (!ctx || ctx.state === "closed") return null;
    return { ctx, sfx: h.sfxBus(), music: h.musicBus() };
  };
  let noise = null;
  const noiseBuffer = (ctx) => {
    if (noise && noise.sampleRate === ctx.sampleRate) return noise;
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) >>> 0; d[i] = (s / 4294967296) * 2 - 1; }
    return noise;
  };

  function tone(a, freq, { at = 0, d = 0.3, gain = 0.05, type = "sine", to = null, bus = a.sfx } = {}) {
    const t = a.ctx.currentTime + at;
    const o = a.ctx.createOscillator(), g = a.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + d + 0.02);
  }
  function hiss(a, { at = 0, d = 0.1, gain = 0.04, freq = 3000, q = 0.8, type = "bandpass", bus = a.sfx } = {}) {
    const t = a.ctx.currentTime + at;
    const s = a.ctx.createBufferSource(); s.buffer = noiseBuffer(a.ctx);
    const f = a.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
  }
  // vibraphone note: two partials with a slow tremolo
  function vibe(a, freq, at, gain) {
    tone(a, freq, { at, d: 1.1, gain, type: "sine" });
    tone(a, freq * 4, { at, d: 0.35, gain: gain * 0.25, type: "sine" });
  }

  let rain = null;
  return {
    spinStart() {
      const a = ready(); if (!a) return;
      hiss(a, { d: 0.35, gain: 0.03, freq: 1800, q: 0.6 });           // brushed snare sweep
      tone(a, 98, { d: 0.25, gain: 0.04, type: "triangle", to: 82 });
    },
    reelStop(r) {
      const a = ready(); if (!a) return;
      tone(a, 73 - r * 2, { d: 0.22, gain: 0.07, type: "sine", to: 55 }); // upright-bass thump
      hiss(a, { d: 0.05, gain: 0.05, freq: 4200, q: 2 });               // latch click
    },
    scatter() { const a = ready(); if (!a) return; vibe(a, 1046.5, 0, 0.035); vibe(a, 1318.5, 0.08, 0.03); },
    // Only for a real net win; size is payout / stake. A return below the stake gets a single quiet note.
    win(size, net) {
      const a = ready(); if (!a) return;
      if (net <= 0) { if (size > 0) vibe(a, 440, 0, 0.02); return; }
      const notes = size >= 20 ? [523.3, 659.3, 784, 987.8, 1174.7] : size >= 5 ? [523.3, 659.3, 784, 987.8] : [587.3, 740, 880];
      notes.forEach((n, i) => vibe(a, n, i * 0.09, 0.04));
    },
    freeSpins() {
      const a = ready(); if (!a) return;
      // muted-brass stinger: a rising minor-sixth figure
      [[392, 0], [622.3, 0.16], [784, 0.32]].forEach(([f, at]) => {
        tone(a, f, { at, d: 0.42, gain: 0.05, type: "sawtooth" });
        hiss(a, { at, d: 0.12, gain: 0.015, freq: f * 2, q: 4 });
      });
    },
    vault() { const a = ready(); if (!a) return; tone(a, 55, { d: 1.2, gain: 0.08, type: "sine", to: 41 }); hiss(a, { d: 0.6, gain: 0.03, freq: 600, q: 0.5 }); },
    jackpot() {
      const a = ready(); if (!a) return;
      [523.3, 659.3, 784, 1046.5, 1318.5, 1568].forEach((n, i) => vibe(a, n, i * 0.07, 0.05));
      [261.6, 329.6, 392].forEach((f) => tone(a, f, { at: 0.45, d: 1.4, gain: 0.04, type: "sawtooth" }));
    },
    startRain() {
      const a = ready(); if (!a || rain) return;
      const s = a.ctx.createBufferSource(); s.buffer = noiseBuffer(a.ctx); s.loop = true;
      const f = a.ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 1400;
      const g = a.ctx.createGain(); g.gain.value = 0.012;
      s.connect(f); f.connect(g); g.connect(a.music); s.start();
      rain = { s, g };
    },
    stopRain() { if (!rain) return; try { rain.s.stop(); } catch (e) { /* already stopped */ } rain = null; },
  };
}
