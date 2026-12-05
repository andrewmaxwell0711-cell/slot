// Crystal Casino V7 — asset loader (guide section 3), adapted to jsDelivr +esm imports so the
// addons share the same Three.js instance without an import map.
// We do not ship Draco-compressed models or KTX2/Basis textures, so the DRACO/KTX2 decoders and
// Meshopt are deliberately not wired in (no vendor decoder files, no extra downloads). If
// compressed assets are added later, set them up here from the CDN, e.g.
//   DRACOLoader.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/")
//   KTX2Loader.setTranscoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/")
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";

const ADDONS = "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/";

export function createAssetEngine() {
    const manager = new THREE.LoadingManager();
    const textureLoader = new THREE.TextureLoader(manager);
    const listeners = new Set();
    let gltfLoader = null;

    manager.onProgress = (url, loaded, total) => {
        listeners.forEach((listener) => listener({ url, loaded, total, progress: total ? loaded / total : 0 }));
    };

    // GLTFLoader is only fetched when a model is actually requested.
    async function loadModel(url) {
        if (!gltfLoader) {
            const { GLTFLoader } = await import(ADDONS + "loaders/GLTFLoader.js/+esm");
            gltfLoader = new GLTFLoader(manager);
        }
        return gltfLoader.loadAsync(url);
    }

    async function loadTexture(url, fallback = null, colour = true) {
        let texture;
        try {
            texture = await textureLoader.loadAsync(url);
        } catch (error) {
            if (!fallback) throw error;
            texture = await textureLoader.loadAsync(fallback);
        }
        texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        return texture;
    }

    function onProgress(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
    }

    function dispose() {
        listeners.clear();
        gltfLoader = null;
    }

    return { loadModel, loadTexture, onProgress, dispose };
}
