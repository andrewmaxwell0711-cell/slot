// Crystal Casino V14 renderer (from the V14 pack), adapted:
//  * Shared Three.js instance: the same jsDelivr +esm three@0.170.0 URL as roulette and the V9 lobby.
//  * Unknown symbol names use a neutral charcoal, never diamond (diamond is a specific mapped colour).
//  * Quality starts from the caller's already-capped level; auto may step down on slow frames, never up
//    above `ceiling`. GPU recovery is attached by the caller (crystalPreview.js).
import * as T from "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";

export const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";
export const PALETTE = { ruby: 0xb51b42, emerald: 0x00a568, diamond: 0xcceeff, sapphire: 0x2457dc, amethyst: 0x9333cc, gold: 0xe9b747 };
export const NEUTRAL = 0x3a3d45;
const LEVELS = ["low", "medium", "high", "ultra"];

function colourOf(name) {
    return name && Object.prototype.hasOwnProperty.call(PALETTE, name) ? PALETTE[name] : NEUTRAL;
}

export function mountRenderer(host, { quality = "medium", automatic = false, ceiling = "ultra", onError = console.warn } = {}) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const scene = new T.Scene();
    scene.background = new T.Color(0x10131a);
    const camera = new T.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 3, 9);
    camera.lookAt(0, 0, 0);
    let renderer;
    try { renderer = new T.WebGLRenderer({ antialias: quality !== "low", alpha: false, powerPreference: "low-power" }); }
    catch (e) { onError(e); return null; }
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const canvas = renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    canvas.className = "crystal-v14-canvas";
    host.append(canvas);
    const pmrem = new T.PMREMGenerator(renderer);
    const studio = new T.Scene();
    studio.background = new T.Color(0x777777);
    for (const [x, y, z, c] of [[-4, 3, 2, 0xffe5aa], [4, 2, -2, 0x99ccff], [0, 5, 0, 0xffffff]]) {
        const m = new T.Mesh(new T.PlaneGeometry(4, 3), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide }));
        m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m);
    }
    const env = pmrem.fromScene(studio, 0.08);
    scene.environment = env.texture;
    studio.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    pmrem.dispose();
    scene.add(new T.HemisphereLight(0xe5efff, 0x49301a, 2));
    const key = new T.DirectionalLight(0xffe1ad, 4);
    key.position.set(-3, 6, 4); key.castShadow = true; scene.add(key);
    const rim = new T.PointLight(0x4488ff, 35); rim.position.set(4, 2, -2); scene.add(rim);
    const gold = new T.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.95, roughness: 0.23 });
    const base = new T.Mesh(new T.BoxGeometry(7, 0.3, 3), new T.MeshStandardMaterial({ color: 0x16191f, metalness: 0.6, roughness: 0.3 }));
    base.position.y = -1.5; base.receiveShadow = true; scene.add(base);
    const gems = [];
    for (let i = 0; i < 3; i++) {
        const group = new T.Group(); group.position.x = (i - 1) * 2.15; scene.add(group);
        const drum = new T.Mesh(new T.CylinderGeometry(1.05, 1.05, 1.65, 48, 1, true), new T.MeshStandardMaterial({ color: 0x222831, metalness: 0.8, roughness: 0.35, side: T.DoubleSide }));
        drum.rotation.z = Math.PI / 2; group.add(drum);
        for (const x of [-0.85, 0.85]) {
            const ring = new T.Mesh(new T.TorusGeometry(1.06, 0.045, 12, 64), gold);
            ring.rotation.y = Math.PI / 2; ring.position.x = x; group.add(ring);
        }
        const mat = new T.MeshPhysicalMaterial({ color: NEUTRAL, metalness: 0.18, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08, flatShading: true, envMapIntensity: 1.5 });
        const gem = new T.Mesh(new T.IcosahedronGeometry(0.65, 0), mat);
        gem.position.set(group.position.x, 0, 1.35); gem.castShadow = true; scene.add(gem); gems.push(gem);
    }
    const positions = new Float32Array(180 * 3);
    for (let i = 0; i < positions.length; i += 3) { positions[i] = (Math.random() - 0.5) * 9; positions[i + 1] = Math.random() * 5 - 1; positions[i + 2] = (Math.random() - 0.5) * 4; }
    const pg = new T.BufferGeometry(); pg.setAttribute("position", new T.BufferAttribute(positions, 3));
    const particles = new T.Points(pg, new T.PointsMaterial({ color: 0xffd77a, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, blending: T.AdditiveBlending }));
    scene.add(particles);

    let disposed = false, raf = 0, last = 0, elapsed = 0, level, frames = 0, windowTime = 0, slow = 0;
    let auto = !!automatic;
    let cap = LEVELS.includes(ceiling) ? ceiling : "ultra";
    function resize() {
        const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    function apply(q) {
        const iWant = LEVELS.indexOf(LEVELS.includes(q) ? q : "medium");
        const iCap = LEVELS.indexOf(cap);
        const i = Math.min(iWant, iCap < 0 ? iWant : iCap);
        level = LEVELS[i];
        renderer.setPixelRatio(Math.min(devicePixelRatio || 1, [1, 1.25, 1.5, 2][i]));
        renderer.shadowMap.enabled = i > 0;
        key.shadow.mapSize.set(i > 1 ? 2048 : 1024, i > 1 ? 2048 : 1024);
        key.shadow.map?.dispose(); key.shadow.map = null;
        particles.visible = i > 0 && !reduced.matches;
        resize();
    }
    apply(quality);
    const observer = new ResizeObserver(resize); observer.observe(host);
    function tick(now) {
        if (disposed) return;
        raf = requestAnimationFrame(tick);
        if (document.hidden) { last = 0; return; }
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now; elapsed += dt;
        if (!reduced.matches) {
            gems.forEach((g, i) => { g.rotation.y = elapsed * 0.45 + i; g.rotation.x = 0.2 * Math.sin(elapsed + i); });
            particles.rotation.y = elapsed * 0.025;
        }
        renderer.render(scene, camera);
        if (dt) { frames++; windowTime += dt; }
        if (windowTime >= 5) {
            if (auto) {
                slow = frames / windowTime < 28 ? slow + 1 : 0;
                if (slow >= 2 && level !== "low") { apply(LEVELS[LEVELS.indexOf(level) - 1]); slow = 0; }
            }
            frames = 0; windowTime = 0;
        }
    }
    raf = requestAnimationFrame(tick);
    return {
        canvas,
        renderer,
        setSymbols(values) { gems.forEach((g, i) => { g.material.color.setHex(colourOf(values && values[i])); }); },
        setQuality(q) { auto = q === "auto"; apply(auto ? "medium" : q); },
        getQuality: () => level,
        dispose() {
            if (disposed) return;
            disposed = true;
            cancelAnimationFrame(raf);
            observer.disconnect();
            const resources = new Set();
            scene.traverse((o) => { if (o.geometry) resources.add(o.geometry); if (o.material) resources.add(o.material); });
            resources.forEach((r) => r.dispose());
            key.shadow.map?.dispose();
            env.dispose();
            renderer.dispose();
            canvas.remove();
        }
    };
}
