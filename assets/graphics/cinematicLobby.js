// Crystal Casino V15 "Cinematic Casino Environment" - a procedural Three.js casino hall that upgrades the V9 lobby.
//  * Built entirely in code (no downloaded models): dark marble hall, gold inlays, chandeliers, atmospheric
//    fog and light shafts, and 14 game alcoves ("rooms") on a ring that route to the real games.
//  * Decorative only. Dealers are faceless stylised figures that only breathe and sway; they never deal,
//    show a card or react to any result. No cash, no win/jackpot text, nothing that animates like a win.
//  * Shares the single Three.js instance (same jsDelivr +esm URL as roulette and V9), and the lobby page never
//    has a second WebGL context. GPU context loss falls back to the tile grid through attachGPURecovery.
//  * The game tile grid under the canvas stays the accessible, static navigation and the fallback. The canvas
//    host is aria-hidden; the only DOM control added is an optional "Explore" button (desktop, fine pointer).
//  * Skipped (tile grid only) on reduced motion, Save-Data, the Low preset and no WebGL (see lobby3DSkipReason).
//  * Profiles: full (desktop High/Ultra: mirrored floor reflection, light shafts, 8 chandeliers, point light,
//    AA), lite (Medium, and every phone - phones are capped at Medium: environment-map sheen instead of a
//    mirror, smaller textures, 22 fps cap, no navigation controls: tap a room).
//  * Base: the V15.1 pack (assets/v15, kept in the notes folder, NOT mounted: it loaded a second Three copy, had 6 stations, no skip rules and its own
//    MutationObserver mount that would have run beside this lobby). Kept from it: marble with long pale veins, burgundy velvet hall wall, ivory plinths
//    under the gold columns, ring chandeliers with crystal drops, eased camera look-at, and a "reset view" button. Everything else here is new.
//  * Entering a room plays a short camera dolly (<= 0.6 s, hard stop at 0.8 s). Any pointer press or key
//    skips it. The route change is the only thing it delays; no server action is ever waiting on it.
import { attachGPURecovery } from "./gpuRecovery.js";
import { THREE_URL, lobby3DSkipReason } from "./lobby.js";

export { THREE_URL };

export const TRANSITION_MS = 600;      // camera dolly length
export const TRANSITION_MAX_MS = 800;  // failsafe: navigate no later than this even if frames stop

const RING_R = 13, HALL_R = 15.8, ATRIUM_R = 9.2, EYE = 1.75, FOV = 55, FOV_IN = 43;

// Room look per game id. Kinds only choose which procedural prop is built; unknown ids get a plain table.
const ROOMS = {
    slots: { kind: "slot", theme: 0xd4af37 }, dragon: { kind: "slot", theme: 0xd04a3a }, pharaoh: { kind: "slot", theme: 0xe0a030 },
    neon: { kind: "slot", theme: 0x2bd9ff }, baccarat: { kind: "table", dealer: true, theme: 0x1f8f5f }, keno: { kind: "cage", theme: 0x8a5cf0 },
    roulette: { kind: "wheel", dealer: true, theme: 0xc2283a }, blackjack: { kind: "table", dealer: true, theme: 0x0d9a5a },
    poker: { kind: "table", dealer: true, theme: 0x3c78d0 }, war: { kind: "table", dealer: true, theme: 0xb82a3a },
    highcard: { kind: "table", dealer: true, theme: 0x2a9cc0 }, mines: { kind: "gem", theme: 0x39d0a4 },
    scratch: { kind: "card", theme: 0xe07a30 }, dice: { kind: "dice", theme: 0xb04ae0 },
    lucky777: { kind: "slot", theme: 0xd8dde6 }, pharaohfortune: { kind: "slot", theme: 0x2fb7a8 }, crystalcrown: { kind: "slot", theme: 0x9edfff },
    underworld: { kind: "slot", theme: 0x8e1c2c }, reactorx: { kind: "slot", theme: 0x37e0ff }
};
const DEFAULT_ROOM = { kind: "table", theme: 0xd4af37 };

// Which render profile to use (pure; checked by QA). Phones never exceed Medium.
export function lobbyProfile() {
    const S = window.CrystalSettings;
    let quality = "medium";
    try { if (S && S.load && S.resolveGraphics) quality = S.resolveGraphics(S.load().graphics) || "medium"; } catch (_) { /* default */ }
    const coarse = !!window.matchMedia?.("(pointer: coarse)").matches;
    const phone = coarse && Math.min(window.innerWidth, window.innerHeight) < 600;
    if (phone && (quality === "high" || quality === "ultra")) quality = "medium";
    const lite = phone || quality === "medium";
    return { phone, coarse, quality, lite, mirror: !lite, nav: !coarse, interval: phone ? 45 : 33, dpr: 1.25 };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hex = (n) => "#" + n.toString(16).padStart(6, "0");

export function mountCinematicLobby(host, { games = [], onSelect, threeUrl = THREE_URL, minFps } = {}) {
    if (typeof onSelect !== "function") throw new TypeError("onSelect callback required");
    if (!games.length) throw new TypeError("games required");
    const skip = lobby3DSkipReason();
    if (skip) return { skipped: skip, ready: Promise.resolve(false), focus() {}, dispose() {} };
    const P = lobbyProfile();
    const floorFps = minFps != null ? minFps : (typeof window.__crystalLobbyMinFps === "number" ? window.__crystalLobbyMinFps : (P.phone ? 11 : 13));

    const root = document.createElement("section");
    root.className = "crystal-lobby-v9 crystal-lobby-v15 " + (P.lite ? "is-lite" : "is-full");
    root.setAttribute("aria-label", (window.t ? window.t("assets.lobby_preview") : "Casino floor preview (decorative)"));
    const stage = document.createElement("div");
    stage.className = "crystal-lobby-stage";
    stage.setAttribute("aria-hidden", "true");
    const fade = document.createElement("div");
    fade.className = "crystal-lobby-fade";
    stage.append(fade);
    const hud = document.createElement("div");
    hud.className = "crystal-lobby-hud";
    let exploreBtn = null, hint = null, resetBtn = null;
    if (P.nav) {
        exploreBtn = document.createElement("button");
        exploreBtn.type = "button";
        exploreBtn.className = "crystal-lobby-explore";
        exploreBtn.setAttribute("aria-pressed", "false");
        exploreBtn.textContent = (window.t ? window.t("assets.explore_floor") : "Explore the floor");
        exploreBtn.title = (window.t ? window.t("assets.explore_title") : "Optional: drag to look, W A S D to walk, E opens the room in front of you, Esc to stop. The game list below does the same job.");
        hint = document.createElement("span");
        hint.className = "crystal-lobby-hint";
        hint.setAttribute("role", "status");
        hint.hidden = true;
        resetBtn = document.createElement("button");
        resetBtn.type = "button"; resetBtn.className = "crystal-lobby-explore crystal-lobby-reset"; resetBtn.textContent = (window.t ? window.t("assets.reset_view") : "Reset view"); resetBtn.hidden = true;
        hud.append(exploreBtn, resetBtn, hint);
    } else {
        hint = document.createElement("span");
        hint.className = "crystal-lobby-hint is-static";
        hint.textContent = (window.t ? window.t("assets.tap_room") : "Tap a room to step inside");
        hud.append(hint);
    }
    root.append(stage, hud);
    host.hidden = false;
    host.append(root);

    let dead = false, cleanup = () => {};
    const state = { focus: 0, targetYaw: 0 };
    const index = (id) => Math.max(0, games.findIndex((g) => g.id === id));
    const api = { world: null };

    function fallback(reason) {
        cleanup(); cleanup = () => {};
        root.hidden = true; host.hidden = true;
        if (reason) console.warn("Crystal lobby: using the game tiles only (" + reason + ")");
    }

    async function init() {
        await new Promise((resolve) => (window.requestIdleCallback ? requestIdleCallback(resolve, { timeout: 1500 }) : setTimeout(resolve, 300)));
        if (dead) return false;
        const probe = document.createElement("canvas");
        if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) { fallback("no WebGL"); return false; }
        const T = await import(threeUrl);
        if (dead) return false;

        const renderer = new T.WebGLRenderer({ antialias: !P.lite && !P.coarse, alpha: false, powerPreference: "low-power" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, P.dpr));
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.domElement.className = "crystal-lobby-canvas";
        stage.prepend(renderer.domElement);

        const scene = new T.Scene();
        scene.background = new T.Color(0x07080a);
        scene.fog = new T.FogExp2(0x0a0a0d, P.lite ? 0.026 : 0.021);
        const camera = new T.PerspectiveCamera(FOV, 16 / 9, 0.1, 70);
        camera.rotation.order = "YXZ";
        const textures = [];
        const track = (t) => { textures.push(t); return t; };
        const canvasTex = (c, srgb = true) => { const t = track(new T.CanvasTexture(c)); if (srgb) t.colorSpace = T.SRGBColorSpace; return t; };
        const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

        // ---------- environment (cheap reflections for metal + marble; also the mobile "reflective" path) ----------
        const pmrem = new T.PMREMGenerator(renderer);
        let envRT = null;
        {
            const c = mk(256, 128), g = c.getContext("2d");
            const sky = g.createLinearGradient(0, 0, 0, 128);
            sky.addColorStop(0, "#241a0c"); sky.addColorStop(0.45, "#0d0c10"); sky.addColorStop(1, "#050506");
            g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
            const r = rng(11);
            for (let i = 0; i < 14; i++) {
                const x = r() * 256, y = 8 + r() * 46, rad = 8 + r() * 14;
                const rg = g.createRadialGradient(x, y, 0, x, y, rad);
                rg.addColorStop(0, "rgba(255,226,160,0.95)"); rg.addColorStop(1, "rgba(255,226,160,0)");
                g.fillStyle = rg; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
            }
            const src = new T.CanvasTexture(c);
            src.mapping = T.EquirectangularReflectionMapping; src.colorSpace = T.SRGBColorSpace;
            envRT = pmrem.fromEquirectangular(src);
            src.dispose();
            scene.environment = envRT.texture;
            scene.environmentIntensity = P.lite ? 0.95 : 0.75;
        }

        // ---------- materials ----------
        const marbleTex = (() => {
            const size = P.lite ? 256 : 512, c = mk(size, size), g = c.getContext("2d"), r = rng(7);
            g.fillStyle = "#14151a"; g.fillRect(0, 0, size, size);
            const cloud = g.createRadialGradient(size * 0.4, size * 0.4, 0, size * 0.5, size * 0.5, size * 0.75);
            cloud.addColorStop(0, "rgba(70,70,82,0.35)"); cloud.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = cloud; g.fillRect(0, 0, size, size);
            for (let k = 0; k < (P.lite ? 8 : 14); k++) { // long pale diagonal veins (from the V15.1 pack)
                g.strokeStyle = `rgba(210,200,185,${0.04 + (k % 4) * 0.03})`; g.lineWidth = 1 + (k % 3); g.beginPath();
                for (let x = 0; x <= size; x += 8) { const y = k * size / 11 + x * 0.65 + (size / 23) * Math.sin(x * 0.025 * 512 / size + k); if (x === 0) g.moveTo(x, y % size); else g.lineTo(x, y % size); }
                g.stroke();
            }
            for (let k = 0; k < (P.lite ? 22 : 40); k++) {
                let x = r() * size, y = r() * size, a = r() * Math.PI * 2;
                g.beginPath(); g.moveTo(x, y);
                const steps = 14 + Math.floor(r() * 16), s = size / 26;
                for (let i = 0; i < steps; i++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * s; y += Math.sin(a) * s; g.lineTo(x, y); }
                const gold = r() < 0.55;
                g.lineWidth = 0.6 + r() * (gold ? 1.7 : 1.2);
                g.strokeStyle = gold ? `rgba(212,175,55,${0.1 + r() * 0.2})` : `rgba(235,235,245,${0.04 + r() * 0.08})`;
                g.stroke();
            }
            const t = canvasTex(c);
            t.wrapS = t.wrapT = T.RepeatWrapping;
            t.anisotropy = P.lite ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
            return t;
        })();
        const gold = new T.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.9, roughness: 0.3 });
        const darkWall = new T.MeshStandardMaterial({ map: marbleTex, color: 0x8d8d98, roughness: 0.32, metalness: 0.1 });
        const floorMat = new T.MeshStandardMaterial({ map: marbleTex, color: 0xffffff, roughness: 0.14, metalness: 0.22, transparent: P.mirror, opacity: P.mirror ? 0.8 : 1 });
        marbleTex.repeat.set(3, 3);
        const ivory = new T.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.7 });
        const suit = new T.MeshStandardMaterial({ color: 0x1b1c22, roughness: 0.55, metalness: 0.2 });
        const bulbMat = new T.MeshBasicMaterial({ color: 0xffe2a0 });
        const crystalMat = new T.MeshStandardMaterial({ color: 0xcfe6ff, roughness: 0.06, metalness: 0.1, emissive: 0x6a86b0, emissiveIntensity: 0.45 });

        // ---------- lights ----------
        scene.add(new T.HemisphereLight(0xffe6b6, 0x23202c, P.lite ? 2.2 : 0.95));
        let centre = null;
        if (!P.lite) {
            centre = new T.PointLight(0xffd7a0, 220, 34, 2);
            centre.position.set(0, 6.2, 0);
            scene.add(centre);
        } else {
            const d = new T.DirectionalLight(0xffdf9e, 1.3);
            d.position.set(2, 8, 4);
            scene.add(d);
        }

        // ---------- hall: floor, inlays, walls ----------
        const world = new T.Group();       // everything solid
        const reflect = new T.Group();     // what the floor mirrors (frames, glow, chandeliers)
        scene.add(world);
        const floor = new T.Mesh(new T.CircleGeometry(HALL_R + 0.6, P.lite ? 48 : 80), floorMat);
        floor.rotation.x = -Math.PI / 2;
        world.add(floor);
        for (const [r0, r1] of [[2.1, 2.3], [5.0, 5.08], [8.55, 8.8]]) {
            const ring = new T.Mesh(new T.RingGeometry(r0, r1, 72), gold);
            ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012;
            world.add(ring);
        }
        const velvet = new T.MeshStandardMaterial({ color: 0x541525, roughness: 0.92, metalness: 0, side: T.BackSide });
        const wall = new T.Mesh(new T.CylinderGeometry(HALL_R + 0.4, HALL_R + 0.4, 11, P.lite ? 40 : 64, 1, true), velvet);
        wall.position.y = 5.5;
        world.add(wall);
        const cornice = new T.Mesh(new T.TorusGeometry(HALL_R, 0.16, 8, P.lite ? 40 : 72), gold);
        cornice.rotation.x = Math.PI / 2; cornice.position.y = 8.6;
        world.add(cornice);
        const ceiling = new T.Mesh(new T.CircleGeometry(HALL_R + 0.5, 40), new T.MeshBasicMaterial({ color: 0x050507 }));
        ceiling.rotation.x = Math.PI / 2; ceiling.position.y = 11;
        world.add(ceiling);

        // ---------- shared geometry ----------
        const geo = {
            box: new T.BoxGeometry(1, 1, 1),
            cyl: new T.CylinderGeometry(1, 1, 1, P.lite ? 14 : 20),
            sph: new T.SphereGeometry(1, P.lite ? 10 : 14, P.lite ? 8 : 10),
            plane: new T.PlaneGeometry(1, 1),
            capsule: new T.CapsuleGeometry(1, 1, 3, 8),
            torus: new T.TorusGeometry(1, 0.09, 8, P.lite ? 24 : 40),
            octa: new T.OctahedronGeometry(1, 0)
        };
        const meshOf = (g, m, parent, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0) => {
            const o = new T.Mesh(g, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); parent.add(o); return o;
        };

        // ---------- alcoves ----------
        const n = games.length, step = (Math.PI * 2) / n;
        const rooms = [];
        const hitGroup = new T.Group();
        world.add(hitGroup);
        const anim = { dealers: [], spinners: [], bobbers: [], chandeliers: [] };
        const glowTexFor = (theme) => {
            const c = mk(64, 64), g = c.getContext("2d");
            const rg = g.createRadialGradient(32, 38, 2, 32, 32, 34);
            rg.addColorStop(0, hex(theme) + "ff"); rg.addColorStop(0.55, hex(theme) + "55"); rg.addColorStop(1, hex(theme) + "00");
            g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
            return canvasTex(c);
        };
        const plateTex = (label) => {
            const c = mk(256, 64), g = c.getContext("2d");
            g.fillStyle = "rgba(8,9,11,.92)"; g.fillRect(0, 0, 256, 64);
            g.strokeStyle = "#d4af37"; g.lineWidth = 3; g.strokeRect(2, 2, 252, 60);
            g.fillStyle = "#fff0b8"; g.font = "600 26px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
            g.fillText(label, 128, 34, 236);
            return canvasTex(c);
        };
        const wheelTex = (() => {
            const c = mk(128, 128), g = c.getContext("2d");
            g.translate(64, 64);
            for (let i = 0; i < 37; i++) {
                g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 62, (i / 37) * Math.PI * 2, ((i + 1) / 37) * Math.PI * 2); g.closePath();
                g.fillStyle = i === 0 ? "#0d7a4a" : i % 2 ? "#b91c2b" : "#16171b"; g.fill();
            }
            g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.fillStyle = "#3a2410"; g.fill();
            g.lineWidth = 3; g.strokeStyle = "#d4af37"; g.beginPath(); g.arc(0, 0, 61, 0, Math.PI * 2); g.stroke();
            return canvasTex(c);
        })();
        const pipTex = (() => {
            const c = mk(64, 64), g = c.getContext("2d");
            g.fillStyle = "#f2ecdc"; g.fillRect(0, 0, 64, 64);
            g.fillStyle = "#1b1c22";
            for (const [x, y] of [[18, 18], [46, 18], [18, 46], [46, 46], [32, 32]]) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); }
            return canvasTex(c);
        })();

        function buildDealer(parent, phase) {
            const d = new T.Group();
            meshOf(geo.cyl, suit, d, 0.3, 1.0, 0.22, 0, 0.55, 0);                    // torso
            const trim = meshOf(geo.cyl, gold, d, 0.31, 0.06, 0.23, 0, 0.98, 0);     // gold collar band
            const shoulders = meshOf(geo.sph, suit, d, 0.36, 0.17, 0.24, 0, 1.08, 0);
            meshOf(geo.cyl, ivory, d, 0.06, 0.14, 0.06, 0, 1.2, 0);                  // neck
            const head = new T.Group(); head.position.y = 1.4; d.add(head);
            meshOf(geo.sph, ivory, head, 0.19, 0.23, 0.19);                          // faceless head
            meshOf(geo.cyl, gold, head, 0.2, 0.05, 0.2, 0, 0.2, 0);                  // visor band
            const arms = [];
            for (const s of [-1, 1]) {
                const a = new T.Group(); a.position.set(s * 0.38, 1.05, 0.02); d.add(a);
                meshOf(geo.capsule, suit, a, 0.07, 0.4, 0.07, 0, -0.32, 0.14).rotation.x = -0.55;
                arms.push(a);
            }
            parent.add(d);
            anim.dealers.push({ torso: d, head, arms, shoulders, trim, phase });
            return d;
        }

        function buildProp(room, g, theme) {
            const mat = new T.MeshStandardMaterial({ color: theme, roughness: 0.6, metalness: 0.1, emissive: theme, emissiveIntensity: 0.18 });
            if (room.kind === "slot") {
                meshOf(geo.box, suit, g, 1.7, 2.7, 1.0, 0, 1.35, 0.1);
                meshOf(geo.box, gold, g, 1.8, 0.14, 1.1, 0, 2.75, 0.1);
                meshOf(geo.box, mat, g, 1.5, 0.5, 0.05, 0, 2.35, 0.62);
                for (const x of [-0.5, 0, 0.5]) { const reel = meshOf(geo.cyl, ivory, g, 0.36, 0.36, 0.36, x, 1.7, 0.55); reel.rotation.z = Math.PI / 2; }
                meshOf(geo.box, gold, g, 1.5, 0.08, 0.5, 0, 1.05, 0.55);
            } else if (room.kind === "wheel") {
                meshOf(geo.cyl, suit, g, 1.35, 0.9, 1.0, 0, 0.45, 0.3);
                meshOf(geo.cyl, gold, g, 1.4, 0.07, 1.05, 0, 0.93, 0.3);
                const tilt = new T.Group(); tilt.position.set(0, 1.0, 0.3); tilt.rotation.x = 0.6; g.add(tilt); // tipped toward the viewer
                const disc = new T.Mesh(geo.plane, new T.MeshBasicMaterial({ map: wheelTex }));
                disc.scale.set(1.9, 1.9, 1); disc.rotation.x = -Math.PI / 2;
                tilt.add(disc);
                anim.spinners.push({ obj: disc, speed: 0.12 });
                meshOf(geo.torus, gold, tilt, 0.97, 0.97, 0.97).rotation.x = Math.PI / 2;
            } else if (room.kind === "cage") {
                meshOf(geo.cyl, suit, g, 0.7, 0.9, 0.7, 0, 0.45, 0.3);
                const cage = meshOf(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.9, roughness: 0.3, wireframe: true }), g, 0.85, 0.85, 0.85, 0, 1.75, 0.3);
                anim.spinners.push({ obj: cage, speed: 0.25, axis: "y" });
                const r = rng(5);
                for (let i = 0; i < 9; i++) meshOf(geo.sph, new T.MeshStandardMaterial({ color: i % 3 ? 0xf2ecdc : theme, roughness: 0.4 }), g, 0.1, 0.1, 0.1, (r() - 0.5) * 0.9, 1.5 + r() * 0.5, 0.3 + (r() - 0.5) * 0.9);
            } else if (room.kind === "gem") {
                meshOf(geo.cyl, suit, g, 0.6, 1.0, 0.6, 0, 0.5, 0.3);
                const gem = meshOf(geo.octa, new T.MeshStandardMaterial({ color: theme, roughness: 0.15, metalness: 0.2, emissive: theme, emissiveIntensity: 0.5 }), g, 0.55, 0.8, 0.55, 0, 1.85, 0.3);
                anim.bobbers.push({ obj: gem, base: 1.85, amp: 0.06, spin: 0.25 });
            } else if (room.kind === "card") {
                meshOf(geo.cyl, suit, g, 0.8, 0.9, 0.8, 0, 0.45, 0.3);
                const card = meshOf(geo.box, mat, g, 1.2, 0.05, 0.8, 0, 1.0, 0.3);
                card.rotation.x = -0.35;
                meshOf(geo.box, new T.MeshStandardMaterial({ color: 0xbfc3c9, metalness: 0.7, roughness: 0.35 }), g, 0.7, 0.06, 0.28, 0, 1.03, 0.25).rotation.x = -0.35;
            } else if (room.kind === "dice") {
                meshOf(geo.cyl, suit, g, 0.9, 0.9, 0.9, 0, 0.45, 0.3);
                const dm = new T.MeshStandardMaterial({ map: pipTex, roughness: 0.4 });
                const a = meshOf(geo.box, dm, g, 0.34, 0.34, 0.34, -0.25, 1.1, 0.3); a.rotation.set(0.4, 0.6, 0.1);
                const b = meshOf(geo.box, dm, g, 0.34, 0.34, 0.34, 0.25, 1.1, 0.4); b.rotation.set(0.2, 1.1, 0.3);
            } else { // felt table (blackjack, baccarat, poker, war, high card)
                meshOf(geo.cyl, suit, g, 1.85, 0.85, 0.95, 0, 0.42, 0.45);
                meshOf(geo.cyl, new T.MeshStandardMaterial({ color: 0x0b5d3f, roughness: 0.9 }), g, 1.75, 0.05, 0.88, 0, 0.88, 0.45);
                meshOf(geo.cyl, gold, g, 1.9, 0.03, 1.0, 0, 0.855, 0.45);
                const back = new T.MeshStandardMaterial({ color: 0x20212a, roughness: 0.5, metalness: 0.3, emissive: theme, emissiveIntensity: 0.12 });
                for (const x of [-0.55, 0, 0.55]) { const c = meshOf(geo.box, back, g, 0.34, 0.012, 0.5, x, 0.925, 0.75); c.rotation.y = x * 0.5; }
            }
        }

        games.forEach((game, i) => {
            const room = ROOMS[game.id] || DEFAULT_ROOM, theme = room.theme;
            const a = i * step;
            const g = new T.Group();
            g.position.set(Math.sin(a) * RING_R, 0, -Math.cos(a) * RING_R);
            g.rotation.y = -a;
            const shell = new T.Group();
            const walls = new T.Group(), frame = new T.Group(); // only the frame (pillars, lintel, glow) is mirrored in the floor
            shell.add(walls, frame);
            meshOf(geo.box, darkWall, walls, 5.5, 5.0, 0.25, 0, 2.5, -2.3);
            for (const s of [-1, 1]) meshOf(geo.box, darkWall, walls, 0.25, 5.0, 4.6, s * 2.7, 2.5, 0);
            meshOf(geo.box, darkWall, walls, 5.5, 0.25, 4.8, 0, 5.0, 0);
            for (const s of [-1, 1]) { meshOf(geo.cyl, gold, frame, 0.17, 5.1, 0.17, s * 2.75, 2.55, 2.3); meshOf(geo.box, ivory, frame, 0.55, 0.22, 0.55, s * 2.75, 0.11, 2.3); }
            meshOf(geo.box, gold, frame, 5.9, 0.3, 0.38, 0, 5.15, 2.3);
            const stripe = new T.MeshBasicMaterial({ color: theme });
            meshOf(geo.box, stripe, frame, 5.0, 0.07, 0.07, 0, 4.82, 2.1);
            const glow = new T.Mesh(geo.plane, new T.MeshBasicMaterial({ map: glowTexFor(theme), transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false }));
            glow.scale.set(5.0, 4.6, 1); glow.position.set(0, 2.4, -2.15);
            frame.add(glow);
            const plate = new T.Mesh(geo.plane, new T.MeshBasicMaterial({ map: plateTex(game.label) }));
            plate.scale.set(3.0, 0.75, 1); plate.position.set(0, 5.75, 2.3);
            walls.add(plate);
            g.add(shell);
            const rug = meshOf(geo.plane, new T.MeshStandardMaterial({ color: theme, roughness: 0.9, metalness: 0, emissive: theme, emissiveIntensity: 0.08 }), g, 4.6, 4.2, 1, 0, 0.02, 0);
            rug.rotation.x = -Math.PI / 2;
            const props = new T.Group();
            buildProp(room, props, theme);
            if (room.dealer) { const dh = new T.Group(); dh.position.set(0, 0, -1.3); dh.scale.setScalar(1.35); buildDealer(dh, i * 1.7); props.add(dh); }
            g.add(props);
            const hit = new T.Mesh(geo.plane, new T.MeshBasicMaterial());
            hit.scale.set(5.4, 5.2, 1); hit.position.set(0, 2.6, 2.3); hit.visible = false;
            hit.userData.index = i;
            g.add(hit);
            hitGroup.add(g);
            rooms.push({ id: game.id, group: g, frame, glow, angle: a, hit, base: 0.6, level: 0.6 });
        });
        hitGroup.updateMatrixWorld(true);
        hitGroup.children.forEach((g, i) => { const h = rooms[i].hit; h.userData.index = i; });
        const pickables = rooms.map((r) => r.hit);

        // ---------- chandeliers ----------
        function buildChandelier(scale) {
            const c = new T.Group();
            const rings = [[1.0, 0], [0.62, -0.35]];
            for (const [r, y] of rings) { const t = meshOf(geo.torus, gold, c, r, r, r, 0, y, 0); t.rotation.x = Math.PI / 2; }
            meshOf(geo.cyl, gold, c, 0.03, 4.0, 0.03, 0, 2.0, 0);   // chain to the ceiling
            meshOf(geo.sph, gold, c, 0.14, 0.14, 0.14, 0, -0.45, 0);
            const bulbs = new T.InstancedMesh(geo.sph, bulbMat, 12);
            const m = new T.Matrix4();
            for (let i = 0; i < 12; i++) {
                const a = (i / 12) * Math.PI * 2, r = i % 2 ? 0.62 : 1.0, y = i % 2 ? -0.28 : 0.08;
                m.compose(new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), new T.Quaternion(), new T.Vector3(0.07, 0.09, 0.07));
                bulbs.setMatrixAt(i, m);
            }
            c.add(bulbs);
            const drops = new T.InstancedMesh(geo.octa, crystalMat, 18);
            const rr = rng(23);
            for (let i = 0; i < 18; i++) {
                const a = (i / 18) * Math.PI * 2, r = 1.0 - (i % 3) * 0.2, len = 0.18 + rr() * 0.22;
                m.compose(new T.Vector3(Math.cos(a) * r, -0.12 - len * 0.5, Math.sin(a) * r), new T.Quaternion(), new T.Vector3(0.05, len, 0.05));
                drops.setMatrixAt(i, m);
            }
            c.add(drops);
            c.scale.setScalar(scale);
            return c;
        }
        const chandeliers = [];
        const addChandelier = (x, y, z, s) => {
            const c = buildChandelier(s); c.position.set(x, y, z);
            reflect.add(c); chandeliers.push(c);
        };
        if (!P.lite) addChandelier(0, 6.4, 0, 1.7);
        for (let i = 0; i < n; i += 2) { const a = (i + 0.5) * step; addChandelier(Math.sin(a) * 8.4, 5.4, -Math.cos(a) * 8.4, 0.95); }
        // Light shafts under the centre chandelier (full profile only).
        let shaftMesh = null;
        if (!P.lite) {
            const shaftMat = new T.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.045, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
            shaftMesh = meshOf(new T.CylinderGeometry(0.9, 3.2, 6.4, 24, 1, true), shaftMat, scene, 1, 1, 1, 0, 3.2, 0);
            shaftMesh.renderOrder = 2;
        }
        // Static crystal sparkle is a slow twinkle of the crystal material only (atmosphere, not a win cue).
        // The floor mirror: the same shared geometry/materials flipped under the floor.
        let mirror = null;
        const mirrorChands = [];
        if (P.mirror) {
            mirror = new T.Group();
            mirror.scale.y = -1;
            rooms.forEach((r) => { // alcove frames only (pillars, lintel, glow); walls, plates, props and dealers are not mirrored
                const m = new T.Group(); m.position.copy(r.group.position); m.rotation.copy(r.group.rotation);
                m.add(r.frame.clone(true));
                mirror.add(m);
            });
            chandeliers.forEach((c) => { const cc = c.clone(true); cc.userData.mirrorOf = c; mirror.add(cc); mirrorChands.push(cc); });
            scene.add(mirror);
        }
        scene.add(reflect);
        api.world = world;

        // ---------- camera rig ----------
        const home = new T.Vector3(0, EYE, 0);
        const rig = { pos: home.clone(), yaw: 0, pitch: 0.07, pitchTarget: 0.07, explore: false, drag: null, keys: new Set(), moved: false };
        const yawFor = (i) => -rooms[i].angle;
        state.targetYaw = yawFor(0);
        rig.yaw = state.targetYaw;
        let tr = null; // active room transition

        let degraded = false, scaleDown = 1;
        const ray = new T.Raycaster(), pointer = new T.Vector2();
        function resize() {
            const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
            // Cap the drawing-buffer width: the stage is wide and fill-rate is what limits weak GPUs.
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, P.dpr) * Math.min(1, (P.lite || degraded ? 720 : 1000) / w) * scaleDown);
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
        }
        const observer = new ResizeObserver(resize);
        observer.observe(stage);
        resize();

        function pick(event) {
            const r = renderer.domElement.getBoundingClientRect();
            pointer.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
            camera.updateMatrixWorld();
            ray.setFromCamera(pointer, camera);
            const hit = ray.intersectObjects(pickables, false)[0];
            return hit ? hit.object.userData.index : -1;
        }
        function facingIndex() {
            let best = -1, bd = 0.3;
            rooms.forEach((r, i) => { const d = Math.abs(wrap(rig.yaw - yawFor(i))); if (d < bd) { bd = d; best = i; } });
            return best;
        }

        // ---------- room transition (skippable, short, never delays a server action) ----------
        let reset = 0, lastMs = 0, navigating = false;
        function finishTransition(skipped) {
            if (!tr || tr.done) return;
            tr.done = true;
            clearTimeout(tr.failsafe);
            window.removeEventListener("keydown", skipKey, true);
            stage.removeEventListener("pointerdown", skipPointer, true);
            const id = tr.id;
            navigating = true; cancelAnimationFrame(raf); raf = 0; // stop drawing so the route change has the main thread to itself
            lastMs = Math.round(performance.now() - tr.t0);
            window.dispatchEvent(new CustomEvent("crystal:lobby-enter", { detail: { id, ms: lastMs, skipped: skipped === true } })); // QA/analytics hook
            try { onSelect(id); } catch (error) { console.error("Lobby navigation failed", error); }
            // If the route did not change (so this lobby was not disposed), settle back to the floor.
            reset = setTimeout(() => { if (dead) return; tr = null; navigating = false; fade.style.opacity = "0"; camera.fov = FOV; camera.updateProjectionMatrix(); wake(); }, 500);
        }
        function skipKey(event) { if (["Escape", "Enter", " "].includes(event.key)) { event.preventDefault(); finishTransition(true); } }
        function skipPointer(event) { event.preventDefault(); finishTransition(true); }
        function enter(i) {
            if (tr || i < 0 || dead) return;
            const r = rooms[i];
            const dir = new T.Vector3(Math.sin(r.angle), 0, -Math.cos(r.angle));
            const to = dir.clone().multiplyScalar(RING_R - 3.2); to.y = EYE;
            tr = { id: r.id, t0: performance.now(), from: rig.pos.clone(), to, yaw0: rig.yaw, yaw1: rig.yaw + wrap(yawFor(i) - rig.yaw), done: false };
            tr.failsafe = setTimeout(() => finishTransition(false), TRANSITION_MAX_MS);
            window.addEventListener("keydown", skipKey, true);
            stage.addEventListener("pointerdown", skipPointer, true);
            wake();
        }

        // ---------- explore mode (desktop, optional) ----------
        function setExplore(on) {
            if (!exploreBtn || rig.explore === on) return;
            rig.explore = on;
            rig.keys.clear();
            exploreBtn.setAttribute("aria-pressed", on ? "true" : "false");
            exploreBtn.textContent = on ? (window.t ? window.t("assets.stop_exploring") : "Stop exploring") : (window.t ? window.t("assets.explore_floor") : "Explore the floor");
            hint.hidden = !on; resetBtn.hidden = !on;
            hint.textContent = on ? (window.t ? window.t("assets.explore_hint") : "Drag to look · W A S D to walk · E opens the room in front · Esc to stop") : "";
            renderer.domElement.style.cursor = on ? "grab" : "";
            if (on) { window.addEventListener("keydown", onKeyDown); window.addEventListener("keyup", onKeyUp); window.addEventListener("blur", onBlur); }
            else { window.removeEventListener("keydown", onKeyDown); window.removeEventListener("keyup", onKeyUp); window.removeEventListener("blur", onBlur); state.targetYaw = rig.yaw; }
            wake();
        }
        const MOVE = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
        function typing(event) { const t = event.target; return t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName)); }
        function onKeyDown(event) {
            if (typing(event) || event.ctrlKey || event.metaKey || event.altKey) return;
            const k = event.key.toLowerCase();
            if (k === "escape") { setExplore(false); return; }
            if (k === "e" || (k === "enter" && document.activeElement === document.body)) { const i = facingIndex(); if (i >= 0 && !tr) { event.preventDefault(); enter(i); } return; }
            if (MOVE[k]) { rig.keys.add(k); event.preventDefault(); wake(); }
        }
        function onKeyUp(event) { rig.keys.delete(event.key.toLowerCase()); }
        function onBlur() { rig.keys.clear(); rig.drag = null; }
        if (exploreBtn) exploreBtn.addEventListener("click", () => setExplore(!rig.explore));
        if (resetBtn) resetBtn.addEventListener("click", () => { rig.pos.copy(home); rig.pitch = rig.pitchTarget = 0.07; rig.yaw = yawFor(state.focus); wake(); });
        const onDown = (event) => { if (rig.explore && event.pointerType === "mouse" && event.button === 0) { rig.drag = { x: event.clientX, y: event.clientY, moved: 0 }; renderer.domElement.setPointerCapture?.(event.pointerId); renderer.domElement.style.cursor = "grabbing"; } };
        const onUp = (event) => { if (rig.drag) { rig.moved = rig.drag.moved > 4; rig.drag = null; renderer.domElement.releasePointerCapture?.(event.pointerId); renderer.domElement.style.cursor = rig.explore ? "grab" : ""; } };
        const onMove = (event) => {
            if (rig.drag) {
                const dx = event.clientX - rig.drag.x, dy = event.clientY - rig.drag.y;
                rig.drag.x = event.clientX; rig.drag.y = event.clientY; rig.drag.moved += Math.abs(dx) + Math.abs(dy);
                rig.yaw -= dx * 0.005; rig.pitch = clamp(rig.pitch - dy * 0.004, -0.4, 0.45); rig.pitchTarget = rig.pitch;
                wake(); return;
            }
            if (event.pointerType !== "mouse" || tr) return;
            const i = pick(event);
            renderer.domElement.style.cursor = i >= 0 ? "pointer" : (rig.explore ? "grab" : "");
            if (i >= 0 && !rig.explore && i !== state.focus) { state.focus = i; state.targetYaw = yawFor(i); wake(); }
            rooms.forEach((r, k) => { r.base = k === i ? 0.95 : 0.6; });
        };
        const onClick = (event) => {
            if (rig.moved) { rig.moved = false; return; }
            const i = pick(event);
            if (i >= 0) { state.focus = i; enter(i); }
        };
        renderer.domElement.addEventListener("pointerdown", onDown);
        renderer.domElement.addEventListener("pointerup", onUp);
        renderer.domElement.addEventListener("pointercancel", onUp);
        renderer.domElement.addEventListener("pointermove", onMove);
        renderer.domElement.addEventListener("click", onClick);

        // ---------- loop ----------
        let raf = 0, visible = true, last = 0, lost = false, fps = 0, slow = 0;
        // Weak GPU on the full profile: first drop to the lite look (no mirror, no point light, no shafts, smaller buffer),
        // and only fall back to the tile grid if it still cannot keep up.
        function degrade() {
            degraded = true; scaleDown = 0.7;
            if (mirror) mirror.visible = false;
            if (centre) centre.visible = false;
            if (shaftMesh) shaftMesh.visible = false;
            floorMat.transparent = false; floorMat.opacity = 1; floorMat.needsUpdate = true;
            scene.environmentIntensity = 0.95;
            resize();
        }
        const frames = [];
        const tmp = new T.Vector3();
        function update(now, dt) {
            const t = now / 1000;
            // idle animation only: dealers breathe and sway, the wheel and cage turn slowly, chandeliers shimmer
            for (const d of anim.dealers) {
                const s = Math.sin(t * 1.4 + d.phase);
                d.torso.scale.y = 1 + 0.012 * s; d.head.rotation.y = 0.28 * Math.sin(t * 0.45 + d.phase); d.head.rotation.x = 0.03 * Math.sin(t * 0.8 + d.phase);
                d.torso.rotation.y = 0.05 * Math.sin(t * 0.3 + d.phase);
                d.arms[1].rotation.x = -0.1 + 0.05 * Math.sin(t * 0.9 + d.phase); d.arms[0].rotation.x = -0.05 + 0.03 * Math.sin(t * 0.7 + d.phase);
            }
            for (const s of anim.spinners) { if (s.axis === "y") s.obj.rotation.y += s.speed * dt; else s.obj.rotation.z += s.speed * dt; }
            for (const b of anim.bobbers) { b.obj.position.y = b.base + b.amp * Math.sin(t * 1.1); b.obj.rotation.y += b.spin * dt; }
            chandeliers.forEach((c, i) => { c.rotation.y = t * 0.06 + i; });
            crystalMat.emissiveIntensity = 0.4 + 0.12 * Math.sin(t * 0.8);
            if (mirror) mirrorChands.forEach((cc) => { cc.rotation.y = cc.userData.mirrorOf.rotation.y; });
            rooms.forEach((r) => { r.level += (r.base - r.level) * Math.min(1, dt * 6); r.glow.material.opacity = r.level; });

            if (tr) {
                const u = clamp((performance.now() - tr.t0) / TRANSITION_MS, 0, 1), e = ease(u);
                rig.pos.lerpVectors(tr.from, tr.to, e);
                rig.yaw = lerp(tr.yaw0, tr.yaw1, e);
                rig.pitch = lerp(rig.pitch, 0.04, 0.1);
                camera.fov = lerp(FOV, FOV_IN, e); camera.updateProjectionMatrix();
                fade.style.opacity = String(clamp((u - 0.55) / 0.45, 0, 1));
                if (u >= 1) finishTransition(false);
            } else if (rig.explore) {
                let mx = 0, mz = 0;
                for (const k of rig.keys) { mx += MOVE[k][0]; mz += MOVE[k][1]; }
                if (mx || mz) {
                    const len = Math.hypot(mx, mz), sp = 4.2 * dt;
                    const sin = Math.sin(rig.yaw), cos = Math.cos(rig.yaw);
                    rig.pos.x += (mx * cos + mz * sin) / len * sp;
                    rig.pos.z += (-mx * sin + mz * cos) / len * sp;
                    const rad = Math.hypot(rig.pos.x, rig.pos.z);
                    if (rad > ATRIUM_R) { rig.pos.x *= ATRIUM_R / rad; rig.pos.z *= ATRIUM_R / rad; }
                }
            } else {
                rig.yaw += wrap(state.targetYaw - rig.yaw) * (1 - Math.exp(-5 * dt));
                rig.pos.lerp(home, 1 - Math.exp(-4 * dt));
                rig.pitch += (rig.pitchTarget - rig.pitch) * (1 - Math.exp(-4 * dt));
            }
            camera.position.copy(rig.pos);
            camera.rotation.set(rig.pitch, rig.yaw, 0, "YXZ");
        }
        const interval = P.interval;
        function frame(now) {
            raf = 0;
            if (dead || lost || navigating || document.hidden || !visible) return;
            raf = requestAnimationFrame(frame);
            if (now - last < interval - 2) return;
            const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.033;
            update(now, dt);
            renderer.render(scene, camera);
            if (last) {
                const ms = now - last;
                fps = fps ? fps * 0.9 + (1000 / ms) * 0.1 : 1000 / ms;
                frames.push(ms);
                if (frames.length >= 45) { // self-protection for weak devices
                    const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
                    frames.length = 0;
                    slow = (1000 / avg) < floorFps ? slow + 1 : 0;
                    if (slow >= 2) {
                        if (!P.lite && !degraded) { degrade(); slow = 0; fps = 0; }
                        else fallback("too slow (" + Math.round(1000 / avg) + " fps)");
                    }
                }
            }
            last = now;
        }
        function wake() { if (!raf && !dead && !lost && !navigating && visible && !document.hidden) raf = requestAnimationFrame(frame); }
        const io = new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); if (visible) { last = 0; wake(); } });
        io.observe(stage);
        const onVis = () => { if (!document.hidden) { last = 0; wake(); } };
        document.addEventListener("visibilitychange", onVis);

        const recovery = attachGPURecovery(renderer, () => { lost = true; cancelAnimationFrame(raf); raf = 0; fallback("GPU context lost"); }, null);

        api.focus = (id) => { state.focus = Math.min(n - 1, index(id)); state.targetYaw = yawFor(state.focus); rooms.forEach((r, k) => { r.base = k === state.focus ? 0.95 : 0.6; }); wake(); };
        api.stats = () => ({
            live: root.classList.contains("is-live") && !root.hidden, version: "v15", profile: P.lite ? "lite" : "full", phone: P.phone, quality: P.quality,
            mirror: !!mirror && mirror.visible, degraded, rooms: rooms.length, dealers: anim.dealers.length, chandeliers: chandeliers.length, explore: rig.explore, nav: P.nav,
            fps: Math.round(fps * 10) / 10, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
            cam: [rig.pos.x, rig.pos.y, rig.pos.z, rig.yaw].map((v) => Math.round(v * 1000) / 1000), transitioning: !!tr, lastTransitionMs: lastMs, canvases: stage.querySelectorAll("canvas").length
        });
        api.screenPos = (id) => { // client coordinates of a room's centre (QA/tap targets), null if behind the camera
            const i = index(id); camera.updateMatrixWorld();
            const v = tmp.set(0, 2.5, 2.3); rooms[i].group.localToWorld(v); v.project(camera);
            const r = renderer.domElement.getBoundingClientRect();
            return v.z > 1 ? null : { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
        };
        api.enter = (id) => enter(index(id));
        api.skipTransition = () => finishTransition(true);
        api.setExplore = setExplore;

        cleanup = () => {
            clearTimeout(reset); if (tr) clearTimeout(tr.failsafe);
            cancelAnimationFrame(raf); raf = 0;
            recovery.dispose(); // before forceContextLoss()
            observer.disconnect(); io.disconnect();
            document.removeEventListener("visibilitychange", onVis);
            window.removeEventListener("keydown", onKeyDown); window.removeEventListener("keyup", onKeyUp); window.removeEventListener("blur", onBlur);
            window.removeEventListener("keydown", skipKey, true); stage.removeEventListener("pointerdown", skipPointer, true);
            for (const [ev, fn] of [["pointerdown", onDown], ["pointerup", onUp], ["pointercancel", onUp], ["pointermove", onMove], ["click", onClick]]) renderer.domElement.removeEventListener(ev, fn);
            const geometries = new Set(), materials = new Set();
            scene.traverse((o) => { if (o.geometry) geometries.add(o.geometry); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => materials.add(m)); });
            Object.values(geo).forEach((g) => geometries.add(g));
            geometries.forEach((g) => g.dispose());
            materials.forEach((m) => { for (const k of ["map", "emissiveMap", "alphaMap"]) if (m[k]) m[k].dispose?.(); m.dispose(); });
            textures.forEach((t) => t.dispose());
            if (envRT) envRT.dispose();
            pmrem.dispose();
            scene.clear();
            renderer.dispose();
            renderer.forceContextLoss();
            renderer.domElement.remove();
        };
        root.classList.add("is-live");
        wake();
        return true;
    }

    const ready = init().catch((error) => { fallback("unavailable: " + (error && error.message)); return false; });
    return {
        ready,
        focus(id) { state.focus = Math.min(games.length - 1, index(id)); if (api.focus) api.focus(id); },
        stats: () => (api.stats ? api.stats() : { live: false, version: "v15" }),
        screenPos: (id) => (api.screenPos ? api.screenPos(id) : null),
        enter: (id) => api.enter && api.enter(id),
        skipTransition: () => api.skipTransition && api.skipTransition(),
        setExplore: (on) => api.setExplore && api.setExplore(on),
        profile: P,
        dispose() { dead = true; cleanup(); cleanup = () => {}; root.remove(); host.hidden = true; }
    };
}
