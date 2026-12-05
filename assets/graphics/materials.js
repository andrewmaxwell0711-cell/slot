// Crystal Casino V5: photographic PBR texture sets (CC0, see assets/textures/CREDITS.md).
// Textures are added to the scene's existing materials, so if a file is missing or a preset
// has no textures, the procedural colours simply stay in place.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";

// Which maps exist for each set, and which sizes. "1k" lives in the set folder itself,
// "512" in ./512/, "2k" in ./2k/ (only where it was worth the bytes).
const SETS = {
    marble:   { maps: ["albedo", "normal", "roughness"], sizes: ["512", "1k"] },
    mahogany: { maps: ["albedo", "normal", "roughness"], sizes: ["512", "1k", "2k"] },
    gold:     { maps: ["normal", "roughness"], sizes: ["512", "1k"] },
    felt:     { maps: ["normal", "roughness"], sizes: ["512", "1k"] },
    velvet:   { maps: ["albedo", "normal", "roughness"], sizes: ["512", "1k"] },
    leather:  { maps: ["albedo", "normal", "roughness"], sizes: ["512", "1k"] },
    burl:     { maps: ["albedo", "normal", "roughness"], sizes: ["512", "1k"] }
};

const ORDER = ["512", "1k", "2k"];
const loader = new THREE.TextureLoader();
// Decoded images are cached per URL so remounting the wheel (e.g. after changing the preset)
// doesn't refetch; GPU copies are freed by the engine's dispose().
const imageCache = new Map();

function folderFor(name, size) {
    const sizes = SETS[name].sizes;
    let pick = sizes[0];
    for (const s of sizes) if (ORDER.indexOf(s) <= ORDER.indexOf(size)) pick = s;
    return `/assets/textures/${name}/` + (pick === "1k" ? "" : pick + "/");
}

function loadTexture(url, color) {
    let promise = imageCache.get(url);
    if (!promise) {
        promise = loader.loadAsync(url).catch(() => null);
        imageCache.set(url, promise);
    }
    return promise.then((base) => {
        if (!base) return null;
        const tex = base.clone();          // own repeat/colour space; shares the image source
        tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.needsUpdate = true;
        return tex;
    });
}

// V12 "Crystal flat": the flat pack's textures are used as colour maps only (no normal or roughness maps).
// Sets with no V12 equivalent (gold) get no maps, so the procedural colour stays.
const FLAT_MAPS = { mahogany: "mahogany", burl: "mahogany", marble: "marble", velvet: "velvet", felt: "felt", leather: "velvet", gold: null };
function flatSet(name) {
    const file = FLAT_MAPS[name];
    if (file === undefined) return undefined;
    if (file === null) return Promise.resolve({});
    return loadTexture(`/assets/v12/textures/${file}.webp`, true).then((albedo) => (albedo ? { albedo } : null));
}

export async function loadTextureSet(name, size) {
    const set = SETS[name];
    if (!set || !size) return null;
    if (window.CrystalArt && window.CrystalArt.flat()) {
        const flat = flatSet(name);
        if (flat !== undefined) return flat;
    }
    const folder = folderFor(name, size);
    const entries = await Promise.all(set.maps.map(async (kind) =>
        [kind, await loadTexture(folder + kind + ".webp", kind === "albedo")]));
    return Object.fromEntries(entries);
}

// Add a texture set to an existing material. `repeat` is [u, v]; `tint` replaces the colour
// (the albedo map is multiplied by it).
export function applyTextureSet(material, set, opts = {}) {
    if (!material || !set) return;
    const [ru, rv] = opts.repeat || [1, 1];
    const prep = (tex) => {
        if (!tex) return null;
        const t = opts.share ? tex : tex.clone();
        t.repeat.set(ru, rv);
        t.anisotropy = opts.anisotropy || 4;
        if (opts.rotation) { t.center.set(0.5, 0.5); t.rotation = opts.rotation; }
        t.needsUpdate = true;
        return t;
    };
    if (set.albedo && opts.albedo !== false) material.map = prep(set.albedo);
    if (set.normal) {
        material.normalMap = prep(set.normal);
        const k = opts.normalStrength ?? 0.6;
        material.normalScale = new THREE.Vector2(k, k);
    }
    if (set.roughness) {
        material.roughnessMap = prep(set.roughness);
        if (opts.roughness != null) material.roughness = opts.roughness;
    }
    if (opts.tint != null) material.color.set(opts.tint);
    material.needsUpdate = true;
}

export async function loadCasinoTextures(size) {
    if (!size) return null;
    const names = Object.keys(SETS);
    const sets = await Promise.all(names.map((n) => loadTextureSet(n, size)));
    return Object.fromEntries(names.map((n, i) => [n, sets[i]]));
}
