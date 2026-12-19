// V60 Phase 3: per-game table environments for the existing table and instant games.
// Purely presentational. It paints each game's felt (fibre, printed rule markings, emblem) and its room
// backdrop once into bitmaps with Canvas2D, then hands them to CSS as custom properties on #game-stage.
// Nothing here animates, so an idle table costs no frames; nothing here touches game state or outcomes.
// Every rule printed on a felt is the server's rule (server/side.py, server/keno.py, server/baccarat.py).

const TABLES = {
  blackjack: {
    felt: ["#13705a", "#0a4536"], ink: "rgba(246,226,170,.42)", rail: "walnut",
    room: { wall: ["#2a1810", "#120a06"], lamp: "rgba(255,196,120,.30)", motif: "panel" },
    arc: "BLACKJACK PAYS 3 TO 2", sub: "DEALER MUST STAND ON SOFT 17", band: "INSURANCE PAYS 2 TO 1", emblem: "spade",
    shape: "kidney", kit: ["tray", "shoe"], scene: "salon",
  },
  baccarat: {
    print: false,
    felt: ["#7a1626", "#3e0812"], ink: "rgba(255,214,150,.42)", rail: "lacquer",
    room: { wall: ["#1c0c12", "#08040a"], lamp: "rgba(255,170,150,.26)", motif: "drape" },
    arc: "PUNTO BANCO", sub: "BANKER PAYS 0.95 TO 1 · TIE PAYS 8 TO 1", band: "PAIRS PAY 11 TO 1", emblem: "laurel",
    shape: "oval", scene: "privee",
  },
  war: {
    felt: ["#24507a", "#10263f"], ink: "rgba(220,232,255,.40)", rail: "gunmetal",
    room: { wall: ["#141c26", "#06090d"], lamp: "rgba(170,200,255,.24)", motif: "rivet" },
    arc: "CASINO WAR", sub: "ON A TIE: SURRENDER HALF OR GO TO WAR", emblem: "sabres",
    shape: "rect", kit: ["shoeL"], scene: "warroom",
  },
  highcard: {
    felt: ["#4c2678", "#22103b"], ink: "rgba(236,220,255,.42)", rail: "silver",
    room: { wall: ["#1a1226", "#08060d"], lamp: "rgba(210,170,255,.24)", motif: "panel" },
    arc: "HIGH CARD", sub: "ACE IS HIGH · HIGHER CARD PAYS 1 TO 1", emblem: "ace",
    shape: "rect", scene: "deco",
  },
  threecard: {
    felt: ["#1b3f86", "#0b1c42"], ink: "rgba(240,220,160,.42)", rail: "rosewood",
    room: { wall: ["#1a1420", "#07060a"], lamp: "rgba(255,210,140,.26)", motif: "panel" },
    arc: "THREE CARD POKER", sub: "DEALER QUALIFIES WITH QUEEN HIGH", band: "PAIR PLUS", emblem: "three",
    shape: "kidney", scene: "pokerroom",
  },
  videopoker: {
    print: false,
    felt: ["#0f2148", "#060d22"], ink: "rgba(140,200,255,.38)", rail: "chrome",
    room: { wall: ["#0b1020", "#03050b"], lamp: "rgba(120,170,255,.24)", motif: "grid" },
    arc: "JACKS OR BETTER", sub: "9/6 FULL PAY", emblem: "crownCard",
    shape: "rect", metal: true, scene: "arcade",
  },
  dice: {
    print: false,
    felt: ["#0f6066", "#06302f"], ink: "rgba(255,236,190,.42)", rail: "brass",
    room: { wall: ["#14201e", "#050a09"], lamp: "rgba(255,220,160,.26)", motif: "panel" },
    arc: "LUCKY DICE", sub: "HIGHER TOTAL PAYS 1 TO 1 · TIES PUSH", emblem: "dice",
    shape: "rect", scene: "riverboat",
  },
  mines: {
    print: false,
    felt: ["#1d2533", "#0a0e16"], ink: "rgba(170,230,255,.34)", rail: "obsidian",
    room: { wall: ["#0c121c", "#020407"], lamp: "rgba(120,220,255,.22)", motif: "facet" },
    arc: "CRYSTAL MINES", sub: "CASH OUT ANY TIME", emblem: "gem",
    shape: "rect", metal: true, scene: "cave",
  },
  scratch: {
    print: false,
    felt: ["#5a1410", "#260605"], ink: "rgba(255,206,120,.42)", rail: "lacquer",
    room: { wall: ["#1e0b08", "#080302"], lamp: "rgba(255,150,90,.28)", motif: "scale" },
    arc: "DRAGON SCRATCH", sub: "PRIZE DECIDED BEFORE YOU SCRATCH", emblem: "pearl",
    shape: "rect", scene: "lanterns",
  },
  keno: {
    print: false,
    felt: ["#1b2468", "#0a0f33"], ink: "rgba(255,226,150,.40)", rail: "brass",
    room: { wall: ["#10122a", "#04050e"], lamp: "rgba(255,210,120,.22)", motif: "grid" },
    arc: "CRYSTAL KENO", sub: "80 BALLS · 20 DRAWN", emblem: "ball",
    shape: "rect", metal: true, scene: "kenolounge",
  },
  roulette: {
    felt: null, rail: "walnut", scene: "grandsalon",
    room: { wall: ["#1f140c", "#090604"], lamp: "rgba(255,200,130,.26)", motif: "panel" },
  },
};
const ALIAS = { "poker/video": "videopoker", "poker/three": "threecard" };

const RAILS = {
  walnut: ["#5b3420", "#2c160b", "#c79a55"], lacquer: ["#1b1012", "#050304", "#d4a24c"],
  gunmetal: ["#4a5563", "#1b2027", "#9fb3c8"], silver: ["#c9ced8", "#6c7380", "#ffffff"],
  rosewood: ["#5a1f22", "#2a0c0e", "#e0b36a"], chrome: ["#9fb7d8", "#2d3a52", "#e6f2ff"],
  brass: ["#b88a3c", "#5a3f15", "#ffe1a0"], obsidian: ["#2a3240", "#0b0f15", "#7fd8ff"],
};

export function tableFor(path) {
  const id = String(path || "").replace(/^#?\//, "").replace(/\/$/, "");
  const key = ALIAS[id] || id;
  return TABLES[key] ? key : null;
}

// Seeded noise so a felt looks identical every time it is painted.
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function hash(str) { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

function arcText(ctx, text, cx, cy, r, size, color, upper = true) {
  ctx.save();
  ctx.font = `600 ${size}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const spacing = size * 0.18;
  const widths = [...text].map((ch) => ctx.measureText(ch).width + spacing);
  const total = widths.reduce((a, b) => a + b, 0);
  let a = (upper ? -Math.PI / 2 : Math.PI / 2) - (upper ? 1 : -1) * total / r / 2;
  [...text].forEach((ch, i) => {
    const half = widths[i] / 2 / r;
    a += upper ? half : -half;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.rotate(a + (upper ? Math.PI / 2 : -Math.PI / 2));
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    a += upper ? half : -half;
  });
  ctx.restore();
}

function emblem(ctx, kind, x, y, s, ink) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = Math.max(1.2, s * 0.06);
  const P = () => ctx.beginPath();
  switch (kind) {
    case "spade":
      P(); ctx.moveTo(0, -s * .55); ctx.bezierCurveTo(s * .55, -s * .05, s * .5, s * .35, 0, s * .2);
      ctx.bezierCurveTo(-s * .5, s * .35, -s * .55, -s * .05, 0, -s * .55); ctx.fill();
      P(); ctx.moveTo(0, s * .1); ctx.lineTo(s * .16, s * .5); ctx.lineTo(-s * .16, s * .5); ctx.closePath(); ctx.fill(); break;
    case "laurel":
      for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
        const t = i / 5, a = Math.PI * (0.62 + 0.62 * t);
        ctx.save(); ctx.translate(side * Math.cos(a) * s * .5, -Math.sin(a) * s * .5 + s * .1); ctx.rotate(side * (a - Math.PI / 2));
        P(); ctx.ellipse(0, 0, s * .07, s * .16, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      ctx.font = `700 ${s * .34}px Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("PB", 0, 0); break;
    case "sabres":
      for (const side of [-1, 1]) { ctx.save(); ctx.rotate(side * Math.PI / 4);
        P(); ctx.moveTo(0, -s * .6); ctx.quadraticCurveTo(side * s * .08, 0, 0, s * .4); ctx.stroke();
        P(); ctx.moveTo(-s * .14, s * .38); ctx.lineTo(s * .14, s * .38); ctx.stroke(); ctx.restore(); } break;
    case "ace":
      P(); ctx.roundRect ? ctx.roundRect(-s * .32, -s * .45, s * .64, s * .9, s * .06) : ctx.rect(-s * .32, -s * .45, s * .64, s * .9); ctx.stroke();
      ctx.font = `700 ${s * .5}px Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("A", 0, s * .02); break;
    case "three":
      for (let i = -1; i <= 1; i++) { ctx.save(); ctx.rotate(i * 0.32); P();
        ctx.rect(-s * .2, -s * .5, s * .4, s * .62); ctx.stroke(); ctx.restore(); } break;
    case "crownCard":
      P(); ctx.moveTo(-s * .45, s * .2); ctx.lineTo(-s * .45, -s * .2); ctx.lineTo(-s * .2, s * .02); ctx.lineTo(0, -s * .38);
      ctx.lineTo(s * .2, s * .02); ctx.lineTo(s * .45, -s * .2); ctx.lineTo(s * .45, s * .2); ctx.closePath(); ctx.stroke(); break;
    case "dice":
      for (const [dx, r] of [[-s * .26, -0.2], [s * .26, 0.25]]) { ctx.save(); ctx.translate(dx, 0); ctx.rotate(r); P();
        ctx.rect(-s * .22, -s * .22, s * .44, s * .44); ctx.stroke();
        for (const [px, py] of [[-1, -1], [1, 1], [0, 0]]) { P(); ctx.arc(px * s * .11, py * s * .11, s * .04, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore(); } break;
    case "gem":
      P(); ctx.moveTo(-s * .45, -s * .12); ctx.lineTo(-s * .25, -s * .4); ctx.lineTo(s * .25, -s * .4); ctx.lineTo(s * .45, -s * .12);
      ctx.lineTo(0, s * .48); ctx.closePath(); ctx.stroke();
      P(); ctx.moveTo(-s * .45, -s * .12); ctx.lineTo(s * .45, -s * .12); ctx.moveTo(-s * .12, -s * .4); ctx.lineTo(0, s * .48); ctx.lineTo(s * .12, -s * .4); ctx.stroke(); break;
    case "pearl":
      P(); ctx.arc(0, 0, s * .2, 0, Math.PI * 2); ctx.stroke();
      P(); for (let i = 0; i <= 40; i++) { const t = i / 40 * Math.PI * 2.4, r = s * (.26 + .08 * t);
        ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r); } ctx.stroke(); break;
    case "ball":
      P(); ctx.arc(0, 0, s * .4, 0, Math.PI * 2); ctx.stroke(); P(); ctx.arc(0, 0, s * .22, 0, Math.PI * 2); ctx.stroke();
      ctx.font = `700 ${s * .22}px Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("80", 0, 1); break;
  }
  ctx.restore();
}

// Felt: woven fibre, a soft overhead light pool, edge burn, printed markings.
export function paintFelt(canvas, id, w, h, R = 0) {
  const t = TABLES[id];
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(w / 2, h * .32, 0, w / 2, h * .45, Math.max(w, h) * .8);
  g.addColorStop(0, t.felt[0]); g.addColorStop(1, t.felt[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const rand = rng(hash(id));
  const fibres = Math.min(9000, (w * h) / 60);
  for (let i = 0; i < fibres; i++) {
    const x = rand() * w, y = rand() * h, len = 1 + rand() * 3, a = rand() * Math.PI;
    ctx.strokeStyle = rand() < .5 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.06)";
    ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
  }
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, Math.max(w, h) * .75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.45)");
  ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
  // Printed markings sit in the middle band, where the cards are not.
  const base = Math.min(w, h);
  const size = Math.max(10, Math.min(22, base * .042));
  const r = Math.min(w * .42, h * .62);
  const cy = h * .5 + r * .58;
  if (t.print === false) {
    // Busy layouts (grids, bet spots): the identity is the cloth and a faint centred watermark.
    emblem(ctx, t.emblem, w / 2, h * .5, base * .42, t.ink.replace(/[\d.]+\)$/, ".10)"));
    return finishTable(ctx, id, w, h, R), canvas;
  }
  arcText(ctx, t.arc, w / 2, cy, r, size * 1.15, t.ink, true);
  if (t.sub) arcText(ctx, t.sub, w / 2, cy, r - size * 1.6, size * .72, t.ink, true);
  if (t.band) {
    ctx.save(); ctx.strokeStyle = t.ink; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(w / 2, cy, r - size * 3.0, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke();
    ctx.beginPath(); ctx.arc(w / 2, cy, r - size * 4.4, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke(); ctx.restore();
    arcText(ctx, t.band, w / 2, cy, r - size * 3.7, size * .66, t.ink, true);
  }
  emblem(ctx, t.emblem, w / 2, h - size * 3.2, size * 3.2, t.ink.replace(/[\d.]+\)$/, ".22)"));
  finishTable(ctx, id, w, h, R);
  return canvas;
}

// ---- V70: the table as furniture ---------------------------------------------------------------------------
// The felt is cut to the table's shape (kidney card table, oval baccarat table, rectangular instant-game
// cabinets) and framed by a padded rail: leather tube shading with saddle stitching on both edges and a thin
// wood or metal trim where it meets the cloth. Card tables get the dealer's chip float and a card shoe.
// R is the rail width in bitmap pixels; 0 paints the cloth only.
export function tableRadii(id, w, h, R) {
  const shape = (TABLES[id] || {}).shape || "rect";
  if (shape === "kidney") { const b = Math.min(w * .2, h * .32); return [R * 1.3, R * 1.3, b, b]; }
  if (shape === "oval") { const a = Math.min(w * .1, h * .16), b = Math.min(w * .22, h * .3); return [a, a, b, b]; }
  return [R * 1.4, R * 1.4, R * 1.4, R * 1.4];
}
function shapePath(ctx, w, h, radii, inset) {
  const r = radii.map((v) => Math.max(0, v - inset)), x = inset, y = inset, W = w - inset * 2, H = h - inset * 2;
  ctx.beginPath();
  ctx.moveTo(x + r[0], y); ctx.lineTo(x + W - r[1], y); ctx.quadraticCurveTo(x + W, y, x + W, y + r[1]);
  ctx.lineTo(x + W, y + H - r[2]); ctx.quadraticCurveTo(x + W, y + H, x + W - r[2], y + H);
  ctx.lineTo(x + r[3], y + H); ctx.quadraticCurveTo(x, y + H, x, y + H - r[3]);
  ctx.lineTo(x, y + r[0]); ctx.quadraticCurveTo(x, y, x + r[0], y); ctx.closePath();
}
const mix = (a, b, k) => {
  const p = (c) => c[0] === "#" ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g).slice(0, 3).map(Number);
  const A = p(a), B = p(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(",")})`;
};
function finishTable(ctx, id, w, h, R) {
  if (!R) return;
  const t = TABLES[id], radii = tableRadii(id, w, h, R);
  const [r0, r1, r2] = railColours(id);
  // cut the cloth to the table shape
  ctx.save(); ctx.globalCompositeOperation = "destination-in"; ctx.fillStyle = "#000"; shapePath(ctx, w, h, radii, R * .6); ctx.fill(); ctx.restore();
  // cloth shadow under the rail lip
  ctx.save(); shapePath(ctx, w, h, radii, R * .6); ctx.clip();
  ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.lineWidth = R * .9; ctx.filter = `blur(${Math.round(R * .35)}px)`;
  shapePath(ctx, w, h, radii, R * .95); ctx.stroke(); ctx.filter = "none"; ctx.restore();
  // padded rail: a tube shaded across its width (dark edges, highlight a third of the way in from the outside)
  const dark = t.metal ? r1 : mix(r1, "#000000", .55), mid = t.metal ? r0 : mix(r0, "#000000", .35), hi = t.metal ? r2 : mix(r0, "#ffffff", .18);
  const N = 12;
  for (let k = 0; k < N; k++) {
    const u = (k + .5) / N, prof = u < .32 ? u / .32 : 1 - (u - .32) / .68;
    ctx.strokeStyle = prof > .7 ? mix(mid, hi, (prof - .7) / .3) : mix(dark, mid, prof / .7);
    ctx.lineWidth = R / N + 1.2; shapePath(ctx, w, h, radii, R * u); ctx.stroke();
  }
  if (!t.metal) {
    // saddle stitching near both edges of the leather
    ctx.save(); ctx.setLineDash([R * .22, R * .16]); ctx.lineWidth = Math.max(1, R * .05); ctx.strokeStyle = r2;
    ctx.globalAlpha = .75; shapePath(ctx, w, h, radii, R * .14); ctx.stroke(); shapePath(ctx, w, h, radii, R * .84); ctx.stroke(); ctx.restore();
    // leather grain
    const rand = rng(hash(id + "grain"));
    ctx.save(); shapePath(ctx, w, h, radii, 0); shapePath(ctx, w, h, radii, R); ctx.clip("evenodd");
    for (let i = 0; i < (w + h) * 3; i++) { ctx.fillStyle = rand() < .5 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.08)"; ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5); }
    ctx.restore();
  }
  // trim where rail meets cloth
  ctx.lineWidth = Math.max(1.5, R * .12); ctx.strokeStyle = t.metal ? r2 : mix(r0, "#c99a55", .5); shapePath(ctx, w, h, radii, R * 1.02); ctx.stroke();
  ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,.6)"; shapePath(ctx, w, h, radii, R * 1.1); ctx.stroke();
  for (const k of t.kit || []) KIT[k] && KIT[k](ctx, w, h, R);
}
const CHIP_COLS = ["#f3efe4", "#c8202e", "#1f5fb8", "#12804a", "#151515", "#7b2fa8", "#e0a21a", "#f3efe4", "#c8202e", "#1f5fb8"];
const KIT = {
  // dealer chip float: an acrylic-lidded tray of chip columns, seen from above at the far rail
  tray(ctx, w, h, R) {
    const tw = Math.min(w * .44, R * 16), th = tw * .17, x = w / 2 - tw / 2, y = R * 1.25;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(x + 3, y + 4, tw, th);
    ctx.fillStyle = "#14100c"; ctx.fillRect(x, y, tw, th);
    const n = CHIP_COLS.length, cw = (tw - 8) / n;
    for (let i = 0; i < n; i++) {
      const cx = x + 4 + i * cw, c = CHIP_COLS[i];
      const g = ctx.createLinearGradient(cx, 0, cx + cw, 0);
      g.addColorStop(0, mix(c, "#000000", .55)); g.addColorStop(.45, c); g.addColorStop(.6, mix(c, "#ffffff", .25)); g.addColorStop(1, mix(c, "#000000", .6));
      ctx.fillStyle = g; ctx.fillRect(cx + 1, y + 3, cw - 2, th - 6);
      ctx.fillStyle = "rgba(0,0,0,.28)"; for (let yy = y + 5; yy < y + th - 4; yy += Math.max(2, th * .09)) ctx.fillRect(cx + 1, yy, cw - 2, 1); // chip edges
      ctx.fillStyle = c === "#f3efe4" ? "rgba(200,30,40,.55)" : "rgba(255,255,255,.55)"; // edge spots
      for (let yy = y + 6; yy < y + th - 5; yy += th * .27) ctx.fillRect(cx + cw * .38, yy, cw * .24, Math.max(1.5, th * .06));
    }
    ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(x, y, tw, th * .35); // acrylic lid
    ctx.strokeStyle = "rgba(255,230,180,.45)"; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, tw - 1, th - 1);
    ctx.restore();
  },
  // card shoe: smoked acrylic body, the deck's edge visible, a sloped mouth facing the players
  shoe(ctx, w, h, R) { shoeAt(ctx, w - R * 1.5 - Math.min(w * .13, R * 5), R * 1.3, Math.min(w * .13, R * 5)); },
  shoeL(ctx, w, h, R) { shoeAt(ctx, R * 1.5, R * 1.3, Math.min(w * .13, R * 5)); },
};
function shoeAt(ctx, x, y, sw) {
  const sh = sw * .62;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillRect(x + 4, y + 5, sw, sh);
  const g = ctx.createLinearGradient(0, y, 0, y + sh); g.addColorStop(0, "#5a1820"); g.addColorStop(1, "#24070b");
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + sw, y); ctx.lineTo(x + sw, y + sh * .7); ctx.lineTo(x + sw * .82, y + sh); ctx.lineTo(x, y + sh); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#efe9dc"; ctx.fillRect(x + sw * .08, y + sh * .18, sw * .66, sh * .5); // deck edge
  ctx.fillStyle = "rgba(0,0,0,.18)"; for (let i = 0; i < sw * .66; i += 2) ctx.fillRect(x + sw * .08 + i, y + sh * .18, 1, sh * .5);
  ctx.fillStyle = "#a3222f"; ctx.fillRect(x + sw * .74, y + sh * .18, sw * .06, sh * .5); // back of the cut card
  ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(x, y, sw, sh * .16); // acrylic highlight
  ctx.strokeStyle = "rgba(255,210,170,.4)"; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, sw - 1, sh - 1);
  ctx.restore();
}

// ---- V70 room scenes ---------------------------------------------------------------------------------------
// Each game stands in its own room, painted once per viewport size: architecture and fittings on the wall
// (upper ~60%), a patterned casino carpet in perspective on the floor. All static.
const TAU = Math.PI * 2;
function glow(ctx, x, y, r, c) { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, c); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
function lg(ctx, x0, y0, x1, y1, stops) { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; }
function wainscot(ctx, w, h, top, bot, wood, line) {
  ctx.fillStyle = lg(ctx, 0, top, 0, bot, [[0, wood[0]], [1, wood[1]]]); ctx.fillRect(0, top, w, bot - top);
  const pw = Math.max(70, w / 6);
  for (let x = (w % pw) / 2; x < w; x += pw) {
    ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 3; ctx.strokeRect(x + 8, top + 14, pw - 16, bot - top - 28);
    ctx.strokeStyle = line; ctx.lineWidth = 1; ctx.strokeRect(x + 10, top + 16, pw - 20, bot - top - 32);
  }
  ctx.fillStyle = line; ctx.fillRect(0, top, w, 3); ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillRect(0, top + 3, w, 3);
}
function damask(ctx, w, h, top, bot, c) {
  ctx.save(); ctx.fillStyle = c; const s = Math.max(34, w / 11);
  for (let y = top; y < bot; y += s) for (let x = ((y / s) % 2) * s / 2; x < w + s; x += s) {
    ctx.beginPath(); ctx.ellipse(x, y, s * .18, s * .3, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x, y, s * .32, s * .1, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function sconce(ctx, x, y, s, light) {
  glow(ctx, x, y - s * .3, s * 4, light);
  ctx.fillStyle = "#b08a3e"; ctx.fillRect(x - s * .12, y, s * .24, s * .9); ctx.fillRect(x - s * .5, y + s * .8, s, s * .14);
  ctx.fillStyle = lg(ctx, x - s * .45, 0, x + s * .45, 0, [[0, "#8a6a3a"], [.5, "#f6e2b0"], [1, "#7a5a2a"]]);
  ctx.beginPath(); ctx.moveTo(x - s * .28, y - s * .1); ctx.lineTo(x + s * .28, y - s * .1); ctx.lineTo(x + s * .45, y - s * .75); ctx.lineTo(x - s * .45, y - s * .75); ctx.closePath(); ctx.fill();
}
function chandelier(ctx, x, y, s, light) {
  glow(ctx, x, y + s * .3, s * 3.2, light);
  ctx.strokeStyle = "#c9a45a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y); ctx.stroke();
  for (let tier = 0; tier < 3; tier++) {
    const ry = y + tier * s * .28, rx = s * (1 - tier * .25);
    ctx.strokeStyle = "rgba(230,200,130,.8)"; ctx.beginPath(); ctx.ellipse(x, ry, rx, rx * .22, 0, 0, TAU); ctx.stroke();
    const n = 12 - tier * 3;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, px = x + Math.cos(a) * rx, py = ry + Math.sin(a) * rx * .22;
      ctx.fillStyle = "rgba(255,250,235,.95)"; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 2.5, py + s * .18); ctx.lineTo(px, py + s * .26); ctx.lineTo(px - 2.5, py + s * .18); ctx.closePath(); ctx.fill(); }
  }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; glow(ctx, x + Math.cos(a) * s * .7, y + Math.sin(a) * s * .15, s * .22, "rgba(255,240,200,.9)"); }
}
function drapes(ctx, w, top, bot, c0, c1) {
  const n = Math.max(10, Math.round(w / 34)), fw = w / n;
  for (let i = 0; i < n; i++) {
    const x = i * fw;
    ctx.fillStyle = lg(ctx, x, 0, x + fw, 0, [[0, c1], [.35, c0], [.55, mix(c0, "#ffffff", .12)], [1, c1]]);
    ctx.fillRect(x, top, fw + 1, bot - top);
  }
  ctx.fillStyle = lg(ctx, 0, top, 0, top + 40, [[0, "rgba(0,0,0,.6)"], [1, "rgba(0,0,0,0)"]]); ctx.fillRect(0, top, w, 40);
}
function archWindow(ctx, x, y, ww, wh, sky, frame) {
  ctx.save(); ctx.beginPath(); ctx.moveTo(x, y + wh); ctx.lineTo(x, y + ww / 2); ctx.arc(x + ww / 2, y + ww / 2, ww / 2, Math.PI, 0); ctx.lineTo(x + ww, y + wh); ctx.closePath();
  ctx.fillStyle = lg(ctx, 0, y, 0, y + wh, sky); ctx.fill(); ctx.clip();
  const r = rng(Math.round(x * 7 + y)); ctx.fillStyle = "rgba(255,255,255,.8)"; for (let i = 0; i < 18; i++) ctx.fillRect(x + r() * ww, y + r() * wh * .6, 1.2, 1.2);
  ctx.fillStyle = "rgba(0,0,0,.5)"; for (let i = 0; i < 6; i++) { const bx = x + r() * ww, bh = wh * (.12 + r() * .25); ctx.fillRect(bx, y + wh - bh, ww * .12, bh); } // distant skyline
  ctx.restore();
  ctx.strokeStyle = frame; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, y + wh); ctx.lineTo(x, y + ww / 2); ctx.arc(x + ww / 2, y + ww / 2, ww / 2, Math.PI, 0); ctx.lineTo(x + ww, y + wh); ctx.stroke();
  ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + ww / 2, y); ctx.lineTo(x + ww / 2, y + wh); ctx.moveTo(x, y + wh * .55); ctx.lineTo(x + ww, y + wh * .55); ctx.stroke();
}
function column(ctx, x, top, bot, cw, c0, c1) {
  ctx.fillStyle = lg(ctx, x, 0, x + cw, 0, [[0, c1], [.4, c0], [.6, mix(c0, "#ffffff", .2)], [1, c1]]); ctx.fillRect(x, top, cw, bot - top);
  ctx.fillStyle = "rgba(0,0,0,.25)"; for (let f = 1; f < 5; f++) ctx.fillRect(x + (cw * f) / 5, top + 10, 1.5, bot - top - 20);
  ctx.fillStyle = c0; ctx.fillRect(x - cw * .15, top, cw * 1.3, 10); ctx.fillRect(x - cw * .15, bot - 10, cw * 1.3, 10);
}
const CARPET = {
  blackjack: ["#3a0e12", "#c79a55", "#14321f"], baccarat: ["#2a0810", "#d4a24c", "#4a1020"], war: ["#151b24", "#9fb3c8", "#2a3442"],
  highcard: ["#1d1030", "#d0b0ff", "#3a2060"], threecard: ["#101a36", "#e0b36a", "#3a1416"], videopoker: ["#0a0f22", "#5aa0ff", "#ff4fb0"],
  dice: ["#0d2422", "#e8c27a", "#3a2a14"], mines: ["#0b1018", "#7fd8ff", "#24304a"], scratch: ["#2a0806", "#ffb347", "#5a1410"],
  keno: ["#0e1130", "#ffd27a", "#2a2f6a"], roulette: ["#2a1208", "#d8a850", "#123020"],
};
function carpet(ctx, w, h, id, rand) {
  const [base, a, b] = CARPET[id] || CARPET.blackjack, top = h * .62;
  ctx.fillStyle = base; ctx.fillRect(0, top, w, h - top);
  for (let row = 0, y = top; y < h; row++) {
    const s = 10 + (y - top) * .09; // motifs grow toward the viewer
    for (let x = (row % 2) * s; x < w + s; x += s * 2) {
      ctx.strokeStyle = mix(a, base, .55); ctx.lineWidth = Math.max(1, s * .08);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s * .5, y + s * .35); ctx.lineTo(x, y + s * .7); ctx.lineTo(x - s * .5, y + s * .35); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = mix(b, base, .3); ctx.beginPath(); ctx.arc(x + s, y + s * .35, s * .14, 0, TAU); ctx.fill();
    }
    y += s * .7;
  }
  ctx.fillStyle = lg(ctx, 0, top - 8, 0, top + 14, [[0, "rgba(0,0,0,0)"], [.4, "rgba(0,0,0,.6)"], [1, "rgba(0,0,0,0)"]]); ctx.fillRect(0, top - 8, w, 22); // skirting shadow
}
const ROOM_SCENES = {
  salon(ctx, w, h) {
    damask(ctx, w, h, 0, h * .4, "rgba(255,210,150,.05)");
    wainscot(ctx, w, h, h * .4, h * .62, ["#3a2012", "#1e0f07"], "rgba(220,170,100,.35)");
    const s = Math.max(16, w * .03);
    for (const x of [w * .08, w * .92]) sconce(ctx, x, h * .2, s, "rgba(255,190,110,.32)");
    // gilt-framed mirror reflecting the room's light
    const mw = Math.min(w * .34, 260), mh = h * .2, mx = w / 2 - mw / 2, my = h * .13;
    ctx.fillStyle = lg(ctx, mx, my, mx + mw, my + mh, [[0, "#2a2a30"], [.45, "#4a4a52"], [.5, "#6a6a72"], [1, "#202026"]]); ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = "#b8903f"; ctx.lineWidth = 6; ctx.strokeRect(mx, my, mw, mh); ctx.strokeStyle = "#f2d590"; ctx.lineWidth = 1; ctx.strokeRect(mx - 3, my - 3, mw + 6, mh + 6);
  },
  privee(ctx, w, h) {
    drapes(ctx, w, 0, h * .62, "#5a0e1c", "#1e040a");
    for (const x of [w * .04, w * .96]) { ctx.fillStyle = "#d4a24c"; ctx.beginPath(); ctx.ellipse(x, h * .42, w * .05, 6, 0, 0, TAU); ctx.fill(); glow(ctx, x, h * .42, 14, "rgba(255,220,150,.5)"); }
    chandelier(ctx, w / 2, h * .09, Math.max(40, w * .14), "rgba(255,210,170,.28)");
  },
  warroom(ctx, w, h) {
    ctx.fillStyle = "#1a222c"; ctx.fillRect(0, 0, w, h * .62);
    const pw = Math.max(80, w / 5);
    for (let x = 0; x < w; x += pw) for (let y = 0; y < h * .62; y += pw * .7) {
      ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.strokeRect(x + 1, y + 1, pw - 2, pw * .7 - 2);
      ctx.fillStyle = "rgba(200,220,255,.12)"; for (const [a, b] of [[6, 6], [pw - 6, 6], [6, pw * .7 - 6], [pw - 6, pw * .7 - 6]]) { ctx.beginPath(); ctx.arc(x + a, y + b, 2.2, 0, TAU); ctx.fill(); }
    }
    // campaign map on the wall
    const mw = Math.min(w * .6, 520), mh = h * .26, mx = w / 2 - mw / 2, my = h * .1, r = rng(77);
    ctx.fillStyle = "#c9b98e"; ctx.fillRect(mx, my, mw, mh);
    for (let i = 0; i < 9; i++) { ctx.fillStyle = ["rgba(120,60,40,.35)", "rgba(40,70,110,.35)", "rgba(70,90,50,.35)"][i % 3]; ctx.beginPath();
      const cx = mx + r() * mw, cy = my + r() * mh; for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU, rr = mw * (.06 + r() * .07); ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * .7); } ctx.closePath(); ctx.fill(); }
    ctx.strokeStyle = "rgba(60,40,20,.35)"; for (let x = mx; x < mx + mw; x += mw / 10) { ctx.beginPath(); ctx.moveTo(x, my); ctx.lineTo(x, my + mh); ctx.stroke(); }
    for (let y = my; y < my + mh; y += mh / 6) { ctx.beginPath(); ctx.moveTo(mx, y); ctx.lineTo(mx + mw, y); ctx.stroke(); }
    ctx.strokeStyle = "#3a3f48"; ctx.lineWidth = 6; ctx.strokeRect(mx, my, mw, mh);
    // hanging green-shade lamp
    ctx.strokeStyle = "#111"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h * .04); ctx.stroke();
    glow(ctx, w / 2, h * .06, w * .35, "rgba(200,255,200,.12)");
    ctx.fillStyle = "#1f4a2c"; ctx.beginPath(); ctx.moveTo(w / 2 - 30, h * .065); ctx.lineTo(w / 2 + 30, h * .065); ctx.lineTo(w / 2 + 12, h * .04); ctx.lineTo(w / 2 - 12, h * .04); ctx.closePath(); ctx.fill();
  },
  deco(ctx, w, h) {
    ctx.fillStyle = "#1a1028"; ctx.fillRect(0, 0, w, h * .62);
    const n = Math.max(3, Math.round(w / 260)), aw = w / n;
    for (let i = 0; i < n; i++) {
      const cx = aw * (i + .5), r = aw * .42, by = h * .58;
      ctx.save(); ctx.beginPath(); ctx.moveTo(cx - r, by); ctx.lineTo(cx - r, h * .22); ctx.arc(cx, h * .22, r, Math.PI, 0); ctx.lineTo(cx + r, by); ctx.closePath();
      ctx.fillStyle = "#24163a"; ctx.fill(); ctx.clip();
      for (let k = 0; k < 15; k++) { const a = Math.PI + (k / 14) * Math.PI; ctx.strokeStyle = k % 2 ? "rgba(220,210,255,.16)" : "rgba(220,210,255,.06)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(cx, by); ctx.lineTo(cx + Math.cos(a) * r * 3, by + Math.sin(a) * r * 3); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = "#cfd3dc"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx - r, by); ctx.lineTo(cx - r, h * .22); ctx.arc(cx, h * .22, r, Math.PI, 0); ctx.lineTo(cx + r, by); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx - r + 7, by); ctx.lineTo(cx - r + 7, h * .22); ctx.arc(cx, h * .22, r - 7, Math.PI, 0); ctx.lineTo(cx + r - 7, by); ctx.stroke();
    }
    ctx.fillStyle = "#cfd3dc"; ctx.fillRect(0, h * .58, w, 4);
  },
  pokerroom(ctx, w, h) {
    wainscot(ctx, w, h, 0, h * .62, ["#3a1416", "#1a0809"], "rgba(224,179,106,.25)");
    const n = 3;
    for (let i = 0; i < n; i++) {
      const x = w * (i + .5) / n, y = h * .1;
      ctx.strokeStyle = "#111"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y); ctx.stroke();
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = lg(ctx, 0, y, 0, h * .62, [[0, "rgba(255,230,170,.18)"], [1, "rgba(255,230,170,0)"]]);
      ctx.beginPath(); ctx.moveTo(x - 26, y + 10); ctx.lineTo(x + 26, y + 10); ctx.lineTo(x + w * .16, h * .62); ctx.lineTo(x - w * .16, h * .62); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.fillStyle = lg(ctx, x - 30, 0, x + 30, 0, [[0, "#0e2a18"], [.5, "#2f7a48"], [1, "#0e2a18"]]);
      ctx.beginPath(); ctx.moveTo(x - 34, y + 12); ctx.lineTo(x + 34, y + 12); ctx.lineTo(x + 14, y - 6); ctx.lineTo(x - 14, y - 6); ctx.closePath(); ctx.fill();
      glow(ctx, x, y + 12, 26, "rgba(255,240,200,.6)");
    }
  },
  arcade(ctx, w, h) {
    ctx.fillStyle = "#070a16"; ctx.fillRect(0, 0, w, h * .62);
    // neon tubes along the ceiling
    for (const [y, c] of [[h * .03, "#ff4fb0"], [h * .05, "#4fb0ff"]]) { ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.shadowColor = c; ctx.shadowBlur = 14; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.shadowBlur = 0;
    // a row of machines receding along the back wall
    const mw = Math.max(46, w / 9), r = rng(9);
    for (let x = mw * .2; x < w; x += mw * 1.15) {
      const top = h * .3, bot = h * .62;
      ctx.fillStyle = "#121a30"; ctx.fillRect(x, top, mw, bot - top);
      ctx.fillStyle = "#0a0f1e"; ctx.fillRect(x + mw * .1, top + 8, mw * .8, (bot - top) * .38);
      const c = ["#3fd0ff", "#ff6fd0", "#ffd24f", "#6fff9a"][Math.floor(r() * 4)];
      glow(ctx, x + mw / 2, top + (bot - top) * .2, mw * .7, `${c}33`);
      ctx.fillStyle = c; ctx.globalAlpha = .55; ctx.fillRect(x + mw * .14, top + 12, mw * .72, (bot - top) * .3); ctx.globalAlpha = 1;
      ctx.fillStyle = c; ctx.fillRect(x, top - 6, mw, 5);
    }
  },
  riverboat(ctx, w, h) {
    ctx.fillStyle = "#2a1a0e"; ctx.fillRect(0, 0, w, h * .62);
    for (let y = 0; y < h * .62; y += 14) { ctx.fillStyle = y % 28 ? "rgba(255,200,140,.04)" : "rgba(0,0,0,.18)"; ctx.fillRect(0, y, w, 13); }
    const n = Math.max(2, Math.round(w / 220));
    for (let i = 0; i < n; i++) {
      const x = w * (i + .5) / n, y = h * .25, r = Math.min(w / n * .28, h * .09);
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
      ctx.fillStyle = lg(ctx, 0, y - r, 0, y + r, [[0, "#0b1a33"], [.55, "#1c3b5e"], [.56, "#0a2236"], [1, "#04101c"]]); ctx.fillRect(x - r, y - r, r * 2, r * 2);
      glow(ctx, x + r * .3, y - r * .4, r * .25, "rgba(255,250,220,.9)");
      ctx.strokeStyle = "rgba(255,250,220,.35)"; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(x + r * .1 - k * 3, y + r * (.15 + k * .12)); ctx.lineTo(x + r * .5 + k * 3, y + r * (.15 + k * .12)); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = lg(ctx, x - r, 0, x + r, 0, [[0, "#7a5a20"], [.5, "#ffe1a0"], [1, "#6a4a15"]]); ctx.lineWidth = Math.max(5, r * .2); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
      for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; ctx.fillStyle = "#3a2a0e"; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 0, TAU); ctx.fill(); }
    }
    ctx.fillStyle = "#b88a3c"; ctx.fillRect(0, h * .45, w, 4);
  },
  cave(ctx, w, h, rand) {
    ctx.fillStyle = lg(ctx, 0, 0, 0, h * .62, [[0, "#05080e"], [1, "#0e1626"]]); ctx.fillRect(0, 0, w, h * .62);
    const cluster = (x, y, dir, n, s) => {
      for (let i = 0; i < n; i++) {
        const a = dir + (rand() - .5) * 1.1, len = s * (.5 + rand()), wd = len * .22, bx = x + (rand() - .5) * s * .8, by = y;
        const tx = bx + Math.cos(a) * len, ty = by + Math.sin(a) * len, nx = -Math.sin(a) * wd, ny = Math.cos(a) * wd;
        ctx.fillStyle = lg(ctx, bx + nx, by + ny, bx - nx, by - ny, [[0, "rgba(60,140,200,.5)"], [.5, "rgba(170,240,255,.55)"], [1, "rgba(20,60,110,.6)"]]);
        ctx.beginPath(); ctx.moveTo(bx + nx, by + ny); ctx.lineTo(tx, ty); ctx.lineTo(bx - nx, by - ny); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "rgba(220,250,255,.35)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      }
      glow(ctx, x, y, s, "rgba(90,200,255,.12)");
    };
    for (let x = 0; x < w; x += w / 6) cluster(x + rand() * w / 6, 0, Math.PI / 2, 4, h * .12);
    cluster(w * .05, h * .6, -Math.PI / 2 + .3, 6, h * .18); cluster(w * .95, h * .6, -Math.PI / 2 - .3, 6, h * .18);
  },
  lanterns(ctx, w, h) {
    ctx.fillStyle = "#3a0c08"; ctx.fillRect(0, 0, w, h * .62);
    ctx.strokeStyle = "rgba(255,180,90,.08)"; for (let y = 0; y < h * .62; y += 18) for (let x = (y / 18) % 2 ? 12 : 0; x < w; x += 24) { ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI); ctx.stroke(); }
    const n = Math.max(4, Math.round(w / 140));
    for (let i = 0; i < n; i++) {
      const x = w * (i + .5) / n, y = h * (.1 + (i % 2) * .06), r = Math.max(16, w * .035);
      ctx.strokeStyle = "#1a0503"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y - r); ctx.stroke();
      glow(ctx, x, y, r * 3.2, "rgba(255,120,50,.22)");
      ctx.fillStyle = (() => { const g = ctx.createRadialGradient(x - r * .3, y - r * .2, 0, x, y, r * 1.2); g.addColorStop(0, "#ffd27a"); g.addColorStop(.5, "#e8402a"); g.addColorStop(1, "#7a1208"); return g; })();
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.15, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = "rgba(90,20,8,.6)"; ctx.lineWidth = 1; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.ellipse(x, y, Math.abs(k) * r * .3 + .5, r * 1.15, 0, 0, TAU); ctx.stroke(); }
      ctx.fillStyle = "#d4a24c"; ctx.fillRect(x - r * .5, y - r * 1.25, r, r * .2); ctx.fillRect(x - r * .5, y + r * 1.05, r, r * .2);
      ctx.strokeStyle = "#d4a24c"; ctx.beginPath(); ctx.moveTo(x, y + r * 1.25); ctx.lineTo(x, y + r * 1.8); ctx.stroke();
    }
  },
  kenolounge(ctx, w, h) {
    ctx.fillStyle = "#0c0e24"; ctx.fillRect(0, 0, w, h * .62);
    // the wall keno board: 80 numbered lamps in a brass frame, a few lit
    const bw = Math.min(w * .7, 560), cell = bw / 10, bh = cell * 8, bx = w / 2 - bw / 2, by = h * .08, r = rng(31);
    ctx.fillStyle = "#05061a"; ctx.fillRect(bx, by, bw, bh);
    for (let i = 0; i < 80; i++) {
      const cx = bx + (i % 10 + .5) * cell, cy = by + (Math.floor(i / 10) + .5) * cell, lit = r() < .25;
      if (lit) glow(ctx, cx, cy, cell * .7, "rgba(255,210,120,.35)");
      ctx.fillStyle = lit ? "#ffd27a" : "#1a1d3a"; ctx.beginPath(); ctx.arc(cx, cy, cell * .34, 0, TAU); ctx.fill();
      ctx.fillStyle = lit ? "#3a2400" : "rgba(160,170,220,.35)"; ctx.font = `700 ${Math.round(cell * .3)}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(i + 1), cx, cy + 1);
    }
    ctx.strokeStyle = lg(ctx, bx, by, bx + bw, by + bh, [[0, "#6a4a15"], [.5, "#ffe1a0"], [1, "#5a3f15"]]); ctx.lineWidth = 8; ctx.strokeRect(bx - 4, by - 4, bw + 8, bh + 8);
  },
  grandsalon(ctx, w, h) {
    ctx.fillStyle = "#24160c"; ctx.fillRect(0, 0, w, h * .62);
    const n = Math.max(2, Math.round(w / 300)), sp = w / n;
    for (let i = 0; i < n; i++) archWindow(ctx, sp * i + sp * .22, h * .1, sp * .56, h * .42, [[0, "#081428"], [1, "#1a2c4a"]], "#c9a45a");
    for (let i = 0; i <= n; i++) column(ctx, sp * i - sp * .06, h * .04, h * .62, sp * .12, "#d9c9a8", "#6a5a40");
    chandelier(ctx, w / 2, h * .07, Math.max(40, w * .12), "rgba(255,210,150,.24)");
  },
};

// Room: a wall with panelling or a motif, pooled lamp light from above, floor shadow.
export function paintRoom(canvas, id, w, h) {
  const t = TABLES[id].room;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, t.wall[0]); g.addColorStop(1, t.wall[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const rand = rng(hash(id + "room"));
  const scene = ROOM_SCENES[TABLES[id].scene];
  if (scene) { scene(ctx, w, h, rand); carpet(ctx, w, h, id, rand); }
  else {
  ctx.save(); ctx.globalAlpha = .5;
  if (t.motif === "panel") {
    const pw = Math.max(90, w / 7);
    for (let x = (w % pw) / 2; x < w; x += pw) { ctx.strokeStyle = "rgba(255,220,160,.06)"; ctx.lineWidth = 2;
      ctx.strokeRect(x + 8, h * .08, pw - 16, h * .5); ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.strokeRect(x + 12, h * .08 + 4, pw - 24, h * .5 - 8); }
  } else if (t.motif === "drape") {
    for (let x = 0; x < w; x += 26) { const gr = ctx.createLinearGradient(x, 0, x + 26, 0);
      gr.addColorStop(0, "rgba(0,0,0,.25)"); gr.addColorStop(.5, "rgba(255,120,140,.06)"); gr.addColorStop(1, "rgba(0,0,0,.25)");
      ctx.fillStyle = gr; ctx.fillRect(x, 0, 26, h * .7); }
  } else if (t.motif === "rivet") {
    ctx.fillStyle = "rgba(200,220,255,.08)";
    for (let y = 30; y < h * .7; y += 70) for (let x = 20; x < w; x += 70) { ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fill(); }
    ctx.strokeStyle = "rgba(0,0,0,.4)"; for (let y = 64; y < h * .7; y += 70) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  } else if (t.motif === "grid") {
    ctx.strokeStyle = "rgba(140,180,255,.06)"; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  } else if (t.motif === "facet") {
    for (let i = 0; i < 26; i++) { const x = rand() * w, y = rand() * h * .7, s = 20 + rand() * 60;
      ctx.fillStyle = `rgba(120,220,255,${.02 + rand() * .05})`; ctx.beginPath();
      ctx.moveTo(x, y - s); ctx.lineTo(x + s * .5, y); ctx.lineTo(x, y + s * .6); ctx.lineTo(x - s * .5, y); ctx.closePath(); ctx.fill(); }
  } else if (t.motif === "scale") {
    ctx.strokeStyle = "rgba(255,170,90,.07)";
    for (let y = 0; y < h * .7; y += 18) for (let x = (y / 18) % 2 ? 12 : 0; x < w; x += 24) { ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI); ctx.stroke(); }
  }
  ctx.restore();
  }
  const lamps = Math.max(2, Math.round(w / 520));
  for (let i = 0; i < lamps; i++) {
    const x = w * (i + .5) / lamps, lg = ctx.createRadialGradient(x, 0, 0, x, h * .1, h * .7);
    lg.addColorStop(0, t.lamp); lg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = lg; ctx.fillRect(0, 0, w, h);
  }
  const fl = ctx.createLinearGradient(0, h * .6, 0, h); fl.addColorStop(0, "rgba(0,0,0,0)"); fl.addColorStop(1, "rgba(0,0,0,.55)");
  ctx.fillStyle = fl; ctx.fillRect(0, h * .6, w, h * .4);
  return canvas;
}

export function railColours(id) { return RAILS[(TABLES[id] || {}).rail] || RAILS.walnut; }

// ---- DOM wiring ------------------------------------------------------------------------------------------
const urls = new Map(); // key -> object URL (bounded: felt, room and a few tiles per game and size bucket)
const MAX_URLS = 28;
function quality() {
  const q = document.documentElement.dataset.crystalQuality || "medium";
  return { low: .6, medium: .85, high: 1, ultra: 1 }[q] || .85;
}
function remember(key, url) {
  if (urls.size >= MAX_URLS) { const [k, u] = urls.entries().next().value; if (u.startsWith("blob:")) URL.revokeObjectURL(u); urls.delete(k); }
  urls.set(key, url);
  return url;
}
async function bitmapUrl(key, paint) {
  if (urls.has(key)) return urls.get(key);
  const c = paint(document.createElement("canvas"));
  const blob = await new Promise((res) => c.toBlob ? c.toBlob(res, "image/webp", .86) : res(null));
  return remember(key, blob ? URL.createObjectURL(blob) : c.toDataURL("image/png"));
}
// Synchronous variant for the room: it is painted the moment a table opens, before heavy work that the
// game starts next (the 3D roulette wheel compiling shaders) can hold the main thread for seconds.
function bitmapUrlNow(key, paint) {
  if (urls.has(key)) return urls.get(key);
  return remember(key, paint(document.createElement("canvas")).toDataURL("image/webp", .86));
}
function roomKey(id) {
  const q = quality();
  const vw = bucket(innerWidth * Math.min(1, q)), vh = bucket(innerHeight * Math.min(1, q));
  return { key: `room:${id}:${vw}x${vh}`, vw, vh };
}
const bucket = (n) => Math.max(64, Math.ceil(n / 64) * 64);

let current = null, ro = null, gen = 0, seq = 0, appliedRoom = 0, appliedFelt = 0;
// A table switch (gen) cancels older paints. Resize repaints of the same table never cancel each other:
// each result is applied if it is newer than what is already shown, so a layout that keeps moving
// (the 3D roulette wheel loading) still gets its environment.
async function dress(stageEl, id) {
  const myGen = gen, mySeq = ++seq;
  const live = () => myGen === gen && current === id;
  const t = TABLES[id];
  const [r0, r1, r2] = railColours(id);
  stageEl.style.setProperty("--tbl-rail-a", r0); stageEl.style.setProperty("--tbl-rail-b", r1); stageEl.style.setProperty("--tbl-rail-hi", r2);
  const q = quality();
  const dpr = Math.min(2, window.devicePixelRatio || 1) * q;
  const { key, vw, vh } = roomKey(id);
  const room = await bitmapUrl(key, (c) => paintRoom(c, id, vw, vh));
  if (!live()) return;
  if (mySeq > appliedRoom) { appliedRoom = mySeq; stageEl.style.setProperty("--tbl-room", `url("${room}")`); }
  const felt = stageEl.querySelector(".felt-table");
  if (t.felt && felt) {
    const r = felt.getBoundingClientRect();
    const fw = bucket(Math.min(1600, r.width * dpr)), fh = bucket(Math.min(1800, Math.max(r.height, 360) * dpr));
    const railCss = Math.round(Math.max(8, Math.min(22, r.width * .024)));
    stageEl.style.setProperty("--tbl-rail-w", railCss + "px");
    const R = Math.round(railCss * fw / Math.max(1, r.width));
    const url = await bitmapUrl(`felt:${id}:${fw}x${fh}:${R}`, (c) => paintFelt(c, id, fw, fh, R));
    if (!live()) return;
    if (mySeq > appliedFelt) { appliedFelt = mySeq; stageEl.style.setProperty("--tbl-felt", `url("${url}")`); }
  } else stageEl.style.removeProperty("--tbl-felt");
  const tiles = TILES[id];
  if (tiles) for (const [prop, paint] of Object.entries(tiles)) {
    const px = bucket(Math.min(256, 96 * dpr));
    const u = await bitmapUrl(`tile:${id}:${prop}:${px}`, (c) => { c.width = c.height = px; paint(c.getContext("2d"), px); return c; });
    if (!live()) return;
    stageEl.style.setProperty(prop, `url("${u}")`);
  }
  stageEl.dataset.tableReady = id;
}

const VARS = ["--tbl-room", "--tbl-felt", "--tbl-rail-a", "--tbl-rail-b", "--tbl-rail-hi", "--tbl-rail-w", "--tbl-tile", "--tbl-tile-open", "--tbl-mine", "--tbl-foil", "--tbl-ticket", ...["dragon", "orb", "fire", "scale", "pearl", "claw"].map((n) => `--tbl-sym-${n}`)];
export function open(path) {
  const stageEl = document.getElementById("game-stage");
  const id = tableFor(path);
  if (!stageEl) return;
  if (!id) { close(); return; }
  if (current !== id) {
    // Never show the previous game's room or felt while this one paints.
    gen++; appliedRoom = appliedFelt = 0;
    VARS.forEach((p) => stageEl.style.removeProperty(p));
    delete stageEl.dataset.tableReady;
  }
  current = id;
  stageEl.dataset.table = id;
  pips(stageEl, id === "dice" || id === "scratch");
  if (!stageEl.style.getPropertyValue("--tbl-room")) {
    const { key, vw, vh } = roomKey(id);
    const [r0, r1, r2] = railColours(id);
    stageEl.style.setProperty("--tbl-rail-a", r0); stageEl.style.setProperty("--tbl-rail-b", r1); stageEl.style.setProperty("--tbl-rail-hi", r2);
    stageEl.style.setProperty("--tbl-room", `url("${bitmapUrlNow(key, (c) => paintRoom(c, id, vw, vh))}")`);
    appliedRoom = 0.5; // any later (resize) paint is newer
    if (!TABLES[id].felt) stageEl.dataset.tableReady = id; // roulette: the room is the whole environment
  }
  // The game paints its felt synchronously after routing; dress on the next frame so it exists.
  requestAnimationFrame(() => { if (current === id) dress(stageEl, id); });
  if (!ro && "ResizeObserver" in window) {
    let timer = 0, last = "";
    ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect, sig = `${bucket(r.width)}x${bucket(r.height)}`;
      if (sig === last) return; last = sig;
      clearTimeout(timer); timer = setTimeout(() => { if (current) dress(stageEl, current); }, 180);
    });
    ro.observe(document.getElementById("stage-body") || stageEl);
  }
}

export function close() {
  const stageEl = document.getElementById("game-stage");
  current = null; gen++; appliedRoom = appliedFelt = 0;
  if (!stageEl) return;
  pips(stageEl, false);
  delete stageEl.dataset.table; delete stageEl.dataset.tableReady;
  VARS.forEach((p) => stageEl.style.removeProperty(p));
}


// ---- V70 instant-game pieces -------------------------------------------------------------------------------
// Small bitmaps handed to CSS: Crystal Mines' covered slab, opened slab and the mine itself (a drawn
// object instead of an emoji), Dragon Scratch's gold foil and the printed ticket under it.
function bevel(ctx, s, c0, c1, edge) {
  const g = ctx.createLinearGradient(0, 0, s, s); g.addColorStop(0, c0); g.addColorStop(1, c1);
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(2, 2, s - 4, s - 4, s * .14) : ctx.rect(2, 2, s - 4, s - 4); ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = Math.max(1, s * .02); ctx.stroke();
}
const TILES = {
  mines: {
    "--tbl-tile"(ctx, s) {
      bevel(ctx, s, "#2a3a52", "#0a111c", "rgba(127,216,255,.45)");
      const c = s / 2, k = s * .32; // faceted crystal lid
      const facets = [[[c, c - k], [c + k, c], [c, c]], [[c + k, c], [c, c + k], [c, c]], [[c, c + k], [c - k, c], [c, c]], [[c - k, c], [c, c - k], [c, c]]];
      ["rgba(170,235,255,.35)", "rgba(60,140,200,.28)", "rgba(20,60,110,.35)", "rgba(110,200,240,.3)"].forEach((col, i) => {
        ctx.fillStyle = col; ctx.beginPath(); facets[i].forEach(([x, y], j) => j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); });
      ctx.strokeStyle = "rgba(220,250,255,.4)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(c, c - k); ctx.lineTo(c + k, c); ctx.lineTo(c, c + k); ctx.lineTo(c - k, c); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(s * .1, s * .08, s * .8, s * .08);
    },
    "--tbl-tile-open"(ctx, s) {
      bevel(ctx, s, "#0e2236", "#18405e", "rgba(127,216,255,.7)");
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * .5); g.addColorStop(0, "rgba(140,230,255,.35)"); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    },
    "--tbl-mine"(ctx, s) {
      bevel(ctx, s, "#3a0c10", "#12030a", "rgba(255,90,90,.75)");
      const c = s / 2, r = s * .22;
      ctx.strokeStyle = "#2a2e36"; ctx.lineWidth = s * .05; ctx.lineCap = "round";
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * r * .8, c + Math.sin(a) * r * .8); ctx.lineTo(c + Math.cos(a) * r * 1.55, c + Math.sin(a) * r * 1.55); ctx.stroke(); }
      const g = ctx.createRadialGradient(c - r * .35, c - r * .35, 0, c, c, r); g.addColorStop(0, "#6a707c"); g.addColorStop(.6, "#22252c"); g.addColorStop(1, "#0a0b0e");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
      const core = ctx.createRadialGradient(c, c, 0, c, c, r * .45); core.addColorStop(0, "#ffd0c0"); core.addColorStop(.4, "#ff3a2a"); core.addColorStop(1, "rgba(255,40,30,0)");
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(c, c, r * .45, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,120,100,.8)"; ctx.lineWidth = Math.max(1, s * .015); // cracks in the slab
      for (const [a, b] of [[.15, .2], [.82, .3], [.2, .85], [.85, .8]]) { ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(s * (a + .5) / 1.5, s * (b + .5) / 1.5); ctx.lineTo(s * a, s * b); ctx.stroke(); }
    },
  },
  scratch: {
    "--tbl-foil"(ctx, s) {
      bevel(ctx, s, "#f6d987", "#9a6a1c", "rgba(255,240,190,.9)");
      const r = rng(5);
      for (let i = 0; i < s * 6; i++) { ctx.fillStyle = r() < .5 ? "rgba(255,255,255,.18)" : "rgba(90,50,0,.15)"; ctx.fillRect(r() * s, r() * s, r() * s * .2, 1); } // brushed foil
      ctx.strokeStyle = "rgba(120,70,10,.35)"; ctx.lineWidth = Math.max(1, s * .012); // embossed dragon scales
      const sc = s / 7; for (let y = sc; y < s; y += sc * .6) for (let x = ((y / (sc * .6)) % 2) * sc / 2; x < s; x += sc) { ctx.beginPath(); ctx.arc(x, y, sc / 2, Math.PI * .1, Math.PI * .9); ctx.stroke(); }
      const g = ctx.createLinearGradient(0, 0, s, s); g.addColorStop(.3, "rgba(255,255,255,0)"); g.addColorStop(.45, "rgba(255,255,255,.35)"); g.addColorStop(.6, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    },
    "--tbl-ticket"(ctx, s) {
      bevel(ctx, s, "#fbf3df", "#e6d6b0", "rgba(150,40,30,.6)");
      const r = rng(8); for (let i = 0; i < s * 3; i++) { ctx.fillStyle = "rgba(120,90,40,.06)"; ctx.fillRect(r() * s, r() * s, 1.5, 1.5); }
      ctx.strokeStyle = "rgba(170,40,30,.35)"; ctx.setLineDash([3, 3]); ctx.strokeRect(s * .1, s * .1, s * .8, s * .8);
    },
  },
};

// Dice: draw the pips. The number stays in the element for screen readers; CSS paints the face.
// Dragon Scratch prize symbols (server names: dragon, orb, fire, scale, pearl, claw), printed on the ticket.
function ticketSymbol(name) {
  return (ctx, s) => {
    TILES.scratch["--tbl-ticket"](ctx, s);
    const c = s / 2, cy = s * .44, u = s / 100;
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    const rg = (x, y, r, stops) => { const g = ctx.createRadialGradient(x - r * .3, y - r * .3, 0, x, y, r); stops.forEach(([o, col]) => g.addColorStop(o, col)); return g; };
    if (name === "dragon") {
      ctx.strokeStyle = "#b3121f"; ctx.lineWidth = 9 * u; ctx.beginPath(); ctx.moveTo(22 * u, 66 * u);
      ctx.bezierCurveTo(30 * u, 30 * u, 52 * u, 70 * u, 62 * u, 40 * u); ctx.bezierCurveTo(66 * u, 30 * u, 72 * u, 26 * u, 76 * u, 28 * u); ctx.stroke();
      ctx.strokeStyle = "#e0a21a"; ctx.lineWidth = 2 * u; for (let k = 0; k < 6; k++) { const x = 28 * u + k * 7 * u; ctx.beginPath(); ctx.moveTo(x, 54 * u - Math.sin(k) * 8 * u); ctx.lineTo(x + 3 * u, 50 * u - Math.sin(k) * 8 * u); ctx.stroke(); }
      ctx.fillStyle = "#b3121f"; ctx.beginPath(); ctx.moveTo(70 * u, 22 * u); ctx.lineTo(88 * u, 28 * u); ctx.lineTo(74 * u, 36 * u); ctx.closePath(); ctx.fill(); // head
      ctx.strokeStyle = "#e0a21a"; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.moveTo(72 * u, 22 * u); ctx.lineTo(66 * u, 12 * u); ctx.stroke(); // horn
      ctx.fillStyle = "#ffe27a"; ctx.beginPath(); ctx.arc(76 * u, 27 * u, 1.8 * u, 0, Math.PI * 2); ctx.fill();
    } else if (name === "orb") {
      ctx.fillStyle = rg(c, cy, 24 * u, [[0, "#e6fbff"], [.4, "#3aa8e8"], [1, "#0b3a6a"]]); ctx.beginPath(); ctx.arc(c, cy, 24 * u, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.arc(c, cy, 14 * u, Math.PI * .2, Math.PI * 1.3); ctx.stroke();
      ctx.strokeStyle = "#c99a2e"; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(c, cy, 24 * u, Math.PI * .15, Math.PI * .85); ctx.stroke();
    } else if (name === "fire") {
      const flame = (sc, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(c, cy - 28 * u * sc); ctx.bezierCurveTo(c + 22 * u * sc, cy - 6 * u * sc, c + 20 * u * sc, cy + 22 * u * sc, c, cy + 24 * u * sc); ctx.bezierCurveTo(c - 20 * u * sc, cy + 22 * u * sc, c - 22 * u * sc, cy - 4 * u * sc, c - 6 * u * sc, cy - 14 * u * sc); ctx.bezierCurveTo(c - 4 * u * sc, cy - 4 * u * sc, c + 2 * u * sc, cy - 12 * u * sc, c, cy - 28 * u * sc); ctx.fill(); };
      flame(1, "#c8202e"); flame(.7, "#f07a1a"); ctx.translate(0, 6 * u); flame(.4, "#ffd84a");
    } else if (name === "scale") {
      ctx.save(); ctx.beginPath(); ctx.moveTo(c - 22 * u, cy - 24 * u); ctx.lineTo(c + 22 * u, cy - 24 * u); ctx.lineTo(c + 22 * u, cy + 2 * u); ctx.quadraticCurveTo(c + 18 * u, cy + 20 * u, c, cy + 28 * u); ctx.quadraticCurveTo(c - 18 * u, cy + 20 * u, c - 22 * u, cy + 2 * u); ctx.closePath();
      ctx.fillStyle = "#1f6a48"; ctx.fill(); ctx.clip();
      for (let y = cy - 24 * u; y < cy + 30 * u; y += 8 * u) for (let x = c - 26 * u + ((y / (8 * u)) % 2 ? 5 * u : 0); x < c + 26 * u; x += 10 * u) { ctx.fillStyle = "#e0b84a"; ctx.beginPath(); ctx.arc(x, y, 5 * u, 0, Math.PI); ctx.fill(); ctx.strokeStyle = "#7a5a10"; ctx.lineWidth = u; ctx.stroke(); }
      ctx.restore(); ctx.strokeStyle = "#7a5a10"; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.moveTo(c - 22 * u, cy - 24 * u); ctx.lineTo(c + 22 * u, cy - 24 * u); ctx.lineTo(c + 22 * u, cy + 2 * u); ctx.quadraticCurveTo(c + 18 * u, cy + 20 * u, c, cy + 28 * u); ctx.quadraticCurveTo(c - 18 * u, cy + 20 * u, c - 22 * u, cy + 2 * u); ctx.closePath(); ctx.stroke();
    } else if (name === "pearl") {
      ctx.fillStyle = "#c99a2e"; ctx.beginPath(); ctx.ellipse(c, cy + 18 * u, 26 * u, 7 * u, 0, 0, Math.PI * 2); ctx.fill(); // mount
      ctx.fillStyle = rg(c, cy, 20 * u, [[0, "#ffffff"], [.5, "#f4e6ee"], [.85, "#cdb8c8"], [1, "#9a8496"]]); ctx.beginPath(); ctx.arc(c, cy, 20 * u, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,190,220,.35)"; ctx.beginPath(); ctx.arc(c + 7 * u, cy + 6 * u, 8 * u, 0, Math.PI * 2); ctx.fill();
    } else if (name === "claw") {
      ctx.fillStyle = "#4a2a14";
      for (let k = -1; k <= 1; k++) { const x = c + k * 14 * u; ctx.beginPath(); ctx.moveTo(x - 5 * u, cy + 22 * u); ctx.quadraticCurveTo(x - 6 * u, cy - 10 * u, x + 8 * u, cy - 26 * u); ctx.quadraticCurveTo(x + 2 * u, cy - 6 * u, x + 5 * u, cy + 22 * u); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = "rgba(255,255,255,.35)"; for (let k = -1; k <= 1; k++) ctx.fillRect(c + k * 14 * u - u, cy - 4 * u, 1.5 * u, 14 * u);
    }
    ctx.restore();
  };
}
for (const n of ["dragon", "orb", "fire", "scale", "pearl", "claw"]) TILES.scratch[`--tbl-sym-${n}`] = ticketSymbol(n);

let pipObs = null;
function pips(stageEl, on) {
  const run = () => {
    stageEl.querySelectorAll(".die:not([data-pips])").forEach((d) => {
      const n = Number(d.textContent.trim()); if (n >= 1 && n <= 6) { d.dataset.pips = String(n); d.setAttribute("aria-label", `Die showing ${n}`); }
    });
    stageEl.querySelectorAll(".scratch-grid button.revealed:not([data-sym])").forEach((b) => { b.dataset.sym = b.textContent.trim().toLowerCase(); });
  };
  if (on && !pipObs && "MutationObserver" in window) { pipObs = new MutationObserver(run); pipObs.observe(stageEl, { childList: true, subtree: true }); }
  if (!on && pipObs) { pipObs.disconnect(); pipObs = null; }
  if (on) run();
}

export const stats = () => ({ table: current, bitmaps: urls.size });

if (typeof window !== "undefined") {
  window.CrystalTables = { open, close, tableFor, stats };
  document.addEventListener("crystal:graphics", () => { const s = document.getElementById("game-stage"); if (current && s) dress(s, current); });
}

// The module can load after the first route was applied (cold start on #/blackjack).
if (typeof document !== "undefined" && document.body && document.body.classList.contains("view-table")) {
  open((location.hash || "").replace(/^#/, ""));
}
export { TABLES };
