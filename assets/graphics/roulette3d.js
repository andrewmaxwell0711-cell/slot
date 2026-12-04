
import * as THREE from
"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";

const NUMBERS = [
    0,32,15,19,4,21,2,25,17,34,
    6,27,13,36,11,30,8,23,10,5,
    24,16,33,1,20,14,31,9,22,18,
    29,7,28,12,35,3,26
];

const REDS = new Set([
    1,3,5,7,9,12,14,16,18,
    19,21,23,25,27,30,32,34,36
]);

export function createRoulette3D(container) {

    const scene = new THREE.Scene();

    const mobile = window.innerWidth < 800;

    const camera = new THREE.PerspectiveCamera(
        38, 1, 0.1, 100
    );

    camera.position.set(0, 7.4, 8.5);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance"
    });

    renderer.setPixelRatio(
        Math.min(
            window.devicePixelRatio,
            mobile ? 1.5 : 2
        )
    );

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    container.appendChild(renderer.domElement);

    // Procedural studio reflection environment.

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x29231b);

    const lightPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 5),
        new THREE.MeshBasicMaterial({
            color: new THREE.Color(4, 3.4, 2.5),
            side: THREE.DoubleSide
        })
    );

    lightPanel.position.set(0, 7, -3);
    lightPanel.rotation.x = Math.PI / 2;
    envScene.add(lightPanel);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(envScene);

    scene.environment = environment.texture;

    pmrem.dispose();
    lightPanel.geometry.dispose();
    lightPanel.material.dispose();

    // Physical materials.

    const gold = new THREE.MeshPhysicalMaterial({
        color: 0xd4af37,
        metalness: 1,
        roughness: 0.19,
        clearcoat: 1,
        clearcoatRoughness: 0.1
    });

    const wood = new THREE.MeshPhysicalMaterial({
        color: 0x51240f,
        metalness: 0,
        roughness: 0.24,
        clearcoat: 1,
        clearcoatRoughness: 0.08
    });

    const darkWood = new THREE.MeshPhysicalMaterial({
        color: 0x1e0c05,
        roughness: 0.28,
        clearcoat: 1
    });

    const red = new THREE.MeshPhysicalMaterial({
        color: 0x9b101c,
        roughness: 0.32,
        clearcoat: 0.65
    });

    const black = new THREE.MeshPhysicalMaterial({
        color: 0x101014,
        roughness: 0.28,
        clearcoat: 0.7
    });

    const green = new THREE.MeshPhysicalMaterial({
        color: 0x087640,
        roughness: 0.32,
        clearcoat: 0.65
    });

    const ivory = new THREE.MeshPhysicalMaterial({
        color: 0xfff7e5,
        roughness: 0.12,
        metalness: 0,
        clearcoat: 1
    });

    // Cinematic lighting.

    scene.add(new THREE.HemisphereLight(
        0xffecd2,
        0x302010,
        1.6
    ));

    const key = new THREE.SpotLight(
        0xffe1ac, 120
    );

    key.position.set(-4, 8, 5);
    key.angle = Math.PI / 4;
    key.penumbra = 0.65;
    key.castShadow = true;

    key.shadow.mapSize.set(
        mobile ? 1024 : 2048,
        mobile ? 1024 : 2048
    );

    scene.add(key);

    const rimLight = new THREE.PointLight(
        0xffc46a, 25, 15
    );

    rimLight.position.set(4, 3, -4);
    scene.add(rimLight);

    const fill = new THREE.DirectionalLight(
        0xffffff, 1.1
    );

    fill.position.set(-3, 5, -2);
    scene.add(fill);

    // Stationary bowl and rotating rotor.

    const bowl = new THREE.Group();
    const rotor = new THREE.Group();

    scene.add(bowl, rotor);

    function cylinder(
        parent, top, bottom,
        height, y, material
    ) {
        const mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(
                top, bottom, height, 96
            ),
            material
        );

        mesh.position.y = y;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        parent.add(mesh);

        return mesh;
    }

    function ring(parent, radius, thickness, y, mat) {
        const mesh = new THREE.Mesh(
            new THREE.TorusGeometry(
                radius, thickness, 16, 128
            ),
            mat
        );

        mesh.rotation.x = Math.PI / 2;
        mesh.position.y = y;
        mesh.castShadow = true;
        parent.add(mesh);

        return mesh;
    }

    // Mahogany outer bowl.

    cylinder(bowl, 3.4, 3.18, 0.38, -0.25, wood);
    cylinder(bowl, 3.25, 3.4, 0.16, 0.01, darkWood);

    ring(bowl, 3.32, 0.085, 0.13, gold);
    ring(bowl, 3.08, 0.045, 0.14, gold);
    ring(bowl, 2.82, 0.025, 0.10, gold);

    // Sloping roulette ball track.

    const trackProfile = [
        new THREE.Vector2(2.55, 0.02),
        new THREE.Vector2(2.75, 0.10),
        new THREE.Vector2(3.02, 0.21),
        new THREE.Vector2(3.15, 0.24)
    ];

    const track = new THREE.Mesh(
        new THREE.LatheGeometry(trackProfile, 128),
        darkWood
    );

    track.material.side = THREE.DoubleSide;
    track.receiveShadow = true;
    bowl.add(track);

    // Rotor base.

    cylinder(rotor, 2.57, 2.57, 0.12, -0.02, darkWood);

    const step = Math.PI * 2 / NUMBERS.length;

    function pocketGeometry(start, end) {

        const inner = 1.60;
        const outer = 2.57;

        const shape = new THREE.Shape();

        shape.moveTo(
            Math.cos(start) * inner,
            Math.sin(start) * inner
        );

        shape.lineTo(
            Math.cos(start) * outer,
            Math.sin(start) * outer
        );

        shape.absarc(
            0, 0, outer, start, end, false
        );

        shape.lineTo(
            Math.cos(end) * inner,
            Math.sin(end) * inner
        );

        shape.absarc(
            0, 0, inner, end, start, true
        );

        shape.closePath();

        return new THREE.ExtrudeGeometry(shape, {
            depth: 0.055,
            bevelEnabled: false,
            curveSegments: 5
        });
    }

    // Number textures.

    function numberTexture(number) {

        const canvas = document.createElement("canvas");
        canvas.width = 128;
        canvas.height = 128;

        const ctx = canvas.getContext("2d");

        ctx.clearRect(0, 0, 128, 128);
        ctx.fillStyle = "#fff5dc";
        ctx.font = "bold 84px Georgia";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        ctx.fillText(String(number), 64, 64);

        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;

        return texture;
    }

    // All 37 European roulette pockets.

    NUMBERS.forEach((number, i) => {

        const start = i * step;
        const end = start + step;
        const mid = start + step / 2;

        const material = number === 0
            ? green
            : REDS.has(number)
                ? red
                : black;

        const pocket = new THREE.Mesh(
            pocketGeometry(start, end),
            material
        );

        pocket.rotation.x = -Math.PI / 2;
        pocket.position.y = 0.055;
        pocket.receiveShadow = true;
        rotor.add(pocket);

        // Raised brass separators.

        const divider = new THREE.Mesh(
            new THREE.BoxGeometry(
                0.96, 0.07, 0.025
            ),
            gold
        );

        divider.position.set(
            Math.cos(start) * 2.085,
            0.145,
            -Math.sin(start) * 2.085
        );

        divider.rotation.y = start;
        divider.castShadow = true;
        rotor.add(divider);

        // Engraved number presentation.

        const label = new THREE.Mesh(
            new THREE.PlaneGeometry(0.27, 0.27),
            new THREE.MeshBasicMaterial({
                map: numberTexture(number),
                transparent: true,
                depthWrite: false
            })
        );

        label.rotation.x = -Math.PI / 2;
        label.rotateZ(mid - Math.PI / 2);

        label.position.set(
            Math.cos(mid) * 2.28,
            0.115,
            -Math.sin(mid) * 2.28
        );

        rotor.add(label);
    });

    ring(rotor, 2.57, 0.035, 0.12, gold);
    ring(rotor, 1.60, 0.035, 0.12, gold);

    // Sculpted gold centre cone.

    cylinder(rotor, 1.52, 1.52, 0.13, 0.08, gold);
    cylinder(rotor, 0.95, 1.42, 0.25, 0.26, gold);
    cylinder(rotor, 0.48, 0.95, 0.30, 0.53, gold);
    cylinder(rotor, 0.19, 0.48, 0.25, 0.80, gold);
    cylinder(rotor, 0.12, 0.19, 0.35, 1.08, gold);

    const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 32, 24),
        gold
    );

    cap.position.y = 1.29;
    rotor.add(cap);

    // Ivory ball.

    const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.115, 32, 24),
        ivory
    );

    ball.castShadow = true;
    ball.receiveShadow = true;
    scene.add(ball);

    // Emerald table beneath the wheel.

    const table = new THREE.Mesh(
        new THREE.CircleGeometry(5.5, 96),
        new THREE.MeshStandardMaterial({
            color: 0x063c27,
            roughness: 0.95
        })
    );

    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.46;
    table.receiveShadow = true;
    scene.add(table);

    // Responsive rendering.

    function resize() {

        const width = Math.max(1, container.clientWidth);
        const height = Math.max(1, container.clientHeight);

        renderer.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();

        renderer.render(scene, camera);
    }

    const observer = new ResizeObserver(resize);
    observer.observe(container);

    // Synchronise with existing game animation.
    // This renderer does not generate game outcomes.

    function setPose(wheelDeg, ballDeg, svgY) {

        const rad = Math.PI / 180;

        rotor.rotation.y = -wheelDeg * rad + Math.PI / 2;

        const progress = THREE.MathUtils.clamp(
            (svgY - 40) / 32,
            0, 1
        );

        const radius = THREE.MathUtils.lerp(
            2.95, 2.12, progress
        );

        const angle = -ballDeg * rad + Math.PI / 2;

        ball.position.set(
            Math.cos(angle) * radius,
            THREE.MathUtils.lerp(0.34, 0.23, progress),
            -Math.sin(angle) * radius
        );

        renderer.render(scene, camera);
    }

    function dispose() {

        observer.disconnect();

        const materials = new Set();
        const textures = new Set();

        scene.traverse(obj => {
            if (obj.geometry) obj.geometry.dispose();

            if (obj.material) {
                materials.add(obj.material);

                if (obj.material.map) {
                    textures.add(obj.material.map);
                }
            }
        });

        textures.forEach(t => t.dispose());
        materials.forEach(m => m.dispose());

        environment.dispose();
        renderer.dispose();
        renderer.domElement.remove();
    }

    resize();
    setPose(0, 0, 40);

    return {
        setPose,
        resize,
        dispose
    };
}
