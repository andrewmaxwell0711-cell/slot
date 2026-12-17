// V53-V58 environments and cabinets. Each game has its own scene, window, reel bed, frame and timing.
// Static layers are painted once per size into a cached canvas; only light overlays animate, and only
// when the quality budget allows ambient motion (never on Low or with reduced motion).

const TAU = Math.PI * 2;
const layers = new Map();
function cached(key, W, H, paint) {
  const k = `${key}/${W}x${H}`;
  let c = layers.get(k);
  if (!c) {
    if (layers.size > 24) layers.clear();
    c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
    paint(c.getContext("2d"), W, H);
    layers.set(k, c);
  }
  return c;
}
const lin = (ctx, x0, y0, x1, y1, stops) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
const rad = (ctx, x, y, r0, r1, stops) => { const g = ctx.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function seeded(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ------------------------------------------------------------------ Lucky 777: chrome & gold cabinet
const lucky777 = {
  windowTop: 0.2, windowBottom: 0.12, spinMs: 1000, stopCadenceMs: 260, reelSpeed: 0.022,
  winColor: "#ffe07a", particle: ["#ffe07a", "#ffffff", "#ff4a3d"],
  paintScene(ctx, W, H, t) {
    ctx.drawImage(cached("777", W, H, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, H, [[0, "#4a0a12"], [0.5, "#2a0509"], [1, "#120204"]]); c.fillRect(0, 0, W, H); // velvet
      for (let x = 0; x < W; x += W / 28) { c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(x, 0, W / 56, H); }
      rr(c, W * 0.02, H * 0.02, W * 0.96, H * 0.96, W * 0.05); c.lineWidth = W * 0.022;
      c.strokeStyle = lin(c, 0, 0, 0, H, [[0, "#fff"], [0.3, "#9aa3b0"], [0.5, "#4d5562"], [0.7, "#c7ced8"], [1, "#fff"]]); c.stroke();
      rr(c, W * 0.06, H * 0.03, W * 0.88, H * 0.14, W * 0.03); c.fillStyle = lin(c, 0, 0, 0, H * 0.17, [[0, "#ffe9a0"], [0.5, "#c08a2a"], [1, "#6b4710"]]); c.fill();
      c.fillStyle = "#7a0a14"; c.font = `900 ${Math.round(H * 0.085)}px Georgia, 'Times New Roman', serif`; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("LUCKY 777", W / 2, H * 0.105);
      c.fillStyle = "rgba(255,255,255,.35)"; c.fillText("LUCKY 777", W / 2 - 1, H * 0.1);
    }), 0, 0);
    // chase lights around the marquee: 1 lit in 3, stepping
    const n = 22, step = t ? Math.floor(t / 140) : 0;
    for (let i = 0; i < n; i++) {
      const x = W * (0.08 + (0.84 * i) / (n - 1));
      for (const y of [H * 0.035, H * 0.165]) {
        const lit = (i + step) % 3 === 0;
        ctx.beginPath(); ctx.arc(x, y, Math.max(2, W * 0.007), 0, TAU);
        ctx.fillStyle = lit ? "#fff6c9" : "#7a5a1a"; ctx.fill();
      }
    }
  },
  paintWindow(ctx, L) {
    rr(ctx, L.x0 - 8, L.y0 - 8, L.w + 16, L.h + 16, 14);
    ctx.fillStyle = lin(ctx, 0, L.y0, 0, L.y0 + L.h, [[0, "#d9dde3"], [0.5, "#717985"], [1, "#e6e9ee"]]); ctx.fill();
  },
  paintReelBed(ctx, col) {
    // curved paper drum: bright centre, darker toward top and bottom
    ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, "#9a948a"], [0.2, "#f7f2e6"], [0.5, "#ffffff"], [0.8, "#f7f2e6"], [1, "#9a948a"]]);
    ctx.fillRect(col.x, col.y, col.w, col.h);
  },
  paintReelFrame(ctx, col) { ctx.strokeStyle = "#3b3f46"; ctx.lineWidth = 2; ctx.strokeRect(col.x, col.y, col.w, col.h); },
  paintGlass(ctx, L) {
    ctx.fillStyle = lin(ctx, 0, L.y0, 0, L.y0 + L.h, [[0, "rgba(0,0,0,.35)"], [0.18, "rgba(0,0,0,0)"], [0.82, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,.35)"]]);
    ctx.fillRect(L.x0, L.y0, L.w, L.h);
    ctx.strokeStyle = "rgba(255,40,40,.55)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L.x0, L.y0 + L.h / 2); ctx.lineTo(L.x0 + L.w, L.y0 + L.h / 2); ctx.stroke(); // centre payline marker
  },
};

// ------------------------------------------------------------------ Pharaoh's Fortune: temple of sandstone and turquoise
const pharaohfortune = {
  windowTop: 0.12, windowBottom: 0.08, spinMs: 900, stopCadenceMs: 170,
  winColor: "#4ff0e4", particle: ["#ffd56a", "#4ff0e4", "#fff4c2"],
  paintScene(ctx, W, H, t, budget) {
    ctx.drawImage(cached("pharaoh", W, H, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, H, [[0, "#2a1a0c"], [0.4, "#6b4521"], [1, "#1a0f06"]]); c.fillRect(0, 0, W, H);
      const rnd = seeded(7);
      for (let y = 0; y < H; y += H / 14) for (let x = (y / (H / 14)) % 2 ? -W / 16 : 0; x < W; x += W / 8) { // sandstone blocks
        c.fillStyle = `rgba(${200 + rnd() * 40},${150 + rnd() * 30},${90 + rnd() * 20},.18)`; c.fillRect(x + 2, y + 2, W / 8 - 4, H / 14 - 4);
      }
      for (const x of [W * 0.03, W * 0.91]) { // columns
        c.fillStyle = lin(c, x, 0, x + W * 0.06, 0, [[0, "#8a6234"], [0.5, "#e8c88e"], [1, "#7a5228"]]); c.fillRect(x, 0, W * 0.06, H);
        for (let y = H * 0.1; y < H; y += H * 0.12) { c.fillStyle = "#1fb5b0"; c.fillRect(x, y, W * 0.06, H * 0.012); }
      }
      c.fillStyle = lin(c, 0, 0, 0, H * 0.1, [[0, "#ffe9a8"], [1, "#a8741d"]]); c.fillRect(0, 0, W, H * 0.09); // lintel
      c.fillStyle = "#3a1d06"; c.font = `800 ${Math.round(H * 0.055)}px Georgia, serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("PHARAOH'S FORTUNE", W / 2, H * 0.048);
    }), 0, 0);
    if (!t || !budget.parallax) return;
    // hieroglyph band glowing in sequence + torch flicker
    const k = (t / 1200) % 1;
    ctx.fillStyle = `rgba(79,240,228,${0.10 + 0.1 * Math.sin(t / 500)})`;
    ctx.fillRect(W * (0.1 + 0.8 * k) - W * 0.05, H * 0.092, W * 0.1, H * 0.01);
    for (const x of [W * 0.06, W * 0.94]) {
      const f = 0.75 + 0.25 * Math.sin(t / 90 + x);
      ctx.fillStyle = rad(ctx, x, H * 0.2, 0, W * 0.12 * f, [[0, "rgba(255,200,90,.55)"], [1, "rgba(255,120,0,0)"]]);
      ctx.fillRect(x - W * 0.15, H * 0.05, W * 0.3, H * 0.3);
    }
  },
  paintWindow(ctx, L) { rr(ctx, L.x0 - 10, L.y0 - 10, L.w + 20, L.h + 20, 10); ctx.fillStyle = lin(ctx, 0, L.y0, 0, L.y0 + L.h, [[0, "#ffe9a8"], [0.5, "#a8741d"], [1, "#ffe08a"]]); ctx.fill(); },
  paintReelBed(ctx, col) { ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, "#1a1208"], [0.5, "#33230f"], [1, "#1a1208"]]); ctx.fillRect(col.x, col.y, col.w, col.h); },
  paintReelFrame(ctx, col) { ctx.strokeStyle = "rgba(31,181,176,.6)"; ctx.lineWidth = 2; ctx.strokeRect(col.x, col.y, col.w, col.h); },
};

// ------------------------------------------------------------------ Crystal Crown: crystal cavern with refraction
const crystalcrown = {
  windowTop: 0.2, windowBottom: 0.06, spinMs: 950, stopCadenceMs: 150,
  winColor: "#bff0ff", particle: ["#ffffff", "#8fd7ff", "#ff9fe0", "#7affc9"],
  paintScene(ctx, W, H, t, budget) {
    ctx.drawImage(cached("crown", W, H, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, H, [[0, "#070b25"], [0.6, "#1a1050"], [1, "#05030f"]]); c.fillRect(0, 0, W, H);
      const rnd = seeded(3);
      for (let i = 0; i < 26; i++) { // crystal spires
        const x = rnd() * W, h = H * (0.15 + rnd() * 0.35), w = W * (0.02 + rnd() * 0.04), top = i % 2 === 0;
        c.beginPath();
        if (top) { c.moveTo(x - w, 0); c.lineTo(x, h); c.lineTo(x + w, 0); } else { c.moveTo(x - w, H); c.lineTo(x, H - h); c.lineTo(x + w, H); }
        c.closePath(); c.fillStyle = `rgba(${120 + rnd() * 80},${160 + rnd() * 80},255,${0.12 + rnd() * 0.15})`; c.fill();
      }
    }), 0, 0);
    if (t && budget.parallax) { // refraction beams sweeping
      for (let i = 0; i < 3; i++) {
        const x = W * (((t / 9000 + i / 3) % 1) * 1.4 - 0.2);
        const g = lin(ctx, x - W * 0.08, 0, x + W * 0.08, 0, [[0, "rgba(255,255,255,0)"], [0.5, `rgba(${["255,120,200", "120,220,255", "160,255,200"][i]},.10)`], [1, "rgba(255,255,255,0)"]]);
        ctx.fillStyle = g; ctx.fillRect(x - W * 0.08, 0, W * 0.16, H);
      }
    }
  },
  paintWindow(ctx, L) { rr(ctx, L.x0 - 8, L.y0 - 8, L.w + 16, L.h + 16, 18); ctx.fillStyle = lin(ctx, 0, L.y0, L.w, L.y0 + L.h, [[0, "#e8f6ff"], [0.5, "#6f8fd8"], [1, "#f0e0ff"]]); ctx.fill(); },
  paintReelBed(ctx, col) { ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, "rgba(20,30,80,.95)"], [0.5, "rgba(40,50,120,.9)"], [1, "rgba(20,30,80,.95)"]]); ctx.fillRect(col.x, col.y, col.w, col.h); },
  paintReelFrame(ctx, col) { ctx.strokeStyle = "rgba(191,240,255,.4)"; ctx.lineWidth = 1.5; ctx.strokeRect(col.x, col.y, col.w, col.h); },
};

// ------------------------------------------------------------------ Underworld Empire: rain-soaked neon city
const underworld = {
  windowTop: 0.14, windowBottom: 0.08, spinMs: 850, stopCadenceMs: 150,
  winColor: "#ff2ed1", particle: ["#ff2ed1", "#2fb3ff", "#ffb02e"],
  paintScene(ctx, W, H, t, budget) {
    ctx.drawImage(cached("underworld", W, H, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, H, [[0, "#05060d"], [0.55, "#151a33"], [1, "#030306"]]); c.fillRect(0, 0, W, H);
      const rnd = seeded(11);
      let x = 0;
      while (x < W) { // skyline with lit windows
        const bw = W * (0.05 + rnd() * 0.08), bh = H * (0.25 + rnd() * 0.45);
        c.fillStyle = "#0b0d18"; c.fillRect(x, H - bh, bw, bh);
        for (let wy = H - bh + 8; wy < H - 6; wy += 9) for (let wx = x + 4; wx < x + bw - 4; wx += 7) if (rnd() < 0.22) { c.fillStyle = rnd() < 0.7 ? "rgba(255,210,120,.55)" : "rgba(120,200,255,.45)"; c.fillRect(wx, wy, 3, 4); }
        x += bw + 2;
      }
      c.fillStyle = "rgba(255,46,209,.85)"; c.font = `italic 900 ${Math.round(H * 0.07)}px Georgia, serif`; c.textAlign = "center"; c.textBaseline = "middle";
      c.shadowColor = "#ff2ed1"; c.shadowBlur = 18; c.fillText("Underworld Empire", W / 2, H * 0.07); c.shadowBlur = 0;
    }), 0, 0);
    if (!t || !budget.parallax) return;
    // rain streaks (deterministic per frame time) and a flickering neon underline
    ctx.strokeStyle = "rgba(170,190,255,.22)"; ctx.lineWidth = 1;
    ctx.beginPath();
    const drops = budget.particles > 60 ? 70 : 35;
    for (let i = 0; i < drops; i++) {
      const x = (i * 97.13 + t * 0.05 * (1 + (i % 3))) % W;
      const y = (i * 53.7 + t * 0.6 * (1 + (i % 4) * 0.3)) % H;
      ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 14);
    }
    ctx.stroke();
    const flick = Math.sin(t / 70) > -0.85 ? 1 : 0.25;
    ctx.fillStyle = `rgba(47,179,255,${0.6 * flick})`; ctx.fillRect(W * 0.25, H * 0.115, W * 0.5, 2);
  },
  paintWindow(ctx, L) { rr(ctx, L.x0 - 8, L.y0 - 8, L.w + 16, L.h + 16, 8); ctx.fillStyle = "#0b0b12"; ctx.fill(); ctx.strokeStyle = "#ff2ed1"; ctx.lineWidth = 2; ctx.stroke(); },
  paintReelBed(ctx, col) { ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, "#0d0f17"], [0.5, "#161926"], [1, "#0d0f17"]]); ctx.fillRect(col.x, col.y, col.w, col.h); },
  paintReelFrame(ctx, col) { ctx.strokeStyle = "rgba(47,179,255,.35)"; ctx.lineWidth = 1; ctx.strokeRect(col.x, col.y, col.w, col.h); },
};

// ------------------------------------------------------------------ Reactor X: industrial reactor hall
const reactorx = {
  windowTop: 0.1, windowBottom: 0.06, spinMs: 800, stopCadenceMs: 120, reelSpeed: 0.024,
  winColor: "#8ff5ff", particle: ["#8ff5ff", "#ffe74f", "#ffffff"],
  paintScene(ctx, W, H, t, budget) {
    ctx.drawImage(cached("reactor", W, H, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, H, [[0, "#06090f"], [1, "#101826"]]); c.fillRect(0, 0, W, H);
      c.strokeStyle = "rgba(80,120,160,.18)"; c.lineWidth = 1;
      for (let x = 0; x < W; x += W / 24) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      for (let y = 0; y < H; y += H / 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      for (let i = 0; i < 10; i++) { c.fillStyle = i % 2 ? "#ffd21f" : "#111"; c.beginPath(); c.moveTo(i * W / 10, H); c.lineTo(i * W / 10 + W / 20, H * 0.96); c.lineTo((i + 1) * W / 10, H * 0.96); c.lineTo((i + 1) * W / 10 - W / 20, H); c.fill(); } // hazard stripe
      c.fillStyle = "#8ff5ff"; c.font = `800 ${Math.round(H * 0.05)}px system-ui, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("REACTOR X", W / 2, H * 0.05);
    }), 0, 0);
    if (!t || !budget.parallax) return;
    const pulse = 0.5 + 0.5 * Math.sin(t / 420);
    ctx.fillStyle = rad(ctx, W / 2, H * 0.55, 0, W * 0.6, [[0, `rgba(80,220,255,${0.12 + 0.1 * pulse})`], [1, "rgba(0,0,0,0)"]]); ctx.fillRect(0, 0, W, H);
    if (Math.sin(t / 37) > 0.6) { // occasional arc between pylons
      ctx.strokeStyle = "rgba(200,245,255,.75)"; ctx.lineWidth = 1.5; ctx.beginPath();
      let x = W * 0.02, y = H * 0.3; ctx.moveTo(x, y);
      for (let i = 1; i <= 8; i++) { x = W * 0.02 + (W * 0.96 * i) / 8; y = H * 0.3 + Math.sin(t / 13 + i * 2.1) * H * 0.03; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  },
  paintWindow(ctx, L) { rr(ctx, L.x0 - 6, L.y0 - 6, L.w + 12, L.h + 12, 6); ctx.fillStyle = "#1c2633"; ctx.fill(); ctx.strokeStyle = "#8ff5ff"; ctx.lineWidth = 1.5; ctx.stroke(); },
  paintReelBed(ctx, col) { ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, "#0a1018"], [0.5, "#121c28"], [1, "#0a1018"]]); ctx.fillRect(col.x, col.y, col.w, col.h); },
  paintReelFrame(ctx, col) {
    ctx.strokeStyle = "rgba(143,245,255,.45)"; ctx.lineWidth = 1; ctx.strokeRect(col.x, col.y, col.w, col.h);
    ctx.fillStyle = "#8ff5ff"; ctx.font = `700 ${Math.max(9, Math.round(col.w * 0.14))}px system-ui, sans-serif`; ctx.textAlign = "center";
    ctx.fillText(String(col.rows), col.x + col.w / 2, col.y + col.h + Math.max(10, col.w * 0.16)); // reel height readout
  },
};

export const SCENES = { lucky777, pharaohfortune, crystalcrown, underworld, reactorx };
export function clearScenes() { layers.clear(); }
