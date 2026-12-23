/* Crystal Casino v12 settings. Pure helpers, safe to test in Node. */
(function (root) {
  const KEY = "crystal-casino-settings-v12";
  const DEFAULTS = {
    master: 70,
    sfx: true,
    sfxVolume: 70,
    music: true,
    musicVolume: 55,
    haptics: true,
    ambience: false, // V8: quiet table-room tone, off by default
    ambienceVolume: 40, // V65: level of the table room tone and each slot's background atmosphere
    reduceEffects: false,
    graphics: "auto",
    artStyle: "auto", // V12: "auto" (Premium; Crystal flat on Low / Save-Data), "premium" or "flat"
    language: "auto", // i18n: "auto" (device language) or en | es | pt-BR | de
    gemShowcase: true, // V14: decorative 3D preview under Crystal Slots; off skips it
  };
  // 3D graphics presets (roulette). "auto" resolves per device; see resolveGraphics().
  const GRAPHICS = ["auto", "low", "medium", "high", "ultra"];
  const ART_STYLES = ["auto", "premium", "flat"];

  function clamp(n, lo, hi) {
    n = Number(n);
    if (!Number.isFinite(n)) return lo;
    return Math.min(hi, Math.max(lo, n));
  }

  function osReduce(matchMedia) {
    try {
      const mm = matchMedia || (root.matchMedia && root.matchMedia.bind(root));
      return !!(mm && mm("(prefers-reduced-motion: reduce)").matches);
    } catch (e) {
      return false;
    }
  }

  function load(raw, opts) {
    let data = {};
    if (typeof raw === "string") {
      try { data = JSON.parse(raw) || {}; } catch (e) { data = {}; }
    } else if (raw && typeof raw === "object") {
      data = raw;
    } else if (root.localStorage) {
      try { data = JSON.parse(root.localStorage.getItem(KEY) || "{}") || {}; } catch (e) { data = {}; }
    }
    const out = Object.assign({}, DEFAULTS, data);
    out.master = clamp(out.master, 0, 100);
    out.sfxVolume = clamp(out.sfxVolume != null ? out.sfxVolume : out.master, 0, 100);
    out.musicVolume = clamp(out.musicVolume, 0, 100);
    out.sfx = out.sfx !== false;
    out.music = out.music !== false;
    out.haptics = out.haptics !== false;
    out.ambience = out.ambience === true;
    out.ambienceVolume = clamp(out.ambienceVolume, 0, 100);
    out.reduceEffects = !!out.reduceEffects;
    out.graphics = GRAPHICS.indexOf(out.graphics) >= 0 ? out.graphics : "auto";
    out.artStyle = ART_STYLES.indexOf(out.artStyle) >= 0 ? out.artStyle : "auto";
    out.gemShowcase = out.gemShowcase !== false;
    out.language = ["auto", "en", "es", "pt-BR", "de"].indexOf(out.language) >= 0 ? out.language : "auto";
    const preferred = opts && Object.prototype.hasOwnProperty.call(opts, "osReduce")
      ? !!opts.osReduce
      : osReduce();
    if (!Object.prototype.hasOwnProperty.call(data, "reduceEffects") && preferred) {
      out.reduceEffects = true;
    }
    return out;
  }

  function save(state, storage) {
    const payload = load(state, { osReduce: false });
    payload.reduceEffects = !!(state && state.reduceEffects);
    try {
      const store = storage || (root.localStorage || null);
      if (store && store.setItem) store.setItem(KEY, JSON.stringify(payload));
    } catch (e) { /* ignore quota / private mode */ }
    return payload;
  }

  function effectsOn(state, opts) {
    const st = state || load(undefined, opts);
    const preferred = opts && Object.prototype.hasOwnProperty.call(opts, "osReduce")
      ? !!opts.osReduce
      : osReduce();
    return !st.reduceEffects && !preferred;
  }

  // Device facts used by Auto. Pure when `env` is passed (tests); reads the browser otherwise.
  // V7: folds in the guide's detectDevice() signals (WebGL2, max texture size, Save-Data).
  let glProbe = null;
  function probeGL() {
    if (glProbe) return glProbe;
    glProbe = { webgl2: true, maxTextureSize: 8192 };
    try {
      if (!root.document || !root.document.createElement) return glProbe;
      const canvas = root.document.createElement("canvas");
      const gl = canvas.getContext("webgl2");
      glProbe = { webgl2: !!gl, maxTextureSize: gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0 : 0 };
      const lose = gl && gl.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext(); // release the probe context straight away
    } catch (e) { /* keep defaults */ }
    return glProbe;
  }
  function deviceEnv() {
    const env = { coarse: false, minScreen: 9999, cores: 8, memory: 8, webgl2: true, maxTextureSize: 8192, saveData: false };
    try {
      env.coarse = !!(root.matchMedia && root.matchMedia("(pointer: coarse)").matches);
      if (root.screen) env.minScreen = Math.min(root.screen.width || 9999, root.screen.height || 9999);
      if (root.navigator) {
        env.cores = root.navigator.hardwareConcurrency || 8;
        env.memory = root.navigator.deviceMemory || 8;
        env.saveData = !!(root.navigator.connection && root.navigator.connection.saveData);
      }
      Object.assign(env, probeGL());
    } catch (e) { /* defaults */ }
    return env;
  }

  // Auto: phones get Low (4 cores / 3 GB or less) or Medium; desktops get High
  // (Medium on very weak machines). Ultra is only ever chosen by the player.
  // V7 detectDevice signals: no WebGL2, Save-Data or a GPU texture limit under 4096 -> Low.
  function resolveGraphics(pref, env) {
    if (pref && pref !== "auto" && GRAPHICS.indexOf(pref) > 0) return pref;
    const e = Object.assign({ coarse: false, minScreen: 9999, cores: 8, memory: 8, webgl2: true, maxTextureSize: 8192, saveData: false }, env || deviceEnv());
    if (e.webgl2 === false || e.saveData || (e.maxTextureSize > 0 && e.maxTextureSize < 4096)) return "low";
    const phone = e.coarse || e.minScreen < 820;
    const weak = e.cores <= 4 || e.memory <= 3;
    if (phone) return weak ? "low" : "medium";
    return e.cores <= 2 || e.memory <= 2 ? "medium" : "high";
  }

  // V7: does the saved preference let the performance engine change presets on its own?
  function graphicsAutomatic(pref) {
    return !pref || pref === "auto" || GRAPHICS.indexOf(pref) <= 0;
  }

  // V12: which art set the player sees. An explicit choice always wins. Automatic is Premium, except
  // that Save-Data and the Low graphics preset (chosen or resolved by Auto) use the light Crystal flat set.
  function resolveArtStyle(state, env) {
    const st = state && typeof state === "object" ? state : { artStyle: state };
    const pref = ART_STYLES.indexOf(st.artStyle) >= 0 ? st.artStyle : "auto";
    if (pref !== "auto") return pref;
    const e = Object.assign({ coarse: false, minScreen: 9999, cores: 8, memory: 8, webgl2: true, maxTextureSize: 8192, saveData: false }, env || deviceEnv());
    if (e.saveData) return "flat";
    return resolveGraphics(st.graphics || "auto", e) === "low" ? "flat" : "premium";
  }

  // V65: multiplier for ambience beds. The default (40) keeps the levels the games were mixed at;
  // 0 is silent and 100 is 2.5x. Ambience also stays on the music bus, so the Music volume and mute apply.
  function ambienceGain(state) {
    const st = state || load();
    return clamp(st.ambienceVolume, 0, 100) / 40;
  }

  const api = { ambienceGain, KEY, DEFAULTS, GRAPHICS, ART_STYLES, resolveArtStyle, clamp, osReduce, load, save, effectsOn, deviceEnv, resolveGraphics, graphicsAutomatic };
  root.CrystalSettings = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
