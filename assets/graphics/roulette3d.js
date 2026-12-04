// Crystal Casino: real-time 3D European roulette (Three.js). PRESENTATION ONLY.
// The Flask server decides every outcome; this module just mirrors the SVG wheel's pose,
// which casino.js drives from the server result (setWheelPose -> setPose).
//
// Coordinate mapping (SVG viewBox 0 0 440 440, centre 220,220, y pointing down):
//   world x = (svgX - 220) / 100, world z = (svgY - 220) / 100, so the SVG top is the far side
//   of the wheel and the SVG bottom (LAND_DEG 180, where the winning pocket lands) faces the camera.
//   SVG rotate(w) is clockwise on screen, which is rotation.y = -w in world space.
//   Ball: SVG draws it at translate(220, r) inside rotate(b), i.e. at SVG angle (b - 90) and
//   distance (220 - r) from the centre.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";
import { RoomEnvironment } from
    "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js/+esm";
import { createCasinoEnvironment } from "./casinoEnvironment.js";
import { createUltraRenderer, GRAPHICS_PRESETS } from "./ultraRenderer.js";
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
        const base = num === 0 ? "#0b7a3b" : REDS.has(num) ? "#b3121f" : "#141414";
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

    const quality = GRAPHICS_PRESETS[options.quality] ? options.quality : autoQuality();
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
    scene.background = new THREE.Color(0x17100b); // matches the V4 room fog

    // Instant studio reflections; Medium and above swap in the HDR interior once it loads.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const studioEnv = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose?.();
    roomEnv.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, 1.15, 0.1, 40);

    // ---- Lights ----
    scene.add(new THREE.HemisphereLight(0xfff0d8, 0x1a0f08, 0.55));
    const key = new THREE.DirectionalLight(0xfff1d6, 2.4);
    key.position.set(1.6, 6.5, 2.4);
    key.target.position.set(0, 0, 0);
    scene.add(key, key.target);
    if (preset.shadows) {
        key.castShadow = true;
        key.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
        key.shadow.camera.left = -2.6;
        key.shadow.camera.right = 2.6;
        key.shadow.camera.top = 2.6;
        key.shadow.camera.bottom = -2.6;
        key.shadow.camera.near = 2;
        key.shadow.camera.far = 12;
        key.shadow.bias = -0.0004;
        key.shadow.normalBias = 0.02;
    }
    const rim = new THREE.DirectionalLight(0xffc98a, 0.9);
    rim.position.set(-3, 3, -4);
    scene.add(rim);
    // Warm wash on the back wall so the room reads behind the wheel instead of a black void.
    const wash = new THREE.SpotLight(0xffc68a, 60, 22, 0.7, 0.85, 1.6);
    wash.position.set(0, 7.5, 1);
    wash.target.position.set(0, 2.6, -7.5);
    scene.add(wash, wash.target);

    // ---- V4 cinematic room ----
    const casinoEnvironment = createCasinoEnvironment(scene);
    // Bring the hall 4 m closer so the back wall, velvet panels and columns fill the top of the
    // frame behind the wheel (wall at z -8, columns at -6, dealer spot at -4.5).
    casinoEnvironment.room.position.z = 4;
    // Half a bay sideways: columns at x ±2.5 frame the dealer spot instead of one standing
    // right behind the wheel, with a velvet panel centred between them.
    casinoEnvironment.room.position.x = 2.5;
    // Each point light adds per-pixel cost to every lit material. Low/Medium keep only the
    // centre chandelier's light; the other bulbs still glow (emissive), they just don't light.
    let lightIndex = 0;
    casinoEnvironment.room.traverse((o) => {
        if (!o.isPointLight) return;
        const keep = preset.roomLights >= 3 || lightIndex === 1;
        if (preset.roomLights < 3 && keep) o.intensity *= 1.6;
        o.visible = keep;
        lightIndex++;
    });

    // The room should read as a dim, warm hall: reflections stay strong on the wheel's gold and
    // lacquer but are kept low on walls and floor. (three r163+: envMapIntensity only applies
    // to an explicit material.envMap, so room materials get one.)
    function setEnvironment(texture) {
        scene.environment = texture;
        scene.environmentIntensity = texture === studioEnv ? 0.55 : 0.8;
        casinoEnvironment.room.traverse((o) => {
            if (o.isMesh && o.material && "envMapIntensity" in o.material) {
                o.material.envMap = texture;
                o.material.envMapIntensity = o.material.metalness > 0.5 ? 0.7 : 0.08;
                o.material.needsUpdate = true;
            }
        });
        dirty = true;
    }

    // ---- Materials ----
    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), preset.maxAnisotropy);
    const woodMap = woodTexture();
    const pocketMap = pocketTexture(maxAniso);
    const mats = {
        mahogany: new THREE.MeshPhysicalMaterial({
            color: 0xffffff, map: woodMap, roughness: 0.38,
            clearcoat: 1, clearcoatRoughness: 0.08
        }),
        track: new THREE.MeshPhysicalMaterial({
            color: 0x2c170b, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15
        }),
        brass: new THREE.MeshStandardMaterial({ color: 0xd9ad55, metalness: 1, roughness: 0.22 }),
        gold: new THREE.MeshStandardMaterial({ color: 0xf0c76a, metalness: 1, roughness: 0.16 }),
        pockets: new THREE.MeshStandardMaterial({ map: pocketMap, roughness: 0.42, metalness: 0.05 }),
        rotorBase: new THREE.MeshStandardMaterial({ color: 0x1a1008, roughness: 0.6 }),
        cone: new THREE.MeshPhysicalMaterial({
            color: 0xffffff, map: woodMap, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06
        }),
        ball: new THREE.MeshPhysicalMaterial({
            color: 0xfbf6ea, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05
        }),
        felt: new THREE.MeshPhysicalMaterial({
            color: 0x0b4a2b, roughness: 0.92, sheen: 0.4, sheenColor: new THREE.Color(0x2f8a5a)
        }),
        rail: new THREE.MeshPhysicalMaterial({
            color: 0x3a170a, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1
        })
    };
    let dirty = true;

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
    add(table, new THREE.BoxGeometry(7.6, 0.6, 5.2), mats.felt, { pos: [0, -0.4, 0.2] });
    add(table, new THREE.BoxGeometry(7.9, 0.16, 0.3), mats.rail, { pos: [0, -0.05, 2.85] });
    add(table, new THREE.BoxGeometry(7.9, 0.16, 0.3), mats.rail, { pos: [0, -0.05, -2.45] });

    // ---- Static bowl ----
    const wheel = new THREE.Group();
    wheel.position.y = 0.0;
    scene.add(wheel);
    add(wheel, lathe([
        [R_TRACK_OUT, Y_TRACK_OUT], [1.94, 0.205], [2.02, 0.255], [2.1, 0.27],
        [2.165, 0.24], [2.185, 0.08], [2.15, -0.1], [1.9, -0.12]
    ]), mats.mahogany, { cast: true });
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
    // Gold turret with a four-arm cross handle.
    add(rotor, lathe([
        [0.0, 0.62], [0.035, 0.62], [0.05, 0.58], [0.035, 0.52], [0.05, 0.42], [0.09, 0.36],
        [0.07, 0.31], [0.16, 0.26], [0.26, 0.2], [0.3, 0.17]
    ], 64), mats.gold, { cast: true });
    const armGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.5, 12);
    const knobGeo = new THREE.SphereGeometry(0.035, 16, 12);
    for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        const arm = add(rotor, armGeo, mats.gold, {
            pos: [Math.cos(a) * 0.25, 0.4, Math.sin(a) * 0.25], cast: true
        });
        arm.rotation.set(0, -a, Math.PI / 2);
        add(rotor, knobGeo, mats.gold, { pos: [Math.cos(a) * 0.5, 0.4, Math.sin(a) * 0.5], cast: true });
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
        dirty = true;
    }


    // ---- V5 pipeline: sizing, presets, post-processing, adaptive resolution ----
    let cinematic = null;
    const graphics = createUltraRenderer(renderer, scene, camera, host, {
        quality,
        onResize: () => { cinematic?.reframe(); dirty = true; },
        onEnvironment: (texture) => { if (!disposed) setEnvironment(texture); }
    });
    cinematic = createCinematicCamera(camera, { reducedMotion: () => reducedMotion });
    // Low uses the instant studio reflections; Medium+ waits (briefly) for the HDR interior so
    // shaders compile once with the final environment.
    const assets = [graphics.postReady];
    if (preset.hdr) assets.push(graphics.loadHDR("/assets/textures/casino.hdr"));
    else setEnvironment(studioEnv);

    // ---- Photographic textures (lazy, per preset; procedural colours stay if any fail) ----
    if (preset.textures) {
        assets.push(loadCasinoTextures(preset.textures).then((t) => {
            if (!t || disposed) return;
            const an = maxAniso;
            const env = casinoEnvironment.materials;
            // Wheel: sapele (African mahogany) veneer, tinted deeper.
            applyTextureSet(mats.mahogany, t.mahogany, { repeat: [10, 1], tint: 0x7c3a20, normalStrength: 0.35, anisotropy: an, rotation: Math.PI / 2 });
            applyTextureSet(mats.cone, t.mahogany, { repeat: [12, 1], tint: 0x6a3018, normalStrength: 0.25, anisotropy: an, rotation: Math.PI / 2 });
            // Brass and gold: micro-scratches and smudges only; colour stays procedural.
            applyTextureSet(mats.brass, t.gold, { repeat: [24, 1], roughness: 0.5, normalStrength: 0.25, anisotropy: an });
            applyTextureSet(mats.gold, t.gold, { repeat: [6, 1], roughness: 0.38, normalStrength: 0.2, anisotropy: an });
            applyTextureSet(mats.felt, t.felt, { repeat: [7, 5], normalStrength: 0.45, anisotropy: an });
            applyTextureSet(mats.rail, t.leather, { repeat: [10, 1], tint: 0x4a3326, roughness: 0.9, normalStrength: 0.6, anisotropy: an });
            // Room: black marble floor and columns, velvet panels, gold trims.
            applyTextureSet(env.marble, t.marble, { repeat: [10, 10], tint: 0x5a5a60, roughness: 0.45, normalStrength: 0.3, anisotropy: an });
            applyTextureSet(env.velvet, t.velvet, { repeat: [1, 2], tint: 0x6a1c26, normalStrength: 0.5, anisotropy: an });
            applyTextureSet(env.gold, t.gold, { repeat: [2, 2], roughness: 0.55, normalStrength: 0.2, anisotropy: an });
            dirty = true;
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
        dirty = true;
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
            if (visible) { clock.getDelta(); lastRenderAt = 0; dirty = true; schedule(); }
        })
        : null;
    io?.observe(host);

    function renderLoop(now) {
        renderFrame = 0;
        if (disposed || document.hidden || !visible) return;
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
        schedule();
    }

    function schedule() {
        if (isReady && !renderFrame && !disposed && !document.hidden && visible) {
            renderFrame = requestAnimationFrame(renderLoop);
        }
    }

    function onVisibility() {
        if (!document.hidden) { clock.getDelta(); lastRenderAt = 0; dirty = true; schedule(); }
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
        dealer?.dispose();
        dealer = null;
        graphics.dispose();
        casinoEnvironment.dispose();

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
        Object.values(casinoEnvironment.materials).forEach((m) => {
            Object.values(m).forEach((v) => { if (v && v.isTexture) textures.add(v); });
        });
        textures.add(woodMap); textures.add(pocketMap); textures.add(studioEnv);
        textures.forEach((t) => t.dispose());
        materials.forEach((m) => m.dispose());
        geometries.forEach((g) => g.dispose());
        frets.dispose();
        key.shadow?.map?.dispose();
        wash.dispose?.();
        scene.clear();
        scene.environment = null;

        renderer.dispose();
        renderer.forceContextLoss();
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

    return {
        setPose,
        resize: graphics.resize,
        dispose,
        dealerAction,
        cameraShot,
        pocketUnderBall,
        getStats: () => Object.assign(graphics.getStats(), { camera: cinematic.current, ready: isReady }),
        ready,
        quality
    };
}
