// Crystal Casino V7 — WebGL crash recovery (guide section 8).
// On context loss the caller falls back to the SVG wheel (which casino.js keeps in sync with the
// server result); on restore it rebuilds the 3D wheel. Remove the listeners (dispose) before the
// renderer is torn down so a deliberate forceContextLoss() is not treated as a crash.

export function attachGPURecovery(renderer, fallback, restore) {
    const canvas = renderer.domElement;
    let lost = false;

    function onLost(event) {
        event.preventDefault(); // allow the browser to restore the context later
        lost = true;
        console.warn("Graphics context lost; showing the 2D wheel.");
        try { fallback?.(); } catch (error) { console.error("Graphics fallback failed", error); }
    }

    async function onRestored() {
        try {
            await restore?.();
            lost = false;
        } catch (error) {
            console.error("Graphics restoration failed", error);
            try { fallback?.(); } catch (_) { /* already on the 2D wheel */ }
        }
    }

    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    return {
        isLost() { return lost; },
        dispose() {
            canvas.removeEventListener("webglcontextlost", onLost);
            canvas.removeEventListener("webglcontextrestored", onRestored);
        }
    };
}
