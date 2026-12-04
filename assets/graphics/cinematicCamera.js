// Crystal Casino V5: cinematic camera shots for the 3D roulette.
// Each shot is a target, a direction (azimuth/elevation) and a radius that must stay in frame;
// the distance is solved from the camera's FOV and aspect ratio, so the same shot frames the
// wheel on a wide desktop panel and on a narrow 390px phone.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";

const DEG = Math.PI / 180;

export const SHOTS = {
    // Betting / idle: whole wheel, dealer area and room behind it.
    overview: { target: [0, 0.05, -0.4], az: 0, el: 32, fit: 2.38, fov: 34, lift: 0.6 },
    // Dealer welcome (only used when a dealer model is loaded).
    dealer:   { target: [0, 1.2, -2.6], az: 0, el: 14, fit: 3.0, fov: 38, lift: 0 },
    // Ball launch: a little higher and tighter.
    wheel:    { target: [0, 0.05, -0.1], az: 0, el: 48, fit: 2.3, fov: 34, lift: 0.1 },
    // Mid-spin: low three-quarter angle across the track.
    closeup:  { target: [0.35, 0.05, 0.45], az: 28, el: 32, fit: 1.75, fov: 36, lift: 0 },
    // Result: the winning pocket always lands at the front (LAND_DEG 180, +z).
    result:   { target: [0, 0.05, 1.05], az: 0, el: 50, fit: 1.25, fov: 36, lift: 0 }
};

export function createCinematicCamera(camera, options = {}) {
    const shots = Object.assign({}, SHOTS, options.shots || {});
    const isReduced = typeof options.reducedMotion === "function" ? options.reducedMotion : () => false;
    const target = new THREE.Vector3();
    let current = "overview";
    let transition = null;

    // Solve camera position for a shot at the current aspect ratio.
    function solve(name) {
        const s = shots[name];
        const aspect = Math.max(0.3, camera.aspect || 1);
        const vHalf = (s.fov / 2) * DEG;
        const hHalf = Math.atan(Math.tan(vHalf) * aspect);
        const half = Math.min(vHalf, hHalf);
        const dist = s.fit / Math.sin(half);
        const t = new THREE.Vector3(...s.target);
        // `lift` shifts the aim up (in world units at the target) so the wheel sits low in the
        // frame and the room fills the top, instead of a void.
        const aim = t.clone();
        aim.y += s.lift * (hHalf < vHalf ? 0.6 : 1);
        const dir = new THREE.Vector3(
            Math.sin(s.az * DEG) * Math.cos(s.el * DEG),
            Math.sin(s.el * DEG),
            Math.cos(s.az * DEG) * Math.cos(s.el * DEG)
        );
        return { position: t.clone().addScaledVector(dir, dist), target: aim, fov: s.fov };
    }

    function apply(pose) {
        camera.position.copy(pose.position);
        target.copy(pose.target);
        camera.fov = pose.fov;
        camera.lookAt(target);
        camera.updateProjectionMatrix();
    }

    function moveTo(name, duration = 1.2) {
        if (!shots[name]) return;
        if (isReduced()) return;                   // reduced motion: the camera never moves
        if (name === current && !transition) return;
        current = name;
        const end = solve(name);
        transition = {
            start: performance.now(),
            duration: Math.max(1, duration * 1000),
            startPosition: camera.position.clone(),
            startTarget: target.clone(),
            startFov: camera.fov,
            end
        };
    }

    // Snap to the current shot (initial placement and after a resize).
    function reframe() {
        const pose = solve(current);
        if (transition) transition.end = pose;
        else apply(pose);
    }

    // Returns true while the camera is moving (the engine renders those frames).
    function update(now = performance.now()) {
        if (!transition) return false;
        const t = Math.min(1, (now - transition.start) / transition.duration);
        const e = t * t * (3 - 2 * t);
        camera.position.lerpVectors(transition.startPosition, transition.end.position, e);
        target.lerpVectors(transition.startTarget, transition.end.target, e);
        camera.fov = THREE.MathUtils.lerp(transition.startFov, transition.end.fov, e);
        camera.lookAt(target);
        camera.updateProjectionMatrix();
        if (t >= 1) transition = null;
        return true;
    }

    reframe();

    return { moveTo, update, reframe, shots, get current() { return current; } };
}
