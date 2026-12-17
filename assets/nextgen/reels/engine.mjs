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
const easeOutBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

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
    this.reels = this.heights.map(() => ({ offset: 0, speed: 0, state: "idle", t0: 0, stopAt: 0, from: [], to: [] }));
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
    const pad = Math.round(this.W * 0.04);
    const top = Math.round(this.H * (this.theme.windowTop ?? 0.08));
    const bottom = Math.round(this.H * (this.theme.windowBottom ?? 0.06));
    const x0 = pad, y0 = top, w = this.W - pad * 2, h = this.H - top - bottom;
    const n = this.heights.length;
    const gap = Math.round(w * 0.012);
    const colW = (w - gap * (n - 1)) / n;
    const maxRows = Math.max(...this.heights);
    const fixedCell = Math.min(colW, h / maxRows);
    const cols = this.heights.map((rows, r) => {
      const cell = this.o.variable ? Math.min(colW, h / rows) : fixedCell;
      const colH = cell * rows;
      return { x: x0 + r * (colW + gap), y: y0 + (h - colH) / 2, w: colW, cell, rows, h: colH };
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
      Object.assign(reel, { state: "spin", t0: now, stopAt: now + base + r * cadence, offset: 0, to: grid[r].slice(), from: (this.grid[r] || []).slice() });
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
        const cx = col.x + col.w / 2, cy = col.y + (row + 0.5) * col.cell;
        const a = Math.random() * Math.PI * 2, v = (2 + Math.random() * 5) * this.dpr;
        this.particles.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2 * this.dpr, life: 1, size: (2 + Math.random() * 4) * this.dpr, color: this.theme.particle[i % this.theme.particle.length] });
      }
    }
    this.wake();
  }

  clearWins() { this.wins = []; this.particles.length = 0; this.celebrate = 0; this.wake(); }

  busy() {
    return this.reels.some((r) => r.state === "spin") || this.particles.length > 0 || (this.wins.length > 0 && this.lines && !this.reduced);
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
        reel.offset += dt * (this.theme.reelSpeed ?? 0.018);
      }
    }
    for (const reel of this.reels) if (reel.state === "land" && now - reel.landT > 220) reel.state = "idle";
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

  drawReel(ctx, col, r, now) {
    if (!col) return;
    const reel = this.reels[r] || { state: "idle" };
    const px = Math.max(8, Math.round(col.cell * 0.86));
    ctx.save();
    ctx.beginPath(); ctx.rect(col.x, col.y, col.w, col.h); ctx.clip();
    this.theme.paintReelBed(ctx, col, this.budget);
    const ox = col.x + (col.w - px) / 2;
    if (reel.state === "spin") {
      // cosmetic cycle of this game's own symbols; motion blur via stretched, faded draws
      const strip = this.symbols;
      const shift = reel.offset % 1;
      const baseIdx = Math.floor(reel.offset) + r * 2;
      for (let i = -1; i < col.rows + 1; i++) {
        const sym = strip[((baseIdx - i) % strip.length + strip.length) % strip.length];
        const y = col.y + (i + shift) * col.cell + (col.cell - px) / 2;
        ctx.globalAlpha = this.budget.glow ? 0.75 : 0.9;
        ctx.drawImage(sprite(this.game, sym, px), ox, y - px * 0.08, px, px * 1.16);
      }
      ctx.globalAlpha = 1;
    } else {
      const landing = reel.state === "land" ? clamp((now - reel.landT) / 220, 0, 1) : 1;
      const bounce = reel.state === "land" && !this.reduced ? (1 - easeOutBack(landing)) * col.cell * 0.18 : 0;
      const cells = this.grid[r] || [];
      for (let i = 0; i < cells.length; i++) {
        const y = col.y + i * col.cell + (col.cell - px) / 2 - bounce;
        const dim = this.wins.length && !this.isWinCell(r, i) ? 0.45 : 1;
        ctx.globalAlpha = dim;
        ctx.drawImage(sprite(this.game, cells[i], px), ox, y, px, px);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    this.theme.paintReelFrame && this.theme.paintReelFrame(ctx, col, this.budget);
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
        ctx.strokeRect(c.x + pad, c.y + i * c.cell + pad, c.w - pad * 2, c.cell - pad * 2);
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
          const x = c.x + c.w / 2, y = c.y + (row + 0.5) * c.cell;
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
