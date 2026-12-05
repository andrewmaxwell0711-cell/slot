// Crystal Casino V13 bridge (ES module, window.CrystalMotion).
// Uses the V13 pack (animation.js createAnimations, particles.js burst) ONLY where the app has a gap:
//   gemSpin     a one-shot spin on winning gem symbols of a slot spin that paid more than the stake
//   tableBurst  a small particle burst on a table round that paid more than the stake (net win only)
//   revealFlip  a real back -> face flip for a hidden card the server has just revealed (blackjack hole card)
// Already covered by fx.js and deliberately NOT doubled: reel spin, card deal arc, chip toss to the bet, view fade-in.
// Presentation only: every call happens after the server result is validated and rendered, nothing here is
// awaited by balance / transaction / input-lock code, and nothing here can throw into the caller.
import { createAnimations } from "./animation.js";
import { burst } from "./particles.js";

const GEM_IDS = new Set(["quartz", "citrine", "topaz", "amethyst", "emerald", "sapphire", "ruby"]);
const MAX_SPIN = 8;
let fx = null;
const bursts = new Map(); // host element -> { stop, timer }

function effectsOn() {
    try {
        const S = window.CrystalSettings;
        if (S && S.effectsOn && !S.effectsOn()) return false; // Reduce effects / OS reduced motion: instant, no extras
    } catch (e) { /* default on */ }
    return !document.hidden;
}
function motion() { return fx || (fx = createAnimations()); }

// Win-only gate: payout strictly above the total stake. Losses, pushes and sub-stake wins never qualify.
function netWin(payout, bet) {
    payout = Number(payout); bet = Number(bet);
    return Number.isFinite(payout) && Number.isFinite(bet) && bet > 0 && payout > bet;
}

function gemSpin(cells, { payout, bet } = {}) {
    try {
        if (!effectsOn() || !netWin(payout, bet)) return 0;
        if (document.body && document.body.getAttribute("data-slot-theme") && document.body.getAttribute("data-slot-theme") !== "crystal") return 0;
        const imgs = [];
        for (const cell of Array.from(cells || [])) {
            if (imgs.length >= MAX_SPIN) break;
            if (!cell || !GEM_IDS.has(cell.dataset && cell.dataset.id)) continue;
            const img = cell.querySelector("img");
            if (img) imgs.push(img);
        }
        const m = motion();
        imgs.forEach((img) => { m.gem(img); });
        return imgs.length;
    } catch (e) { return 0; }
}

function tableBurst(host, { payout, bet } = {}) {
    try {
        if (!host || !effectsOn() || !netWin(payout, bet) || bursts.has(host)) return false;
        host.classList.add("cc13-effects-host");
        const stop = burst(host, { count: 24, duration: 650 });
        const done = () => {
            const b = bursts.get(host);
            if (!b) return;
            clearTimeout(b.timer); bursts.delete(host);
            try { b.stop(); } catch (e) { /* gone */ }
            host.classList.remove("cc13-effects-host");
        };
        bursts.set(host, { stop, timer: setTimeout(done, 900) });
        return true;
    } catch (e) { return false; }
}

// card: the element already showing the revealed face (the server has sent it); backSrc: the shared card back.
// Shows the back, turns to the edge, swaps in the face, turns back. The face is restored even if anything fails.
async function revealFlip(card, backSrc) {
    const img = card && card.querySelector("img");
    if (!img || !backSrc) return;
    const face = img.getAttribute("src"), faceSet = img.getAttribute("srcset");
    if (!effectsOn() || !face) return;
    const m = motion();
    try {
        card.classList.remove("fx-deal");
        card.style.animation = "none";
        img.removeAttribute("srcset");
        img.src = backSrc;
        await m.animate(card, [{ transform: "rotateY(0deg)" }, { transform: "rotateY(90deg)" }], { duration: 150, easing: "ease-in" });
        img.src = face;
        await m.animate(card, [{ transform: "rotateY(90deg)" }, { transform: "rotateY(0deg)" }], { duration: 170, easing: "ease-out" });
    } finally {
        if (img.getAttribute("src") !== face) img.src = face;
        if (faceSet) img.setAttribute("srcset", faceSet);
    }
}

// Per view: navigation (or a hidden tab) stops everything and the next view starts with a fresh instance.
function dispose() {
    try { if (fx) fx.dispose(); } catch (e) { /* ignore */ }
    fx = null;
    bursts.forEach((b, host) => {
        clearTimeout(b.timer);
        try { b.stop(); } catch (e) { /* ignore */ }
        host.classList.remove("cc13-effects-host");
    });
    bursts.clear();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) dispose(); });
window.addEventListener("pagehide", dispose);

window.CrystalMotion = { gemSpin, tableBurst, revealFlip, dispose, netWin, stats: () => ({ bursts: bursts.size, fx: !!fx }) };
window.dispatchEvent(new Event("crystal:motion-ready"));
