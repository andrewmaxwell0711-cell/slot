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
// V70 rebuild: a 1960s-style electro-mechanical cabinet. Chrome is painted as a mirror (bands reflecting
// the casino ceiling and floor, a brushed grain, cylindrical pillars); the marquee is backlit glass with
// sunburst rays and enamel lettering; bulbs sit in sockets and bloom when lit; the reel window has a deep
// chrome bezel with numbered payline lamps taken from the server's line definitions.
function chrome(c, x0, y0, x1, y1, tint = 0) {
  // mirror-like chrome: dark floor reflection below, bright ceiling bands above, a hard horizon line
  const w = tint ? `rgba(255,${235 - tint},${200 - tint * 2},` : "rgba(255,255,255,";
  return lin(c, x0, y0, x1, y1, [[0, "#f4f6f9"], [0.08, "#b9c0ca"], [0.2, "#eef1f5"], [0.34, "#7c8592"], [0.47, "#d7dce3"],
    [0.5, "#3a414b"], [0.56, "#565e6a"], [0.72, "#a7afba"], [0.86, "#e6e9ee"], [1, w + "1)"]]);
}
function brushed(c, x, y, w, h, seed, alpha = 0.06) {
  const rnd = seeded(seed);
  for (let i = 0; i < h; i += 1.5) {
    c.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${alpha * rnd()})` : `rgba(0,0,0,${alpha * rnd()})`;
    c.fillRect(x, y + i, w, 1);
  }
}
function bulb(ctx, x, y, r, lit, t) {
  // chrome socket, then the glass envelope; a lit bulb is near-white at the filament with a warm bloom
  ctx.beginPath(); ctx.arc(x, y, r * 1.35, 0, TAU); ctx.fillStyle = rad(ctx, x - r * 0.3, y - r * 0.3, 0, r * 1.4, [[0, "#f2f4f7"], [0.55, "#7b838e"], [1, "#2b3038"]]); ctx.fill();
  if (lit) {
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    ctx.beginPath(); ctx.arc(x, y, r * 4, 0, TAU); ctx.fillStyle = rad(ctx, x, y, 0, r * 4, [[0, "rgba(255,214,120,.55)"], [0.4, "rgba(255,170,60,.18)"], [1, "rgba(255,150,40,0)"]]); ctx.fill();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = lit ? rad(ctx, x - r * 0.2, y - r * 0.25, 0, r, [[0, "#ffffff"], [0.35, "#fff1b8"], [0.8, "#ffb43c"], [1, "#c0701a"]])
    : rad(ctx, x - r * 0.3, y - r * 0.35, 0, r, [[0, "#f6ecd2"], [0.3, "#a3896a"], [1, "#4a3622"]]);
  ctx.fill();
  ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.4, r * 0.28, 0, TAU); ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fill(); // glass glint
}
function enamelText(c, text, x, y, size, fill, edge) {
  c.font = `900 ${size}px Georgia, 'Times New Roman', serif`; c.textAlign = "center"; c.textBaseline = "middle";
  for (let d = Math.max(2, size * 0.07); d > 0; d -= 1) { c.fillStyle = "#5a3a08"; c.fillText(text, x + d * 0.4, y + d); } // gold depth
  c.lineJoin = "round"; c.lineWidth = Math.max(2, size * 0.12); c.strokeStyle = edge; c.strokeText(text, x, y);
  c.fillStyle = fill; c.fillText(text, x, y);
  c.save(); c.globalCompositeOperation = "source-atop"; c.restore();
  c.fillStyle = "rgba(255,255,255,.28)"; c.fillText(text, x - size * 0.02, y - size * 0.05); // enamel gloss
  c.fillStyle = fill; c.globalAlpha = 0.55; c.fillText(text, x, y + size * 0.02); c.globalAlpha = 1;
}
const lucky777 = {
  windowTop: 0.23, windowBottom: 0.16, windowSide: 0.1, spinMs: 1000, stopCadenceMs: 260, reelSpeed: 0.022,
  drumShade: "40,30,20", drumLight: "255,255,255", stripSeam: "rgba(90,70,40,.3)",
  winColor: "#ffe07a", particle: ["#ffe07a", "#ffffff", "#ff4a3d"],
  paintScene(ctx, W, H, t) {
    ctx.drawImage(cached("777v70", W, H, (c) => {
      // cabinet body: chrome shell around a deep-red lacquer front
      rr(c, 0, 0, W, H, W * 0.06); c.fillStyle = chrome(c, 0, 0, 0, H); c.fill();
      brushed(c, 0, 0, W, H, 777, 0.05);
      rr(c, W * 0.035, H * 0.02, W * 0.93, H * 0.96, W * 0.045);
      c.fillStyle = lin(c, 0, 0, W, 0, [[0, "#3a0508"], [0.5, "#7d0e18"], [1, "#3a0508"]]); c.fill();
      c.fillStyle = rad(c, W * 0.5, H * 0.45, 0, W * 0.8, [[0, "rgba(255,90,90,.18)"], [1, "rgba(0,0,0,.45)"]]); c.fill();
      // chrome pillars, cylindrical: a hot specular line and dark terminator
      for (const px of [W * 0.035, W * 0.965 - W * 0.05]) {
        c.fillStyle = lin(c, px, 0, px + W * 0.05, 0, [[0, "#2c323a"], [0.22, "#f7f9fb"], [0.32, "#c4cbd4"], [0.6, "#58606c"], [0.85, "#aeb6c0"], [1, "#1d2228"]]);
        c.fillRect(px, H * 0.2, W * 0.05, H * 0.66);
      }
      // marquee: backlit glass with sunburst rays behind enamel lettering
      const mx = W * 0.09, my = H * 0.025, mw = W * 0.82, mh = H * 0.165;
      rr(c, mx - W * 0.012, my - W * 0.012, mw + W * 0.024, mh + W * 0.024, W * 0.035); c.fillStyle = chrome(c, 0, my, 0, my + mh); c.fill();
      rr(c, mx, my, mw, mh, W * 0.028); c.save(); c.clip();
      c.fillStyle = rad(c, W / 2, my + mh * 0.55, 0, mw * 0.65, [[0, "#fff9e6"], [0.45, "#ffd97a"], [1, "#c4761a"]]); c.fillRect(mx, my, mw, mh);
      c.globalAlpha = 0.22;
      for (let i = 0; i < 28; i++) {
        const a0 = (i / 28) * TAU, a1 = a0 + TAU / 56;
        c.beginPath(); c.moveTo(W / 2, my + mh * 0.62); c.arc(W / 2, my + mh * 0.62, mw, a0, a1); c.closePath();
        c.fillStyle = i % 2 ? "#fff6d8" : "#d0801c"; c.fill();
      }
      c.globalAlpha = 1;
      enamelText(c, "LUCKY", W / 2, my + mh * 0.3, Math.round(mh * 0.26), "#1b2a6b", "#fff6dc");
      enamelText(c, "777", W / 2, my + mh * 0.68, Math.round(mh * 0.5), "#c8101e", "#fff6dc");
      c.fillStyle = lin(c, 0, my, 0, my + mh, [[0, "rgba(255,255,255,.35)"], [0.12, "rgba(255,255,255,0)"], [0.9, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,.25)"]]); c.fillRect(mx, my, mw, mh);
      c.restore();
      // belly panel: chrome strip with engraved legend
      const by = H * 0.91, bh = H * 0.065;
      rr(c, W * 0.1, by, W * 0.8, bh, bh * 0.3); c.fillStyle = chrome(c, 0, by, 0, by + bh, 30); c.fill();
      // red enamel inlay in the chrome, with a light edge below (engraved)
      c.font = `800 ${Math.round(bh * 0.42)}px Georgia, serif`; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = "rgba(255,255,255,.85)"; c.fillText("5 PAYLINES \u00b7 CLASSIC 3 REEL", W / 2, by + bh / 2 + 1.5);
      c.fillStyle = "#9c0c16"; c.fillText("5 PAYLINES \u00b7 CLASSIC 3 REEL", W / 2, by + bh / 2);
    }), 0, 0);
    // bulb chase along the marquee top: one lit in three, stepping (static on Low / reduced motion)
    const n = 18, step = t ? Math.floor(t / 150) : 0, r = Math.max(2.2, W * 0.0095);
    for (let i = 0; i < n; i++) {
      const x = W * (0.12 + (0.76 * i) / (n - 1));
      bulb(ctx, x, H * 0.012 + r, r, (i + step) % 3 === 0, t);
    }
  },
  paintWindow(ctx, L) {
    const p = Math.max(12, L.x0 * 0.62);
    // deep chrome bezel with a dark lip where it meets the glass
    rr(ctx, L.x0 - p, L.y0 - p, L.w + p * 2, L.h + p * 2, p * 1.2); ctx.fillStyle = chrome(ctx, 0, L.y0 - p, 0, L.y0 + L.h + p); ctx.fill();
    rr(ctx, L.x0 - p * 0.45, L.y0 - p * 0.45, L.w + p * 0.9, L.h + p * 0.9, p * 0.6);
    ctx.fillStyle = lin(ctx, 0, L.y0 - p, 0, L.y0 + L.h + p, [[0, "#1a1d22"], [0.5, "#3b414a"], [1, "#0d0f12"]]); ctx.fill();
    // payline lamps on both sides, one per server line, at the row where that line starts / ends
    if (L.paylines && L.rowY) {
      const r = Math.max(6, p * 0.3), sides = [[L.x0 - p * 0.72, 0], [L.x0 + L.w + p * 0.72, L.paylines[0].length - 1]];
      for (const [x, reel] of sides) {
        const byRow = {};
        L.paylines.forEach((line, i) => { (byRow[line[reel]] = byRow[line[reel]] || []).push(i + 1); });
        for (const row of Object.keys(byRow)) {
          const ids = byRow[row], y0 = L.rowY(Number(row));
          ids.forEach((id, k) => {
            const y = y0 + (k - (ids.length - 1) / 2) * r * 2.3;
            ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
            ctx.fillStyle = rad(ctx, x - r * 0.3, y - r * 0.3, 0, r, [[0, "#fff4cf"], [0.6, "#e0a12c"], [1, "#7a4a0c"]]); ctx.fill();
            ctx.fillStyle = "#3a1a00"; ctx.font = `800 ${Math.round(r * 1.25)}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.fillText(String(id), x, y + 0.5);
          });
        }
      }
    }
  },
  paintReelBed(ctx, col) {
    // printed paper strip; the engine's drum lighting adds the curvature
    ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, "#ece6d8"], [0.5, "#fffdf7"], [1, "#ece6d8"]]);
    ctx.fillRect(col.x, col.y, col.w, col.h);
  },
  paintReelFrame(ctx, col) {
    // dark steel divider between drums
    ctx.fillStyle = lin(ctx, col.x - 3, 0, col.x + 3, 0, [[0, "rgba(0,0,0,0)"], [0.5, "rgba(0,0,0,.55)"], [1, "rgba(0,0,0,0)"]]);
    ctx.fillRect(col.x - 3, col.y, 6, col.h); ctx.fillRect(col.x + col.w - 3, col.y, 6, col.h);
  },
  paintGlass(ctx, L) {
    // line 1 marker (the classic red centre line), then the front glass: a soft diagonal reflection of the
    // marquee light and a bright top edge where the glass meets the bezel
    const yc = L.rowY ? L.rowY(1) : L.y0 + L.h / 2;
    ctx.strokeStyle = "rgba(220,20,30,.6)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L.x0, yc); ctx.lineTo(L.x0 + L.w, yc); ctx.stroke();
    ctx.save(); rr(ctx, L.x0, L.y0, L.w, L.h, 4); ctx.clip();
    ctx.fillStyle = lin(ctx, L.x0, L.y0, L.x0 + L.w, L.y0 + L.h, [[0, "rgba(255,255,255,0)"], [0.28, "rgba(255,255,255,0)"], [0.34, "rgba(255,255,255,.11)"], [0.42, "rgba(255,255,255,.03)"], [0.47, "rgba(255,255,255,0)"], [1, "rgba(255,255,255,0)"]]);
    ctx.fillRect(L.x0, L.y0, L.w, L.h);
    ctx.fillStyle = lin(ctx, 0, L.y0, 0, L.y0 + L.h * 0.08, [[0, "rgba(255,255,255,.22)"], [1, "rgba(255,255,255,0)"]]);
    ctx.fillRect(L.x0, L.y0, L.w, L.h * 0.08);
    ctx.restore();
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
