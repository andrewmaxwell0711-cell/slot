// V6 bridge: exposes the unified graphics modules to the classic scripts (casino.js, app.js)
// as window.CrystalGraphics. Loaded from index.html as a module before casino.js, so module and
// defer ordering guarantees it is ready by the time the first table paints.
import { cardGraphic, chipGraphic, ballGraphic, suitKey, clearGraphicsCache } from "./casinoGraphics.js";
import { renderCard, dealCards } from "./cardRenderer.js";
import { revealKenoBalls } from "./kenoRenderer.js";
import { gemstoneGraphic, gemForSymbol, GEM_TYPES } from "./slotSymbols.js";
import { createMobileEngine } from "./mobileEngine.js";

window.CrystalGraphics = {
    cardGraphic, chipGraphic, ballGraphic, suitKey, clearGraphicsCache,
    renderCard, dealCards, revealKenoBalls, gemstoneGraphic, gemForSymbol, GEM_TYPES
};

// Slot symbol images that fail to load fall back to a drawn gemstone instead of a broken icon.
document.addEventListener("error", (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.gemFallback) return;
    const src = img.getAttribute("src") || "";
    if (!src.includes("/assets/symbols/")) return;
    img.dataset.gemFallback = "1";
    try { img.src = gemstoneGraphic(gemForSymbol(src.split("/").pop())); } catch (_) { /* leave it */ }
}, true);

// V7 mobile controller: --app-height and orientation/standalone classes on <html>.
window.CrystalMobile = createMobileEngine();

window.dispatchEvent(new Event("crystal:graphics-ready"));
