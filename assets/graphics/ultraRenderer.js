// Crystal Casino V5: rendering pipeline for the 3D roulette (presentation only).
// Owns sizing, quality presets, HDR reflections, optional post-processing (bloom + ambient
// occlusion on High/Ultra) and the frame-time monitor that drives adaptive resolution.
// Post-processing and HDR addons are lazy-loaded from jsDelivr's +esm builds, which import the
// same "/npm/three@0.170.0/+esm" module as everything else, so no import map is needed.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";

const ADDONS = "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/";

export const GRAPHICS_PRESETS = {
    low: {
        pixelRatio: 1.25, shadows: false, shadowSize: 512, bloom: false, ao: false,
        antialias: true, exposure: 1.05, targetFPS: 30,
        textures: null, hdr: false, roomLights: 1, maxAnisotropy: 2
    },
    medium: {
        pixelRatio: 1.25, shadows: true, shadowSize: 1024, bloom: false, ao: false,
        antialias: true, exposure: 1.1, targetFPS: 45,
        textures: "512", hdr: true, roomLights: 1, maxAnisotropy: 4
    },
    high: {
        pixelRatio: 1.5, shadows: true, shadowSize: 2048, bloom: true, ao: true,
        antialias: true, exposure: 1.15, targetFPS: 60,
        textures: "1k", hdr: true, roomLights: 3, maxAnisotropy: 8
    },
    ultra: {
        pixelRatio: 2, shadows: true, shadowSize: 2048, bloom: true, ao: true,
        antialias: true, exposure: 1.2, targetFPS: 60,
        textures: "2k", hdr: true, roomLights: 3, maxAnisotropy: 16
    }
};

export const GRAPHICS_LEVELS = Object.keys(GRAPHICS_PRESETS);

export function createUltraRenderer(renderer, scene, camera, container, options = {}) {
    let quality = GRAPHICS_PRESETS[options.quality] ? options.quality : "medium";
    let preset = GRAPHICS_PRESETS[quality];
    const onResize = typeof options.onResize === "function" ? options.onResize : null;

    let disposed = false;
    let hdrTarget = null;
    let hdrRequest = 0;
    let composer = null, bloomPass = null, aoPass = null, postRequest = 0;
    let dynamicScale = 1;
    let frameSamples = [];
    let lastAdjustment = performance.now();
    let width = 1, height = 1;
    let postReady = Promise.resolve();

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // V60: Khronos PBR Neutral keeps the wheel's lacquer red and ebony black true; ACES Filmic lifted
    // and desaturated them toward salmon and grey. Fallback for older three builds.
    renderer.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    function pixelRatio() {
        return Math.max(0.5, Math.min(window.devicePixelRatio || 1, preset.pixelRatio) * dynamicScale);
    }

    function resize() {
        if (disposed) return;
        width = Math.max(1, container.clientWidth);
        height = Math.max(1, container.clientHeight || Math.round(width / 1.15));
        const ratio = pixelRatio();
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        if (composer) {
            composer.setPixelRatio(ratio);
            composer.setSize(width, height);
        }
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        onResize?.(width, height);
    }

    async function ensurePost() {
        const want = preset.bloom || preset.ao;
        if (!want) {
            if (composer) { bloomPass && (bloomPass.enabled = false); aoPass && (aoPass.enabled = false); }
            return;
        }
        if (composer) {
            bloomPass.enabled = preset.bloom;
            aoPass.enabled = preset.ao;
            return;
        }
        const request = ++postRequest;
        try {
            const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { SSAOPass }, { OutputPass }] =
                await Promise.all([
                    import(ADDONS + "postprocessing/EffectComposer.js/+esm"),
                    import(ADDONS + "postprocessing/RenderPass.js/+esm"),
                    import(ADDONS + "postprocessing/UnrealBloomPass.js/+esm"),
                    import(ADDONS + "postprocessing/SSAOPass.js/+esm"),
                    import(ADDONS + "postprocessing/OutputPass.js/+esm")
                ]);
            if (disposed || request !== postRequest) return;
            // Half-float, 4x MSAA target: keeps HDR highlights for bloom and replaces the
            // canvas antialiasing that is lost when rendering through a composer.
            const target = new THREE.WebGLRenderTarget(width, height, {
                type: THREE.HalfFloatType,
                samples: renderer.capabilities.isWebGL2 ? 4 : 0
            });
            const next = new EffectComposer(renderer, target);
            next.addPass(new RenderPass(scene, camera));
            const ao = new SSAOPass(scene, camera, width, height, 16);
            // Scene units are ~1 m; distances are in normalised depth (camera far 40).
            ao.kernelRadius = 0.22;
            ao.minDistance = 0.00005;
            ao.maxDistance = 0.006;
            ao.enabled = preset.ao;
            next.addPass(ao);
            const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.22, 0.4, 1.05);
            bloom.enabled = preset.bloom;
            next.addPass(bloom);
            next.addPass(new OutputPass());
            composer = next; aoPass = ao; bloomPass = bloom;
            resize();
        } catch (error) {
            console.warn("Post-processing unavailable; rendering without it.", error);
        }
    }

    function setQuality(level) {
        if (!GRAPHICS_PRESETS[level]) return;
        quality = level;
        preset = GRAPHICS_PRESETS[level];
        dynamicScale = 1;
        frameSamples = [];
        const shadowsChanged = renderer.shadowMap.enabled !== preset.shadows;
        renderer.shadowMap.enabled = preset.shadows;
        // Live preset changes (V7 performance engine): materials must recompile when shadow
        // maps switch on or off.
        if (shadowsChanged) {
            scene.traverse((object) => {
                const list = Array.isArray(object.material) ? object.material : [object.material];
                list.forEach((m) => { if (m) m.needsUpdate = true; });
            });
        }
        renderer.toneMappingExposure = preset.exposure;
        scene.traverse((object) => {
            if (!object.isLight || !object.shadow || !object.castShadow) return;
            if (object.shadow.mapSize.x !== preset.shadowSize) {
                object.shadow.map?.dispose();
                object.shadow.map = null;
                object.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
                object.shadow.needsUpdate = true;
            }
        });
        resize();
        postReady = ensurePost();
        return postReady;
    }

    // HDR environment reflections (Poly Haven "Billiard Hall", CC0, reduced to 512x256).
    async function loadHDR(url = "/assets/textures/casino.hdr") {
        const request = ++hdrRequest;
        try {
            const { RGBELoader } = await import(ADDONS + "loaders/RGBELoader.js/+esm");
            const hdr = await new RGBELoader().loadAsync(url);
            if (disposed || request !== hdrRequest) { hdr.dispose(); return false; }
            hdr.mapping = THREE.EquirectangularReflectionMapping;
            const pmrem = new THREE.PMREMGenerator(renderer);
            const next = pmrem.fromEquirectangular(hdr);
            hdr.dispose();
            pmrem.dispose();
            hdrTarget?.dispose();
            hdrTarget = next;
            options.onEnvironment?.(next.texture);
            return true;
        } catch (error) {
            console.warn("HDR unavailable; keeping studio reflections.", error);
            return false;
        }
    }

    // Adaptive resolution: drop the render scale when frames run under ~75% of the preset's
    // target, creep back up when there is headroom.
    function monitorPerformance(delta) {
        if (!(delta > 0) || delta > 0.2) return;
        options.onSample?.(delta); // V7 performance engine: same frame times, no extra loop
        frameSamples.push(delta);
        if (frameSamples.length > 120) frameSamples.shift();
        const now = performance.now();
        // Spins last ~5 s, so decide after 30 consecutive frames and at most every 2.5 s.
        if (now - lastAdjustment < 2500 || frameSamples.length < 30) return;
        lastAdjustment = now;
        const average = frameSamples.reduce((a, b) => a + b, 0) / frameSamples.length;
        const fps = 1 / average;
        let nextScale = dynamicScale;
        if (fps < preset.targetFPS * 0.75) nextScale = Math.max(0.65, dynamicScale - 0.1);
        else if (fps >= preset.targetFPS * 0.95) nextScale = Math.min(1, dynamicScale + 0.05);
        if (Math.abs(nextScale - dynamicScale) > 1e-3) {
            dynamicScale = nextScale;
            resize();
        }
    }

    // delta: seconds since the previous rendered frame, or 0 for an isolated redraw.
    function render(delta = 0) {
        if (disposed) return;
        monitorPerformance(delta);
        if (composer && (preset.bloom || preset.ao)) composer.render(delta);
        else renderer.render(scene, camera);
    }

    function getStats() {
        const average = frameSamples.length
            ? frameSamples.reduce((a, b) => a + b, 0) / frameSamples.length : 0;
        return {
            quality,
            fps: average ? Math.round(1 / average) : 0,
            resolutionScale: dynamicScale,
            pixelRatio: Math.round(renderer.getPixelRatio() * 100) / 100,
            post: !!composer && (preset.bloom || preset.ao)
        };
    }

    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => resize()) : null;
    observer?.observe(container);

    function dispose() {
        if (disposed) return;
        disposed = true;
        hdrRequest++;
        postRequest++;
        observer?.disconnect();
        hdrTarget?.dispose();
        hdrTarget = null;
        if (composer) {
            composer.passes.forEach((pass) => pass.dispose?.());
            composer.renderTarget1?.dispose();
            composer.renderTarget2?.dispose();
            composer.dispose?.();
            composer = null;
        }
    }

    setQuality(quality);

    return {
        render, resize, setQuality, loadHDR, getStats, dispose,
        get preset() { return preset; },
        get postReady() { return postReady; },
        get quality() { return quality; }
    };
}
