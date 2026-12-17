# Next generation progress
Base: 64ce03b2a69d961e230d8689e7492d62fb87a053 (verified V50). Branch nextgen/v51-v60 only.

V51: initial Canvas2D decorative scene renderer, quality budget and lifecycle integration; CI passed at ed1bff55a92fa68f8b292f64eb524ab67759ea26 (APK 49827531612, emulator 49827531440). This is not a full 3D engine. V52: original SVG architectural hall integrated in lobby header, responsive card treatment, focus outlines, static artwork and reduced motion; CI and visual verification pending. V53–V60 pending. Next: verify V52 CI and inspect existing server slot engines before adding distinct game layouts. Keep virtual coins nonredeemable, server authoritative, no changes to odds without tests. No movie-quality claims.

## V52.1 emulator blocker (owner: Claude Code, 2026-12-17)
Status: root cause found and fixed locally; emulator CI re-run pending (needs push access).
Symptom: APK installs and launches, then `timeout 10s adb shell pidof com.crystalcasino.app` exits 124.
Root cause: on an idle screen the app never stopped redrawing. `app.js` boot runs `setInterval(ambient, 420)`; `ambient()`
added twinkle particles around the slot cabinet even when the cabinet was hidden (home/lobby) and at the Low preset,
and every particle restarted the full-screen `#sparkle-canvas` rAF loop (clear + shadowBlur redraw at 60 fps). Seven
infinite decorative CSS animations also kept running at Low. Under the emulator's SwiftShader GPU that is ~1.3 cores of
constant work in a 2-core guest, so adbd was starved and the transport check timed out.
Evidence (headless Chromium, SwiftShader, 412x915 phone viewport, idle home, 10 s, total browser CPU):
  before: 130% CPU, 7 infinite CSS loops, sparkle rAF 60/s at Low (30/s at High on home)
  after:  20% CPU (includes the probe's own rAF counter), 0 loops, 0 rAF/s at Low and High on home
  slots view at High still runs the cabinet twinkles (unchanged behaviour where they are visible).
Fix: `ambient()` returns at Low and when the cabinet is not on screen; `assets/v23/quality.css` stops ambient
decorative loops at Low (spin/win/event feedback untouched; plain selectors for WebView 83).
Test: `tools/test_idle_render.mjs` (fails before, passes after); added to android-debug and emulator-smoke workflows.
Emulator job also captures `dumpsys cpuinfo`, `top` and two screenshots (diagnostics only; acceptance checks unchanged).
Local results: node tests 3/3, test_performance/playtime/reminders/settings pass, Python play_verification,
game_economy, ledger_integrity, responsible_play, customs OK, `npm run test:android` PASS.
Files touched: app.js, assets/v23/quality.css, tools/test_idle_render.mjs, .github/workflows/android-*.yml.
Next: push, confirm APK + emulator CI green, then V53 (note: /pharaoh, /neon, /dragon slot themes already exist;
inspect them before V54 to extend rather than duplicate).

## Status board (owner: Claude Code, updated 2026-12-17)
Active owner of nextgen/v51-v60 work: Claude Code. ChatGPT automation: please read this board before committing and avoid
the files listed under "In progress".

| Milestone | State | Evidence |
|---|---|---|
| V52.1/52.2 emulator blocker | Root cause fixed in code; CI green once (eb033b0); repeat runs pending | see V52.1 section above |
| V53-V57 server maths | Done, tested | 5dbbb18; tests/test_reelgames_unit.py (18 tests) |
| V53-V57 client (games, lobby tiles) | Implemented, local e2e green, CI pending | this commit; tools/test_ng_games_e2e.mjs |
| V58 animation engine | Canvas2D reel engine with dynamic resolution, quality budgets, idle stop | assets/nextgen/reels/engine.mjs |
| V59 audio engine | Synthesised per-game identities on the app audio host | assets/nextgen/reels/audio.mjs |
| V60 consolidation | Not started | - |

Exact RTP (server/reelgames.py, computed with Fractions): Lucky 777 94.545%, Pharaoh's Fortune 94.996%,
Crown Jewels Progressive 93.996% + 1% progressive contribution = 94.996%, Underworld Empire 94.961%, Reactor X 94.928%.
Naming: the V55 game id is `crystalcrown` but it is shown as "Crown Jewels Progressive" because the existing
Crystal Slots jackpot is already called "Crystal Crown progressive" (header, slot info, trophy). Two jackpots with
one name would mislead players.

Emulator follow-up: the idle-render test then found two more Low-preset loops on featured tiles (tile-shine-loop,
tile-preview-idle) that only run when the home tiles have rendered, matching the intermittent emulator failures.
Both now stop at Low (assets/v23/quality.css).

In progress (Claude Code): assets/nextgen/reels/*, server/reelgames.py, casino.js (TILES/router ng view),
index.html (ng-stage, reels.css/app.mjs includes), assets/v23/quality.css, tools/test_*.mjs, workflows.
Next: confirm CI (APK + e2e + emulator x3), then V60 (graphics presets incl. ultra in engine, battery-aware
rendering, Settings integration, release packaging) and Phase 3 table-game polish.
