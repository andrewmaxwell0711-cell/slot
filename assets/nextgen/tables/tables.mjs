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
  },
  baccarat: {
    print: false,
    felt: ["#7a1626", "#3e0812"], ink: "rgba(255,214,150,.42)", rail: "lacquer",
    room: { wall: ["#1c0c12", "#08040a"], lamp: "rgba(255,170,150,.26)", motif: "drape" },
    arc: "PUNTO BANCO", sub: "BANKER PAYS 0.95 TO 1 · TIE PAYS 8 TO 1", band: "PAIRS PAY 11 TO 1", emblem: "laurel",
  },
  war: {
    felt: ["#24507a", "#10263f"], ink: "rgba(220,232,255,.40)", rail: "gunmetal",
    room: { wall: ["#141c26", "#06090d"], lamp: "rgba(170,200,255,.24)", motif: "rivet" },
    arc: "CASINO WAR", sub: "ON A TIE: SURRENDER HALF OR GO TO WAR", emblem: "sabres",
  },
  highcard: {
    felt: ["#4c2678", "#22103b"], ink: "rgba(236,220,255,.42)", rail: "silver",
    room: { wall: ["#1a1226", "#08060d"], lamp: "rgba(210,170,255,.24)", motif: "panel" },
    arc: "HIGH CARD", sub: "ACE IS HIGH · HIGHER CARD PAYS 1 TO 1", emblem: "ace",
  },
  threecard: {
    felt: ["#1b3f86", "#0b1c42"], ink: "rgba(240,220,160,.42)", rail: "rosewood",
    room: { wall: ["#1a1420", "#07060a"], lamp: "rgba(255,210,140,.26)", motif: "panel" },
    arc: "THREE CARD POKER", sub: "DEALER QUALIFIES WITH QUEEN HIGH", band: "PAIR PLUS", emblem: "three",
  },
  videopoker: {
    print: false,
    felt: ["#0f2148", "#060d22"], ink: "rgba(140,200,255,.38)", rail: "chrome",
    room: { wall: ["#0b1020", "#03050b"], lamp: "rgba(120,170,255,.24)", motif: "grid" },
    arc: "JACKS OR BETTER", sub: "9/6 FULL PAY", emblem: "crownCard",
  },
  dice: {
    print: false,
    felt: ["#0f6066", "#06302f"], ink: "rgba(255,236,190,.42)", rail: "brass",
    room: { wall: ["#14201e", "#050a09"], lamp: "rgba(255,220,160,.26)", motif: "panel" },
    arc: "LUCKY DICE", sub: "HIGHER TOTAL PAYS 1 TO 1 · TIES PUSH", emblem: "dice",
  },
  mines: {
    print: false,
    felt: ["#1d2533", "#0a0e16"], ink: "rgba(170,230,255,.34)", rail: "obsidian",
    room: { wall: ["#0c121c", "#020407"], lamp: "rgba(120,220,255,.22)", motif: "facet" },
    arc: "CRYSTAL MINES", sub: "CASH OUT ANY TIME", emblem: "gem",
  },
  scratch: {
    print: false,
    felt: ["#5a1410", "#260605"], ink: "rgba(255,206,120,.42)", rail: "lacquer",
    room: { wall: ["#1e0b08", "#080302"], lamp: "rgba(255,150,90,.28)", motif: "scale" },
    arc: "DRAGON SCRATCH", sub: "PRIZE DECIDED BEFORE YOU SCRATCH", emblem: "pearl",
  },
  keno: {
    print: false,
    felt: ["#1b2468", "#0a0f33"], ink: "rgba(255,226,150,.40)", rail: "brass",
    room: { wall: ["#10122a", "#04050e"], lamp: "rgba(255,210,120,.22)", motif: "grid" },
    arc: "CRYSTAL KENO", sub: "80 BALLS · 20 DRAWN", emblem: "ball",
  },
  roulette: {
    felt: null, rail: "walnut",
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
export function paintFelt(canvas, id, w, h) {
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
    return canvas;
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
  return canvas;
}

// Room: a wall with panelling or a motif, pooled lamp light from above, floor shadow.
export function paintRoom(canvas, id, w, h) {
  const t = TABLES[id].room;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, t.wall[0]); g.addColorStop(1, t.wall[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const rand = rng(hash(id + "room"));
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
const urls = new Map(); // key -> object URL (bounded: one felt + one room per game and size bucket)
const MAX_URLS = 12;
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
    const url = await bitmapUrl(`felt:${id}:${fw}x${fh}`, (c) => paintFelt(c, id, fw, fh));
    if (!live()) return;
    if (mySeq > appliedFelt) { appliedFelt = mySeq; stageEl.style.setProperty("--tbl-felt", `url("${url}")`); }
  } else stageEl.style.removeProperty("--tbl-felt");
  stageEl.dataset.tableReady = id;
}

const VARS = ["--tbl-room", "--tbl-felt", "--tbl-rail-a", "--tbl-rail-b", "--tbl-rail-hi"];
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
  delete stageEl.dataset.table; delete stageEl.dataset.tableReady;
  VARS.forEach((p) => stageEl.style.removeProperty(p));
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
