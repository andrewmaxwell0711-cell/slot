// Crystal Casino V14 bridge (ES module, window.CrystalPreview).
// Decorative 3-drum gem showcase under Crystal Slots. Never a result display:
//  * setSymbols runs only after the server result is on the reels, and only when that spin paid
//    more than the total bet. Losses, pushes and the pre-result / in-flight state stay idle
//    (neutral charcoal). The pack's "unknown → diamond" default is not used.
//  * Explicit map of the 7 paying server gem ids onto the pack's 6 colours; wild / scatter /
//    shard / coin / greentea are never sent. citrine and topaz both use gold (the only shared
//    colour; both are warm yellow-orange gems) and that is documented, not a fallback.
//  * Skipped on reduced motion, Save-Data, Low, no WebGL, themed slots, a Settings opt-out, or
//    when the V9 lobby / 3D roulette already has a live canvas. Disposed on navigation.
import { mountRenderer, PALETTE } from "./renderer.mjs";
import { attachGPURecovery } from "../graphics/gpuRecovery.js";

export const GEM_COLOUR = {
    ruby: "ruby",
    emerald: "emerald",
    sapphire: "sapphire",
    amethyst: "amethyst",
    quartz: "diamond",
    citrine: "gold",
    topaz: "gold",
};

const HOST_ID = "slot-gem-showcase";
let handle = null, recovery = null, pending = 0, lastColours = [];

function settings() {
    try { return window.CrystalSettings ? window.CrystalSettings.load() : {}; } catch (e) { return {}; }
}

// Why the showcase is skipped (null = go ahead). Exported for tests / QA.
export function previewSkipReason() {
    const html = document.documentElement;
    const S = window.CrystalSettings;
    const st = settings();
    if (st.gemShowcase === false) return "off";
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || html.classList.contains("reduce-motion")) return "reduced-motion";
    if (S && S.effectsOn && !S.effectsOn(st)) return "reduced-motion";
    if (navigator.connection?.saveData) return "save-data";
    if (S && S.resolveGraphics && resolveQuality() === "low") return "low-preset";
    const theme = document.body && document.body.getAttribute("data-slot-theme");
    if (theme && theme !== "crystal") return "themed-slots";
    if (!document.body.classList.contains("view-slots") && !html.classList.contains("view-slots")) return "not-slots";
    if (document.querySelector(".crystal-lobby-canvas, .premium-wheel-canvas")) return "other-webgl";
    return null;
}

// Phone Medium cap: Auto never gives phones High/Ultra; we also cap an explicit High/Ultra on a
// phone so this decorative canvas cannot outrank the 3D wheel's policy.
export function resolveQuality() {
    const S = window.CrystalSettings;
    const st = settings();
    const env = S && S.deviceEnv ? S.deviceEnv() : {};
    let q = S && S.resolveGraphics ? S.resolveGraphics(st.graphics, env) : "medium";
    const phone = !!(env.coarse || (env.minScreen && env.minScreen < 820));
    if (phone && (q === "high" || q === "ultra")) q = "medium";
    return q;
}

function otherWebGL() { return !!document.querySelector(".crystal-lobby-canvas, .premium-wheel-canvas"); }

function hide(host) { if (host) { host.hidden = true; host.replaceChildren(); } }

async function mount() {
    dispose(true, true);
    const token = ++pending;
    const host = document.getElementById(HOST_ID);
    if (!host) return false;
    const skip = previewSkipReason();
    if (skip) { hide(host); return false; }
    hide(host);
    await new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 200)));
    if (token !== pending) return false;
    if (previewSkipReason() || otherWebGL()) { hide(host); return false; }
    const probe = document.createElement("canvas");
    if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) { hide(host); return false; }
    const q = resolveQuality();
    if (q === "low") { hide(host); return false; }
    let r;
    try {
        r = mountRenderer(host, {
            quality: q,
            automatic: !!(window.CrystalSettings && window.CrystalSettings.graphicsAutomatic(settings().graphics)),
            ceiling: q,
            onError: () => { /* silent fallback: the reels stay */ }
        });
    } catch (e) { hide(host); return false; }
    if (token !== pending) { try { r && r.dispose(); } catch (e) { /* */ } hide(host); return false; }
    if (!r) { hide(host); return false; }
    host.hidden = false;
    handle = r;
    recovery = attachGPURecovery(r.renderer, () => { try { r.canvas.hidden = true; } catch (e) { /* */ } }, () => sync());
    r.setSymbols([]); // idle charcoal, never a guessed result
    return true;
}

function dispose(keepHost, fromMount) {
    if (!fromMount) pending += 1;
    try { recovery && recovery.dispose(); } catch (e) { /* */ }
    recovery = null;
    try { handle && handle.dispose(); } catch (e) { /* */ }
    handle = null;
    const host = document.getElementById(HOST_ID);
    if (host && !keepHost) hide(host);
}

function sync() {
    const want = !previewSkipReason();
    if (want && !handle) return mount();
    if (!want && handle) { dispose(); return Promise.resolve(false); }
    return Promise.resolve(!!handle);
}

function idle() {
    try {
        lastColours = [];
        if (handle) handle.setSymbols([]);
    } catch (e) { /* decorative only */ }
}

function netWin(payout, bet) {
    payout = Number(payout); bet = Number(bet);
    return Number.isFinite(payout) && Number.isFinite(bet) && bet > 0 && payout > bet;
}

// cells: NodeList / array of .symbol elements with data-id, already showing the server result.
function showWin(cells, { payout, bet } = {}) {
    try {
        if (!handle || !netWin(payout, bet)) { idle(); return 0; }
        const colours = [];
        for (const cell of Array.from(cells || [])) {
            if (colours.length >= 3) break;
            const id = cell && cell.dataset && cell.dataset.id;
            if (id && GEM_COLOUR[id]) colours.push(GEM_COLOUR[id]);
        }
        if (!colours.length) { idle(); return 0; }
        lastColours = colours.slice();
        handle.setSymbols(colours); // shorter lists pad with neutral, never diamond
        return colours.length;
    } catch (e) { return 0; }
}

window.CrystalPreview = {
    mount, dispose, sync, idle, showWin, previewSkipReason, resolveQuality, GEM_COLOUR, PALETTE,
    stats: () => ({ live: !!handle, quality: handle && handle.getQuality(), last: lastColours.slice() })
};
window.addEventListener("crystal:graphics", () => { if (document.body.classList.contains("view-slots")) sync(); });
window.addEventListener("pagehide", () => dispose());
window.dispatchEvent(new Event("crystal:preview-ready"));
