// Crystal Casino: optional 3D dealer (Three.js + glTF). Visual only; game outcomes stay server-side.
// Both imports use jsDelivr's +esm builds so GLTFLoader's bare `import from "three"` resolves to the
// same Three.js instance without an import map.
import * as THREE from
"https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";

import { GLTFLoader } from
"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js/+esm";

export async function createDealer3D(scene, options = {}) {

    const loader = new GLTFLoader();

    const gltf = await loader.loadAsync(
        options.model || "/assets/models/dealer.glb"
    );

    const dealer = gltf.scene;

    dealer.scale.setScalar(options.scale || 1);

    dealer.position.set(
        options.x ?? 0,
        options.y ?? -0.4,
        options.z ?? -4.2
    );

    dealer.rotation.y = options.rotation ?? 0;

    dealer.traverse(object => {

        if (!object.isMesh) return;

        object.castShadow = true;
        object.receiveShadow = true;

        const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];

        materials.forEach(material => {
            if (!material) return;

            if ("envMapIntensity" in material) {
                material.envMapIntensity = 0.8;
            }

            material.needsUpdate = true;
        });
    });

    scene.add(dealer);

    const mixer = new THREE.AnimationMixer(dealer);

    const actions = new Map();

    gltf.animations.forEach(clip => {
        actions.set(
            clip.name.toLowerCase(),
            mixer.clipAction(clip)
        );
    });

    let current = null;
    let generation = 0;

    function play(name, loop = false) {

        const next = actions.get(name.toLowerCase());

        if (!next) return false;

        generation++;

        next.reset();

        next.setLoop(
            loop ? THREE.LoopRepeat : THREE.LoopOnce,
            loop ? Infinity : 1
        );

        next.clampWhenFinished = !loop;

        next.setEffectiveWeight(1);
        next.setEffectiveTimeScale(1);

        if (current && current !== next) {
            current.crossFadeTo(next, 0.3, false);
        }

        next.play();
        current = next;

        return true;
    }

    function onFinished(event) {
        if (event.action === current) {
            play("idle", true);
        }
    }

    mixer.addEventListener("finished", onFinished);

    function update(delta) {
        mixer.update(Math.min(delta, 0.05));
    }

    function dispose() {

        mixer.removeEventListener(
            "finished", onFinished
        );

        mixer.stopAllAction();
        mixer.uncacheRoot(dealer);

        const materials = new Set();
        const textures = new Set();
        const geometries = new Set();

        dealer.traverse(object => {

            if (object.geometry) {
                geometries.add(object.geometry);
            }

            const list = Array.isArray(object.material)
                ? object.material
                : [object.material];

            list.filter(Boolean).forEach(material => {

                materials.add(material);

                Object.values(material).forEach(value => {
                    if (value?.isTexture) {
                        textures.add(value);
                    }
                });
            });
        });

        textures.forEach(t => t.dispose());
        materials.forEach(m => m.dispose());
        geometries.forEach(g => g.dispose());

        scene.remove(dealer);
    }

    play("idle", true);

    return {
        model: dealer,
        play,
        update,
        dispose
    };
}
