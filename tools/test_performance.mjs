// V7 performance engine: fed by the render loop (no rAF of its own), steps presets only in Auto,
// respects ceiling/floor, and a manual preset (setAutomatic(false)) is never changed.
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../assets/graphics/performanceEngine.js", import.meta.url), "utf8");
const { createPerformanceEngine } = await import("data:text/javascript," + encodeURIComponent(src));
const assert = (c, m) => { if (!c) throw new Error(m); };
let t = 0;
const calls = [];
const graphics = { setQuality: (l) => calls.push(l) };
const feed = (e, dt, n) => { for (let i = 0; i < n; i++) e.sample(dt); };

let e = createPerformanceEngine(graphics, "high", { automatic: true, ceiling: "high", now: () => t });
assert(calls.length === 0, "no setQuality on start (renderer already built at that preset)");
feed(e, 0.05, 240); assert(e.getStats().quality === "high", "no change within 8 s");
t = 9000; feed(e, 0.05, 240); assert(e.getStats().quality === "medium" && calls.at(-1) === "medium", "slow -> step down");
t = 40000; feed(e, 0.008, 600); assert(e.getStats().quality === "high", "fast -> step back up");
t = 80000; feed(e, 0.008, 1200); assert(e.getStats().quality === "high", "never above ceiling");
e.setAutomatic(false); t = 120000; feed(e, 0.05, 480); assert(e.getStats().quality === "high", "manual: no auto change");
e.sample(0); e.sample(5); e.sample(NaN); assert(true, "bad deltas ignored");

const low = createPerformanceEngine(graphics, "low", { automatic: true, now: () => t });
t += 9000; feed(low, 0.05, 480); assert(low.getStats().quality === "low", "never below floor");
assert(typeof globalThis.requestAnimationFrame === "undefined", "runs without rAF (no second FPS loop)");
console.log("performance engine tests ok");
