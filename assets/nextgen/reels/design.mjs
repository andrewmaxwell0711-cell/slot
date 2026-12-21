// V71 design cabinets: the five next-gen slots drawn from the player-supplied design artwork as separate,
// layered assets rather than one flat picture:
//   1. environment  (design/<game>-env.webp)      drawn with a slow parallax drift and animated effects
//   2. effects       (code below)                 rain, light shafts, dust, steam, glints, lamp flicker
//   3. cabinet       (design/<game>-cabinet.webp) alpha-cut cabinet with an empty reel window
//   4. reels         (engine.mjs)                  live drums of separate symbol tiles (design/<game>-symbols.webp)
//   5. glass + lamps (code below)
// Symbol ids, reel sets and every outcome still come from the server; this module only paints them.

import { sprite } from "./art.mjs";

const TAU = Math.PI * 2;
// Geometry in design pixels: canvas size, reel window [x0, y0, x1, y1], tile size, atlas symbol order.
export const DESIGNS = {
  lucky777: { size: [941, 1175], win: [62, 373, 882, 1040], tile: [256, 216], gap: 0.035,
    symbols: ["seven", "bar3", "bar2", "bar1", "bell", "plum", "cherry", "orange", "lemon"], bed: ["#e9dfc8", "#fbf5e6"], seam: "rgba(90,70,40,.22)" },
  pharaohfortune: { size: [992, 1195], win: [45, 488, 952, 1126], tile: [256, 300], gap: 0.008,
    symbols: ["mask", "falcon", "cat", "ankh", "scarab", "lotus", "papyrus", "wild", "scatter"], bed: ["#0d1f17", "#163226"], seam: "rgba(200,150,60,.35)" },
  crystalcrown: { size: [941, 990], win: [40, 285, 905, 935], tile: [256, 320], gap: 0.006,
    symbols: ["crown", "diamond", "ruby", "emerald", "sapphire", "amethyst", "topaz", "wild"], bed: ["#0b1436", "#16234f"], seam: "rgba(200,215,240,.3)" },
  underworld: { size: [941, 1065], win: [38, 328, 903, 1050], tile: [256, 360], gap: 0.01,
    symbols: ["boss", "detective", "singer", "car", "diamondring", "dice", "chips", "wild", "scatter"], bed: ["#140a08", "#261510"], seam: "rgba(200,150,70,.35)" },
  reactorx: { size: [992, 1290], win: [36, 368, 958, 1150], tile: [256, 240], gap: 0.012,
    symbols: ["omega", "plasma", "isotope", "fusion", "coil", "bolt", "gear", "wild"], bed: ["#0b1015", "#18222b"], seam: "rgba(255,210,31,.25)" },
};

const images = new Map(); // gid -> { env, cabinet, symbols } once all three have loaded
const pending = new Map();

export function designAspect(gid) { const d = DESIGNS[gid]; return d ? `${d.size[0]} / ${d.size[1]}` : null; }
export function isDesignReady(gid) { return images.has(gid); }

export function loadDesign(gid) {
  if (!DESIGNS[gid] || typeof Image === "undefined") return Promise.resolve(false);
  if (images.has(gid)) return Promise.resolve(true);
  if (pending.has(gid)) return pending.get(gid);
  const one = (name) => new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = new URL(`./design/${gid}-${name}.webp`, import.meta.url).href;
  });
  const task = Promise.all([one("env"), one("cabinet"), one("symbols")]).then(([env, cabinet, symbols]) => {
    if (!env || !cabinet || !symbols) return false;
    images.set(gid, { env, cabinet, symbols });
    return true;
  }).finally(() => pending.delete(gid));
  pending.set(gid, task);
  return task;
}

function lin(ctx, x0, y0, x1, y1, stops) { const g = ctx.createLinearGradient(x0, y0, x1, y1); for (const [o, c] of stops) g.addColorStop(o, c); return g; }
function rad(ctx, x, y, r0, r1, stops) { const g = ctx.createRadialGradient(x, y, r0, x, y, r1); for (const [o, c] of stops) g.addColorStop(o, c); return g; }
function seeded(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Animated effects, in design pixels (the caller scales the context). t = ms, 0 when motion is off.
const EFFECTS = {
  lucky777(ctx, t) {
    // the two marquee lamp housings breathe; a light sweep crosses the title plate every few seconds
    const p = 0.55 + 0.45 * Math.sin(t / 420);
    for (const [x, y] of [[150, 45], [795, 45]]) {
      ctx.fillStyle = rad(ctx, x, y, 0, 150, [[0, `rgba(255,226,150,${0.34 * p})`], [1, "rgba(255,200,120,0)"]]);
      ctx.fillRect(x - 150, y - 150, 300, 300);
    }
  },
  pharaohfortune(ctx, t) {
    // drifting sun shafts from the open roof, with dust motes turning in them
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 3; i++) {
      const x = 640 + i * 110 + Math.sin(t / 3000 + i) * 18, a = 0.07 + 0.04 * Math.sin(t / 1900 + i * 2);
      ctx.fillStyle = lin(ctx, x, 0, x - 260, 520, [[0, `rgba(255,220,150,${a})`], [1, "rgba(255,220,150,0)"]]);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 70, 0); ctx.lineTo(x - 180, 520); ctx.lineTo(x - 300, 520); ctx.closePath(); ctx.fill();
    }
    const rnd = seeded(7);
    for (let i = 0; i < 26; i++) {
      const bx = 430 + rnd() * 480, by = rnd() * 460, ph = rnd() * TAU;
      const x = bx + Math.sin(t / 2600 + ph) * 14, y = (by + t / 90 * (0.3 + rnd() * 0.5)) % 470;
      ctx.fillStyle = `rgba(255,235,190,${0.25 + 0.25 * Math.sin(t / 700 + ph)})`;
      ctx.beginPath(); ctx.arc(x, y, 1.6 + rnd() * 1.4, 0, TAU); ctx.fill();
    }
    ctx.restore();
  },
  crystalcrown(ctx, t) {
    // four-point glints travel across the crystal vault and the crown finial
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const rnd = seeded(11);
    for (let i = 0; i < 14; i++) {
      const x = rnd() * 941, y = rnd() * 260, per = 1800 + rnd() * 2600, ph = rnd() * per;
      const k = ((t + ph) % per) / per; if (k > 0.25) continue;
      const a = Math.sin((k / 0.25) * Math.PI), r = 10 + rnd() * 16;
      ctx.strokeStyle = `rgba(235,245,255,${0.85 * a})`; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
      ctx.fillStyle = rad(ctx, x, y, 0, r * 0.7, [[0, `rgba(255,255,255,${0.7 * a})`], [1, "rgba(200,220,255,0)"]]);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  },
  underworld(ctx, t) {
    // rain down the club's city window, and the brass lamp's slight flicker
    ctx.save();
    ctx.beginPath(); ctx.rect(330, 0, 611, 110); ctx.clip();
    const rnd = seeded(3);
    ctx.strokeStyle = "rgba(190,210,255,.28)"; ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < 70; i++) {
      const x = 330 + rnd() * 611, sp = 0.35 + rnd() * 0.3, y = (rnd() * 140 + t * sp) % 140 - 20;
      ctx.moveTo(x, y); ctx.lineTo(x - 2, y + 14);
    }
    ctx.stroke(); ctx.restore();
    const f = 0.8 + 0.12 * Math.sin(t / 97) * Math.sin(t / 233) + 0.08 * Math.sin(t / 1300);
    ctx.fillStyle = rad(ctx, 90, -20, 0, 220, [[0, `rgba(255,190,110,${0.3 * f})`], [1, "rgba(255,170,90,0)"]]);
    ctx.fillRect(-130, -240, 440, 440);
  },
  reactorx(ctx, t) {
    // the core pulses, steam vents breathe, and the hazard beacons rotate
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const p = 0.5 + 0.5 * Math.sin(t / 650);
    ctx.fillStyle = rad(ctx, 500, 140, 10, 230, [[0, `rgba(120,240,255,${0.18 + 0.2 * p})`], [1, "rgba(60,200,255,0)"]]);
    ctx.fillRect(270, -90, 460, 460);
    for (const [x, y] of [[90, 980], [905, 980]]) {
      const a = 0.5 + 0.5 * Math.sin(t / 260 + x);
      ctx.fillStyle = rad(ctx, x, y - 600, 0, 40, [[0, `rgba(255,190,40,${0.5 * a})`], [1, "rgba(255,160,0,0)"]]);
      ctx.fillRect(x - 40, y - 640, 80, 80);
    }
    ctx.restore();
    const rnd = seeded(5);
    for (const [vx, vy, dir] of [[30, 330, 1], [960, 300, -1]]) {
      for (let i = 0; i < 6; i++) {
        const per = 2600, k = ((t + i * per / 6) % per) / per;
        const x = vx + dir * k * 60 + Math.sin(k * 6 + i) * 8, y = vy - k * 120, r = 18 + k * 46;
        ctx.fillStyle = rad(ctx, x, y, 0, r, [[0, `rgba(220,225,230,${0.22 * (1 - k)})`], [1, "rgba(220,225,230,0)"]]);
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        rnd();
      }
    }
  },
};

/** Reel theme for the engine, built on the game's original scene timing (spin length, stop cadence). */
export function designTheme(gid, base) {
  const d = DESIGNS[gid];
  const [DW, DH] = d.size, [wx0, wy0, wx1, wy1] = d.win;
  const tileAspect = d.tile[1] / d.tile[0];
  return {
    ...base,
    design: gid,
    windowTop: wy0 / DH, windowBottom: (DH - wy1) / DH, windowSide: (wx0 + (DW - wx1)) / 2 / DW,
    reelGap: d.gap, cellAspect: tileAspect, stripSeam: d.seam,
    paintScene(ctx, W, H, t, budget) {
      const im = images.get(gid);
      if (!im) { ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, d.bed[1]], [1, d.bed[0]]]); ctx.fillRect(0, 0, W, H); return; }
      const s = W / DW;
      // 1. environment, slightly oversized so the parallax drift never shows an edge
      const dx = t ? Math.sin(t / 4100) * W * 0.006 : 0, dy = t ? Math.cos(t / 5300) * H * 0.004 : 0;
      const over = 1.02;
      ctx.drawImage(im.env, dx - W * (over - 1) / 2, dy - H * (over - 1) / 2, W * over, H * over);
      // 2. effects in design space
      if (t && EFFECTS[gid]) { ctx.save(); ctx.scale(s, H / DH); EFFECTS[gid](ctx, t, budget); ctx.restore(); }
      // 3. cabinet
      ctx.drawImage(im.cabinet, 0, 0, W, H);
    },
    paintWindow(ctx, L) {
      ctx.fillStyle = "#050302";
      ctx.fillRect(L.x0, L.y0, L.w, L.h);
    },
    paintReelBed(ctx, col) {
      ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, d.bed[0]], [0.5, d.bed[1]], [1, d.bed[0]]]);
      ctx.fillRect(col.x, col.y, col.w, col.h);
    },
    paintReelFrame: base.paintReelFrame,
    paintGlass(ctx, L) {
      // front glass: a soft diagonal reflection and a bright top edge where it meets the bezel
      ctx.save();
      ctx.beginPath(); ctx.rect(L.x0, L.y0, L.w, L.h); ctx.clip();
      ctx.fillStyle = lin(ctx, L.x0, L.y0, L.x0 + L.w, L.y0 + L.h, [[0, "rgba(255,255,255,0)"], [0.3, "rgba(255,255,255,0)"], [0.36, "rgba(255,255,255,.07)"], [0.44, "rgba(255,255,255,.02)"], [0.5, "rgba(255,255,255,0)"], [1, "rgba(255,255,255,0)"]]);
      ctx.fillRect(L.x0, L.y0, L.w, L.h);
      ctx.fillStyle = lin(ctx, 0, L.y0, 0, L.y0 + L.h * 0.06, [[0, "rgba(255,255,255,.16)"], [1, "rgba(255,255,255,0)"]]);
      ctx.fillRect(L.x0, L.y0, L.w, L.h * 0.06);
      ctx.restore();
      if (gid === "lucky777" && base.paintGlass) {
        // keep the classic centre payline wire
        const yc = L.rowY ? L.rowY(1) : L.y0 + L.h / 2;
        ctx.strokeStyle = "rgba(205,160,60,.85)"; ctx.lineWidth = Math.max(1.5, L.h * 0.005);
        ctx.beginPath(); ctx.moveTo(L.x0, yc); ctx.lineTo(L.x0 + L.w, yc); ctx.stroke();
      }
    },
    /** Draw one symbol tile (full cell, design artwork). Returns false for symbols with no tile (blank). */
    drawTile(ctx, id, x, y, w, h) {
      const im = images.get(gid);
      const i = d.symbols.indexOf(id);
      if (i < 0) return id === "blank";
      if (!im) {
        const px = Math.max(8, Math.round(Math.min(w, h) * 0.86));
        ctx.drawImage(sprite(gid, id, px), x + (w - px) / 2, y + (h - Math.min(h, px)) / 2, px, Math.min(h, px));
        return true;
      }
      const [tw, th] = d.tile;
      ctx.drawImage(im.symbols, (i % 3) * tw, Math.floor(i / 3) * th, tw, th, x, y, w, h);
      return true;
    },
  };
}
