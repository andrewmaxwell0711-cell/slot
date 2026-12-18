// V52 lobby entrance. First lobby visit of a session: the casino doors swing open onto the game floor;
// every visit: section underlines draw in and the game cards rise in sequence.
// Rules: never hides content when it does not run (cards are visible by default; the animation only
// starts from hidden while the entrance class is on), never blocks touches (doors ignore pointer events
// and any tap finishes the entrance at once), skipped entirely for reduced motion, reduced effects and
// the Low preset, and leaves nothing running afterwards.
const DOORS_KEY = "crystal-lobby-doors-v1";
const STAGGER_MAX = 14;     // cards animated per visit; the rest appear at once
const STEP_MS = 45;
let timer = 0, current = null;

function allowed() {
  const html = document.documentElement;
  if (html.classList.contains("reduce-motion") || html.classList.contains("reduce-effects")) return false;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  return html.dataset.crystalQuality !== "low";
}

function doorsMarkup() {
  // Original crest: a faceted crystal inside a laurel ring, split down the middle so each leaf carries half.
  const crest = `<svg viewBox="0 0 120 120" aria-hidden="true"><defs>
      <linearGradient id="ngd-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".5" stop-color="#e2b44f"/><stop offset="1" stop-color="#8a5a16"/></linearGradient>
      <linearGradient id="ngd-c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9fbff"/><stop offset=".55" stop-color="#7fd6ff"/><stop offset="1" stop-color="#2b5fb8"/></linearGradient></defs>
    <circle cx="60" cy="60" r="52" fill="none" stroke="url(#ngd-g)" stroke-width="4"/>
    <circle cx="60" cy="60" r="44" fill="none" stroke="url(#ngd-g)" stroke-width="1.5" opacity=".7"/>
    ${Array.from({ length: 9 }, (_, i) => { const a = (200 + i * 17) * Math.PI / 180, b = (340 - i * 17) * Math.PI / 180;
      return [a, b].map((t) => `<ellipse cx="${(60 + Math.cos(t) * 36).toFixed(1)}" cy="${(60 + Math.sin(t) * 36).toFixed(1)}" rx="3" ry="7" transform="rotate(${(t * 180 / Math.PI + 90).toFixed(0)} ${(60 + Math.cos(t) * 36).toFixed(1)} ${(60 + Math.sin(t) * 36).toFixed(1)})" fill="url(#ngd-g)" opacity=".85"/>`).join(""); }).join("")}
    <path d="M60 30 L80 50 L60 92 L40 50 Z" fill="url(#ngd-c)" stroke="#fff6d8" stroke-width="1.5"/>
    <path d="M40 50 H80 M60 30 V92 M50 40 L60 50 L70 40" fill="none" stroke="#ffffff" stroke-width="1" opacity=".55"/></svg>`;
  return `<div class="ng-doors" aria-hidden="true">
    <div class="ng-doors-light"></div>
    <div class="ng-door ng-door-l"><div class="ng-door-panel"></div><div class="ng-door-panel"></div><div class="ng-door-crest">${crest}</div><span class="ng-door-handle"></span></div>
    <div class="ng-door ng-door-r"><div class="ng-door-panel"></div><div class="ng-door-panel"></div><div class="ng-door-crest">${crest}</div><span class="ng-door-handle"></span></div>
  </div>`;
}

// Soft, neutral door sound on the effects bus: a low filtered swell. It is not a win sound.
function doorSound() {
  try {
    const host = window.CrystalCasino && window.CrystalCasino.audioHost;
    if (!host || host.silent()) return;
    host.ensure();
    const ctx = host.context(), bus = host.sfxBus();
    if (!ctx || !bus || ctx.state !== "running") return;
    const len = Math.floor(ctx.sampleRate * 0.9);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.5;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 0.7;
    const g = ctx.createGain(); const t = ctx.currentTime;
    f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.5); f.frequency.exponentialRampToValueAtTime(240, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    src.connect(f).connect(g).connect(bus); src.start(t); src.stop(t + 0.92);
  } catch (e) { /* sound is optional */ }
}

function finish(lobby) {
  clearTimeout(timer); timer = 0;
  if (!lobby) return;
  lobby.classList.remove("ng-enter", "ng-enter-doors");
  document.querySelectorAll(".ng-doors").forEach((d) => d.remove());
  lobby.querySelectorAll("[data-ng-i]").forEach((el) => { el.style.removeProperty("--ng-i"); el.removeAttribute("data-ng-i"); });
  if (current && current.onTap) document.removeEventListener("pointerup", current.onTap, true);
  current = null;
}

export function play() {
  const lobby = document.getElementById("lobby");
  if (!lobby) return { played: false };
  finish(lobby);
  if (!allowed()) return { played: false };
  let doors = false;
  try { doors = !sessionStorage.getItem(DOORS_KEY); sessionStorage.setItem(DOORS_KEY, "1"); } catch (e) { doors = false; }
  // Index only the cards in view first: rows render in order, so the first N are the visible ones.
  const cards = [...lobby.querySelectorAll(".lobby-cat .cat-label, .recent-row h3, .lobby-tile, .lobby-card")].slice(0, STAGGER_MAX + 6);
  let n = 0;
  cards.forEach((el) => { el.dataset.ngI = String(n); el.style.setProperty("--ng-i", String(n)); n++; });
  const delay = doors ? 520 : 0;
  lobby.style.setProperty("--ng-enter-delay", delay + "ms");
  // On <body>: the lobby itself animates a transform on entry, which would make fixed doors scroll with it.
  if (doors) { document.body.insertAdjacentHTML("beforeend", doorsMarkup()); lobby.classList.add("ng-enter-doors"); doorSound(); }
  void lobby.offsetWidth;
  lobby.classList.add("ng-enter");
  const total = delay + n * STEP_MS + 650;
  // Finish after the tap, not on pointerdown: snapping the rising cards between pointerdown and pointerup
  // can move the card out from under the finger, and the browser then sends the click to the container,
  // so the chosen game would not open. The deferred finish runs after the click has been dispatched.
  const onTap = () => setTimeout(() => { if (current && current.onTap === onTap) finish(lobby); }, 0);
  current = { onTap };
  document.addEventListener("pointerup", onTap, true);
  timer = setTimeout(() => finish(lobby), total);
  return { played: true, doors, cards: n, ms: total };
}

export function stop() { finish(document.getElementById("lobby")); }
export const state = () => ({ running: !!current });

if (typeof window !== "undefined") window.CrystalLobbyEntrance = { play, stop, state };
