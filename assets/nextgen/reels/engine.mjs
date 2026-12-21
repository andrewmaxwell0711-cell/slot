// V58 cinematic reel engine (Canvas2D). Reusable by every next-generation reel game.
//
// Measured choice: the app already ships Canvas2D and a WebGL roulette; Canvas2D draws the reel games
// on Android System WebView 83+ without a second GL context, and sprite caching keeps per-frame work to
// drawImage calls. The engine only renders while something moves: an idle Low-preset screen costs no frames.
//
// Fairness rules built in:
//  * the reels always stop left to right at a fixed cadence; there is no slow-down or "anticipation" that
//    depends on what is landing (no near-miss staging);
//  * filler symbols during the spin are a fixed cosmetic cycle, not weighted to look close to a win;
//  * celebrations (particles, glow, counters) are only run when the server result is a net win.

import { sprite, clearSprites } from "./art.mjs";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LAND_MS = 260;

// ---- Physical reel model (V60.2) ----
// Reels are drawn as drums seen through the window: a symbol's height follows the cylinder's projection,
// so cells at the top and bottom of the window are foreshortened and shaded like a real curved strip.
export const DRUM_ARC = 0.8; // half of the visible arc, radians (about 46 degrees)

/** Screen position (0..1 of the window height) of row coordinate q (0 = top edge, rows = bottom edge). */
// Taller reels (Reactor X shows up to 7 rows) are bigger drums, so they show a smaller arc per row.
export function drumArc(rows) { return rows <= 3 ? DRUM_ARC : DRUM_ARC * Math.sqrt(3 / rows); }
export function drumY(rows, q, arc = drumArc(rows)) {
  const c = rows / 2;
  const a = clamp(((q - c) / c) * arc, -1.5, 1.5);
  return 0.5 + (0.5 * Math.sin(a)) / Math.sin(arc);
}

/**
 * Travel of a spinning reel, 0..1 of its run, for u = elapsed / run time (0..1). Constant speed for the
 * first 62% of the run, then a uniform deceleration to rest exactly on the server's grid at u = 1.
 * The profile is the same on every reel and every spin: it never depends on what is landing.
 */
export const CRUISE = 0.62;
export function reelTravel(u) {
  u = clamp(u, 0, 1);
  const v = 2 / (1 + CRUISE);
  if (u <= CRUISE) return v * u;
  const d = u - CRUISE;
  return v * CRUISE + v * d - (v * d * d) / (2 * (1 - CRUISE));
}
/** d(travel)/du, used for motion-blur length. */
export function reelSpeed(u) {
  u = clamp(u, 0, 1);
  const v = 2 / (1 + CRUISE);
  return u <= CRUISE ? v : v * (1 - (u - CRUISE) / (1 - CRUISE));
}

export function qualityBudget(quality, reduced) {
  const q = reduced ? "low" : quality || "medium";
  return {
    low: { dprCap: 1, particles: 0, ambientFps: 0, glow: false, parallax: false },
    medium: { dprCap: 1.5, particles: 40, ambientFps: 24, glow: true, parallax: true },
    high: { dprCap: 2, particles: 110, ambientFps: 40, glow: true, parallax: true },
    ultra: { dprCap: 2.5, particles: 180, ambientFps: 60, glow: true, parallax: true },
  }[q] || { dprCap: 1.5, particles: 40, ambientFps: 24, glow: true, parallax: true };
}

export class ReelStage {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} opts { game, theme, symbols, reels, rows|heights, quality, reduced, lines }
   */
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.o = opts;
    this.theme = opts.theme;
    this.game = opts.game;
    this.symbols = opts.symbols;
    this.heights = opts.heights || Array(opts.reels).fill(opts.rows);
    this.grid = this.heights.map((h, r) => Array.from({ length: h }, (_, i) => this.symbols[(r * 3 + i) % this.symbols.length]));
    this.reels = this.heights.map(() => ({ d: 0, v: 0, travel: 0, state: "idle", t0: 0, stopAt: 0, from: [], to: [] }));
    this.wins = [];
    this.lineIndex = 0;
    this.particles = [];
    this.scale = 1; // dynamic resolution multiplier (0.6 - 1)
    this.slow = 0;
    this.fast = 0;
    this.raf = 0;
    this.lastFrame = 0;
    this.lastAmbient = 0;
    this.t = 0;
    this.celebrate = 0;
    this.disposed = false;
    this.setQuality(opts.quality, opts.reduced);
    this._onVis = () => (document.hidden ? this.stop() : this.wake());
    document.addEventListener("visibilitychange", this._onVis);
    // Capacitor fires pause/resume on the document when Android backgrounds the app.
    this._onPause = () => this.stop();
    this._onResume = () => this.wake();
    document.addEventListener("pause", this._onPause);
    document.addEventListener("resume", this._onResume);
    this._ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => this.resize()) : null;
    if (this._ro) this._ro.observe(canvas);
    this.resize();
  }

  setQuality(quality, reduced) {
    this.quality = quality;
    this.reduced = !!reduced;
    this.budget = qualityBudget(quality, reduced);
    if (this.powerSaver) this.budget = { ...this.budget, ambientFps: 0, particles: Math.min(this.budget.particles, 20), dprCap: Math.min(this.budget.dprCap, 1.5) };
    this.resize();
  }

  /** V60: battery saver keeps spins and wins readable but stops ambient motion and caps resolution. */
  setPowerSaver(on) {
    this.powerSaver = !!on;
    this.setQuality(this.quality, this.reduced);
  }

  resize() {
    if (this.disposed) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, this.budget.dprCap) * this.scale;
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (w !== this.canvas.width || h !== this.canvas.height) {
      this.canvas.width = w;
      this.canvas.height = h;
      clearSprites();
    }
    this.dpr = dpr;
    this.W = w;
    this.H = h;
    this.draw(performance.now());
  }

  // Window geometry: reel area inside the cabinet window, cell sizes per reel (variable heights allowed).
  layout() {
    const pad = Math.round(this.W * (this.theme.windowSide ?? 0.04));
    const top = Math.round(this.H * (this.theme.windowTop ?? 0.08));
    const bottom = Math.round(this.H * (this.theme.windowBottom ?? 0.06));
    const x0 = pad, y0 = top, w = this.W - pad * 2, h = this.H - top - bottom;
    const n = this.heights.length;
    const gap = Math.round(w * (this.theme.reelGap ?? 0.012));
    const colW = (w - gap * (n - 1)) / n;
    const maxRows = Math.max(...this.heights);
    // V71: design themes use full-cell tiles with their own aspect (cell = row height, tileW = tile width).
    const aspect = this.theme.cellAspect || 1;
    const fixedCell = Math.min(colW * aspect, h / maxRows);
    const cols = this.heights.map((rows, r) => {
      const cell = this.o.variable ? Math.min(colW * aspect, h / rows) : fixedCell;
      const colH = cell * rows;
      return { x: x0 + r * (colW + gap), y: y0 + (h - colH) / 2, w: colW, cell, rows, h: colH, tileW: Math.min(colW, cell / aspect) };
    });
    return { x0, y0, w, h, cols };
  }

  setHeights(heights) {
    this.heights = heights.slice();
  }

  /** Animate to the server grid. Resolves when every reel has stopped. */
  spin(result) {
    const grid = result.grid;
    this.wins = [];
    this.celebrate = 0;
    this.particles.length = 0;
    const now = performance.now();
    const fast = this.reduced;
    const base = fast ? 120 : this.theme.spinMs ?? 900;
    const cadence = fast ? 60 : this.theme.stopCadenceMs ?? 170;
    if (result.heights) this.setHeights(result.heights);
    this.reels.length = grid.length;
    for (let r = 0; r < grid.length; r++) {
      const reel = this.reels[r] || (this.reels[r] = {});
      const stopAt = now + base + r * cadence;
      const from = (this.grid[r] || []).slice();
      // Whole cells of strip that pass the window: the old symbols leave at the bottom, the server's
      // symbols arrive from the top. Filler between them is the fixed cosmetic cycle.
      const travel = Math.max(grid[r].length, from.length) + Math.round((stopAt - now) * (this.theme.reelSpeed ?? 0.018));
      Object.assign(reel, { state: "spin", t0: now, stopAt, travel, d: travel, v: 0, to: grid[r].slice(), from });
    }
    this.target = grid.map((c) => c.slice());
    this.o.onSpinStart && this.o.onSpinStart();
    return new Promise((resolve) => {
      this._resolveSpin = resolve;
      this.wake();
    });
  }

  /** Highlight server-reported wins. net > 0 enables celebration effects. */
  showWins(wins, { net = 0, lines = null } = {}) {
    this.wins = wins || [];
    this.lines = lines;
    this.lineIndex = 0;
    this.winT = performance.now();
    if (net > 0 && !this.reduced && this.budget.particles) {
      this.celebrate = performance.now();
      const L = this.layout();
      const cells = this.wins.flatMap((w) => w.cells || []);
      const n = Math.min(this.budget.particles, 12 + cells.length * 6);
      for (let i = 0; i < n; i++) {
        const [r, row] = cells.length ? cells[i % cells.length] : [Math.floor(this.heights.length / 2), 0];
        const col = L.cols[r];
        if (!col) continue;
        const cx = col.x + col.w / 2, cy = this.rowY(col, row + 0.5);
        const a = Math.random() * Math.PI * 2, v = (2 + Math.random() * 5) * this.dpr;
        this.particles.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2 * this.dpr, life: 1, size: (2 + Math.random() * 4) * this.dpr, color: this.theme.particle[i % this.theme.particle.length] });
      }
    }
    this.wake();
  }

  clearWins() { this.wins = []; this.particles.length = 0; this.celebrate = 0; this.wake(); }

  busy() {
    return this.reels.some((r) => r.state === "spin" || r.state === "land") || this.particles.length > 0 || (this.wins.length > 0 && this.lines && !this.reduced);
  }

  wake() {
    if (this.disposed || this.raf || document.hidden) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  frame(now) {
    this.raf = 0;
    if (this.disposed) return;
    const dt = this.lastFrame ? now - this.lastFrame : 16;
    this.lastFrame = now;
    this.adaptResolution(dt);
    this.step(now, dt);
    this.draw(now);
    const ambient = this.budget.ambientFps > 0 && !this.reduced;
    if (this.busy()) this.wake();
    else if (ambient) {
      // Ambient scene motion at a capped rate; never on Low / reduced motion.
      setTimeout(() => this.wake(), 1000 / this.budget.ambientFps);
    } else this.lastFrame = 0;
  }

  // Dynamic rendering resolution: drop to as little as 60% when frames run long, recover when fast.
  adaptResolution(dt) {
    if (dt > 26) { this.slow++; this.fast = 0; } else if (dt < 14) { this.fast++; this.slow = 0; }
    if (this.slow > 20 && this.scale > 0.6) { this.scale = clamp(this.scale - 0.15, 0.6, 1); this.slow = 0; this.resize(); }
    if (this.fast > 240 && this.scale < 1) { this.scale = clamp(this.scale + 0.1, 0.6, 1); this.fast = 0; this.resize(); }
  }

  step(now, dt) {
    for (let r = 0; r < this.reels.length; r++) {
      const reel = this.reels[r];
      if (reel.state !== "spin") continue;
      if (now >= reel.stopAt) {
        reel.state = "land";
        reel.landT = now;
        this.grid[r] = reel.to.slice();
        this.o.onReelStop && this.o.onReelStop(r);
      } else {
        const run = reel.stopAt - reel.t0;
        const u = (now - reel.t0) / run;
        reel.d = reel.travel * (1 - reelTravel(u));
        // start-up kick: the drum pulls back a fraction of a cell before it accelerates away
        const k = now - reel.t0;
        if (k < 140) reel.d += 0.16 * Math.sin((Math.PI * k) / 140);
        reel.v = (reel.travel * reelSpeed(u)) / run; // cells per ms
      }
    }
    for (const reel of this.reels) {
      if (reel.state !== "land") continue;
      const p = this.reduced ? 1 : (now - reel.landT) / LAND_MS;
      // the strip overshoots a little past the stop and the brake pulls it back
      reel.d = p >= 1 ? 0 : -0.13 * Math.sin(Math.PI * p) * (1 - p * 0.35);
      reel.v = 0;
      if (p >= 1) reel.state = "idle";
    }
    if (this._resolveSpin && this.reels.every((r) => r.state !== "spin")) {
      const res = this._resolveSpin;
      this._resolveSpin = null;
      setTimeout(res, this.reduced ? 0 : 160);
    }
    if (this.particles.length) {
      const g = 0.12 * this.dpr * (dt / 16);
      for (const p of this.particles) { p.x += p.vx * (dt / 16); p.y += p.vy * (dt / 16); p.vy += g; p.life -= 0.012 * (dt / 16); }
      this.particles = this.particles.filter((p) => p.life > 0);
    }
    if (this.wins.length && this.lines && now - this.winT > 900) { this.lineIndex++; this.winT = now; }
    this.t = now;
  }

  draw(now) {
    const { ctx, W, H } = this;
    if (!W || !H) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.theme.paintScene(ctx, W, H, this.budget.ambientFps && !this.reduced ? now : 0, this.budget);
    const L = this.layout();
    // V70: themes can place payline lamps and markers on the drum rows (first reel's projection).
    L.paylines = this.paylines || null;
    L.rowY = (row) => (L.cols[0] ? this.rowY(L.cols[0], row + 0.5) : L.y0 + L.h / 2);
    this.theme.paintWindow(ctx, L, this.budget);
    for (let r = 0; r < this.heights.length; r++) this.drawReel(ctx, L.cols[r], r, now);
    this.drawWins(ctx, L, now);
    this.theme.paintGlass && this.theme.paintGlass(ctx, L, this.budget);
    if (this.particles.length) {
      for (const p of this.particles) {
        ctx.globalAlpha = clamp(p.life, 0, 1);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  /** Screen y of row coordinate q on reel column col (drum projection). */
  rowY(col, q) { return col.y + col.h * drumY(col.rows, q); }

  // One strip cell with its top edge at row coordinate q, foreshortened by the drum. blur (px) stretches
  // the symbol along the direction of travel while the reel is moving.
  drawCell(ctx, col, sym, q, px, alpha, blur) {
    const y0 = this.rowY(col, q), y1 = this.rowY(col, q + 1);
    const h = y1 - y0;
    if (h <= 0.5) return;
    if (this.theme.drawTile) {
      // full-cell design tile, foreshortened by the drum like the printed strip it represents
      const tw = col.tileW, tx = col.x + (col.w - tw) / 2;
      if (blur > 1) {
        ctx.globalAlpha = alpha * 0.8;
        this.theme.drawTile(ctx, sym, tx, y0 - blur / 2, tw, h + blur);
        if (this.budget.glow) { ctx.globalAlpha = alpha * 0.2; this.theme.drawTile(ctx, sym, tx, y0 - blur, tw, h); }
      } else {
        ctx.globalAlpha = alpha;
        this.theme.drawTile(ctx, sym, tx, y0, tw, h);
      }
      return;
    }
    const sh = px * (h / col.cell);
    const ox = col.x + (col.w - px) / 2;
    const y = y0 + (h - sh) / 2;
    const img = sprite(this.game, sym, px);
    if (blur > 1) {
      ctx.globalAlpha = alpha * 0.8;
      ctx.drawImage(img, ox, y - blur / 2, px, sh + blur);
      if (this.budget.glow) {
        ctx.globalAlpha = alpha * 0.22;
        ctx.drawImage(img, ox, y - blur, px, sh);
        ctx.drawImage(img, ox, y + blur * 0.1, px, sh);
      }
    } else {
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, ox, y, px, sh);
    }
  }

  drawReel(ctx, col, r, now) {
    if (!col) return;
    const reel = this.reels[r] || { state: "idle" };
    const px = Math.max(8, Math.round(col.cell * 0.86));
    ctx.save();
    ctx.beginPath(); ctx.rect(col.x, col.y, col.w, col.h); ctx.clip();
    this.theme.paintReelBed(ctx, col, this.budget);
    const strip = this.symbols;
    const filler = (k) => strip[(((k * 7 + r * 3) % strip.length) + strip.length) % strip.length];
    const moving = (reel.state === "spin" || reel.state === "land") && !this.reduced;
    if (moving) {
      // Strip positions: 0..to-1 = the server's symbols (they arrive from the top),
      // travel.. = the symbols that were showing; everything between is the cosmetic cycle.
      const d = reel.d || 0, to = reel.to || [], from = reel.from || [], T = reel.travel || 0;
      const blur = Math.min(col.cell * 0.55, (reel.v || 0) * 16 * col.cell * 0.9);
      const symAt = (k) => (k >= 0 && k < to.length ? to[k] : k >= T && k < T + from.length ? from[k - T] : filler(k));
      const k0 = Math.floor(d) - 1, k1 = Math.ceil(d) + col.rows;
      for (let k = k0; k <= k1; k++) this.drawCell(ctx, col, symAt(k), k - d, px, 1, blur);
      this.paintStripSeams(ctx, col, -(d % 1));
    } else {
      const cells = reel.state === "spin" ? reel.from || [] : this.grid[r] || [];
      const waiting = reel.state === "spin"; // reduced motion: no scrolling, old symbols dim until the stop
      for (let i = 0; i < cells.length; i++) {
        const dim = waiting ? 0.5 : this.wins.length && !this.isWinCell(r, i) ? 0.45 : 1;
        this.drawCell(ctx, col, cells[i], i, px, dim, 0);
      }
      this.paintStripSeams(ctx, col, 0);
    }
    ctx.globalAlpha = 1;
    this.paintDrumShade(ctx, col);
    ctx.restore();
    this.theme.paintReelFrame && this.theme.paintReelFrame(ctx, col, this.budget);
  }

  // Faint seams between strip cells, so the reel reads as one printed band wrapped round a drum.
  paintStripSeams(ctx, col, phase) {
    ctx.strokeStyle = this.theme.stripSeam || "rgba(0,0,0,.28)";
    ctx.lineWidth = Math.max(1, this.dpr * 0.75);
    ctx.beginPath();
    for (let k = -1; k <= col.rows + 1; k++) {
      const y = this.rowY(col, k + phase);
      if (y <= col.y + 1 || y >= col.y + col.h - 1) continue;
      ctx.moveTo(col.x, y); ctx.lineTo(col.x + col.w, y);
    }
    ctx.stroke();
  }

  // Cylinder lighting over the strip: falls off toward the top and bottom of the drum, a soft specular
  // band above centre from the cabinet light, and darker side edges where the drum meets its neighbours.
  paintDrumShade(ctx, col) {
    const { x, y, w, h } = col;
    const v = ctx.createLinearGradient(0, y, 0, y + h);
    const dark = this.theme.drumShade || "8,6,14";
    v.addColorStop(0, `rgba(${dark},.6)`);
    v.addColorStop(0.14, `rgba(${dark},.22)`);
    v.addColorStop(0.32, `rgba(${dark},.04)`);
    v.addColorStop(0.5, `rgba(${dark},0)`);
    v.addColorStop(0.7, `rgba(${dark},.05)`);
    v.addColorStop(0.87, `rgba(${dark},.25)`);
    v.addColorStop(1, `rgba(${dark},.62)`);
    ctx.fillStyle = v; ctx.fillRect(x, y, w, h);
    if (this.budget.glow) {
      const s = ctx.createLinearGradient(0, y, 0, y + h);
      const lit = this.theme.drumLight || "255,250,235";
      s.addColorStop(0.2, `rgba(${lit},0)`);
      s.addColorStop(0.33, `rgba(${lit},.13)`);
      s.addColorStop(0.4, `rgba(${lit},.05)`);
      s.addColorStop(0.5, `rgba(${lit},0)`);
      ctx.fillStyle = s; ctx.fillRect(x, y, w, h);
    }
    const e = ctx.createLinearGradient(x, 0, x + w, 0);
    e.addColorStop(0, `rgba(${dark},.42)`);
    e.addColorStop(0.09, `rgba(${dark},0)`);
    e.addColorStop(0.91, `rgba(${dark},0)`);
    e.addColorStop(1, `rgba(${dark},.42)`);
    ctx.fillStyle = e; ctx.fillRect(x, y, w, h);
  }

  isWinCell(r, i) {
    return this.wins.some((w) => (w.cells || []).some(([a, b]) => a === r && b === i));
  }

  drawWins(ctx, L, now) {
    if (!this.wins.length) return;
    const pulse = this.reduced ? 1 : 0.6 + 0.4 * Math.sin(now / 160);
    const accent = this.theme.winColor;
    ctx.save();
    ctx.lineWidth = Math.max(2, 3 * this.dpr);
    ctx.strokeStyle = accent;
    if (this.budget.glow) { ctx.shadowColor = accent; ctx.shadowBlur = 14 * this.dpr * pulse; }
    for (const w of this.wins) {
      for (const [r, i] of w.cells || []) {
        const c = L.cols[r];
        if (!c) continue;
        const pad = c.cell * 0.06;
        const y0 = this.rowY(c, i), y1 = this.rowY(c, i + 1);
        ctx.strokeRect(c.x + pad, y0 + pad, c.w - pad * 2, y1 - y0 - pad * 2);
      }
    }
    // payline path for line games: cycle one winning line at a time so each is readable
    if (this.lines) {
      const lineWins = this.wins.filter((w) => typeof w.line === "number");
      if (lineWins.length) {
        const w = lineWins[this.lineIndex % lineWins.length];
        const path = this.lines[w.line];
        ctx.beginPath();
        path.forEach((row, r) => {
          const c = L.cols[r];
          const x = c.x + c.w / 2, y = this.rowY(c, row + 0.5);
          r ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        });
        ctx.lineWidth = Math.max(3, 5 * this.dpr);
        ctx.globalAlpha = 0.85;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  dispose() {
    this.disposed = true;
    this.stop();
    document.removeEventListener("visibilitychange", this._onVis);
    document.removeEventListener("pause", this._onPause);
    document.removeEventListener("resume", this._onResume);
    if (this._ro) this._ro.disconnect();
    clearSprites();
  }
}
