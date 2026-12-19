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
// V70 rebuild: the reels sit in a temple gateway. Sandstone is laid as coursed blocks with per-block tone,
// mortar shadow and grain; the lintel carries an original winged sun disc in gold leaf; papyrus-capital
// columns carry turquoise and lapis bands; carved glyph friezes run down the jambs. Torchlight and a dust
// shaft animate only when the quality budget allows ambient motion.
function sandstone(c, x, y, w, h, seed, rows = 10) {
  const rnd = seeded(seed), bh = h / rows;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.fillStyle = "#b78a52"; c.fillRect(x, y, w, h);
  for (let r = 0; r < rows; r++) {
    const bw = w / (2 + Math.floor(rnd() * 2)), off = r % 2 ? -bw / 2 : 0;
    for (let bx = x + off; bx < x + w; bx += bw) {
      const k = 0.82 + rnd() * 0.3;
      c.fillStyle = `rgb(${Math.round(196 * k)},${Math.round(150 * k)},${Math.round(92 * k)})`;
      c.fillRect(bx + 1.5, y + r * bh + 1.5, bw - 3, bh - 3);
      c.fillStyle = "rgba(255,240,200,.18)"; c.fillRect(bx + 1.5, y + r * bh + 1.5, bw - 3, 2); // lit top edge
      c.fillStyle = "rgba(60,30,10,.35)"; c.fillRect(bx + 1.5, y + r * bh + bh - 3.5, bw - 3, 2); // shadowed bottom edge
      for (let g = 0; g < 10; g++) { c.fillStyle = `rgba(90,55,25,${0.08 + rnd() * 0.1})`; c.fillRect(bx + rnd() * bw, y + r * bh + rnd() * bh, 1 + rnd() * 3, 1); }
    }
  }
  c.restore();
}
function goldLeaf(c, y0, y1) { return lin(c, 0, y0, 0, y1, [[0, "#fff1b8"], [0.25, "#e0b04a"], [0.5, "#8a5a12"], [0.75, "#f4cf6a"], [1, "#6a420c"]]); }
function wingedSun(c, cx, cy, s) {
  // feathered wings (layered, tapering), then the disc with a turquoise ring
  for (const dir of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      const n = 9 - row * 2, len = s * (2.3 - row * 0.45), y = cy + row * s * 0.16 - s * 0.12;
      for (let i = 0; i < n; i++) {
        const fx = cx + dir * (s * 0.55 + (i / n) * len), fw = len / n * 1.1, fh = s * (0.34 - row * 0.06) * (1 - (i / n) * 0.55);
        c.beginPath(); c.moveTo(fx, y); c.lineTo(fx + dir * fw, y); c.lineTo(fx + dir * fw * 0.6, y + fh); c.lineTo(fx - dir * fw * 0.1, y + fh); c.closePath();
        c.fillStyle = row === 1 ? "#1f8f9a" : goldLeaf(c, y, y + fh); c.fill();
        c.strokeStyle = "rgba(60,30,5,.6)"; c.lineWidth = 1; c.stroke();
      }
    }
  }
  c.beginPath(); c.arc(cx, cy, s * 0.5, 0, TAU); c.fillStyle = "#1f8f9a"; c.fill();
  c.beginPath(); c.arc(cx, cy, s * 0.4, 0, TAU); c.fillStyle = rad(c, cx - s * 0.12, cy - s * 0.12, 0, s * 0.45, [[0, "#fff2b0"], [0.5, "#f2b632"], [1, "#a8600c"]]); c.fill();
}
function glyphFrieze(c, x, y, w, h, seed) {
  // carved band of original pictographic marks: each is sunk relief (dark cut, lit lower edge)
  const rnd = seeded(seed), n = Math.max(4, Math.floor(h / (w * 1.1)));
  for (let i = 0; i < n; i++) {
    const cx = x + w / 2, cy = y + (i + 0.5) * (h / n), r = w * 0.3, kind = Math.floor(rnd() * 5);
    c.save(); c.translate(cx, cy);
    const cut = (draw) => { c.fillStyle = "rgba(255,235,190,.35)"; c.save(); c.translate(0.8, 1); draw(); c.restore(); c.fillStyle = "rgba(70,38,12,.75)"; draw(); };
    cut(() => {
      c.beginPath();
      if (kind === 0) { c.ellipse(0, 0, r, r * 0.45, 0, 0, TAU); c.fill(); }              // eye-shaped oval
      else if (kind === 1) { c.fillRect(-r * 0.15, -r, r * 0.3, r * 2); c.fillRect(-r * 0.7, -r * 0.2, r * 1.4, r * 0.3); } // standard
      else if (kind === 2) { c.moveTo(-r, r); c.lineTo(0, -r); c.lineTo(r, r); c.closePath(); c.fill(); } // pyramid
      else if (kind === 3) { for (let k = -1; k <= 1; k++) c.fillRect(k * r * 0.55 - r * 0.12, -r * 0.8, r * 0.24, r * 1.6); } // reeds
      else { c.arc(0, 0, r * 0.7, 0, TAU); c.fill(); }
    });
    c.restore();
  }
}
const pharaohfortune = {
  windowTop: 0.2, windowBottom: 0.1, windowSide: 0.085, spinMs: 900, stopCadenceMs: 170,
  winColor: "#4ff0e4", particle: ["#ffd56a", "#4ff0e4", "#fff4c2"],
  drumShade: "20,10,4", drumLight: "255,220,160",
  paintScene(ctx, W, H, t, budget) {
    ctx.drawImage(cached("pharaoh70", W, H, (c) => {
      // dim inner sanctum behind the gate
      c.fillStyle = lin(c, 0, 0, 0, H, [[0, "#1a0f06"], [0.5, "#2c1a0a"], [1, "#0e0703"]]); c.fillRect(0, 0, W, H);
      // gate jambs (sandstone) with carved friezes
      const jw = W * 0.085;
      sandstone(c, 0, H * 0.14, jw, H * 0.86, 11, 12); sandstone(c, W - jw, H * 0.14, jw, H * 0.86, 23, 12);
      glyphFrieze(c, jw * 0.18, H * 0.25, jw * 0.64, H * 0.58, 5); glyphFrieze(c, W - jw * 0.82, H * 0.25, jw * 0.64, H * 0.58, 9);
      // columns' turquoise / lapis bands and papyrus capitals on the jambs
      for (const x of [0, W - jw]) {
        for (const [yy, col] of [[0.86, "#1f8f9a"], [0.9, "#1d3b8f"], [0.22, "#1d3b8f"], [0.245, "#1f8f9a"]]) { c.fillStyle = col; c.fillRect(x, H * yy, jw, H * 0.012); }
        c.beginPath(); c.moveTo(x, H * 0.2); c.quadraticCurveTo(x + jw / 2, H * 0.12, x + jw, H * 0.2); c.closePath(); c.fillStyle = goldLeaf(c, H * 0.12, H * 0.2); c.fill();
      }
      // lintel: big block with cavetto cornice, winged sun disc
      sandstone(c, 0, 0, W, H * 0.15, 3, 3);
      c.fillStyle = lin(c, 0, 0, 0, H * 0.035, [[0, "#f6d79a"], [1, "#8a5f2c"]]); c.fillRect(0, 0, W, H * 0.03);
      for (let x = 0; x < W; x += W / 40) { c.fillStyle = "rgba(60,30,10,.35)"; c.fillRect(x, 0, 1.5, H * 0.03); } // cornice fluting
      c.fillStyle = "rgba(0,0,0,.35)"; c.fillRect(0, H * 0.15, W, H * 0.012); // lintel shadow on the gate
      wingedSun(c, W / 2, H * 0.08, H * 0.085);
      // stepped threshold
      for (let i = 0; i < 3; i++) { const y = H * (0.925 + i * 0.025); sandstone(c, W * (0.04 - i * 0.02), y, W * (0.92 + i * 0.04), H * 0.025, 40 + i, 1); }
    }), 0, 0);
    if (!t || !budget.parallax) return;
    // torchlight from both jambs (flicker) and a slow dust shaft from the lintel
    for (const [x, ph] of [[W * 0.04, 0], [W * 0.96, 2.1]]) {
      const f = 0.8 + 0.12 * Math.sin(t / 83 + ph) + 0.08 * Math.sin(t / 37 + ph * 3);
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = rad(ctx, x, H * 0.3, 0, W * 0.35 * f, [[0, "rgba(255,170,70,.26)"], [0.5, "rgba(255,120,30,.08)"], [1, "rgba(255,100,20,0)"]]);
      ctx.fillRect(x - W * 0.4, 0, W * 0.8, H * 0.8);
      ctx.restore();
    }
    const rnd = seeded(91);
    ctx.fillStyle = "rgba(255,226,170,.55)";
    for (let i = 0; i < 26; i++) {
      const x = W * (0.3 + rnd() * 0.4) + Math.sin(t / 2000 + i) * W * 0.02, y = ((rnd() * H + t * (0.004 + rnd() * 0.006)) % (H * 0.8)) + H * 0.12;
      ctx.globalAlpha = 0.25 + 0.35 * rnd(); ctx.fillRect(x, y, 1.6, 1.6);
    }
    ctx.globalAlpha = 1;
  },
  paintWindow(ctx, L) {
    // gold-leaf fillet and a turquoise inlay line set into the stone
    const p = Math.max(6, L.x0 * 0.28);
    rr(ctx, L.x0 - p, L.y0 - p, L.w + p * 2, L.h + p * 2, 4); ctx.fillStyle = goldLeaf(ctx, L.y0 - p, L.y0 + L.h + p); ctx.fill();
    rr(ctx, L.x0 - p * 0.45, L.y0 - p * 0.45, L.w + p * 0.9, L.h + p * 0.9, 3); ctx.fillStyle = "#1f8f9a"; ctx.fill();
    ctx.fillStyle = "#0d0805"; ctx.fillRect(L.x0 - 2, L.y0 - 2, L.w + 4, L.h + 4);
  },
  paintReelBed(ctx, col) {
    // polished basalt slab
    ctx.fillStyle = lin(ctx, col.x, col.y, col.x + col.w, col.y + col.h, [[0, "#1d1712"], [0.5, "#2e251c"], [1, "#15100b"]]);
    ctx.fillRect(col.x, col.y, col.w, col.h);
  },
  paintReelFrame(ctx, col) {
    ctx.fillStyle = goldLeaf(ctx, col.y, col.y + col.h);
    ctx.fillRect(col.x - 1.5, col.y, 1.5, col.h); ctx.fillRect(col.x + col.w, col.y, 1.5, col.h);
  },
};

// ------------------------------------------------------------------ Crystal Crown: crystal cavern with refraction
// V70 rebuild ("Crown Jewels Progressive"): a jeweller's salon. Midnight velvet with a woven nap, platinum
// pilasters, an original jewelled crown emblem whose stones are cut as real brilliants (table, star and
// kite facets shaded by a key light, with thin spectral dispersion slivers), and a platinum window bezel
// set with pave studs. Only the stud glints animate, and only on budgets with ambient motion.
function brilliant(c, cx, cy, r, hue, seed) {
  // top view of a round brilliant: girdle (16), crown facets fanning to an octagonal table
  const rnd = seeded(seed), key = -Math.PI * 0.75; // light from the upper left
  const g = (i, n, rr) => [cx + Math.cos((i / n) * TAU) * rr, cy + Math.sin((i / n) * TAU) * rr];
  for (let i = 0; i < 16; i++) {
    const [x0, y0] = g(i, 16, r), [x1, y1] = g(i + 1, 16, r), [tx, ty] = g(Math.floor(i / 2) + (i % 2 ? 1 : 0), 8, r * 0.55);
    const mid = ((i + 0.5) / 16) * TAU, lit = 0.5 + 0.5 * Math.cos(mid - key) + (rnd() - 0.5) * 0.25;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(tx, ty); c.closePath();
    c.fillStyle = `hsl(${hue},${hue < 0 ? 0 : 70}%,${Math.round(18 + lit * 62)}%)`; c.fill();
  }
  c.beginPath(); for (let i = 0; i < 8; i++) { const [x, y] = g(i + 0.5, 8, r * 0.55); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.closePath();
  c.fillStyle = rad(c, cx - r * 0.2, cy - r * 0.25, 0, r * 0.6, [[0, `hsl(${hue},60%,92%)`], [1, `hsl(${hue},70%,48%)`]]); c.fill();
  c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 0.8; c.stroke();
  // dispersion: two thin spectral slivers ("fire")
  c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = 0.55;
  for (const [a, col] of [[0.3, "#ff5fa8"], [2.4, "#5fd8ff"], [4.2, "#b6ff7a"]]) { c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r * 0.95, a, a + 0.18); c.closePath(); c.fillStyle = col; c.fill(); }
  c.restore();
  c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.strokeStyle = "rgba(230,236,245,.9)"; c.lineWidth = Math.max(1, r * 0.12); c.stroke(); // platinum collet
}
function platinum(c, y0, y1) { return lin(c, 0, y0, 0, y1, [[0, "#ffffff"], [0.18, "#c9d0da"], [0.45, "#8d96a3"], [0.55, "#eef2f6"], [0.8, "#aab3be"], [1, "#5f6874"]]); }
function velvet(c, W, H, seed) {
  c.fillStyle = rad(c, W / 2, H * 0.45, 0, W * 0.9, [[0, "#1b2366"], [0.6, "#0d1240"], [1, "#05071c"]]); c.fillRect(0, 0, W, H);
  const rnd = seeded(seed);
  for (let i = 0; i < W * H / 60; i++) { c.fillStyle = rnd() > 0.5 ? "rgba(140,160,255,.05)" : "rgba(0,0,0,.12)"; c.fillRect(rnd() * W, rnd() * H, 1, 2); } // nap
}
const crystalcrown = {
  windowTop: 0.27, windowBottom: 0.06, windowSide: 0.075, spinMs: 950, stopCadenceMs: 150,
  winColor: "#bff0ff", particle: ["#ffffff", "#8fd7ff", "#ff9fe0", "#7affc9"],
  drumShade: "4,6,24", drumLight: "200,220,255",
  paintScene(ctx, W, H, t, budget) {
    ctx.drawImage(cached("crown70", W, H, (c) => {
      velvet(c, W, H, 17);
      // platinum pilasters with fluting
      for (const x of [W * 0.012, W * 0.988 - W * 0.05]) {
        c.fillStyle = lin(c, x, 0, x + W * 0.05, 0, [[0, "#4b525c"], [0.3, "#f3f6f9"], [0.55, "#9aa3ae"], [0.8, "#dfe4ea"], [1, "#3a4048"]]);
        c.fillRect(x, H * 0.16, W * 0.05, H * 0.84);
        for (let k = 1; k < 4; k++) { c.fillStyle = "rgba(40,45,55,.35)"; c.fillRect(x + (W * 0.05 * k) / 4, H * 0.18, 1.2, H * 0.8); }
      }
      // crown emblem: platinum band, five arches tipped with brilliants, centre stone
      const cx = W / 2, by = H * 0.17, bw = W * 0.44, bh = H * 0.04;
      c.fillStyle = "rgba(0,0,0,.4)"; c.beginPath(); c.ellipse(cx, by + bh * 1.4, bw * 0.55, bh * 0.5, 0, 0, TAU); c.fill(); // shadow on velvet
      const tips = [-0.5, -0.25, 0, 0.25, 0.5].map((k, i) => [cx + k * bw, by - H * (i === 2 ? 0.125 : i % 2 ? 0.095 : 0.07)]);
      c.beginPath(); c.moveTo(cx - bw / 2, by);
      tips.forEach(([x, y], i) => { const px = i ? tips[i - 1][0] : cx - bw / 2; c.quadraticCurveTo((px + x) / 2, by - H * 0.02, x, y); });
      c.quadraticCurveTo(cx + bw / 2, by - H * 0.02, cx + bw / 2, by); c.closePath();
      c.fillStyle = platinum(c, by - H * 0.13, by); c.fill(); c.strokeStyle = "rgba(255,255,255,.6)"; c.lineWidth = 1; c.stroke();
      rr(c, cx - bw / 2, by, bw, bh, bh * 0.3); c.fillStyle = platinum(c, by, by + bh); c.fill();
      [[-0.36, 210], [-0.12, 350], [0.12, 140], [0.36, 210]].forEach(([k, hue], i) => brilliant(c, cx + k * bw, by + bh / 2, bh * 0.34, hue, 50 + i));
      tips.forEach(([x, y], i) => brilliant(c, x, y, H * (i === 2 ? 0.024 : 0.014), i === 2 ? -1 : [200, 330, 0, 160, 200][i], 60 + i));
      brilliant(c, cx, by - H * 0.05, H * 0.03, 220, 77); // sapphire centre stone
    }), 0, 0);
  },
  paintWindow(ctx, L) {
    // platinum bezel: outer polished band, millegrain edge, inner bevel; pave studs along top and bottom
    const p = Math.max(8, L.x0 * 0.5);
    rr(ctx, L.x0 - p, L.y0 - p, L.w + p * 2, L.h + p * 2, p * 0.9); ctx.fillStyle = platinum(ctx, L.y0 - p, L.y0 + L.h + p); ctx.fill();
    rr(ctx, L.x0 - p * 0.35, L.y0 - p * 0.35, L.w + p * 0.7, L.h + p * 0.7, p * 0.4); ctx.fillStyle = lin(ctx, 0, L.y0, 0, L.y0 + L.h, [[0, "#3c4350"], [1, "#11151c"]]); ctx.fill();
    const r = Math.max(1.6, p * 0.2), n = Math.floor(L.w / (r * 3.2));
    this._studs = [];
    for (let i = 0; i <= n; i++) for (const y of [L.y0 - p * 0.68, L.y0 + L.h + p * 0.68]) {
      const x = L.x0 + (L.w * i) / n;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = rad(ctx, x - r * 0.3, y - r * 0.3, 0, r, [[0, "#ffffff"], [0.6, "#cfe2ff"], [1, "#6a7c99"]]); ctx.fill();
      this._studs.push([x, y, r]);
    }
  },
  paintReelBed(ctx, col) {
    ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, "#0a0f33"], [0.5, "#1a2266"], [1, "#0a0f33"]]); ctx.fillRect(col.x, col.y, col.w, col.h);
  },
  paintReelFrame(ctx, col) { ctx.fillStyle = "rgba(220,230,245,.55)"; ctx.fillRect(col.x - 1, col.y, 1, col.h); ctx.fillRect(col.x + col.w, col.y, 1, col.h); },
  paintGlass(ctx, L, budget) {
    // stud glints: four-point stars that come and go (ambient budgets only; deterministic per frame time)
    const t = performance.now();
    if (!budget || !budget.parallax || !budget.ambientFps || !this._studs) return;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    this._studs.forEach(([x, y, r], i) => {
      const a = Math.max(0, Math.sin(t / 700 + i * 2.39)) ** 8;
      if (a < 0.05) return;
      ctx.globalAlpha = a; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x - r * 4, y); ctx.lineTo(x + r * 4, y); ctx.moveTo(x, y - r * 4); ctx.lineTo(x, y + r * 4); ctx.stroke();
    });
    ctx.restore();
  },
};

// ------------------------------------------------------------------ Underworld Empire: rain-soaked neon city
// V70 rebuild: a 1930s city street at night. Stepped art-deco towers with lit window grids and searchlights;
// a tube-neon sign (soft bloom + bright core) on a bolted board; below the reels a wet street with an
// original vintage sedan, a street lamp and their reflections. Rain and neon flicker run only on budgets
// with ambient motion.
function neonText(ctx, text, x, y, size, color, on = 1) {
  ctx.font = `italic 900 ${size}px Georgia, 'Times New Roman', serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  for (const [w, a] of [[size * 0.5, 0.06], [size * 0.25, 0.12], [size * 0.12, 0.3]]) { ctx.lineWidth = w; ctx.strokeStyle = color; ctx.globalAlpha = a * on; ctx.strokeText(text, x, y); }
  ctx.restore();
  ctx.lineWidth = Math.max(1.5, size * 0.06); ctx.strokeStyle = on > 0.5 ? "#ffe6fb" : "#5a2350"; ctx.strokeText(text, x, y); // the glass tube's hot core
}
function sedan(c, x, y, w) {
  // original 1930s-style sedan in side view: long hood, flowing fenders, running board, whitewall tyres
  const h = w * 0.34;
  c.save(); c.translate(x, y);
  c.fillStyle = "#07080d";
  c.beginPath();
  c.moveTo(0, -h * 0.25); c.quadraticCurveTo(w * 0.02, -h * 0.55, w * 0.16, -h * 0.58); // grille & front fender
  c.lineTo(w * 0.44, -h * 0.6); c.quadraticCurveTo(w * 0.5, -h * 1.05, w * 0.62, -h * 1.02); // hood to windscreen
  c.lineTo(w * 0.8, -h * 1.0); c.quadraticCurveTo(w * 0.96, -h * 0.95, w, -h * 0.45); // roof to trunk
  c.lineTo(w, -h * 0.2); c.lineTo(0, -h * 0.2); c.closePath(); c.fill();
  c.fillStyle = "rgba(160,190,255,.22)"; c.beginPath(); c.moveTo(w * 0.55, -h * 0.62); c.quadraticCurveTo(w * 0.6, -h * 0.92, w * 0.66, -h * 0.93); c.lineTo(w * 0.79, -h * 0.92); c.lineTo(w * 0.83, -h * 0.62); c.closePath(); c.fill(); // side windows
  c.strokeStyle = "rgba(220,230,255,.5)"; c.lineWidth = 1.2; c.beginPath(); c.moveTo(w * 0.03, -h * 0.42); c.quadraticCurveTo(w * 0.4, -h * 0.5, w * 0.98, -h * 0.4); c.stroke(); // chrome trim
  for (const wx of [w * 0.2, w * 0.8]) {
    c.beginPath(); c.arc(wx, -h * 0.18, h * 0.24, 0, TAU); c.fillStyle = "#020204"; c.fill();
    c.beginPath(); c.arc(wx, -h * 0.18, h * 0.16, 0, TAU); c.fillStyle = "#d9dde6"; c.fill(); // whitewall
    c.beginPath(); c.arc(wx, -h * 0.18, h * 0.1, 0, TAU); c.fillStyle = "#3a3f4a"; c.fill();
  }
  c.restore();
}
const underworld = {
  windowTop: 0.19, windowBottom: 0.2, windowSide: 0.06, spinMs: 850, stopCadenceMs: 150,
  winColor: "#ff2ed1", particle: ["#ff2ed1", "#2fb3ff", "#ffb02e"],
  drumShade: "2,2,8", drumLight: "255,140,230",
  paintScene(ctx, W, H, t, budget) {
    ctx.drawImage(cached("underworld70", W, H, (c) => {
      c.fillStyle = lin(c, 0, 0, 0, H, [[0, "#04050c"], [0.5, "#121730"], [0.86, "#0a0c18"], [1, "#05060b"]]); c.fillRect(0, 0, W, H);
      // searchlight beams in the haze
      c.save(); c.globalCompositeOperation = "lighter";
      for (const [x, a] of [[W * 0.2, -0.35], [W * 0.82, 0.3]]) {
        c.save(); c.translate(x, H * 0.97); c.rotate(a);
        c.fillStyle = lin(c, 0, 0, 0, -H, [[0, "rgba(170,190,255,.14)"], [1, "rgba(170,190,255,0)"]]);
        c.beginPath(); c.moveTo(-W * 0.02, 0); c.lineTo(-W * 0.1, -H); c.lineTo(W * 0.1, -H); c.lineTo(W * 0.02, 0); c.closePath(); c.fill(); c.restore();
      }
      c.restore();
      // art-deco skyline: stepped crowns, lit window grids
      const rnd = seeded(31);
      let x = -W * 0.02;
      while (x < W) {
        const bw = W * (0.09 + rnd() * 0.08), bh = H * (0.42 + rnd() * 0.4), top = H * 0.975 - bh;
        c.fillStyle = `rgb(${10 + rnd() * 8},${12 + rnd() * 8},${24 + rnd() * 12})`;
        c.fillRect(x, top, bw, bh);
        for (let k = 1; k <= 3; k++) c.fillRect(x + bw * k * 0.12, top - k * H * 0.018, bw * (1 - k * 0.24), H * 0.02); // stepped crown
        c.fillRect(x + bw * 0.47, top - H * 0.09, bw * 0.06, H * 0.04); // spire
        for (let wy = top + 6; wy < H * 0.975 - 4; wy += 7) for (let wx = x + 3; wx < x + bw - 4; wx += 6) if (rnd() < 0.28) {
          c.fillStyle = rnd() < 0.75 ? `rgba(255,${190 + rnd() * 40},110,${0.35 + rnd() * 0.4})` : "rgba(120,200,255,.45)"; c.fillRect(wx, wy, 2.5, 3.5);
        }
        x += bw + W * 0.01;
      }
      // street: wet asphalt with a kerb line
      const sy = H * 0.975;
      c.fillStyle = lin(c, 0, sy, 0, H, [[0, "#0c0e18"], [1, "#05060a"]]); c.fillRect(0, sy, W, H - sy);
      c.fillStyle = "rgba(200,210,240,.2)"; c.fillRect(0, sy, W, 1.5);
      // street lamp and sedan, with mirrored reflections in the wet street
      const lampX = W * 0.86;
      c.fillStyle = "#05060a"; c.fillRect(lampX - 2, sy - H * 0.17, 4, H * 0.17); c.fillRect(lampX - 10, sy - H * 0.175, 20, 4);
      c.save(); c.globalCompositeOperation = "lighter";
      c.fillStyle = rad(c, lampX, sy - H * 0.165, 0, W * 0.16, [[0, "rgba(255,214,140,.55)"], [1, "rgba(255,180,90,0)"]]); c.fillRect(lampX - W * 0.2, sy - H * 0.4, W * 0.4, H * 0.4);
      c.restore();
      sedan(c, W * 0.1, sy, W * 0.3);
      c.save(); c.globalCompositeOperation = "lighter";
      c.fillStyle = rad(c, W * 0.105, sy - W * 0.3 * 0.34 * 0.38, 0, W * 0.06, [[0, "rgba(255,240,190,.9)"], [1, "rgba(255,220,150,0)"]]); c.fillRect(W * 0.02, sy - W * 0.12, W * 0.18, W * 0.12); // headlamp
      c.restore();
      c.save(); c.translate(0, sy * 2); c.scale(1, -1); c.globalAlpha = 0.25; // reflections
      sedan(c, W * 0.1, sy, W * 0.3);
      c.fillStyle = rad(c, lampX, sy - H * 0.165, 0, W * 0.12, [[0, "rgba(255,214,140,.6)"], [1, "rgba(255,180,90,0)"]]); c.fillRect(lampX - W * 0.15, sy - H * 0.35, W * 0.3, H * 0.35);
      c.restore();
      // sign board for the neon (bolted steel)
      rr(c, W * 0.12, H * 0.02, W * 0.76, H * 0.13, 6); c.fillStyle = lin(c, 0, H * 0.02, 0, H * 0.15, [[0, "#1b1d26"], [1, "#0b0c12"]]); c.fill();
      c.strokeStyle = "rgba(160,170,190,.35)"; c.lineWidth = 1; c.stroke();
      for (const bx of [W * 0.14, W * 0.86]) for (const byy of [H * 0.04, H * 0.13]) { c.beginPath(); c.arc(bx, byy, 2, 0, TAU); c.fillStyle = "#8a93a3"; c.fill(); }
    }), 0, 0);
    // neon sign: flickers briefly now and then on ambient budgets; steady otherwise
    const on = t && budget.parallax ? (Math.sin(t / 61) > -0.93 ? 1 : 0.2) : 1;
    neonText(ctx, "Underworld Empire", W / 2, H * 0.085, Math.round(H * 0.058), "#ff2ed1", on);
    if (!t || !budget.parallax) return;
    ctx.strokeStyle = "rgba(170,190,255,.2)"; ctx.lineWidth = 1; ctx.beginPath();
    const drops = budget.particles > 60 ? 80 : 40;
    for (let i = 0; i < drops; i++) {
      const x = (i * 97.13 + t * 0.05 * (1 + (i % 3))) % W, y = (i * 53.7 + t * 0.6 * (1 + (i % 4) * 0.3)) % H;
      ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 14);
    }
    ctx.stroke();
  },
  paintWindow(ctx, L) {
    // art-deco frame: black lacquer, chrome stepped corners, neon tube inset
    const p = Math.max(8, L.x0 * 0.75);
    rr(ctx, L.x0 - p, L.y0 - p, L.w + p * 2, L.h + p * 2, 3); ctx.fillStyle = lin(ctx, 0, L.y0 - p, 0, L.y0 + L.h + p, [[0, "#1a1b22"], [0.5, "#07080c"], [1, "#16171e"]]); ctx.fill();
    ctx.fillStyle = platinum(ctx, L.y0 - p, L.y0 + L.h + p);
    for (const [cx, cy, sx, sy] of [[L.x0 - p, L.y0 - p, 1, 1], [L.x0 + L.w + p, L.y0 - p, -1, 1], [L.x0 - p, L.y0 + L.h + p, 1, -1], [L.x0 + L.w + p, L.y0 + L.h + p, -1, -1]]) {
      for (let k = 0; k < 3; k++) ctx.fillRect(cx + (sx < 0 ? -(p * (1.6 - k * 0.4)) : 0), cy + (sy < 0 ? -(p * 0.18) : 0) + sy * k * p * 0.28, p * (1.6 - k * 0.4), p * 0.18);
    }
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    rr(ctx, L.x0 - p * 0.35, L.y0 - p * 0.35, L.w + p * 0.7, L.h + p * 0.7, 4);
    ctx.strokeStyle = "rgba(255,46,209,.35)"; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = "#ffc4f2"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  },
  paintReelBed(ctx, col) { ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, "#0d0f17"], [0.5, "#181b29"], [1, "#0d0f17"]]); ctx.fillRect(col.x, col.y, col.w, col.h); },
  paintReelFrame(ctx, col) { ctx.fillStyle = "rgba(47,179,255,.3)"; ctx.fillRect(col.x - 1, col.y, 1, col.h); ctx.fillRect(col.x + col.w, col.y, 1, col.h); },
};

// ------------------------------------------------------------------ Reactor X: industrial reactor hall
// V70 rebuild: riveted steel bulkheads, a glass containment vessel with a plasma core above the reels,
// coolant pipes with bolted flanges, tesla terminals, and a chamfered steel window frame with bolt heads
// and status LEDs. Plasma motion and arcs run only on budgets with ambient motion; the per-reel height
// readout (game information) is kept, now on small digital displays.
function steelPlates(c, W, H, seed) {
  const rnd = seeded(seed), cols = 4, rows = 5, pw = W / cols, ph = H / rows;
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const x = k * pw, y = r * ph, v = 30 + rnd() * 12;
    c.fillStyle = lin(c, x, y, x + pw, y + ph, [[0, `rgb(${v},${v + 8},${v + 16})`], [1, `rgb(${v - 10},${v - 4},${v + 4})`]]);
    c.fillRect(x + 1, y + 1, pw - 2, ph - 2);
    for (let s2 = 0; s2 < 14; s2++) { c.fillStyle = `rgba(200,220,240,${rnd() * 0.05})`; c.fillRect(x + rnd() * pw, y + rnd() * ph, rnd() * pw * 0.3, 1); } // scuffs
    for (const [rx, ry] of [[0.06, 0.08], [0.94, 0.08], [0.06, 0.92], [0.94, 0.92]]) rivet(c, x + pw * rx, y + ph * ry, Math.max(1.6, W * 0.005));
  }
}
function rivet(c, x, y, r) {
  c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = rad(c, x - r * 0.4, y - r * 0.4, 0, r * 1.2, [[0, "#c9d3de"], [0.6, "#56616e"], [1, "#1a1f26"]]); c.fill();
}
function pipe(c, x0, y0, x1, y1, r) {
  const vertical = x0 === x1;
  c.fillStyle = vertical ? lin(c, x0 - r, 0, x0 + r, 0, [[0, "#1b232c"], [0.35, "#8fa2b4"], [0.5, "#d4dee8"], [1, "#151b22"]])
    : lin(c, 0, y0 - r, 0, y0 + r, [[0, "#1b232c"], [0.35, "#8fa2b4"], [0.5, "#d4dee8"], [1, "#151b22"]]);
  if (vertical) c.fillRect(x0 - r, Math.min(y0, y1), r * 2, Math.abs(y1 - y0)); else c.fillRect(Math.min(x0, x1), y0 - r, Math.abs(x1 - x0), r * 2);
  const len = vertical ? Math.abs(y1 - y0) : Math.abs(x1 - x0);
  for (let d = len * 0.2; d < len; d += len * 0.3) { // flanges with bolts
    const fx = vertical ? x0 : Math.min(x0, x1) + d, fy = vertical ? Math.min(y0, y1) + d : y0;
    c.fillStyle = "#2b333d"; if (vertical) c.fillRect(fx - r * 1.4, fy - r * 0.3, r * 2.8, r * 0.6); else c.fillRect(fx - r * 0.3, fy - r * 1.4, r * 0.6, r * 2.8);
    rivet(c, vertical ? fx - r * 1.1 : fx, vertical ? fy : fy - r * 1.1, r * 0.22); rivet(c, vertical ? fx + r * 1.1 : fx, vertical ? fy : fy + r * 1.1, r * 0.22);
  }
}
const reactorx = {
  windowTop: 0.19, windowBottom: 0.1, windowSide: 0.07, spinMs: 800, stopCadenceMs: 120, reelSpeed: 0.024,
  winColor: "#8ff5ff", particle: ["#8ff5ff", "#ffe74f", "#ffffff"],
  drumShade: "2,8,14", drumLight: "160,240,255",
  paintScene(ctx, W, H, t, budget) {
    const cx = W / 2, cy = H * 0.1, vr = W * 0.2, vh = H * 0.15;
    ctx.drawImage(cached("reactor70", W, H, (c) => {
      steelPlates(c, W, H, 19);
      // coolant pipes along both sides and across the top
      const pr = Math.max(4, W * 0.016);
      pipe(c, W * 0.03, H * 0.08, W * 0.03, H, pr); pipe(c, W * 0.97, H * 0.08, W * 0.97, H, pr);
      pipe(c, W * 0.03, H * 0.08, W * 0.3, H * 0.08, pr); pipe(c, W * 0.7, H * 0.08, W * 0.97, H * 0.08, pr);
      // containment vessel: steel end caps and a glass cylinder (the plasma is painted per frame)
      c.fillStyle = "#05090e"; rr(c, cx - vr, cy - vh / 2, vr * 2, vh, vh * 0.2); c.fill();
      for (const yy of [cy - vh / 2 - H * 0.02, cy + vh / 2 - H * 0.005]) {
        rr(c, cx - vr * 1.08, yy, vr * 2.16, H * 0.025, 3); c.fillStyle = lin(c, 0, yy, 0, yy + H * 0.025, [[0, "#c5d0db"], [0.5, "#4d5865"], [1, "#222932"]]); c.fill();
        for (let k = 0; k < 9; k++) rivet(c, cx - vr + (vr * 2 * k) / 8, yy + H * 0.0125, Math.max(1.4, W * 0.004));
      }
      // tesla terminals at the top corners
      for (const tx of [W * 0.12, W * 0.88]) {
        c.fillStyle = "#2a323c"; c.fillRect(tx - 3, H * 0.03, 6, H * 0.12);
        for (let k = 0; k < 5; k++) { c.fillStyle = k % 2 ? "#b87333" : "#8a5426"; c.fillRect(tx - 6, H * (0.05 + k * 0.018), 12, H * 0.012); } // copper coil
        c.beginPath(); c.arc(tx, H * 0.03, W * 0.018, 0, TAU); c.fillStyle = rad(c, tx - 3, H * 0.025, 0, W * 0.02, [[0, "#eef3f7"], [1, "#4b5560"]]); c.fill();
      }
      // stencilled label and hazard stripes
      c.fillStyle = "rgba(255,210,31,.85)"; c.font = `800 ${Math.round(H * 0.035)}px system-ui, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("REACTOR X  \u00b7  CORE 01", W / 2, H * 0.205 - H * 0.035);
      for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? "#ffd21f" : "#111"; c.beginPath(); c.moveTo(i * W / 12, H); c.lineTo(i * W / 12 + W / 24, H * 0.965); c.lineTo((i + 1) * W / 12, H * 0.965); c.lineTo((i + 1) * W / 12 - W / 24, H); c.fill(); }
    }), 0, 0);
    // plasma core inside the glass: static glow on Low, swirling bands and arcs on ambient budgets
    const live = t && budget.parallax;
    const ph = live ? t / 600 : 0, pulse = live ? 0.75 + 0.25 * Math.sin(t / 380) : 0.85;
    ctx.save(); rr(ctx, cx - vr * 0.96, cy - vh * 0.46, vr * 1.92, vh * 0.92, vh * 0.16); ctx.clip();
    ctx.fillStyle = rad(ctx, cx, cy, 0, vr, [[0, `rgba(230,255,255,${pulse})`], [0.25, "rgba(90,230,255,.85)"], [0.7, "rgba(20,90,160,.6)"], [1, "rgba(5,20,40,.9)"]]);
    ctx.fillRect(cx - vr, cy - vh, vr * 2, vh * 2);
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = `rgba(150,240,255,${0.18 + 0.06 * k})`; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i <= 24; i++) { const x = cx - vr + (vr * 2 * i) / 24, y = cy + Math.sin(i * 0.55 + ph * (1 + k * 0.3) + k) * vh * 0.22; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = lin(ctx, 0, cy - vh / 2, 0, cy + vh / 2, [[0, "rgba(255,255,255,.28)"], [0.15, "rgba(255,255,255,0)"], [0.85, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,.35)"]]); // glass cylinder shading
    ctx.fillRect(cx - vr, cy - vh / 2, vr * 2, vh);
    ctx.restore();
    if (live && Math.sin(t / 37) > 0.55) { // arc from the terminals to the vessel
      ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.strokeStyle = "rgba(210,248,255,.85)"; ctx.lineWidth = 1.5;
      for (const tx of [W * 0.12, W * 0.88]) {
        ctx.beginPath(); ctx.moveTo(tx, H * 0.03);
        for (let i = 1; i <= 6; i++) { const k = i / 6, x = tx + (cx + (tx < cx ? -vr : vr) - tx) * k, y = H * 0.03 + (cy - H * 0.03) * k + Math.sin(t / 11 + i * 2.3 + tx) * H * 0.02; ctx.lineTo(x, y); }
        ctx.stroke();
      }
      ctx.restore();
    }
  },
  paintWindow(ctx, L) {
    // chamfered steel frame, bolt heads, status LEDs
    const p = Math.max(8, L.x0 * 0.6), x = L.x0 - p, y = L.y0 - p, w = L.w + p * 2, h = L.h + p * 2, ch = p * 1.2;
    ctx.beginPath(); ctx.moveTo(x + ch, y); ctx.lineTo(x + w - ch, y); ctx.lineTo(x + w, y + ch); ctx.lineTo(x + w, y + h - ch); ctx.lineTo(x + w - ch, y + h); ctx.lineTo(x + ch, y + h); ctx.lineTo(x, y + h - ch); ctx.lineTo(x, y + ch); ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, y, 0, y + h, [[0, "#7d8a98"], [0.08, "#3b4450"], [0.92, "#262d36"], [1, "#5d6976"]]); ctx.fill();
    ctx.strokeStyle = "rgba(200,220,235,.35)"; ctx.lineWidth = 1; ctx.stroke();
    for (let k = 0; k <= 8; k++) for (const yy of [y + p * 0.5, y + h - p * 0.5]) rivet(ctx, x + ch + ((w - ch * 2) * k) / 8, yy, Math.max(1.6, p * 0.17));
    for (let k = 0; k < 4; k++) { const lx = x + w - ch - k * p * 0.7, ly = y + p * 0.5; ctx.beginPath(); ctx.arc(lx - p * 0.4, ly, p * 0.14, 0, TAU); ctx.fillStyle = ["#3dff9a", "#3dff9a", "#ffd21f", "#8ff5ff"][k]; ctx.fill(); }
    ctx.fillStyle = "#04080c"; ctx.fillRect(L.x0 - 2, L.y0 - 2, L.w + 4, L.h + 4);
  },
  paintReelBed(ctx, col) { ctx.fillStyle = lin(ctx, 0, col.y, 0, col.y + col.h, [[0, "#0a1018"], [0.5, "#132030"], [1, "#0a1018"]]); ctx.fillRect(col.x, col.y, col.w, col.h); },
  paintReelFrame(ctx, col) {
    ctx.fillStyle = "rgba(143,245,255,.4)"; ctx.fillRect(col.x - 1, col.y, 1, col.h); ctx.fillRect(col.x + col.w, col.y, 1, col.h);
    // reel height readout on a small digital display under each reel
    const fs = Math.max(9, Math.round(col.w * 0.15)), bw = fs * 1.8, bx = col.x + col.w / 2 - bw / 2, by = col.y + col.h + 3;
    ctx.fillStyle = "#03070b"; ctx.fillRect(bx, by, bw, fs * 1.2); ctx.strokeStyle = "rgba(143,245,255,.5)"; ctx.lineWidth = 1; ctx.strokeRect(bx, by, bw, fs * 1.2);
    ctx.fillStyle = "#8ff5ff"; ctx.font = `700 ${fs}px ui-monospace, monospace`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(col.rows), col.x + col.w / 2, by + fs * 0.62);
  },
};

export const SCENES = { lucky777, pharaohfortune, crystalcrown, underworld, reactorx };
export function clearScenes() { layers.clear(); }
