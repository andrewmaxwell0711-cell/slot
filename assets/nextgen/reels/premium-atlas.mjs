// Original rendered symbol atlases. Each 768x768 WebP has nine padded 256x256 cells.
// The fixed mapping is purely visual; symbol IDs and all outcomes stay server-authoritative.
export const ATLAS_SYMBOLS = Object.freeze(Object.fromEntries(Object.entries({
  lucky777: ["seven", "bar3", "bar2", "bar1", "bell", "plum", "cherry", "orange", "lemon"],
  pharaohfortune: ["mask", "falcon", "cat", "ankh", "scarab", "lotus", "papyrus", "wild", "scatter"],
  crystalcrown: ["crown", "diamond", "ruby", "emerald", "sapphire", "amethyst", "topaz", "wild"],
  underworld: ["boss", "detective", "singer", "car", "diamondring", "dice", "chips", "wild", "scatter"],
  reactorx: ["omega", "plasma", "isotope", "fusion", "coil", "bolt", "gear", "wild"],
}).map(([game, ids]) => [game, Object.freeze(ids)])));

const CELL = 256;
const SIDE = CELL * 3;
const ready = new Map();
const pending = new Map();

export function atlasCell(game, id) {
  const idx = Object.hasOwn(ATLAS_SYMBOLS, game) ? ATLAS_SYMBOLS[game].indexOf(id) : -1;
  return idx < 0 ? null : { x: idx % 3 * CELL, y: Math.floor(idx / 3) * CELL, width: CELL, height: CELL };
}

export function isAtlasReady(game) { return ready.has(game); }

export function loadAtlas(game) {
  if (!Object.hasOwn(ATLAS_SYMBOLS, game) || typeof Image === "undefined") return Promise.resolve(false);
  if (ready.has(game)) return Promise.resolve(true);
  if (pending.has(game)) return pending.get(game);
  // Defer loading to game entry; the vector painter remains available during loading or error.
  const task = new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      const valid = image.naturalWidth === SIDE && image.naturalHeight === SIDE;
      if (valid) ready.set(game, image);
      resolve(valid);
    };
    image.onerror = () => resolve(false);
    image.src = new URL("./premium-art/" + game + ".webp", import.meta.url).href;
  }).catch(() => false).finally(() => pending.delete(game));
  pending.set(game, task);
  return task;
}

export function drawPremium(ctx, game, id, size) {
  const atlas = ready.get(game);
  const cell = atlasCell(game, id);
  if (!atlas || !cell) return false;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(atlas, cell.x, cell.y, cell.width, cell.height, 0, 0, size, size);
  // Keep special symbols distinguishable even at small variable-reel sizes.
  const label = id === "wild" ? "WILD" : id === "scatter" ? (game === "underworld" ? "VAULT" : "BONUS") : null;
  if (label) {
    const font = Math.max(7, Math.round(size * 0.17));
    ctx.font = "900 " + font + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const width = Math.min(size * 0.9, ctx.measureText(label).width + size * 0.12);
    const height = size * 0.23;
    const y = size * 0.75;
    ctx.fillStyle = "#10141e";
    ctx.fillRect((size - width) / 2, y, width, height);
    ctx.fillStyle = "#fff7d7";
    ctx.fillText(label, size / 2, y + height / 2, width - size * 0.06);
  }
  return true;
}
