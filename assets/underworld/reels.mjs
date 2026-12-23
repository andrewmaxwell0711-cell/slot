// Underworld Empire reels: its own 5 x 4 canvas renderer. Used by this game only.
//
// Every grid comes from the server. While a reel turns it shows a fixed, repeating strip (the same on
// every spin) and then the server's column; every reel uses the same timing on every spin, whatever lands,
// so nothing builds false anticipation. With reduced motion the server's grid simply appears.

export const REELS = 5;
export const ROWS = 4;
export const SYMBOLS = ["boss", "detective", "singer", "car", "ring", "dice", "chips", "wild", "safehouse", "token"];
// Atlas order of art/symbols.webp (3 x 3 tiles of 256 x 360). The Empire token is drawn in code.
const ATLAS = { boss: 0, detective: 1, singer: 2, car: 3, ring: 4, dice: 5, chips: 6, wild: 7, safehouse: 8 };
const TILE = [256, 360];
// The fixed strip a turning reel shows (never the outcome).
const STRIP = ["chips", "boss", "dice", "singer", "ring", "car", "detective", "chips", "safehouse", "dice", "ring", "wild"];
const LINE_COLOURS = ["#ffcf5a", "#ff4d6d", "#4dd8ff", "#9dff6a", "#e07bff", "#ff9b3d", "#ffffff", "#5af0c8"];

const TIMING = { start: 140, base: 720, stagger: 170, settle: 160 };

export class UnderworldReels {
  constructor(canvas, { reduced = () => false, quality = () => "medium" } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.reduced = reduced;
    this.quality = quality;
    this.grid = Array.from({ length: REELS }, (_, r) => Array.from({ length: ROWS }, (_, i) => STRIP[(r * 3 + i) % STRIP.length]));
    this.atlas = null;
    this.offsets = new Array(REELS).fill(0); // in cells; > 0 while turning
    this.marks = [];                         // [{cells, colour, path}]
    this.frame = 0;
    this.sizeCache = { w: 0, h: 0, dpr: 1 };
    this.symbolCache = new Map();
    this.resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => this.resize()) : null;
    if (this.resizeObserver) this.resizeObserver.observe(canvas.parentElement || canvas);
  }

  load(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => { this.atlas = img; this.symbolCache.clear(); this.draw(); resolve(true); };
      img.onerror = () => resolve(false);
      img.src = url;
    });
  }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    if (!box.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality() === "low" ? 1 : this.quality() === "ultra" ? 2.5 : 2);
    const w = Math.round(box.width * dpr), h = Math.round(box.height * dpr);
    if (w === this.sizeCache.w && h === this.sizeCache.h) return;
    this.sizeCache = { w, h, dpr };
    this.canvas.width = w; this.canvas.height = h;
    this.symbolCache.clear();
    this.draw();
  }

  cell() {
    const { w, h } = this.sizeCache;
    return { cw: w / REELS, ch: h / ROWS };
  }

  // One symbol rendered once per size into an offscreen canvas (cheap redraws while turning).
  symbol(id, cw, ch) {
    const key = `${id}:${Math.round(cw)}x${Math.round(ch)}`;
    let c = this.symbolCache.get(key);
    if (c) return c;
    c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(cw)); c.height = Math.max(1, Math.round(ch));
    const g = c.getContext("2d");
    const pad = Math.round(Math.min(cw, ch) * 0.04);
    const x = pad, y = pad, w = c.width - pad * 2, h = c.height - pad * 2;
    // cell bed
    const bed = g.createLinearGradient(0, y, 0, y + h);
    bed.addColorStop(0, "#1d0d0b"); bed.addColorStop(1, "#0c0505");
    g.fillStyle = bed; roundRect(g, x, y, w, h, pad * 2); g.fill();
    g.save(); roundRect(g, x, y, w, h, pad * 2); g.clip();
    if (id === "token") drawToken(g, x, y, w, h);
    else if (this.atlas && ATLAS[id] != null) {
      // centre-crop the 256 x 360 tile to this cell's shape
      const i = ATLAS[id], sx0 = (i % 3) * TILE[0], sy0 = Math.floor(i / 3) * TILE[1];
      const want = w / h, have = TILE[0] / TILE[1];
      let sw = TILE[0], sh = TILE[1], sx = sx0, sy = sy0;
      if (want > have) { sh = TILE[0] / want; sy = sy0 + (TILE[1] - sh) * 0.42; } else { sw = TILE[1] * want; sx = sx0 + (TILE[0] - sw) / 2; }
      g.drawImage(this.atlas, sx, sy, sw, sh, x, y, w, h);
    } else {
      g.fillStyle = "#e8c278"; g.font = `700 ${Math.round(h * 0.16)}px Georgia, serif`;
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(id.toUpperCase(), x + w / 2, y + h / 2);
    }
    g.restore();
    g.strokeStyle = "rgba(200,150,70,.55)"; g.lineWidth = Math.max(1, pad * 0.6);
    roundRect(g, x, y, w, h, pad * 2); g.stroke();
    this.symbolCache.set(key, c);
    return c;
  }

  draw() {
    const { ctx } = this;
    const { w, h } = this.sizeCache;
    if (!w) return;
    const { cw, ch } = this.cell();
    ctx.clearRect(0, 0, w, h);
    for (let r = 0; r < REELS; r++) {
      const off = this.offsets[r];
      ctx.save();
      ctx.beginPath(); ctx.rect(r * cw, 0, cw, h); ctx.clip();
      if (off !== 0) {
        // A virtual strip: positions 0..ROWS-1 are the server's column (top to bottom), positions above it
        // are the fixed strip. `off` cells are still to scroll; a small negative `off` is the settle overshoot.
        const first = Math.floor(-off);
        for (let p = first; p <= first + ROWS; p++) {
          const id = p >= 0 && p < ROWS ? this.grid[r][p] : STRIP[(Math.abs(p) + r * 5) % STRIP.length];
          ctx.drawImage(this.symbol(id, cw, ch), r * cw, (p + off) * ch);
        }
        if (off > 0.5 && !this.reduced() && this.quality() !== "low") { // speed shade while turning
          ctx.fillStyle = "rgba(12,5,5,.22)"; ctx.fillRect(r * cw, 0, cw, h);
        }
      } else {
        for (let i = 0; i < ROWS; i++) ctx.drawImage(this.symbol(this.grid[r][i], cw, ch), r * cw, i * ch);
      }
      ctx.restore();
    }
    // drum shading
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, "rgba(0,0,0,.45)"); shade.addColorStop(0.12, "rgba(0,0,0,0)");
    shade.addColorStop(0.88, "rgba(0,0,0,0)"); shade.addColorStop(1, "rgba(0,0,0,.45)");
    ctx.fillStyle = shade; ctx.fillRect(0, 0, w, h);
    this.drawMarks();
  }

  drawMarks() {
    const { ctx } = this;
    const { cw, ch } = this.cell();
    const lw = Math.max(2, cw * 0.035);
    for (const m of this.marks) {
      ctx.save();
      ctx.strokeStyle = m.colour; ctx.shadowColor = m.colour; ctx.shadowBlur = this.quality() === "low" ? 0 : lw * 3;
      ctx.lineWidth = lw; ctx.lineJoin = "round"; ctx.lineCap = "round";
      if (m.path) {
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        m.path.forEach((row, r) => { const x = r * cw + cw / 2, y = row * ch + ch / 2; if (r) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (const [r, row] of m.cells) { roundRect(ctx, r * cw + lw, row * ch + lw, cw - lw * 2, ch - lw * 2, lw * 2); ctx.stroke(); }
      ctx.restore();
    }
  }

  setGrid(grid) { this.grid = grid.map((c) => c.slice()); this.offsets.fill(0); this.draw(); }
  clearMarks() { this.marks = []; this.draw(); }

  // Line wins: [{line, cells}] with the payline rows list; scatter/token cells use their own colour.
  mark(wins, paylines, extra = []) {
    this.marks = wins.map((w, i) => ({ cells: w.cells, colour: LINE_COLOURS[i % LINE_COLOURS.length], path: paylines[w.line - 1] }))
      .concat(extra);
    this.draw();
  }

  // Animate to the server's grid. Same duration every spin; `fast` shortens it for free spins.
  spin(grid, { fast = false } = {}) {
    const target = grid.map((c) => c.slice());
    if (this.reduced()) { this.setGrid(target); return Promise.resolve(); }
    this.marks = [];
    const t0 = performance.now();
    const scale = fast ? 0.55 : 1;
    const ends = Array.from({ length: REELS }, (_, r) => (TIMING.start + TIMING.base + r * TIMING.stagger) * scale);
    const travel = Array.from({ length: REELS }, (_, r) => 14 + r * 3); // cells scrolled before the stop
    let swapped = false;
    const stopped = new Set();
    return new Promise((resolve) => {
      const tick = (now) => {
        const t = now - t0;
        let running = false;
        for (let r = 0; r < REELS; r++) {
          const end = ends[r], settleEnd = end + TIMING.settle * scale, begin = TIMING.start * scale;
          if (t < end) {
            running = true;
            const u = Math.max(0, (t - begin) / (end - begin));
            const kick = t < begin ? -0.12 * Math.sin((t / begin) * Math.PI) : 0; // small wind-up
            this.offsets[r] = kick || travel[r] * Math.pow(1 - u, 2.2) + 0.0001;
          } else if (t < settleEnd) {
            running = true;
            const v = (t - end) / (settleEnd - end);
            this.offsets[r] = -0.08 * Math.sin(v * Math.PI); // overshoot and settle
          } else this.offsets[r] = 0;
          if (this.onStop && t >= end && !stopped.has(r)) { stopped.add(r); this.onStop(r); }
        }
        if (!swapped) { this.grid = target; swapped = true; }
        this.draw();
        if (running) requestAnimationFrame(tick);
        else { this.offsets.fill(0); this.draw(); resolve(); }
      };
      requestAnimationFrame(tick);
    });
  }

  dispose() { if (this.resizeObserver) this.resizeObserver.disconnect(); this.symbolCache.clear(); }
}

function roundRect(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// The Empire token: a struck gold coin with an art-deco "E" (drawn here, no image file).
function drawToken(g, x, y, w, h) {
  const cx = x + w / 2, cy = y + h / 2, R = Math.min(w, h) * 0.38;
  const glow = g.createRadialGradient(cx, cy, R * 0.4, cx, cy, R * 1.6);
  glow.addColorStop(0, "rgba(255,190,80,.35)"); glow.addColorStop(1, "rgba(255,190,80,0)");
  g.fillStyle = glow; g.fillRect(x, y, w, h);
  const face = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  face.addColorStop(0, "#fff1b8"); face.addColorStop(0.35, "#e4b450"); face.addColorStop(0.7, "#a46d1f"); face.addColorStop(1, "#f3cf72");
  g.fillStyle = face; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
  g.lineWidth = R * 0.08; g.strokeStyle = "#6e4512"; g.stroke();
  g.beginPath(); g.arc(cx, cy, R * 0.8, 0, Math.PI * 2); g.lineWidth = R * 0.05; g.strokeStyle = "rgba(110,69,18,.8)"; g.stroke();
  for (let i = 0; i < 24; i++) { // milled rim
    const a = (i / 24) * Math.PI * 2;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.86, cy + Math.sin(a) * R * 0.86); g.lineTo(cx + Math.cos(a) * R * 0.97, cy + Math.sin(a) * R * 0.97);
    g.lineWidth = R * 0.03; g.strokeStyle = "rgba(90,55,12,.7)"; g.stroke();
  }
  g.fillStyle = "#5a360c"; g.font = `700 ${Math.round(R * 1.05)}px Georgia, "Times New Roman", serif`;
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("E", cx, cy + R * 0.04);
  g.fillStyle = "rgba(255,248,220,.55)"; g.font = `700 ${Math.round(R * 0.22)}px Georgia, serif`;
  g.fillText("EMPIRE", cx, cy + R * 0.62);
}
