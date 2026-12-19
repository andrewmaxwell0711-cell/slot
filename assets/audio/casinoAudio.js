// Crystal Casino V8 audio, merged into the app's single audio engine (from the V8 pack).
// Presentation only: it never decides or reveals an outcome, and the same neutral 'result'
// sound plays for wins, losses and pushes (no win fanfares, no outcome-dependent volume).
//
// One audio instance app-wide: this module does NOT create an AudioContext. It builds on the
// context and buses owned by app.js (CrystalCasino.audioHost), so the header mute/volume
// controls, the Settings screen and the hidden-tab pause all drive it. Effects go through the
// SFX bus, the optional room-tone ambience through the music bus.
//
// Names from the pack: chip, card, wheelTick, ball, reelStop, kenoBall, button, result.
// The app already had richer equivalents for five of them (same bus, same controls), so those
// are delegated rather than duplicated:  chip, card -> cardDeal, wheelTick, reelStop -> stop,
// button -> click.  The pack's voices are used for ball, kenoBall and result (and for any name
// the host lacks).

// V65: ball and kenoBall now use the physical models patched onto the host's sfx (crystalAudio.js).
const ALIAS = { chip: "chip", card: "cardDeal", wheelTick: "wheelTick", reelStop: "stop", button: "click", ball: "ballSettle", kenoBall: "kenoBall" };
const MAX_VOICES = 48;
const ROOM_LEVEL = 0.055;
// V65: Settings > Ambience volume (1 = the level this was mixed at).
const ambienceGain = () => { try { return window.CrystalSettings && window.CrystalSettings.ambienceGain ? window.CrystalSettings.ambienceGain() : 1; } catch (e) { return 1; } };

export function createCasinoAudio(host) {
    let disposed = false;
    let noise = null;
    let room = null;
    let ambienceWanted = false;
    const voices = new Set();

    const ctx = () => host?.context?.() || null;
    const live = () => !disposed && !!host && !host.silent?.() && ctx()?.state === "running" && !document.hidden;

    function noiseBuffer(c) {
        if (noise && noise.sampleRate === c.sampleRate) return noise;
        noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return noise;
    }

    // One short enveloped oscillator / noise burst into the SFX bus.
    function voice({ frequency = 440, end = frequency, duration = 0.1, volume = 0.12, type = "sine", pan = 0, delay = 0, filter = 1800, random = false } = {}) {
        if (!live() || voices.size >= MAX_VOICES) return;
        const c = ctx(), bus = host.sfxBus();
        if (!bus) return;
        const t = c.currentTime + delay;
        const source = random ? c.createBufferSource() : c.createOscillator();
        const gain = c.createGain();
        const eq = c.createBiquadFilter();
        if (random) {
            source.buffer = noiseBuffer(c);
        } else {
            source.type = type;
            source.frequency.setValueAtTime(frequency, t);
            source.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + duration);
        }
        eq.type = "lowpass";
        eq.frequency.value = filter;
        source.connect(eq);
        eq.connect(gain);
        const panner = c.createStereoPanner?.();
        if (panner) { gain.connect(panner); panner.pan.value = Math.max(-1, Math.min(1, pan)); panner.connect(bus); }
        else gain.connect(bus);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        voices.add(source);
        source.onended = () => { voices.delete(source); source.disconnect(); eq.disconnect(); gain.disconnect(); panner?.disconnect(); };
        source.start(t);
        source.stop(t + duration + 0.02);
    }

    const PACK = {
        chip: (pan) => voice({ frequency: 1500, end: 450, duration: 0.07, volume: 0.13, type: "triangle", pan }),
        card: (pan) => voice({ random: true, filter: 3500, duration: 0.12, volume: 0.09, pan }),
        wheelTick: (pan) => voice({ frequency: 1000, end: 300, duration: 0.045, volume: 0.07, pan }),
        ball: (pan) => voice({ frequency: 2100, end: 700, duration: 0.08, volume: 0.11, pan }),
        reelStop: (pan) => voice({ frequency: 160, end: 65, duration: 0.13, type: "triangle", pan }),
        kenoBall: (pan) => voice({ frequency: 650, end: 240, duration: 0.12, pan }),
        result: (pan) => voice({ frequency: 440, duration: 0.18, volume: 0.07, pan }),
        button: (pan) => voice({ frequency: 520, end: 380, duration: 0.06, volume: 0.05, pan }),
    };

    function play(name, pan = 0) {
        if (disposed || !host) return;
        try {
            const alias = ALIAS[name];
            if (alias && host.sfx && typeof host.sfx[alias] === "function") { host.sfx[alias](); return; }
            if (PACK[name]) PACK[name](pan);
        } catch (error) { /* sound must never break play */ }
    }

    // Quiet filtered-noise room tone on the music bus (so the music controls and mute drive it).
    function startAmbience() {
        ambienceWanted = true;
        const c = ctx(), bus = host?.musicBus?.();
        if (!c || !bus || room || !live()) return;
        const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
        source.buffer = noiseBuffer(c);
        source.loop = true;
        filter.type = "lowpass";
        filter.frequency.value = 220;
        gain.gain.value = ROOM_LEVEL * ambienceGain();
        source.connect(filter); filter.connect(gain); gain.connect(bus);
        source.start();
        room = { source, filter, gain };
    }
    function stopAmbience() {
        ambienceWanted = false;
        if (!room) return;
        try { room.source.stop(); } catch (e) { /* already stopped */ }
        room.source.disconnect(); room.filter.disconnect(); room.gain.disconnect();
        room = null;
    }
    // Settings screen switch (default off). Starts once the context is running.
    function setAmbience(on) {
        if (on) { host?.ensure?.(); startAmbience(); }
        else stopAmbience();
    }
    // The context resumes asynchronously after the first gesture / when the tab returns.
    function onVisible() { if (!document.hidden && ambienceWanted) setTimeout(startAmbience, 250); }
    document.addEventListener("visibilitychange", onVisible);
    function onLevel(e) {
        const c = ctx();
        if (!room || !c) return;
        const g = e && e.detail && Number.isFinite(e.detail.gain) ? e.detail.gain : ambienceGain();
        room.gain.gain.setTargetAtTime(ROOM_LEVEL * g, c.currentTime, 0.08);
    }
    window.addEventListener("crystal:ambience", onLevel);

    async function dispose() {
        if (disposed) return;
        disposed = true;
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("crystal:ambience", onLevel);
        stopAmbience();
        for (const s of voices) { try { s.stop(); } catch (e) { /* ended */ } }
        voices.clear();
        // The AudioContext belongs to the app (app.js); it is intentionally left open.
    }

    return { play, startAmbience, stopAmbience, setAmbience, isAmbienceOn: () => !!room, dispose, names: Object.keys(PACK) };
}
