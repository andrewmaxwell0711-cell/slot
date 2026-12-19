// Crystal Casino: real-time 3D European roulette (Three.js). PRESENTATION ONLY.
// The Flask server decides every outcome; this module just mirrors the SVG wheel's pose,
// which casino.js drives from the server result (setWheelPose -> setPose).
//
// Coordinate mapping (SVG viewBox 0 0 440 440, centre 220,220, y pointing down):
//   world x = (svgX - 220) / 100, world z = (svgY - 220) / 100, so the SVG top is the far side
//   of the wheel and the SVG bottom (LAND_DEG 180, where the winning pocket lands) is local +z.
//   V6: the whole wheel group is turned by WHEEL_YAW so the landing spot sits at the back-right
//   of the bowl, clear of the result plaque at the front and of the centre turret. Ball and
//   rotor turn together, so the ball/pocket relationship (and pocketUnderBall) is unchanged.
//   SVG rotate(w) is clockwise on screen, which is rotation.y = -w in world space.
//   Ball: SVG draws it at translate(220, r) inside rotate(b), i.e. at SVG angle (b - 90) and
//   distance (220 - r) from the centre.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";
import { RoomEnvironment } from
    "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js/+esm";
import { createUltraRenderer, GRAPHICS_PRESETS } from "./ultraRenderer.js";
import { createPerformanceEngine } from "./performanceEngine.js";
import { createAssetEngine } from "./assetEngine.js";
import { attachGPURecovery } from "./gpuRecovery.js";
import { detectDevice } from "./deviceEngine.js";
import { createCinematicCamera } from "./cinematicCamera.js";
import { loadCasinoTextures, applyTextureSet } from "./materials.js";

// Same order and colours as casino.js.
const WHEEL = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
const REDS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const N = WHEEL.length;
const DEG = Math.PI / 180;
const U = 0.01;                 // world units per SVG unit

// Wheel radii (world units, derived from the SVG).
const R_RIM = 2.14;             // svg r=214 wood
const R_TRACK_OUT = 1.86;       // svg r=186 ball track
const R_TRACK_IN = 1.70;        // svg r=170 gold ring
const R_POCKET_OUT = 1.68;      // svg r=168 rotor edge
const R_POCKET_IN = 1.14;       // svg r=114 inner brass ring
const R_CONE = 1.08;            // svg r=108 cone
const Y_TRACK_IN = 0.07, Y_TRACK_OUT = 0.16;
const BALL_R = 0.075;
const WHEEL_YAW = 118 * DEG;    // V6: landing pocket at the back-right (see header)
const R_LAND = 1.46;            // where the ball comes to rest (svg r = 220 - 74)
const TABLE_Y = -0.42;          // marble table top (the bowl stands on it, V6)

function webglAvailable() {
    try {
        const c = document.createElement("canvas");
        return !!(window.WebGLRenderingContext &&
            (c.getContext("webgl2") || c.getContext("webgl")));
    } catch (_) {
        return false;
    }
}

// Fallback when casino.js doesn't pass a quality (normally CrystalSettings.resolveGraphics).
function autoQuality() {
    const mm = (q) => window.matchMedia && window.matchMedia(q).matches;
    const phone = mm("(pointer: coarse)") || Math.min(screen.width || 9999, screen.height || 9999) < 820;
    const weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3;
    return phone ? (weak ? "low" : "medium") : "high";
}

function prefersReducedMotion() {
    const html = document.documentElement;
    return html.classList.contains("reduce-motion") || html.classList.contains("reduce-effects") ||
        !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

// Pocket ring artwork drawn exactly like wheelHTML()'s pockets, in SVG coordinates.
function pocketTexture(maxAniso) {
    const size = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const g = canvas.getContext("2d");
    const s = size / (2 * 168);              // canvas px per SVG unit; ring outer radius = 168
    g.translate(size / 2, size / 2);
    g.scale(s, s);
    const NUM_IN = 154, NUM_TXT = 161;       // outer number band, pocket floor inside it
    for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2 - Math.PI / 2;
        const a1 = ((i + 1) / N) * Math.PI * 2 - Math.PI / 2;
        const num = WHEEL[i];
        const base = num === 0 ? "#0b7a3b" : REDS.has(num) ? "#9c0d1a" : "#111111";
        const deep = num === 0 ? "#04431f" : REDS.has(num) ? "#5e0910" : "#050505";
        // Pocket floor (darker, gives depth) then the number band.
        let grad = g.createRadialGradient(0, 0, 114, 0, 0, NUM_IN);
        grad.addColorStop(0, deep);
        grad.addColorStop(1, base);
        g.beginPath();
        g.arc(0, 0, NUM_IN, a0, a1);
        g.arc(0, 0, 114, a1, a0, true);
        g.closePath();
        g.fillStyle = grad;
        g.fill();
        g.beginPath();
        g.arc(0, 0, 168, a0, a1);
        g.arc(0, 0, NUM_IN, a1, a0, true);
        g.closePath();
        g.fillStyle = base;
        g.fill();
        const mid = (a0 + a1) / 2;
        g.save();
        g.translate(Math.cos(mid) * NUM_TXT, Math.sin(mid) * NUM_TXT);
        g.rotate(mid + Math.PI / 2);
        g.fillStyle = "#fff";
        g.font = "800 11px Inter, Arial, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(num), 0, 0.5);
        g.restore();
    }
    // Thin gold line between the number band and the pockets.
    g.beginPath();
    g.arc(0, 0, NUM_IN, 0, Math.PI * 2);
    g.strokeStyle = "#d4a84a";
    g.lineWidth = 1.1;
    g.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAniso);
    return tex;
}

// Subtle procedural mahogany grain so the bowl isn't a flat colour.
function woodTexture() {
    const w = 512, h = 64;
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext("2d");
    g.fillStyle = "#6a2c12";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
        const x = (i * 97.3) % w;
        const light = (i % 3 === 0);
        g.strokeStyle = light ? "rgba(214,140,80,0.16)" : "rgba(25,8,2,0.28)";
        g.lineWidth = 0.6 + ((i * 7) % 5) * 0.45;
        g.beginPath();
        g.moveTo(x, 0);
        g.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.7, x + 2, h);
        g.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    return tex;
}

// V6: black marble with thin gold veins. Used on every preset (Low has no photo textures);
// Medium+ adds the photographic marble's normal/roughness on top for real stone relief.
function marbleTexture() {
    const size = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const g = canvas.getContext("2d");
    const bg = g.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, "#0b0b0d"); bg.addColorStop(0.5, "#141316"); bg.addColorStop(1, "#09090b");
    g.fillStyle = bg;
    g.fillRect(0, 0, size, size);
    // Seeded so every mount draws the same stone.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // Soft grey clouding.
    for (let i = 0; i < 60; i++) {
        const x = rnd() * size, y = rnd() * size, r = 40 + rnd() * 160;
        const c = g.createRadialGradient(x, y, 0, x, y, r);
        c.addColorStop(0, "rgba(60,58,62,0.12)"); c.addColorStop(1, "rgba(60,58,62,0)");
        g.fillStyle = c; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Veins: wandering polylines, gold and a few pale ones; drawn 3x3 so the tile wraps.
    const veins = [];
    for (let v = 0; v < 22; v++) {
        let x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI * 2;
        const pts = [[x, y]];
        const steps = 30 + Math.floor(rnd() * 60);
        for (let k = 0; k < steps; k++) {
            a += (rnd() - 0.5) * 0.9;
            x += Math.cos(a) * 9; y += Math.sin(a) * 9;
            pts.push([x, y]);
        }
        veins.push({ pts, gold: rnd() < 0.7, w: 0.5 + rnd() * (v < 5 ? 2.2 : 1.1) });
    }
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
        for (const vein of veins) {
            g.beginPath();
            vein.pts.forEach(([x, y], k) => (k ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy)));
            g.strokeStyle = vein.gold ? "rgba(212,175,55,0.55)" : "rgba(200,196,190,0.22)";
            g.lineWidth = vein.w;
            g.stroke();
            g.strokeStyle = vein.gold ? "rgba(255,226,140,0.10)" : "rgba(255,255,255,0.05)";
            g.lineWidth = vein.w * 5;
            g.stroke();
        }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
}

// Edge pattern for decorative chip stacks (white inserts on a coloured rim).
function chipEdgeTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 16;
    const g = canvas.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 256, 16);
    g.fillStyle = "#d8d2c4";
    for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 4, 0, 14, 16);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    return tex;
}

function trackY(d) {
    const t = Math.min(1, Math.max(0, (d - R_TRACK_IN) / (R_TRACK_OUT - R_TRACK_IN)));
    return Y_TRACK_IN + (Y_TRACK_OUT - Y_TRACK_IN) * t;
}

// Height of the ball's centre for a given distance from the hub.
function ballHeight(d) {
    if (d >= R_TRACK_IN) return trackY(d) + BALL_R;
    const FLOOR = 0.012 + BALL_R * 0.92;          // nestled in the pocket
    const EDGE = Y_TRACK_IN + BALL_R;
    const t = Math.min(1, Math.max(0, (d - 1.56) / (R_TRACK_IN - 1.56)));
    return FLOOR + (EDGE - FLOOR) * t * t;
}


export function createRoulette3D(host, options = {}) {
    if (!host) throw new Error("roulette3d: no host element");
    if (!webglAvailable()) throw new Error("roulette3d: WebGL unavailable");

    // casino.js passes the resolved Settings preset; detectDevice() (V7, folded into Auto) and
    // the legacy heuristic are fallbacks for direct use.
    const quality = GRAPHICS_PRESETS[options.quality] ? options.quality
        : (window.CrystalSettings ? detectDevice().quality : autoQuality());
    const preset = GRAPHICS_PRESETS[quality];
    const reducedMotion = prefersReducedMotion();

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({
            antialias: preset.antialias,
            alpha: false,
            powerPreference: "high-performance"
        });
    } catch (error) {
        throw new Error("roulette3d: WebGL context could not be created");
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
    renderer.shadowMap.enabled = preset.shadows;
    renderer.domElement.setAttribute("aria-hidden", "true");
    renderer.domElement.className = "premium-wheel-canvas";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x08090b);

    // Instant studio reflections; Medium and above swap in the HDR interior once it loads.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const studioEnv = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose?.();
    roomEnv.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(30, 1.15, 0.1, 60);

    // ---- Lights: a warm pool over the wheel, dark falloff into the hall (V6) ----
    scene.add(new THREE.HemisphereLight(0xffe9cc, 0x0c0806, 0.35));
    const key = new THREE.DirectionalLight(0xfff1d6, 1.6);
    key.position.set(1.6, 6.5, 2.4);
    key.target.position.set(0, 0, 0);
    scene.add(key, key.target);
    if (preset.shadows) {
        key.castShadow = true;
        key.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
        key.shadow.camera.left = -3.4;
        key.shadow.camera.right = 3.4;
        key.shadow.camera.top = 3.4;
        key.shadow.camera.bottom = -3.4;
        key.shadow.camera.near = 2;
        key.shadow.camera.far = 12;
        key.shadow.bias = -0.0004;
        key.shadow.normalBias = 0.02;
    }
    const rim = new THREE.DirectionalLight(0xffc98a, 1.1);
    rim.position.set(-3, 3, -4);
    scene.add(rim);
    // Overhead "table lamp": lights the wheel and a soft circle of marble around it.
    const pool = new THREE.SpotLight(0xffdcae, 70, 16, 0.62, 0.75, 1.6);
    pool.position.set(0.4, 6.2, 1.2);
    pool.target.position.set(0, 0, 0);
    scene.add(pool, pool.target);

    // ---- V6 backdrop: a pre-blurred, graded photo of a grand hall (CC0 Poly Haven
    // "Music Hall 01", see CREDITS.md) far behind the table, replacing the V4 columns. It is
    // unlit and never tone-mapped, so it costs one textured quad on every preset. ----
    const backdropMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false, depthWrite: false });
    // Sized so the band between the table's far edge and the top of the overview frame shows
    // the plate's arches and chandeliers (roughly its 20-55% rows).
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(24, 15), backdropMat);
    backdrop.position.set(0, -1.6, -10);
    backdrop.renderOrder = -1;
    scene.add(backdrop);
    const assetEngine = createAssetEngine();
    const backdropTexture = assetEngine.loadTexture("/assets/textures/hall/hall-plate.webp")
        .then((tex) => {
            if (disposed) { tex.dispose(); return; }
            backdropMat.map = tex;
            backdropMat.needsUpdate = true;
            markDirty();
        })
        .catch(() => { backdropMat.color.set(0x1a120c); });

    // Reflections: strong on gold and crystal, restrained on lacquer and stone so the bright
    // hall HDR doesn't wash the black marble out. (three r163+: envMapIntensity only applies
    // with an explicit material.envMap.)
    const ENV_LEVELS = { marble: 0.1, mahogany: 0.16, cone: 0.15, track: 0.2 };
    function setEnvironment(texture) {
        scene.environment = texture;
        scene.environmentIntensity = texture === studioEnv ? 0.5 : 0.85;
        {   // only ever called after mats exist (below)
            for (const [name, level] of Object.entries(ENV_LEVELS)) {
                const m = mats[name];
                if (!m) continue;
                m.envMap = texture;
                m.envMapIntensity = level * (texture === studioEnv ? 1.2 : 1);
                m.needsUpdate = true;
            }
        }
        markDirty();
    }

    // ---- Materials ----
    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), preset.maxAnisotropy);
    const woodMap = woodTexture();
    const pocketMap = pocketTexture(maxAniso);
    const marbleMap = marbleTexture();
    marbleMap.anisotropy = maxAniso;
    marbleMap.repeat.set(2.2, 1.5);
    const chipEdge = chipEdgeTexture();
    const mats = {
        // V6: darker lacquered burl bowl (procedural grain on Low, burl veneer on Medium+).
        mahogany: new THREE.MeshPhysicalMaterial({
            color: 0x8a5a48, map: woodMap, roughness: 0.34,
            clearcoat: 0.75, clearcoatRoughness: 0.14
        }),
        track: new THREE.MeshPhysicalMaterial({
            color: 0x2c170b, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15
        }),
        brass: new THREE.MeshStandardMaterial({ color: 0xd9ad55, metalness: 1, roughness: 0.22 }),
        gold: new THREE.MeshStandardMaterial({ color: 0xf0c76a, metalness: 1, roughness: 0.16 }),
        // V60: lacquered pockets (clear coat over the paint) like a real wheel, instead of matte card.
        pockets: new THREE.MeshPhysicalMaterial({ map: pocketMap, roughness: 0.38, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.12 }),
        rotorBase: new THREE.MeshStandardMaterial({ color: 0x1a1008, roughness: 0.6 }),
        cone: new THREE.MeshPhysicalMaterial({
            color: 0x7a4c3c, map: woodMap, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06
        }),
        ball: new THREE.MeshPhysicalMaterial({
            color: 0xfbf6ea, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05
        }),
        marble: new THREE.MeshPhysicalMaterial({
            color: 0xffffff, map: marbleMap, roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.14
        }),
        crystal: preset.bloom
            ? new THREE.MeshPhysicalMaterial({
                color: 0xffffff, roughness: 0.02, transmission: 1, thickness: 0.18, ior: 2.1,
                dispersion: 2.5, iridescence: 0.25, attenuationColor: new THREE.Color(0xe8f2ff),
                envMapIntensity: 1.6
            })
            : new THREE.MeshPhysicalMaterial({
                color: 0xe8f0ff, roughness: 0.04, metalness: 0.1, clearcoat: 1,
                clearcoatRoughness: 0.02, transparent: true, opacity: 0.88, envMapIntensity: 2
            }),
        glass: new THREE.MeshPhysicalMaterial(preset.bloom
            ? { color: 0xffffff, roughness: 0.04, transmission: 1, thickness: 0.06, ior: 1.5 }
            : { color: 0xdfe8f0, roughness: 0.05, transparent: true, opacity: 0.22, clearcoat: 1 }),
        liquor: new THREE.MeshPhysicalMaterial({
            color: 0xa0560f, roughness: 0.1, transparent: true, opacity: 0.85, clearcoat: 1
        })
    };
    let dirty = true;
    // V67: the loop sleeps when nothing changes; any change wakes it (no empty frames at rest).
    var loopLive = false;
    function markDirty() { dirty = true; if (loopLive) schedule(); }

    const shadows = preset.shadows;
    function add(parent, geometry, material, opts = {}) {
        const m = new THREE.Mesh(geometry, material);
        if (opts.pos) m.position.set(...opts.pos);
        if (opts.rot) m.rotation.set(...opts.rot);
        m.castShadow = shadows && !!opts.cast;
        m.receiveShadow = shadows && opts.receive !== false;
        parent.add(m);
        return m;
    }
    const lathe = (pts, seg = 96) =>
        new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

    // ---- Table ----
    const table = new THREE.Group();
    scene.add(table);
    // V6: polished black marble with gold veins (was green felt), a thin gold inlay ring
    // around the wheel well and a gold edge on the far side of the table.
    add(table, new THREE.BoxGeometry(16, 0.4, 8.4), mats.marble, { pos: [0, TABLE_Y - 0.2, 0.8] });
    add(table, new THREE.TorusGeometry(2.62, 0.02, 8, 160), mats.gold,
        { pos: [0, TABLE_Y + 0.004, 0], rot: [Math.PI / 2, 0, 0], receive: false });
    add(table, new THREE.BoxGeometry(16, 0.07, 0.07), mats.gold, { pos: [0, TABLE_Y + 0.01, -3.37] });

    // Decor: two short chip stacks and a crystal tumbler, kept to the back corners so they
    // never sit over the wheel.
    const chipGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.034, 40);
    const chipMats = [0x9b1622, 0x101010, 0x06452c, 0xb8901f].map((c) => {
        const tex = chipEdge.clone(); tex.repeat.set(1, 1); tex.needsUpdate = true;
        return new THREE.MeshStandardMaterial({ color: c, map: tex, roughness: 0.45, metalness: 0.05 });
    });
    const stack = (x, z, count, offset) => {
        for (let k = 0; k < count; k++) {
            const m = add(table, chipGeo, chipMats[(offset + Math.floor(k / 3)) % 4],
                { pos: [x + Math.sin(k * 2.3) * 0.012, TABLE_Y + 0.017 + k * 0.035, z + Math.cos(k * 1.7) * 0.012], cast: true });
            m.rotation.y = k * 0.7;
        }
    };
    stack(-2.95, -1.55, 9, 0);
    stack(-2.55, -2.05, 6, 1);
    stack(3.05, -1.35, 7, 2);
    const tumbler = new THREE.Group();
    tumbler.position.set(3.2, TABLE_Y, -2.35);
    table.add(tumbler);
    add(tumbler, lathe([[0, 0], [0.2, 0], [0.21, 0.02], [0.22, 0.42], [0.205, 0.42], [0.19, 0.06], [0, 0.06]], 40),
        mats.glass, { cast: false, receive: false });
    add(tumbler, new THREE.CylinderGeometry(0.185, 0.185, 0.14, 32), mats.liquor,
        { pos: [0, 0.13, 0], cast: false, receive: false });

    // ---- Static bowl ----
    const wheel = new THREE.Group();
    wheel.position.y = 0.0;
    wheel.rotation.y = WHEEL_YAW;
    scene.add(wheel);
    add(wheel, lathe([
        [R_TRACK_OUT, Y_TRACK_OUT], [1.94, 0.205], [2.02, 0.255], [2.1, 0.27],
        [2.165, 0.24], [2.185, 0.08], [2.15, -0.1], [1.9, -0.12]
    ]), mats.mahogany, { cast: true });
    // V6: the bowl's outer body, flaring down to the table, with a gold band and base trim.
    add(wheel, lathe([
        [2.185, 0.08], [2.2, 0.0], [2.24, -0.12], [2.3, -0.26], [2.36, TABLE_Y + 0.06],
        [2.4, TABLE_Y + 0.02], [2.0, TABLE_Y + 0.02]
    ], 128), mats.mahogany, { cast: true });
    add(wheel, new THREE.TorusGeometry(2.205, 0.018, 8, 160), mats.gold,
        { pos: [0, -0.02, 0], rot: [Math.PI / 2, 0, 0], receive: false });
    add(wheel, new THREE.TorusGeometry(2.39, 0.03, 10, 160), mats.gold,
        { pos: [0, TABLE_Y + 0.04, 0], rot: [Math.PI / 2, 0, 0], receive: false });
    add(wheel, lathe([
        [R_TRACK_IN, Y_TRACK_IN - 0.02], [R_TRACK_IN, Y_TRACK_IN], [R_TRACK_OUT, Y_TRACK_OUT]
    ]), mats.track);
    const brassRing = add(wheel, new THREE.TorusGeometry(2.02, 0.034, 12, 128), mats.brass,
        { pos: [0, 0.262, 0], rot: [Math.PI / 2, 0, 0] });
    brassRing.castShadow = false;
    add(wheel, new THREE.TorusGeometry(R_TRACK_IN, 0.016, 8, 128), mats.gold,
        { pos: [0, Y_TRACK_IN, 0], rot: [Math.PI / 2, 0, 0] });
    // Eight brass deflector diamonds, at the SVG positions (angle i*45 - 90).
    const diamondGeo = new THREE.OctahedronGeometry(1, 0);
    for (let i = 0; i < 8; i++) {
        const a = ((i / 8) * 360 - 90) * DEG;
        const d = 1.785;
        const m = add(wheel, diamondGeo, mats.brass, {
            pos: [Math.cos(a) * d, trackY(d) + 0.012, Math.sin(a) * d], cast: true
        });
        m.scale.set(0.06, 0.022, 0.04);
        m.rotation.y = -a;
    }

    // ---- Rotor (rotates with wheelDeg) ----
    const rotor = new THREE.Group();
    wheel.add(rotor);
    add(rotor, new THREE.CylinderGeometry(R_POCKET_OUT + 0.01, R_POCKET_OUT + 0.01, 0.08, 96),
        mats.rotorBase, { pos: [0, -0.04, 0] });
    add(rotor, new THREE.RingGeometry(R_POCKET_IN, R_POCKET_OUT, 148, 1), mats.pockets,
        { pos: [0, 0.001, 0], rot: [-Math.PI / 2, 0, 0] });
    // Brass frets (one instanced draw call).
    const fretGeo = new THREE.BoxGeometry(R_POCKET_OUT - R_POCKET_IN, 0.04, 0.014);
    const frets = new THREE.InstancedMesh(fretGeo, mats.brass, N);
    const tmp = new THREE.Object3D();
    for (let i = 0; i < N; i++) {
        const a = ((i / N) * 360 - 90) * DEG;
        const rMid = (R_POCKET_OUT + R_POCKET_IN) / 2;
        tmp.position.set(Math.cos(a) * rMid, 0.02, Math.sin(a) * rMid);
        tmp.rotation.set(0, -a, 0);
        tmp.updateMatrix();
        frets.setMatrixAt(i, tmp.matrix);
    }
    frets.castShadow = shadows;
    rotor.add(frets);
    add(rotor, new THREE.TorusGeometry(R_POCKET_IN, 0.024, 10, 128), mats.brass,
        { pos: [0, 0.02, 0], rot: [Math.PI / 2, 0, 0] });
    add(rotor, new THREE.TorusGeometry(R_POCKET_OUT, 0.014, 8, 128), mats.brass,
        { pos: [0, 0.01, 0], rot: [Math.PI / 2, 0, 0] });
    add(rotor, lathe([
        [R_POCKET_IN, 0.02], [R_CONE, 0.03], [0.8, 0.1], [0.5, 0.15], [0.3, 0.17], [0.0, 0.17]
    ]), mats.cone);
    // V6: taller polished gold turret (spire, collars, four-arm cross) with a crystal finial.
    add(rotor, lathe([
        [0.0, 1.06], [0.05, 1.06], [0.07, 1.02], [0.05, 0.96], [0.045, 0.84], [0.085, 0.79],
        [0.055, 0.74], [0.06, 0.6], [0.11, 0.54], [0.075, 0.49], [0.13, 0.43], [0.17, 0.36],
        [0.12, 0.31], [0.22, 0.26], [0.3, 0.2], [0.34, 0.17]
    ], 64), mats.gold, { cast: true });
    const crystal = add(rotor, lathe([
        [0, 1.04], [0.1, 1.1], [0.125, 1.17], [0.09, 1.24], [0, 1.42]
    ], 8), mats.crystal, { cast: false, receive: false });
    crystal.geometry.computeVertexNormals();
    const armGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.56, 12);
    const knobGeo = new THREE.SphereGeometry(0.05, 16, 12);
    for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        const arm = add(rotor, armGeo, mats.gold, {
            pos: [Math.cos(a) * 0.28, 0.52, Math.sin(a) * 0.28], cast: true
        });
        arm.rotation.set(0, -a, Math.PI / 2);
        add(rotor, knobGeo, mats.gold, { pos: [Math.cos(a) * 0.56, 0.52, Math.sin(a) * 0.56], cast: true });
    }

    // ---- Ball ----
    const ball = add(wheel, new THREE.SphereGeometry(BALL_R, 32, 20), mats.ball, { cast: true });

    // ---- Pose (driven by casino.js setWheelPose) ----
    let lastBallPos = null;
    function setPose(wheelDeg, ballDeg, ballRadiusSvg) {
        const w = Number(wheelDeg) || 0;
        const b = Number(ballDeg) || 0;
        const r = Number.isFinite(Number(ballRadiusSvg)) ? Number(ballRadiusSvg) : 40;
        rotor.rotation.y = -w * DEG;
        const a = (b - 90) * DEG;
        const d = (220 - r) * U;
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        // Roll the ball along its direction of travel (visual only).
        if (lastBallPos) {
            const dx = x - lastBallPos.x, dz = z - lastBallPos.z;
            const dist = Math.hypot(dx, dz);
            if (dist > 1e-5 && dist < 1) {
                const axis = new THREE.Vector3(dz, 0, -dx).normalize();
                ball.rotateOnWorldAxis(axis, dist / BALL_R);
            }
        }
        lastBallPos = { x, z };
        ball.position.set(x, ballHeight(d), z);
        markDirty();
    }


    // ---- V5 pipeline: sizing, presets, post-processing, adaptive resolution ----
    let cinematic = null;
    let perf = null;
    let hdrRequested = !!preset.hdr;
    const graphics = createUltraRenderer(renderer, scene, camera, host, {
        quality,
        onSample: (delta) => perf?.sample(delta),
        onResize: () => { cinematic?.reframe(); markDirty(); },
        onEnvironment: (texture) => { if (!disposed) setEnvironment(texture); }
    });
    // The result shot looks at the landing pocket (back-right of the bowl, see WHEEL_YAW) from
    // the front-right, so the pocket and ball sit mid-frame, well above the result plaque.
    const landX = Math.sin(WHEEL_YAW) * R_LAND, landZ = Math.cos(WHEEL_YAW) * R_LAND;
    cinematic = createCinematicCamera(camera, {
        reducedMotion: () => reducedMotion,
        shots: { result: { target: [landX * 0.8, 0.05, landZ * 0.8], az: 24, el: 46, fit: 1.3, fov: 34, lift: -0.12, portraitFit: 1.7, portraitLift: -0.05 } }
    });
    // Low uses the instant studio reflections; Medium+ waits (briefly) for the HDR interior so
    // shaders compile once with the final environment.
    const assets = [graphics.postReady, backdropTexture];
    if (preset.hdr) assets.push(graphics.loadHDR("/assets/textures/casino.hdr"));
    else setEnvironment(studioEnv);

    // ---- V7: the performance engine owns preset changes (fed by this render loop; no second
    // FPS loop). Manual Settings presets arrive with automatic=false and are never changed. ----
    perf = createPerformanceEngine(graphics, quality, {
        automatic: options.automatic !== false,
        ceiling: options.ceiling || quality,
        onChange: (level, reason) => {
            if (disposed) return;
            if (GRAPHICS_PRESETS[level].hdr && !hdrRequested) {
                hdrRequested = true;
                graphics.loadHDR("/assets/textures/casino.hdr");
            }
            markDirty();
            schedule();
            options.onQualityChange?.(level, reason);
        }
    });

    // ---- V7: GPU crash recovery. casino.js shows the (always in-sync) SVG wheel on loss and
    // rebuilds the 3D wheel when the browser restores the context. ----
    let contextLost = false;
    let hadContextLoss = false;
    const recovery = attachGPURecovery(renderer, () => {
        contextLost = true;
        hadContextLoss = true;
        if (renderFrame) cancelAnimationFrame(renderFrame);
        renderFrame = 0;
        options.onContextLost?.();
    }, async () => {
        if (disposed) return;
        if (options.onContextRestored) await options.onContextRestored();
        else { contextLost = false; graphics.resize(); markDirty(); schedule(); }
    });

    // ---- Photographic textures (lazy, per preset; procedural colours stay if any fail) ----
    if (preset.textures) {
        assets.push(loadCasinoTextures(preset.textures).then((t) => {
            if (!t || disposed) return;
            const an = maxAniso;
            // Wheel: figured rosewood veneer, tinted deep for a lacquered burl look (V6).
            applyTextureSet(mats.mahogany, t.burl || t.mahogany, { repeat: [6, 1], tint: 0x56291a, normalStrength: 0.3, anisotropy: an });
            applyTextureSet(mats.cone, t.burl || t.mahogany, { repeat: [8, 1], tint: 0x4a2216, normalStrength: 0.25, anisotropy: an });
            // Brass and gold: micro-scratches and smudges only; colour stays procedural.
            applyTextureSet(mats.brass, t.gold, { repeat: [24, 1], roughness: 0.5, normalStrength: 0.25, anisotropy: an });
            applyTextureSet(mats.gold, t.gold, { repeat: [6, 1], roughness: 0.38, normalStrength: 0.2, anisotropy: an });
            // Table: keep the gold-veined colour, add the photo marble's relief and polish.
            applyTextureSet(mats.marble, t.marble, { repeat: [2.2, 1.5], albedo: false, roughness: 0.3, normalStrength: 0.18, anisotropy: an });
            markDirty();
        }).catch((error) => console.warn("Textures unavailable; using procedural materials.", error)));
    }

    // ---- Dealer (optional; only loaded when assets/models/manifest.json lists it) ----
    let dealer = null;
    let disposed = false;
    let pendingAction = null;
    (async () => {
        let modelUrl = null;
        try {
            const res = await fetch("/assets/models/manifest.json", { cache: "no-cache" });
            if (res.ok) modelUrl = (await res.json()).dealer || null;
        } catch (_) { /* no manifest: no dealer */ }
        if (!modelUrl || disposed) return;
        const { createDealer3D } = await import("./dealer3d.js");
        if (disposed) return;
        const instance = await createDealer3D(scene, {
            model: modelUrl, scale: 1.8, x: 0, y: -0.4, z: -4.5
        });
        if (disposed) { instance.dispose(); return; }
        if (!shadows) instance.model.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
        dealer = instance;
        if (!reducedMotion) {
            const [name, loop] = pendingAction || ["welcome", false];
            dealer.play(name, loop);
        }
        pendingAction = null;
        markDirty();
    })().catch((error) => {
        console.warn("Dealer unavailable. Continuing without character.", error);
    });

    function dealerAction(name, loop = false) {
        if (reducedMotion || disposed || !name) return false;
        if (!dealer) { pendingAction = [name, loop]; return false; }
        return dealer.play(name, loop);
    }

    // Camera shots; the dealer shot only makes sense when a dealer is present.
    function cameraShot(name, duration = 1.2) {
        if (disposed || (name === "dealer" && !dealer)) return;
        cinematic.moveTo(name, duration);
        schedule();
    }

    // ---- Render loop ----
    const clock = new THREE.Clock();
    let renderFrame = 0;
    let visible = true;
    let lastRenderAt = 0;

    const io = typeof IntersectionObserver === "function"
        ? new IntersectionObserver((entries) => {
            visible = entries.some((e) => e.isIntersecting);
            if (visible) { clock.getDelta(); lastRenderAt = 0; markDirty(); schedule(); }
        })
        : null;
    io?.observe(host);

    function renderLoop(now) {
        renderFrame = 0;
        if (disposed || contextLost || document.hidden || !visible) return;
        const delta = clock.getDelta();
        const moving = cinematic.update(now);
        const animating = !reducedMotion && !!dealer;
        if (animating) dealer.update(delta);
        if (animating || moving || dirty) {
            // Only consecutive rendered frames feed the FPS monitor; idle gaps are ignored.
            const t = performance.now();
            const gap = lastRenderAt ? (t - lastRenderAt) / 1000 : 0;
            lastRenderAt = t;
            graphics.render(gap > 0.25 ? 0 : gap);
            dirty = false;
        } else {
            lastRenderAt = 0;
        }
        // Keep requesting frames only while something animates; a pose, resize or texture change calls
        // markDirty(), which wakes the loop again.
        if (animating || moving || dirty) schedule();
    }

    function schedule() {
        if (isReady && !renderFrame && !disposed && !contextLost && !document.hidden && visible) {
            renderFrame = requestAnimationFrame(renderLoop);
        }
    }

    function onVisibility() {
        if (!document.hidden) { clock.getDelta(); lastRenderAt = 0; markDirty(); schedule(); }
    }
    document.addEventListener("visibilitychange", onVisibility);

    // ---- Ready: assets in (or 6 s passed), shaders compiled off the main thread where the
    // browser supports it, first frame drawn. casino.js keeps the SVG wheel up until then. ----
    let isReady = false;
    const ready = (async () => {
        await Promise.race([
            Promise.allSettled(assets),
            new Promise((resolve) => setTimeout(resolve, 6000))
        ]);
        if (disposed) return false;
        if (!scene.environment) setEnvironment(studioEnv);   // HDR slow or missing
        graphics.resize();
        // Parallel compile keeps the page responsive; without the extension three would warn and
        // compile synchronously anyway, so just let the first render do it.
        if (renderer.extensions.has("KHR_parallel_shader_compile")) {
            try { await renderer.compileAsync(scene, camera); } catch (_) { /* first render compiles */ }
        }
        if (disposed) return false;
        isReady = true;
        loopLive = true;
        lastRenderAt = 0;
        graphics.render(0);
        dirty = false;
        schedule();
        return true;
    })();

    // ---- Cleanup ----
    function dispose() {
        if (disposed) return;
        disposed = true;
        if (renderFrame) cancelAnimationFrame(renderFrame);
        renderFrame = 0;
        document.removeEventListener("visibilitychange", onVisibility);
        io?.disconnect();
        perf.dispose();
        assetEngine.dispose();
        recovery.dispose(); // before forceContextLoss() so teardown is not treated as a crash
        // After a GPU reset the old GPU objects belong to the dead context; deleting them on the
        // restored one only floods the console with WebGL warnings. Lose the context first so
        // the deletes below are silent no-ops (the GPU memory went with the old context anyway).
        if (hadContextLoss) renderer.forceContextLoss();
        dealer?.dispose();
        dealer = null;
        graphics.dispose();

        const geometries = new Set(), materials = new Set(), textures = new Set();
        scene.traverse((o) => {
            if (o.geometry) geometries.add(o.geometry);
            const list = Array.isArray(o.material) ? o.material : [o.material];
            list.filter(Boolean).forEach((m) => {
                materials.add(m);
                Object.values(m).forEach((v) => { if (v && v.isTexture) textures.add(v); });
            });
        });
        Object.values(mats).forEach((m) => {
            materials.add(m);
            Object.values(m).forEach((v) => { if (v && v.isTexture) textures.add(v); });
        });
        chipMats.forEach((m) => { materials.add(m); if (m.map) textures.add(m.map); });
        textures.add(woodMap); textures.add(pocketMap); textures.add(studioEnv);
        textures.add(marbleMap); textures.add(chipEdge);
        textures.forEach((t) => t.dispose());
        materials.forEach((m) => m.dispose());
        geometries.forEach((g) => g.dispose());
        frets.dispose();
        key.shadow?.map?.dispose();
        pool.dispose?.();
        scene.clear();
        scene.environment = null;

        renderer.dispose();
        if (!hadContextLoss) renderer.forceContextLoss();
        renderer.domElement.remove();
    }

    // QA helper: which number the 3D ball is sitting over, measured from the real scene graph
    // (ball world position transformed into the rotor's local space). Read-only.
    function pocketUnderBall() {
        if (disposed) return null;
        scene.updateMatrixWorld(true);
        const p = rotor.worldToLocal(ball.getWorldPosition(new THREE.Vector3()));
        const local = ((Math.atan2(p.z, p.x) / DEG + 90) % 360 + 360) % 360;
        return WHEEL[Math.floor(local / (360 / N)) % N];
    }

    // QA helper: ball centre in canvas CSS pixels (to check the plaque never covers it).
    function ballScreen() {
        if (disposed) return null;
        scene.updateMatrixWorld(true);
        const v = ball.getWorldPosition(new THREE.Vector3()).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
    }

    return {
        setPose,
        ballScreen,
        resize: graphics.resize,
        dispose,
        dealerAction,
        cameraShot,
        pocketUnderBall,
        getStats: () => Object.assign(graphics.getStats(), {
            camera: cinematic.current, ready: isReady, contextLost,
            automatic: perf.getStats().automatic, ceiling: perf.getStats().ceiling
        }),
        // V7 performance engine (QA and Settings): live preset changes without a remount.
        performance: perf,
        get liveQuality() { return graphics.quality; },
        isContextLost: () => contextLost,
        ready,
        quality
    };
}
