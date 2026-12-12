// Crystal Casino V9 3D lobby (from the V9 pack), adapted to our app.
//  * Decorative showcase above the existing game tiles. The tiles stay the accessible, static
//    navigation: when WebGL/CDN fails, 3D is skipped, or the player turned effects down, nothing
//    is lost. Hovering/focusing a tile moves the camera (focus(id)); clicking a station opens
//    that game through onSelect(id).
//  * Shares our single Three.js instance: same jsDelivr +esm URL as the roulette renderer.
//  * Skipped on reduced motion (OS or in-app), Save-Data and the Low preset; renders on demand
//    only while visible, at <= 30 fps and a capped pixel ratio, and falls back by itself if the
//    device cannot hold ~18 fps. Disposed (GPU objects, observers, listeners) on leaving.
import { attachGPURecovery } from "./gpuRecovery.js";

export const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";

// Why 3D is skipped (null = go ahead). Pure helper so it can be checked in QA.
export function lobby3DSkipReason() {
    const html = document.documentElement;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || html.classList.contains("reduce-motion")) return "reduced-motion";
    if (navigator.connection?.saveData) return "save-data";
    const S = window.CrystalSettings;
    if (S) {
        const st = S.load();
        if (S.effectsOn && !S.effectsOn(st)) return "reduced-motion";
        if (S.resolveGraphics && S.resolveGraphics(st.graphics) === "low") return "low-preset";
    }
    return null;
}

export function mountCasinoLobby(host, { games = [], onSelect, threeUrl = THREE_URL, minFps = 18 } = {}) {
    if (typeof onSelect !== "function") throw new TypeError("onSelect callback required");
    if (!games.length) throw new TypeError("games required");
    const skip = lobby3DSkipReason();
    if (skip) return { skipped: skip, ready: Promise.resolve(false), focus() {}, dispose() {} };

    const root = document.createElement("section");
    root.className = "crystal-lobby-v9";
    root.setAttribute("aria-label", (window.t ? window.t("assets.lobby_preview") : "Casino floor preview (decorative)"));
    const stage = document.createElement("div");
    stage.className = "crystal-lobby-stage";
    stage.setAttribute("aria-hidden", "true");
    root.append(stage);
    host.hidden = false;
    host.append(root);

    let dead = false, cleanup = () => {};
    const state = { focus: 0, dirty: true };
    const index = (id) => Math.max(0, games.findIndex((g) => g.id === id));

    function fallback(reason) {
        cleanup();
        cleanup = () => {};
        root.hidden = true;
        host.hidden = true;
        if (reason) console.warn("Crystal lobby: using the game tiles only (" + reason + ")");
    }

    async function init() {
        // Let the tile grid paint first; never compete with it on a phone.
        await new Promise((resolve) => (window.requestIdleCallback ? requestIdleCallback(resolve, { timeout: 1500 }) : setTimeout(resolve, 300)));
        if (dead) return false;
        const probe = document.createElement("canvas");
        if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) { fallback("no WebGL"); return false; }
        const T = await import(threeUrl);
        if (dead) return false;

        const coarse = !!window.matchMedia?.("(pointer: coarse)").matches;
        const renderer = new T.WebGLRenderer({ antialias: !coarse, alpha: false, powerPreference: "low-power" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1 : 1.25));
        renderer.domElement.className = "crystal-lobby-canvas";
        stage.append(renderer.domElement);

        const scene = new T.Scene();
        scene.background = new T.Color(0x08090b);
        scene.fog = new T.FogExp2(0x08090b, 0.03);
        const camera = new T.PerspectiveCamera(42, 16 / 9, 0.1, 100);
        const gold = new T.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.8, roughness: 0.3 });
        const marble = new T.MeshStandardMaterial({ color: 0x15161a, roughness: 0.32, metalness: 0.15 });
        const felt = new T.MeshStandardMaterial({ color: 0x0b5d3f, roughness: 0.85 });
        const glow = new T.MeshBasicMaterial({ color: 0xffe9b0 });
        const textures = [];
        const add = (geometry, material, x, y, z) => { const m = new T.Mesh(geometry, material); m.position.set(x, y, z); scene.add(m); return m; };

        const cols = Math.min(5, games.length);
        const rows = Math.ceil(games.length / cols);
        const dx = 3.7, dz = 4.4;
        add(new T.BoxGeometry(cols * dx + 14, 0.2, rows * dz + 16), marble, 0, -0.2, -((rows - 1) * dz) / 2 - 1);
        add(new T.BoxGeometry(cols * dx + 14, 8, 0.3), marble, 0, 4, -((rows - 1) * dz) - 7);
        scene.add(new T.HemisphereLight(0xffe6b6, 0x2a2838, 2));
        const key = new T.DirectionalLight(0xffdf9e, 3);
        key.position.set(2, 8, 6);
        scene.add(key);

        const stations = [], pickables = [];
        const plain = new T.CylinderGeometry(1.35, 1.05, 0.8, 40), top = new T.CylinderGeometry(1.29, 1.29, 0.12, 40);
        games.forEach((game, i) => {
            const col = i % cols, row = Math.floor(i / cols);
            const rowCount = row === rows - 1 ? games.length - row * cols : cols;
            const x = (col - (rowCount - 1) / 2) * dx, z = -row * dz;
            const base = add(plain, gold, x, 0.4, z);
            add(top, felt, x, 0.86, z);
            base.userData.index = i;
            pickables.push(base);
            stations.push(base);
            // Name plate (drawn with canvas; decorative, the tiles carry the real labels).
            const c = document.createElement("canvas"); c.width = 256; c.height = 64;
            const g = c.getContext("2d");
            g.fillStyle = "rgba(8,9,11,.82)"; g.fillRect(0, 0, 256, 64);
            g.strokeStyle = "#d4af37"; g.lineWidth = 3; g.strokeRect(2, 2, 252, 60);
            g.fillStyle = "#fff0b8"; g.font = "600 26px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
            g.fillText(game.label, 128, 34, 236);
            const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; textures.push(tex);
            const plate = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true }));
            plate.scale.set(2.8, 0.7, 1); plate.position.set(x, 2.2, z);
            scene.add(plate);
            pickables.push(plate); plate.userData.index = i;
        });
        const back = -((rows - 1) * dz) - 6.5;
        const pillar = new T.CylinderGeometry(0.16, 0.23, 7, 20);
        for (let i = 0; i < 7; i++) add(pillar, gold, (i - 3) * ((cols * dx + 4) / 6), 3.5, back);
        const ring = add(new T.TorusGeometry(1.7, 0.08, 12, 56), gold, 0, 5.6, -((rows - 1) * dz) / 2 - 1);
        ring.rotation.x = Math.PI / 2;
        const bulb = new T.SphereGeometry(0.09, 10, 8);
        for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; add(bulb, glow, Math.cos(a) * 1.7, 5.5, -((rows - 1) * dz) / 2 - 1 + Math.sin(a) * 1.7); }

        const ray = new T.Raycaster(), pointer = new T.Vector2();
        function resize() {
            const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            state.dirty = true;
        }
        const observer = new ResizeObserver(resize);
        observer.observe(stage);
        resize();

        let raf = 0, visible = true, last = 0, lost = false;
        const frames = [];
        let slowWindows = 0;
        function frame(now) {
            raf = 0;
            if (dead || lost || document.hidden || !visible) return;
            raf = requestAnimationFrame(frame);
            if (now - last < 33) return; // <= ~30 fps
            const p = stations[state.focus].position;
            const tx = p.x * 0.5, tz = 12 + p.z * 0.55, ty = 4.5;
            const dxm = tx - camera.position.x, dzm = tz - camera.position.z;
            if (Math.abs(dxm) > 0.01 || Math.abs(dzm) > 0.01) { camera.position.x += dxm * 0.08; camera.position.z += dzm * 0.08; state.dirty = true; }
            camera.position.y = ty;
            if (!state.dirty) { last = now; return; } // settled: no GPU work at all
            camera.lookAt(p.x * 0.55, 0.7, p.z - 2);
            const t0 = performance.now();
            renderer.render(scene, camera);
            state.dirty = false;
            if (last) {
                frames.push(now - last);
                if (frames.length >= 45) { // self-protection for weak devices
                    const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
                    frames.length = 0;
                    slowWindows = (1000 / avg) < minFps ? slowWindows + 1 : 0;
                    if (slowWindows >= 2) fallback("too slow (" + Math.round(1000 / avg) + " fps)");
                }
            }
            last = now;
        }
        function wake() { if (!raf && !dead && !lost && visible && !document.hidden) raf = requestAnimationFrame(frame); }
        const io = new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); if (visible) { state.dirty = true; wake(); } });
        io.observe(stage);
        const onVis = () => { if (!document.hidden) { state.dirty = true; last = 0; wake(); } };
        document.addEventListener("visibilitychange", onVis);

        function pick(event) {
            const r = renderer.domElement.getBoundingClientRect();
            pointer.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
            ray.setFromCamera(pointer, camera);
            const hit = ray.intersectObjects(pickables, false)[0];
            return hit ? hit.object.userData.index : -1;
        }
        const onMove = (event) => {
            const i = pick(event);
            renderer.domElement.style.cursor = i >= 0 ? "pointer" : "";
            if (i >= 0 && i !== state.focus) { state.focus = i; wake(); }
        };
        const onClick = (event) => { const i = pick(event); if (i >= 0) onSelect(games[i].id); };
        renderer.domElement.addEventListener("pointermove", onMove);
        renderer.domElement.addEventListener("click", onClick);

        const recovery = attachGPURecovery(renderer, () => { lost = true; cancelAnimationFrame(raf); raf = 0; fallback("GPU context lost"); }, null);

        cleanup = () => {
            cancelAnimationFrame(raf); raf = 0;
            recovery.dispose(); // before forceContextLoss()
            observer.disconnect(); io.disconnect();
            document.removeEventListener("visibilitychange", onVis);
            renderer.domElement.removeEventListener("pointermove", onMove);
            renderer.domElement.removeEventListener("click", onClick);
            const geometries = new Set(), materials = new Set();
            scene.traverse((o) => { if (o.geometry) geometries.add(o.geometry); if (o.material) materials.add(o.material); });
            geometries.forEach((g) => g.dispose());
            materials.forEach((m) => m.dispose());
            textures.forEach((t) => t.dispose());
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
        focus(id) { state.focus = Math.min(games.length - 1, index(id)); state.dirty = true; },
        stats: () => ({ live: root.classList.contains("is-live") && !root.hidden }),
        dispose() { dead = true; cleanup(); cleanup = () => {}; root.remove(); host.hidden = true; }
    };
}
