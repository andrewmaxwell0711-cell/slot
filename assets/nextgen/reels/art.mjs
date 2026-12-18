// Original rendered atlases, with V53-V58 Canvas2D fallback artwork and bitmap caching.
// All symbols use original Crystal Casino artwork (no third-party game assets).
// draw(ctx, game, id, s) paints one symbol into an s x s box at the origin.

import { drawPremium, loadAtlas, isAtlasReady } from "./premium-atlas.mjs";

const TAU = Math.PI * 2;

function lin(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}
function rad(ctx, x, y, r0, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}
function shine(ctx, s, alpha = 0.35) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = lin(ctx, 0, 0, 0, s * 0.5, [[0, "#fff"], [1, "rgba(255,255,255,0)"]]);
  ctx.beginPath();
  ctx.ellipse(s * 0.42, s * 0.26, s * 0.26, s * 0.12, -0.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}
function stroke(ctx, color, w) { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke(); }

// ---------------------------------------------------------------- shared metal / gem helpers
const GOLD = (ctx, s) => lin(ctx, 0, 0, 0, s, [[0, "#fff4c2"], [0.35, "#f1c75a"], [0.6, "#a8741d"], [1, "#ffe08a"]]);
const CHROME = (ctx, s) => lin(ctx, 0, 0, 0, s, [[0, "#ffffff"], [0.45, "#a9b2bf"], [0.55, "#5c6573"], [1, "#e9eef5"]]);

function facetGem(ctx, s, pts, base, light, dark) {
  const cx = s / 2, cy = s / 2;
  const P = pts.map(([x, y]) => [x * s, y * s]);
  poly(ctx, P);
  ctx.fillStyle = base;
  ctx.fill();
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    ctx.beginPath(); ctx.moveTo(cx, cy * 0.92); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.closePath();
    ctx.fillStyle = i % 2 ? light : dark;
    ctx.globalAlpha = 0.45; ctx.fill(); ctx.globalAlpha = 1;
  }
  poly(ctx, P); stroke(ctx, "rgba(255,255,255,.55)", s * 0.018);
  shine(ctx, s, 0.45);
}

// ---------------------------------------------------------------- V53 Lucky 777 (retro mechanical)
function seven(ctx, s, fill, edge) {
  ctx.save();
  ctx.translate(s * 0.5, s * 0.5); ctx.rotate(-0.06); ctx.translate(-s * 0.5, -s * 0.5);
  poly(ctx, [[0.2, 0.18], [0.82, 0.18], [0.82, 0.3], [0.52, 0.84], [0.33, 0.84], [0.6, 0.32], [0.2, 0.32]].map(([x, y]) => [x * s, y * s]));
  ctx.fillStyle = fill; ctx.fill(); stroke(ctx, edge, s * 0.05);
  poly(ctx, [[0.2, 0.18], [0.82, 0.18], [0.82, 0.3], [0.52, 0.84], [0.33, 0.84], [0.6, 0.32], [0.2, 0.32]].map(([x, y]) => [x * s, y * s]));
  stroke(ctx, "rgba(255,255,255,.7)", s * 0.012);
  ctx.restore();
}
function barPlate(ctx, s, y, h, label) {
  rr(ctx, s * 0.12, y, s * 0.76, h, h * 0.18);
  ctx.fillStyle = lin(ctx, 0, y, 0, y + h, [[0, "#2a2a2a"], [0.5, "#050505"], [1, "#333"]]);
  ctx.fill(); stroke(ctx, CHROME(ctx, s), s * 0.03);
  ctx.fillStyle = "#f6f1e3";
  ctx.font = `900 ${Math.round(h * 0.72)}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(label, s * 0.5, y + h * 0.54);
}
function bars(ctx, s, n) {
  const h = n === 1 ? s * 0.3 : n === 2 ? s * 0.24 : s * 0.2;
  const gap = s * 0.04;
  const total = n * h + (n - 1) * gap;
  for (let i = 0; i < n; i++) barPlate(ctx, s, (s - total) / 2 + i * (h + gap), h, "BAR");
}
function cherry(ctx, s) {
  ctx.beginPath(); ctx.moveTo(s * 0.34, s * 0.62); ctx.quadraticCurveTo(s * 0.42, s * 0.3, s * 0.62, s * 0.16);
  ctx.moveTo(s * 0.66, s * 0.6); ctx.quadraticCurveTo(s * 0.62, s * 0.34, s * 0.62, s * 0.16);
  stroke(ctx, "#3f6b1f", s * 0.04);
  ctx.beginPath(); ctx.ellipse(s * 0.7, s * 0.2, s * 0.13, s * 0.06, -0.5, 0, TAU); ctx.fillStyle = "#5c9a2e"; ctx.fill();
  for (const [x, y] of [[0.33, 0.68], [0.66, 0.66]]) {
    ctx.beginPath(); ctx.arc(x * s, y * s, s * 0.17, 0, TAU);
    ctx.fillStyle = rad(ctx, (x - 0.06) * s, (y - 0.06) * s, s * 0.02, s * 0.2, [[0, "#ff8a8a"], [0.45, "#d0101e"], [1, "#5e0208"]]);
    ctx.fill();
  }
}
function citrus(ctx, s, c0, c1, c2, elong) {
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.54, s * 0.34 * elong, s * 0.3, -0.2, 0, TAU);
  ctx.fillStyle = rad(ctx, s * 0.4, s * 0.42, s * 0.03, s * 0.42, [[0, c0], [0.5, c1], [1, c2]]); ctx.fill();
  for (let i = 0; i < 26; i++) { const a = i * 2.39; ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(s * (0.5 + Math.cos(a) * 0.22 * (i % 3) / 2), s * (0.54 + Math.sin(a) * 0.2 * (i % 3) / 2), s * 0.012, s * 0.012); }
  ctx.beginPath(); ctx.ellipse(s * 0.6, s * 0.22, s * 0.1, s * 0.045, -0.6, 0, TAU); ctx.fillStyle = "#4f8a2a"; ctx.fill();
  shine(ctx, s, 0.3);
}
function plum(ctx, s) {
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.56, s * 0.3, s * 0.33, 0.15, 0, TAU);
  ctx.fillStyle = rad(ctx, s * 0.4, s * 0.42, s * 0.02, s * 0.42, [[0, "#c79bff"], [0.45, "#5a1f8f"], [1, "#1f0636"]]); ctx.fill();
  ctx.beginPath(); ctx.moveTo(s * 0.52, s * 0.26); ctx.quadraticCurveTo(s * 0.44, s * 0.5, s * 0.5, s * 0.86); stroke(ctx, "rgba(0,0,0,.25)", s * 0.02);
  ctx.beginPath(); ctx.moveTo(s * 0.52, s * 0.26); ctx.lineTo(s * 0.56, s * 0.12); stroke(ctx, "#5a3a1a", s * 0.035);
  shine(ctx, s, 0.35);
}
function bell(ctx, s) {
  ctx.beginPath();
  ctx.moveTo(s * 0.5, s * 0.14);
  ctx.bezierCurveTo(s * 0.28, s * 0.16, s * 0.28, s * 0.45, s * 0.24, s * 0.62);
  ctx.quadraticCurveTo(s * 0.16, s * 0.72, s * 0.14, s * 0.76);
  ctx.lineTo(s * 0.86, s * 0.76);
  ctx.quadraticCurveTo(s * 0.84, s * 0.72, s * 0.76, s * 0.62);
  ctx.bezierCurveTo(s * 0.72, s * 0.45, s * 0.72, s * 0.16, s * 0.5, s * 0.14);
  ctx.fillStyle = GOLD(ctx, s); ctx.fill(); stroke(ctx, "#6b4710", s * 0.025);
  ctx.beginPath(); ctx.arc(s * 0.5, s * 0.82, s * 0.07, 0, TAU); ctx.fillStyle = "#c8962f"; ctx.fill();
  ctx.beginPath(); ctx.arc(s * 0.5, s * 0.12, s * 0.05, 0, TAU); stroke(ctx, "#a8741d", s * 0.025);
  shine(ctx, s, 0.4);
}
function blank(ctx, s) {
  ctx.fillStyle = "rgba(0,0,0,.05)";
  ctx.beginPath(); ctx.arc(s * 0.5, s * 0.5, s * 0.06, 0, TAU); ctx.fill();
}

// ---------------------------------------------------------------- V54 Pharaoh's Fortune (gold, sandstone, turquoise)
const TURQ = "#1fb5b0";
function egyptTile(ctx, s) {
  rr(ctx, s * 0.06, s * 0.06, s * 0.88, s * 0.88, s * 0.12);
  ctx.fillStyle = lin(ctx, 0, 0, 0, s, [[0, "#e9cf98"], [1, "#a47a3d"]]); ctx.globalAlpha = 0.18; ctx.fill(); ctx.globalAlpha = 1;
}
function mask(ctx, s) {
  egyptTile(ctx, s);
  // nemes headdress with turquoise stripes
  ctx.beginPath(); ctx.moveTo(s * 0.5, s * 0.08); ctx.bezierCurveTo(s * 0.12, s * 0.1, s * 0.12, s * 0.5, s * 0.16, s * 0.9);
  ctx.lineTo(s * 0.84, s * 0.9); ctx.bezierCurveTo(s * 0.88, s * 0.5, s * 0.88, s * 0.1, s * 0.5, s * 0.08); ctx.closePath();
  ctx.fillStyle = GOLD(ctx, s); ctx.fill();
  ctx.save(); ctx.clip();
  for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? TURQ : "rgba(0,0,0,0)"; ctx.fillRect(0, s * (0.2 + i * 0.08), s, s * 0.04); }
  ctx.restore();
  // face
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.5, s * 0.19, s * 0.25, 0, 0, TAU); ctx.fillStyle = lin(ctx, 0, s * 0.25, 0, s * 0.75, [[0, "#ffe9a8"], [1, "#c48b2c"]]); ctx.fill();
  ctx.fillStyle = "#14223a";
  for (const x of [0.42, 0.58]) { ctx.beginPath(); ctx.ellipse(s * x, s * 0.45, s * 0.045, s * 0.02, 0, 0, TAU); ctx.fill(); }
  ctx.beginPath(); ctx.moveTo(s * 0.36, s * 0.42); ctx.lineTo(s * 0.3, s * 0.45); ctx.moveTo(s * 0.64, s * 0.42); ctx.lineTo(s * 0.7, s * 0.45); stroke(ctx, "#14223a", s * 0.018);
  rr(ctx, s * 0.46, s * 0.68, s * 0.08, s * 0.18, s * 0.03); ctx.fillStyle = TURQ; ctx.fill(); // beard
  ctx.beginPath(); ctx.arc(s * 0.5, s * 0.16, s * 0.04, 0, TAU); ctx.fillStyle = "#c81d3a"; ctx.fill(); // uraeus gem
  shine(ctx, s, 0.3);
}
function falcon(ctx, s) {
  egyptTile(ctx, s);
  ctx.fillStyle = GOLD(ctx, s);
  ctx.beginPath(); ctx.moveTo(s * 0.5, s * 0.3);
  ctx.bezierCurveTo(s * 0.3, s * 0.2, s * 0.12, s * 0.34, s * 0.06, s * 0.52); ctx.lineTo(s * 0.26, s * 0.5); ctx.lineTo(s * 0.12, s * 0.64); ctx.lineTo(s * 0.34, s * 0.6);
  ctx.lineTo(s * 0.42, s * 0.86); ctx.lineTo(s * 0.58, s * 0.86); ctx.lineTo(s * 0.66, s * 0.6); ctx.lineTo(s * 0.88, s * 0.64); ctx.lineTo(s * 0.74, s * 0.5); ctx.lineTo(s * 0.94, s * 0.52);
  ctx.bezierCurveTo(s * 0.88, s * 0.34, s * 0.7, s * 0.2, s * 0.5, s * 0.3); ctx.fill(); stroke(ctx, "#6b4710", s * 0.02);
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(s * (0.2 + i * 0.04), s * (0.44 + i * 0.03)); ctx.lineTo(s * (0.36 + i * 0.02), s * (0.46 + i * 0.03)); ctx.moveTo(s * (0.8 - i * 0.04), s * (0.44 + i * 0.03)); ctx.lineTo(s * (0.64 - i * 0.02), s * (0.46 + i * 0.03)); stroke(ctx, TURQ, s * 0.018); }
  ctx.beginPath(); ctx.arc(s * 0.5, s * 0.24, s * 0.09, 0, TAU); ctx.fillStyle = GOLD(ctx, s); ctx.fill(); stroke(ctx, "#6b4710", s * 0.02);
  ctx.beginPath(); ctx.arc(s * 0.53, s * 0.22, s * 0.02, 0, TAU); ctx.fillStyle = "#111"; ctx.fill();
  poly(ctx, [[s * 0.57, s * 0.24], [s * 0.66, s * 0.27], [s * 0.57, s * 0.29]]); ctx.fillStyle = "#c48b2c"; ctx.fill();
  ctx.beginPath(); ctx.arc(s * 0.5, s * 0.1, s * 0.06, 0, TAU); ctx.fillStyle = "#e2452f"; ctx.fill(); // sun disc
}
function cat(ctx, s) {
  egyptTile(ctx, s);
  ctx.beginPath();
  ctx.moveTo(s * 0.36, s * 0.9); ctx.bezierCurveTo(s * 0.3, s * 0.6, s * 0.4, s * 0.48, s * 0.42, s * 0.36);
  ctx.lineTo(s * 0.38, s * 0.14); ctx.lineTo(s * 0.47, s * 0.26); ctx.lineTo(s * 0.55, s * 0.26); ctx.lineTo(s * 0.62, s * 0.14); ctx.lineTo(s * 0.6, s * 0.36);
  ctx.bezierCurveTo(s * 0.66, s * 0.5, s * 0.74, s * 0.66, s * 0.68, s * 0.9); ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, 0, s, s, [[0, "#3a3550"], [1, "#0e0c16"]]); ctx.fill(); stroke(ctx, "#d9b25b", s * 0.02);
  ctx.beginPath(); ctx.moveTo(s * 0.4, s * 0.5); ctx.quadraticCurveTo(s * 0.51, s * 0.56, s * 0.62, s * 0.5); stroke(ctx, GOLD(ctx, s), s * 0.035); // collar
  ctx.beginPath(); ctx.arc(s * 0.51, s * 0.55, s * 0.025, 0, TAU); ctx.fillStyle = TURQ; ctx.fill();
  ctx.fillStyle = "#e7c24e"; for (const x of [0.47, 0.56]) { ctx.beginPath(); ctx.ellipse(s * x, s * 0.33, s * 0.022, s * 0.012, 0, 0, TAU); ctx.fill(); }
  ctx.beginPath(); ctx.ellipse(s * 0.8, s * 0.86, s * 0.12, s * 0.03, 0, 0, TAU); ctx.moveTo(s * 0.68, s * 0.86); ctx.quadraticCurveTo(s * 0.86, s * 0.8, s * 0.8, s * 0.7); stroke(ctx, "#2a2638", s * 0.03);
  ctx.beginPath(); ctx.arc(s * 0.54, s * 0.18, s * 0.012, 0, TAU); ctx.fillStyle = "#ffd76a"; ctx.fill(); // earring
}
function ankh(ctx, s) {
  egyptTile(ctx, s);
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.27, s * 0.13, s * 0.16, 0, 0, TAU); stroke(ctx, GOLD(ctx, s), s * 0.08);
  rr(ctx, s * 0.22, s * 0.42, s * 0.56, s * 0.1, s * 0.03); ctx.fillStyle = GOLD(ctx, s); ctx.fill();
  poly(ctx, [[s * 0.44, s * 0.46], [s * 0.56, s * 0.46], [s * 0.6, s * 0.9], [s * 0.4, s * 0.9]]); ctx.fill();
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.27, s * 0.13, s * 0.16, 0, 0, TAU); stroke(ctx, "rgba(107,71,16,.7)", s * 0.012);
  ctx.fillStyle = TURQ; ctx.beginPath(); ctx.arc(s * 0.5, s * 0.47, s * 0.035, 0, TAU); ctx.fill();
  shine(ctx, s, 0.3);
}
function scarab(ctx, s) {
  egyptTile(ctx, s);
  ctx.fillStyle = lin(ctx, 0, 0, s, s, [[0, "#6ff1d6"], [0.5, "#118b84"], [1, "#05343a"]]);
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.58, s * 0.2, s * 0.26, 0, 0, TAU); ctx.fill(); stroke(ctx, GOLD(ctx, s), s * 0.025);
  ctx.beginPath(); ctx.moveTo(s * 0.5, s * 0.34); ctx.lineTo(s * 0.5, s * 0.84); stroke(ctx, GOLD(ctx, s), s * 0.02);
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.3, s * 0.12, s * 0.07, 0, 0, TAU); ctx.fillStyle = "#0c4d4f"; ctx.fill(); stroke(ctx, GOLD(ctx, s), s * 0.02);
  for (const d of [-1, 1]) {
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(s * (0.5 + d * 0.18), s * (0.48 + i * 0.12)); ctx.lineTo(s * (0.5 + d * 0.34), s * (0.42 + i * 0.16)); stroke(ctx, "#1d2b2b", s * 0.025); }
    ctx.beginPath(); ctx.moveTo(s * (0.5 + d * 0.1), s * 0.26); ctx.quadraticCurveTo(s * (0.5 + d * 0.36), s * 0.1, s * (0.5 + d * 0.4), s * 0.2); stroke(ctx, GOLD(ctx, s), s * 0.03);
  }
  ctx.beginPath(); ctx.arc(s * 0.5, s * 0.12, s * 0.07, 0, TAU); ctx.fillStyle = "#e2452f"; ctx.fill(); // pushed sun
  shine(ctx, s, 0.35);
}
function lotus(ctx, s) {
  egyptTile(ctx, s);
  const petal = (a, len, col) => { ctx.save(); ctx.translate(s * 0.5, s * 0.72); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.12, -len * 0.5, 0, -len); ctx.quadraticCurveTo(-s * 0.12, -len * 0.5, 0, 0); ctx.fillStyle = col; ctx.fill(); stroke(ctx, "rgba(255,255,255,.5)", s * 0.01); ctx.restore(); };
  [-0.9, 0.9].forEach((a) => petal(a, s * 0.4, "#2a9fb0"));
  [-0.5, 0.5].forEach((a) => petal(a, s * 0.5, lin(ctx, 0, 0, 0, s, [[0, "#ffd0e6"], [1, "#d1517f"]])));
  petal(0, s * 0.58, lin(ctx, 0, 0, 0, s, [[0, "#fff0f6"], [1, "#e46a9a"]]));
  rr(ctx, s * 0.3, s * 0.72, s * 0.4, s * 0.08, s * 0.03); ctx.fillStyle = GOLD(ctx, s); ctx.fill();
}
function papyrus(ctx, s) {
  egyptTile(ctx, s);
  rr(ctx, s * 0.2, s * 0.2, s * 0.6, s * 0.6, s * 0.02);
  ctx.fillStyle = lin(ctx, 0, 0, s, 0, [[0, "#d9bf86"], [0.5, "#f4e3b5"], [1, "#cfb075"]]); ctx.fill(); stroke(ctx, "#8a6a32", s * 0.015);
  for (const y of [0.2, 0.8]) { ctx.beginPath(); ctx.ellipse(s * 0.5, s * y, s * 0.33, s * 0.05, 0, 0, TAU); ctx.fillStyle = "#b48d4c"; ctx.fill(); stroke(ctx, "#6b4f22", s * 0.012); }
  ctx.strokeStyle = "#3b2a12"; ctx.lineWidth = s * 0.016;
  ctx.beginPath(); ctx.arc(s * 0.36, s * 0.38, s * 0.05, 0, TAU); ctx.stroke(); // glyph: eye-ish
  ctx.beginPath(); ctx.moveTo(s * 0.5, s * 0.32); ctx.lineTo(s * 0.5, s * 0.46); ctx.lineTo(s * 0.6, s * 0.46); ctx.stroke(); // glyph: leg
  ctx.beginPath(); ctx.moveTo(s * 0.64, s * 0.32); ctx.quadraticCurveTo(s * 0.7, s * 0.4, s * 0.64, s * 0.46); ctx.stroke();
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(s * 0.3, s * (0.56 + i * 0.06)); ctx.lineTo(s * 0.7, s * (0.56 + i * 0.06)); ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1; }
}
function sunDisc(ctx, s) {
  for (let i = 0; i < 16; i++) { ctx.save(); ctx.translate(s / 2, s / 2); ctx.rotate(i * TAU / 16); poly(ctx, [[0, -s * 0.46], [s * 0.04, -s * 0.3], [-s * 0.04, -s * 0.3]]); ctx.fillStyle = i % 2 ? "#ffd56a" : "#f08a24"; ctx.fill(); ctx.restore(); }
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.28, 0, TAU); ctx.fillStyle = rad(ctx, s * 0.44, s * 0.42, s * 0.02, s * 0.3, [[0, "#fff6c9"], [0.5, "#f5b52f"], [1, "#b2560f"]]); ctx.fill(); stroke(ctx, GOLD(ctx, s), s * 0.03);
  ctx.fillStyle = "#3a1d06"; ctx.font = `900 ${Math.round(s * 0.16)}px Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("WILD", s / 2, s * 0.52);
}
function templeGate(ctx, s) {
  poly(ctx, [[0.14, 0.9], [0.22, 0.18], [0.78, 0.18], [0.86, 0.9]].map(([x, y]) => [x * s, y * s]));
  ctx.fillStyle = lin(ctx, 0, 0, 0, s, [[0, "#f3dca6"], [1, "#a77a3b"]]); ctx.fill(); stroke(ctx, "#6b4f22", s * 0.02);
  rr(ctx, s * 0.18, s * 0.12, s * 0.64, s * 0.1, s * 0.02); ctx.fillStyle = GOLD(ctx, s); ctx.fill();
  poly(ctx, [[0.38, 0.9], [0.4, 0.42], [0.6, 0.42], [0.62, 0.9]].map(([x, y]) => [x * s, y * s]));
  ctx.fillStyle = rad(ctx, s * 0.5, s * 0.6, s * 0.02, s * 0.32, [[0, "#fff8d8"], [0.4, "#ffc94a"], [1, "#6b3b05"]]); ctx.fill();
  ctx.beginPath(); ctx.arc(s * 0.5, s * 0.17, s * 0.035, 0, TAU); ctx.fillStyle = TURQ; ctx.fill();
  ctx.fillStyle = "#3a1d06"; ctx.font = `800 ${Math.round(s * 0.1)}px Georgia, serif`; ctx.textAlign = "center"; ctx.fillText("BONUS", s / 2, s * 0.33);
}

// ---------------------------------------------------------------- V55 Crystal Crown (gemstones, refraction)
function crown(ctx, s) {
  poly(ctx, [[0.14, 0.72], [0.1, 0.3], [0.32, 0.5], [0.5, 0.18], [0.68, 0.5], [0.9, 0.3], [0.86, 0.72]].map(([x, y]) => [x * s, y * s]));
  ctx.fillStyle = lin(ctx, 0, s * 0.2, 0, s * 0.8, [[0, "#e9f6ff"], [0.4, "#8fd7ff"], [0.7, "#3c6fd8"], [1, "#c9ecff"]]); ctx.fill(); stroke(ctx, "#fff", s * 0.022);
  rr(ctx, s * 0.12, s * 0.7, s * 0.76, s * 0.12, s * 0.04); ctx.fillStyle = CHROME(ctx, s); ctx.fill();
  [[0.1, 0.3, "#ff4f8b"], [0.5, 0.18, "#ffffff"], [0.9, 0.3, "#7affc9"]].forEach(([x, y, c]) => { ctx.beginPath(); ctx.arc(x * s, y * s, s * 0.055, 0, TAU); ctx.fillStyle = c; ctx.fill(); stroke(ctx, "rgba(0,0,0,.25)", s * 0.01); });
  [0.3, 0.5, 0.7].forEach((x, i) => { ctx.beginPath(); ctx.arc(x * s, s * 0.76, s * 0.035, 0, TAU); ctx.fillStyle = ["#ff4f8b", "#4fd2ff", "#7affc9"][i]; ctx.fill(); });
  shine(ctx, s, 0.5);
}
const GEMS = {
  diamond: [[[0.5, 0.86], [0.12, 0.4], [0.28, 0.18], [0.72, 0.18], [0.88, 0.4]], "#dff5ff", "#ffffff", "#7fb6d9"],
  ruby: [[[0.5, 0.88], [0.18, 0.62], [0.18, 0.32], [0.5, 0.12], [0.82, 0.32], [0.82, 0.62]], "#d3123a", "#ff7a96", "#6b0018"],
  emerald: [[[0.28, 0.86], [0.16, 0.72], [0.16, 0.28], [0.28, 0.14], [0.72, 0.14], [0.84, 0.28], [0.84, 0.72], [0.72, 0.86]], "#11a35a", "#7cf0b0", "#03492a"],
  sapphire: [[[0.5, 0.9], [0.14, 0.5], [0.5, 0.1], [0.86, 0.5]], "#1f4fd1", "#7fa6ff", "#0a1c5e"],
  amethyst: [[[0.5, 0.9], [0.2, 0.7], [0.12, 0.38], [0.36, 0.14], [0.64, 0.14], [0.88, 0.38], [0.8, 0.7]], "#8a3fd1", "#d2a6ff", "#33105a"],
  topaz: [[[0.5, 0.88], [0.16, 0.56], [0.26, 0.2], [0.74, 0.2], [0.84, 0.56]], "#f29a1d", "#ffd38a", "#7a3e02"],
};
function gem(ctx, s, id) { const [pts, b, l, d] = GEMS[id]; facetGem(ctx, s, pts, b, l, d); }
function prism(ctx, s) {
  poly(ctx, [[0.5, 0.1], [0.9, 0.82], [0.1, 0.82]].map(([x, y]) => [x * s, y * s]));
  ctx.fillStyle = lin(ctx, 0, 0, s, s, [[0, "rgba(255,255,255,.95)"], [1, "rgba(170,210,255,.7)"]]); ctx.fill(); stroke(ctx, "#fff", s * 0.025);
  const cols = ["#ff4f4f", "#ffa64f", "#ffe74f", "#5cff7a", "#4fc3ff", "#8a5cff"];
  cols.forEach((c, i) => { ctx.beginPath(); ctx.moveTo(s * 0.55, s * 0.5); ctx.lineTo(s, s * (0.36 + i * 0.05)); ctx.lineTo(s, s * (0.41 + i * 0.05)); ctx.closePath(); ctx.fillStyle = c; ctx.globalAlpha = 0.8; ctx.fill(); ctx.globalAlpha = 1; });
  ctx.fillStyle = "#14204a"; ctx.font = `900 ${Math.round(s * 0.14)}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.fillText("WILD", s * 0.48, s * 0.72);
}

// ---------------------------------------------------------------- V56 Underworld Empire (rain-soaked noir, neon)
function noirTile(ctx, s, accent) {
  rr(ctx, s * 0.06, s * 0.06, s * 0.88, s * 0.88, s * 0.1);
  ctx.fillStyle = lin(ctx, 0, 0, 0, s, [[0, "#1b1d29"], [1, "#07080c"]]); ctx.fill(); stroke(ctx, accent, s * 0.02);
}
function figure(ctx, s, hat, coat, accent) {
  noirTile(ctx, s, accent);
  ctx.fillStyle = coat;
  ctx.beginPath(); ctx.moveTo(s * 0.18, s * 0.92); ctx.quadraticCurveTo(s * 0.22, s * 0.6, s * 0.5, s * 0.58); ctx.quadraticCurveTo(s * 0.78, s * 0.6, s * 0.82, s * 0.92); ctx.closePath(); ctx.fill();
  poly(ctx, [[s * 0.44, s * 0.6], [s * 0.5, s * 0.8], [s * 0.56, s * 0.6]]); ctx.fillStyle = "#e9e5da"; ctx.fill(); // shirt
  poly(ctx, [[s * 0.48, s * 0.62], [s * 0.5, s * 0.76], [s * 0.52, s * 0.62]]); ctx.fillStyle = accent; ctx.fill(); // tie
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.44, s * 0.11, s * 0.13, 0, 0, TAU); ctx.fillStyle = lin(ctx, 0, s * 0.3, 0, s * 0.6, [[0, "#cfa98a"], [1, "#6b4a35"]]); ctx.fill();
  ctx.fillStyle = "#0c0c10"; // hat
  if (hat === "fedora") { ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.34, s * 0.22, s * 0.05, 0, 0, TAU); ctx.fill(); rr(ctx, s * 0.37, s * 0.18, s * 0.26, s * 0.16, s * 0.05); ctx.fill(); ctx.fillStyle = accent; ctx.fillRect(s * 0.37, s * 0.28, s * 0.26, s * 0.03); }
  else { ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.33, s * 0.18, s * 0.06, 0.12, 0, TAU); ctx.fill(); rr(ctx, s * 0.39, s * 0.2, s * 0.22, s * 0.13, s * 0.06); ctx.fill(); }
  ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(s * 0.39, s * 0.38, s * 0.22, s * 0.04); // hat shadow over eyes
}
function boss(ctx, s) { figure(ctx, s, "fedora", lin(ctx, 0, s * 0.6, 0, s, [[0, "#3b2d4f"], [1, "#120c1d"]]), "#c51d4a"); ctx.beginPath(); ctx.moveTo(s * 0.6, s * 0.52); ctx.lineTo(s * 0.72, s * 0.5); stroke(ctx, "#a8834f", s * 0.02); ctx.beginPath(); ctx.arc(s * 0.73, s * 0.5, s * 0.012, 0, TAU); ctx.fillStyle = "#ff7a2e"; ctx.fill(); }
function detective(ctx, s) {
  figure(ctx, s, "trilby", lin(ctx, 0, s * 0.6, 0, s, [[0, "#6b5a3a"], [1, "#2a2216"]]), "#2fb3ff");
  ctx.beginPath(); ctx.arc(s * 0.72, s * 0.7, s * 0.09, 0, TAU); ctx.fillStyle = "rgba(140,210,255,.35)"; ctx.fill(); stroke(ctx, "#c7ccd6", s * 0.025);
  ctx.beginPath(); ctx.moveTo(s * 0.66, s * 0.77); ctx.lineTo(s * 0.58, s * 0.88); stroke(ctx, "#4a3a22", s * 0.035);
}
function singer(ctx, s) {
  noirTile(ctx, s, "#ff4fd8");
  ctx.beginPath(); ctx.arc(s * 0.5, s * 0.3, s * 0.12, 0, TAU); ctx.fillStyle = "#1a0c14"; ctx.fill(); // hair
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.36, s * 0.08, s * 0.1, 0, 0, TAU); ctx.fillStyle = "#e0b69a"; ctx.fill();
  ctx.beginPath(); ctx.arc(s * 0.46, s * 0.42, s * 0.012, 0, TAU); ctx.arc(s * 0.54, s * 0.42, s * 0.012, 0, TAU); ctx.fillStyle = "#b0123a"; ctx.fill();
  ctx.beginPath(); ctx.moveTo(s * 0.3, s * 0.92); ctx.quadraticCurveTo(s * 0.36, s * 0.52, s * 0.5, s * 0.5); ctx.quadraticCurveTo(s * 0.64, s * 0.52, s * 0.7, s * 0.92); ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, s * 0.5, 0, s, [[0, "#ff4fd8"], [1, "#4a0a3e"]]); ctx.fill();
  ctx.beginPath(); ctx.moveTo(s * 0.72, s * 0.92); ctx.lineTo(s * 0.72, s * 0.5); stroke(ctx, "#9aa0aa", s * 0.018); // mic stand
  rr(ctx, s * 0.69, s * 0.42, s * 0.06, s * 0.1, s * 0.03); ctx.fillStyle = CHROME(ctx, s); ctx.fill();
}
function coupe(ctx, s) {
  noirTile(ctx, s, "#ffb02e");
  ctx.beginPath(); ctx.moveTo(s * 0.1, s * 0.66); ctx.quadraticCurveTo(s * 0.12, s * 0.5, s * 0.3, s * 0.5); ctx.quadraticCurveTo(s * 0.38, s * 0.34, s * 0.56, s * 0.36);
  ctx.quadraticCurveTo(s * 0.7, s * 0.4, s * 0.76, s * 0.5); ctx.quadraticCurveTo(s * 0.92, s * 0.52, s * 0.9, s * 0.66); ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, s * 0.34, 0, s * 0.7, [[0, "#a9192f"], [1, "#3b0610"]]); ctx.fill(); stroke(ctx, "#ffccd5", s * 0.012);
  poly(ctx, [[s * 0.38, s * 0.48], [s * 0.45, s * 0.4], [s * 0.6, s * 0.4], [s * 0.68, s * 0.48]]); ctx.fillStyle = "#4bd1ff"; ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
  for (const x of [0.28, 0.74]) { ctx.beginPath(); ctx.arc(s * x, s * 0.67, s * 0.075, 0, TAU); ctx.fillStyle = "#0b0b0f"; ctx.fill(); ctx.beginPath(); ctx.arc(s * x, s * 0.67, s * 0.035, 0, TAU); ctx.fillStyle = CHROME(ctx, s); ctx.fill(); }
  ctx.beginPath(); ctx.ellipse(s * 0.88, s * 0.58, s * 0.03, s * 0.015, 0, 0, TAU); ctx.fillStyle = "#fff5c0"; ctx.fill();
  ctx.fillStyle = "rgba(255,176,46,.18)"; ctx.fillRect(s * 0.1, s * 0.76, s * 0.8, s * 0.04); // wet-road reflection
}
function ring(ctx, s) {
  noirTile(ctx, s, "#8fe3ff");
  ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.62, s * 0.22, s * 0.2, 0, 0, TAU); stroke(ctx, GOLD(ctx, s), s * 0.06);
  facetGem(ctx, s, [[0.5, 0.5], [0.36, 0.34], [0.42, 0.22], [0.58, 0.22], [0.64, 0.34]], "#d9f6ff", "#ffffff", "#6db8d8");
}
function dice(ctx, s) {
  noirTile(ctx, s, "#ff2e4f");
  const die = (x, y, rot, pips) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    rr(ctx, -s * 0.16, -s * 0.16, s * 0.32, s * 0.32, s * 0.06); ctx.fillStyle = lin(ctx, -s * 0.16, -s * 0.16, s * 0.16, s * 0.16, [[0, "#ffffff"], [1, "#cfd3dc"]]); ctx.fill(); stroke(ctx, "#8a8f99", s * 0.01);
    ctx.fillStyle = "#c5122f"; pips.forEach(([a, b]) => { ctx.beginPath(); ctx.arc(a * s, b * s, s * 0.028, 0, TAU); ctx.fill(); });
    ctx.restore();
  };
  die(s * 0.38, s * 0.42, -0.25, [[-0.08, -0.08], [0, 0], [0.08, 0.08]]);
  die(s * 0.64, s * 0.64, 0.3, [[-0.08, -0.08], [0.08, -0.08], [-0.08, 0.08], [0.08, 0.08]]);
}
function chips(ctx, s) {
  noirTile(ctx, s, "#7affc9");
  const chip = (x, y, c) => {
    ctx.beginPath(); ctx.ellipse(x, y, s * 0.22, s * 0.08, 0, 0, TAU); ctx.fillStyle = c; ctx.fill(); stroke(ctx, "#fff", s * 0.012);
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; ctx.fillStyle = "#fff"; ctx.fillRect(x + Math.cos(a) * s * 0.18 - s * 0.015, y + Math.sin(a) * s * 0.065 - s * 0.01, s * 0.03, s * 0.02); }
  };
  [[0.78, "#1d6f42"], [0.66, "#a9192f"], [0.54, "#1d3f8f"], [0.42, "#0d0d10"]].forEach(([y, c]) => chip(s * 0.5, s * y, c));
}
function neonWild(ctx, s) {
  rr(ctx, s * 0.08, s * 0.2, s * 0.84, s * 0.6, s * 0.1); ctx.fillStyle = "#0a0410"; ctx.fill();
  ctx.save(); ctx.shadowColor = "#ff2ed1"; ctx.shadowBlur = s * 0.12; stroke(ctx, "#ff2ed1", s * 0.03);
  ctx.font = `italic 900 ${Math.round(s * 0.26)}px 'Brush Script MT', 'Segoe Script', cursive`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffe3fb"; ctx.shadowColor = "#ff2ed1"; ctx.fillText("Wild", s / 2, s * 0.52); ctx.restore();
}
function safehouse(ctx, s) {
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.4, 0, TAU); ctx.fillStyle = CHROME(ctx, s); ctx.fill(); stroke(ctx, "#333", s * 0.02);
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.3, 0, TAU); ctx.fillStyle = lin(ctx, 0, 0, s, s, [[0, "#5b6170"], [1, "#22252d"]]); ctx.fill();
  for (let i = 0; i < 3; i++) { ctx.save(); ctx.translate(s / 2, s / 2); ctx.rotate(i * TAU / 3 + 0.3); ctx.fillStyle = "#cfd6e0"; rr(ctx, -s * 0.02, -s * 0.26, s * 0.04, s * 0.2, s * 0.02); ctx.fill(); ctx.restore(); }
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.07, 0, TAU); ctx.fillStyle = "#ffb02e"; ctx.fill();
  ctx.fillStyle = "#ffb02e"; ctx.font = `800 ${Math.round(s * 0.09)}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.fillText("VAULT", s / 2, s * 0.94);
}

// ---------------------------------------------------------------- V57 Reactor X (industrial sci-fi, energy)
function hexTile(ctx, s, glow) {
  poly(ctx, Array.from({ length: 6 }, (_, i) => [s / 2 + Math.cos(i * TAU / 6) * s * 0.46, s / 2 + Math.sin(i * TAU / 6) * s * 0.46]));
  ctx.fillStyle = lin(ctx, 0, 0, 0, s, [[0, "#1a2330"], [1, "#06090f"]]); ctx.fill(); stroke(ctx, glow, s * 0.02);
}
function omega(ctx, s) {
  hexTile(ctx, s, "#ffde4a");
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.24, 0, TAU); ctx.fillStyle = rad(ctx, s / 2, s / 2, 0, s * 0.26, [[0, "#ffffff"], [0.35, "#ffe36b"], [1, "rgba(255,120,0,.1)"]]); ctx.fill();
  ctx.fillStyle = "#3a2100"; ctx.font = `900 ${Math.round(s * 0.3)}px Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("Ω", s / 2, s * 0.53);
}
function plasma(ctx, s) {
  hexTile(ctx, s, "#ff4fd8");
  rr(ctx, s * 0.34, s * 0.16, s * 0.32, s * 0.68, s * 0.14); ctx.fillStyle = rad(ctx, s / 2, s / 2, 0, s * 0.36, [[0, "#ffe0fa"], [0.5, "#d82fc0"], [1, "#3a0634"]]); ctx.fill(); stroke(ctx, CHROME(ctx, s), s * 0.03);
  ctx.beginPath(); for (let i = 0; i <= 8; i++) ctx.lineTo(s * (0.5 + (i % 2 ? 0.06 : -0.06)), s * (0.22 + i * 0.07)); stroke(ctx, "#ffffff", s * 0.015);
}
function isotope(ctx, s) {
  hexTile(ctx, s, "#7aff6b");
  for (let i = 0; i < 3; i++) { ctx.save(); ctx.translate(s / 2, s / 2); ctx.rotate(i * Math.PI / 3); ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.1, 0, 0, TAU); stroke(ctx, "#7aff6b", s * 0.02); ctx.restore(); }
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.07, 0, TAU); ctx.fillStyle = "#e9ffe0"; ctx.fill();
}
function fusion(ctx, s) {
  hexTile(ctx, s, "#4fc3ff");
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.28, 0, TAU); stroke(ctx, lin(ctx, 0, 0, s, s, [[0, "#bff0ff"], [1, "#1f6fd1"]]), s * 0.09);
  for (let i = 0; i < 8; i++) { ctx.save(); ctx.translate(s / 2, s / 2); ctx.rotate(i * TAU / 8); ctx.fillStyle = "#06090f"; ctx.fillRect(-s * 0.01, -s * 0.33, s * 0.02, s * 0.1); ctx.restore(); }
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.1, 0, TAU); ctx.fillStyle = "#4fc3ff"; ctx.fill();
}
function coil(ctx, s) {
  hexTile(ctx, s, "#ffa64f");
  rr(ctx, s * 0.4, s * 0.3, s * 0.2, s * 0.5, s * 0.03); ctx.fillStyle = "#5a3a1a"; ctx.fill();
  for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(s / 2, s * (0.34 + i * 0.065), s * 0.13, s * 0.03, 0, 0, TAU); stroke(ctx, "#e0883a", s * 0.02); }
  ctx.beginPath(); ctx.arc(s / 2, s * 0.24, s * 0.09, 0, TAU); ctx.fillStyle = CHROME(ctx, s); ctx.fill();
  ctx.beginPath(); ctx.moveTo(s * 0.58, s * 0.2); ctx.lineTo(s * 0.7, s * 0.14); ctx.lineTo(s * 0.66, s * 0.22); ctx.lineTo(s * 0.8, s * 0.18); stroke(ctx, "#bfe8ff", s * 0.015);
}
function boltSym(ctx, s) {
  hexTile(ctx, s, "#ffe74f");
  poly(ctx, [[0.56, 0.14], [0.3, 0.54], [0.48, 0.54], [0.4, 0.86], [0.72, 0.42], [0.54, 0.42], [0.62, 0.14]].map(([x, y]) => [x * s, y * s]));
  ctx.fillStyle = lin(ctx, 0, 0, 0, s, [[0, "#fffbe0"], [1, "#ffb300"]]); ctx.fill(); stroke(ctx, "#7a4a00", s * 0.015);
}
function gear(ctx, s) {
  hexTile(ctx, s, "#9aa6b8");
  ctx.save(); ctx.translate(s / 2, s / 2);
  ctx.beginPath();
  for (let i = 0; i < 20; i++) { const r = i % 2 ? s * 0.3 : s * 0.24; const a = i * TAU / 20; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  ctx.closePath(); ctx.fillStyle = CHROME(ctx, s); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, s * 0.09, 0, TAU); ctx.fillStyle = "#06090f"; ctx.fill(); ctx.restore();
}
function coreWild(ctx, s) {
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.44, 0, TAU); ctx.fillStyle = rad(ctx, s / 2, s / 2, 0, s * 0.46, [[0, "#ffffff"], [0.3, "#8ff5ff"], [0.7, "#1f6fd1"], [1, "rgba(0,0,40,0)"]]); ctx.fill();
  for (let i = 0; i < 6; i++) { ctx.save(); ctx.translate(s / 2, s / 2); ctx.rotate(i * TAU / 6); ctx.beginPath(); ctx.moveTo(0, -s * 0.12); ctx.lineTo(s * 0.04, -s * 0.28); ctx.lineTo(-s * 0.02, -s * 0.3); ctx.lineTo(0, -s * 0.42); stroke(ctx, "#e6fbff", s * 0.012); ctx.restore(); }
  ctx.fillStyle = "#04203a"; ctx.font = `900 ${Math.round(s * 0.16)}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("WILD", s / 2, s * 0.52);
}

const PAINTERS = {
  lucky777: {
    seven: (c, s) => seven(c, s, lin(c, 0, s * 0.2, 0, s * 0.85, [[0, "#ff6a5a"], [0.5, "#d10f1f"], [1, "#6b0010"]]), "#ffe9a0"),
    bar3: (c, s) => bars(c, s, 3), bar2: (c, s) => bars(c, s, 2), bar1: (c, s) => bars(c, s, 1),
    bell, plum, cherry,
    orange: (c, s) => citrus(c, s, "#ffd59a", "#f28a12", "#8a3b00", 1),
    lemon: (c, s) => citrus(c, s, "#fff7b8", "#f3d21a", "#8a6a00", 1.22),
    blank,
  },
  pharaohfortune: { mask, falcon, cat, ankh, scarab, lotus, papyrus, wild: sunDisc, scatter: templeGate },
  crystalcrown: { crown, diamond: (c, s) => gem(c, s, "diamond"), ruby: (c, s) => gem(c, s, "ruby"), emerald: (c, s) => gem(c, s, "emerald"),
    sapphire: (c, s) => gem(c, s, "sapphire"), amethyst: (c, s) => gem(c, s, "amethyst"), topaz: (c, s) => gem(c, s, "topaz"), wild: prism },
  underworld: { boss, detective, singer, car: coupe, diamondring: ring, dice, chips, wild: neonWild, scatter: safehouse },
  reactorx: { omega, plasma, isotope, fusion, coil, bolt: boltSym, gear, wild: coreWild },
};

export const SYMBOL_IDS = Object.fromEntries(Object.entries(PAINTERS).map(([g, p]) => [g, Object.keys(p)]));

export function draw(ctx, game, id, s) {
  const p = PAINTERS[game] && PAINTERS[game][id];
  if (!p) throw new Error(`No artwork for ${game}/${id}`);
  ctx.save();
  if (!drawPremium(ctx, game, id, s)) p(ctx, s);
  ctx.restore();
}

// Bitmap cache: one canvas per (game, id, pixel size). Cleared when quality or DPR changes.
const cache = new Map();
export function sprite(game, id, px) {
  const key = `${game}/${id}/${px}`;
  let c = cache.get(key);
  if (!c) {
    c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(px, px) : Object.assign(document.createElement("canvas"), { width: px, height: px });
    draw(c.getContext("2d"), game, id, px);
    cache.set(key, c);
  }
  return c;
}
export function clearSprites() { cache.clear(); }
export function spriteCount() { return cache.size; }

// Invalidate only this game's fallback bitmaps once its original atlas has arrived.
export async function preloadPremiumArt(game) {
  const wasReady = isAtlasReady(game);
  const loaded = await loadAtlas(game);
  if (loaded && !wasReady) {
    for (const key of cache.keys()) if (key.startsWith(game + "/")) cache.delete(key);
  }
  return loaded;
}
