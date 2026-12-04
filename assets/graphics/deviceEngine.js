// Crystal Casino V7 — device detection (guide section 1, "deviceDetect.js").
// The guide's detectDevice() is folded into the existing Auto preset: the facts come from
// CrystalSettings.deviceEnv() (one cached WebGL2 probe) and the quality from
// CrystalSettings.resolveGraphics("auto"), so Auto, Settings and the 3D wheel always agree.
// Policy kept from earlier versions: phones top out at Medium and Ultra is player-only.

const LEVEL_TEXTURE = { low: 512, medium: 512, high: 1024, ultra: 2048 };

export function detectDevice() {
    const S = window.CrystalSettings;
    const env = S?.deviceEnv ? S.deviceEnv() : { coarse: false, cores: 4, memory: 4, webgl2: true, maxTextureSize: 4096, saveData: false };
    const quality = S?.resolveGraphics ? S.resolveGraphics("auto", env) : "medium";
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    return {
        mobile: !!env.coarse,
        memory: env.memory,
        cores: env.cores,
        pixelRatio: window.devicePixelRatio || 1,
        webgl2: env.webgl2 !== false,
        maxTextureSize: env.maxTextureSize || 0,
        reducedMotion,
        reducedData: !!env.saveData,
        quality,
        renderer: env.webgl2 === false ? "svg" : "webgl",
        targetFPS: quality === "low" ? 30 : 60,
        textureResolution: LEVEL_TEXTURE[quality] || 512
    };
}
