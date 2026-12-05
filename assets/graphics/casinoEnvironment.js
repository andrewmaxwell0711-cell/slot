// Crystal Casino: procedural 3D casino room (floor, columns, velvet panels, chandeliers, fog). Visual only.
// Uses the same jsDelivr +esm Three.js build as dealer3d.js so every module shares one Three.js instance.
import * as THREE from
"https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";

export function createCasinoEnvironment(scene) {

    const room = new THREE.Group();
    scene.add(room);

    const gold = new THREE.MeshPhysicalMaterial({
        color: 0xd4af37,
        metalness: 1,
        roughness: 0.24
    });

    const marble = new THREE.MeshPhysicalMaterial({
        color: 0x101014,
        roughness: 0.18,
        clearcoat: 1,
        clearcoatRoughness: 0.12
    });

    const velvet = new THREE.MeshPhysicalMaterial({
        color: 0x490914,
        roughness: 0.95,
        sheen: 1,
        sheenColor: new THREE.Color(0x941a30)
    });

    const wallMaterial = new THREE.MeshStandardMaterial({
        color: 0x19130f,
        roughness: 0.7
    });

    const crystal = new THREE.MeshPhysicalMaterial({
        color: 0xfff4d6,
        metalness: 0.1,
        roughness: 0.08,
        transparent: true,
        opacity: 0.85,
        clearcoat: 1
    });

    const bulb = new THREE.MeshStandardMaterial({
        color: 0xffe3a0,
        emissive: 0xffc16a,
        emissiveIntensity: 3
    });

    function mesh(geometry, material, x, y, z) {

        const object = new THREE.Mesh(
            geometry, material
        );

        object.position.set(x, y, z);
        object.receiveShadow = true;

        room.add(object);

        return object;
    }

    // Polished casino floor.

    mesh(
        new THREE.BoxGeometry(40, 0.2, 40),
        marble,
        0, -0.7, 0
    );

    // Back wall.

    mesh(
        new THREE.BoxGeometry(40, 12, 0.5),
        wallMaterial,
        0, 5, -12
    );

    // Architectural columns.

    for (let x = -15; x <= 15; x += 5) {

        mesh(
            new THREE.CylinderGeometry(
                0.48, 0.62, 10, 32
            ),
            marble,
            x, 4.5, -10
        );

        mesh(
            new THREE.CylinderGeometry(
                0.78, 0.85, 0.35, 32
            ),
            gold,
            x, -0.25, -10
        );

        mesh(
            new THREE.CylinderGeometry(
                0.8, 0.5, 0.4, 32
            ),
            gold,
            x, 9.5, -10
        );
    }

    // Red velvet wall panels.

    for (let x = -12.5; x <= 12.5; x += 5) {

        mesh(
            new THREE.BoxGeometry(3.5, 7.5, 0.2),
            velvet,
            x, 4, -11.6
        );

        mesh(
            new THREE.BoxGeometry(3.7, 0.12, 0.3),
            gold,
            x, 7.8, -11.4
        );
    }

    // Crystal chandeliers.

    function chandelier(x, y, z) {

        const frame = mesh(
            new THREE.TorusGeometry(
                1.3, 0.07, 12, 64
            ),
            gold,
            x, y, z
        );

        frame.rotation.x = Math.PI / 2;

        for (let i = 0; i < 24; i++) {

            const angle = i / 24 * Math.PI * 2;

            const px = x + Math.cos(angle) * 1.3;
            const pz = z + Math.sin(angle) * 1.3;

            mesh(
                new THREE.OctahedronGeometry(0.13),
                crystal,
                px,
                y - 0.25 - (i % 3) * 0.12,
                pz
            );

            if (i % 3 === 0) {

                mesh(
                    new THREE.SphereGeometry(
                        0.085, 12, 8
                    ),
                    bulb,
                    px, y + 0.15, pz
                );
            }
        }

        const light = new THREE.PointLight(
            0xffd69b, 75, 18, 2
        );

        light.position.set(x, y - 0.3, z);

        room.add(light);
    }

    chandelier(-6, 7.5, -6);
    chandelier(0, 8.5, -8);
    chandelier(6, 7.5, -6);

    // Atmospheric depth.

    const previousFog = scene.fog;

    scene.fog = new THREE.FogExp2(
        0x17100b, 0.025
    );

    function dispose() {

        const geometries = new Set();

        room.traverse(object => {
            if (object.geometry) {
                geometries.add(object.geometry);
            }
        });

        geometries.forEach(g => g.dispose());

        [
            gold, marble, velvet,
            wallMaterial, crystal, bulb
        ].forEach(material => material.dispose());

        scene.remove(room);
        scene.fog = previousFog;
    }

    // materials are exposed so the V5 material engine can add PBR texture maps to them.
    return {
        room,
        materials: { gold, marble, velvet, wall: wallMaterial, crystal, bulb },
        dispose
    };
}
