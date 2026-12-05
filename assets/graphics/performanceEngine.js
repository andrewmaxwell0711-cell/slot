// Crystal Casino V7 — adaptive performance controller (guide section 2), adapted:
//  * No requestAnimationFrame loop of its own. It is fed frame times by the 3D wheel's existing
//    render loop through ultraRenderer (one FPS loop; adaptive resolution stays in ultraRenderer).
//  * It owns preset changes (low/medium/high/ultra); ultraRenderer only scales resolution.
//  * Automatic changes are off when the player picked a preset in Settings (setAutomatic(false)),
//    never rise above `ceiling` (the device's Auto level) and never drop below `floor`.

export const LEVELS = ["low", "medium", "high", "ultra"];
const WINDOW = 120;          // frames per measurement window
const DOWN_AFTER_MS = 8000;  // min time between changes before stepping down
const UP_AFTER_MS = 20000;   // ... and before stepping up

export function createPerformanceEngine(graphics, initialQuality = "medium", options = {}) {
    let quality = LEVELS.includes(initialQuality) ? initialQuality : "medium";
    let automatic = options.automatic !== false;
    let ceiling = LEVELS.includes(options.ceiling) ? options.ceiling : "ultra";
    const floor = LEVELS.includes(options.floor) ? options.floor : "low";
    const now = options.now || (() => performance.now());
    let samples = [];
    let lastAdjustment = now();
    let slowWindows = 0, fastWindows = 0, fps = 0, disposed = false;

    function apply(level, reason) {
        if (!LEVELS.includes(level) || disposed) return;
        const changed = level !== quality;
        quality = level;
        samples = [];
        slowWindows = 0;
        fastWindows = 0;
        lastAdjustment = now();
        if (changed) {
            graphics.setQuality(level);
            options.onChange?.(level, reason);
        }
    }

    // deltaSec: seconds between two consecutive rendered frames (0 / huge gaps are ignored).
    function sample(deltaSec) {
        if (disposed || !(deltaSec > 0) || deltaSec >= 1) return;
        if (typeof document !== "undefined" && document.hidden) { samples = []; return; }
        samples.push(deltaSec * 1000);
        if (samples.length < WINDOW) return;
        const average = samples.reduce((a, b) => a + b, 0) / samples.length;
        samples = [];
        fps = Math.round(1000 / average);
        if (fps < 28) { slowWindows++; fastWindows = 0; }
        else if (fps > 55) { fastWindows++; slowWindows = 0; }
        else { slowWindows = 0; fastWindows = 0; }
        if (!automatic) return;
        const index = LEVELS.indexOf(quality);
        const elapsed = now() - lastAdjustment;
        if (elapsed > DOWN_AFTER_MS && slowWindows >= 2 && index > LEVELS.indexOf(floor)) {
            apply(LEVELS[index - 1], "slow");
        } else if (elapsed > UP_AFTER_MS && fastWindows >= 5 && index < LEVELS.indexOf(ceiling)) {
            apply(LEVELS[index + 1], "fast");
        }
    }

    return {
        sample,
        // Manual preset (Settings): the caller should also call setAutomatic(false).
        setQuality: (level) => apply(level, "manual"),
        setAutomatic(enabled) { automatic = Boolean(enabled); samples = []; slowWindows = 0; fastWindows = 0; },
        setCeiling(level) { if (LEVELS.includes(level)) ceiling = level; },
        getStats() { return { fps, quality, automatic, ceiling }; },
        // Kept for guide compatibility; there is no loop to start or stop.
        start() {},
        stop() { samples = []; },
        dispose() { disposed = true; samples = []; }
    };
}
