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
| V52 emulator blocker | Fixed (two causes); emulator smoke green 3 runs in a row (d0b81a3, d5eec1b, a00792b) | V52.1 section above; V52.3 below |
| V53-V57 server maths | Done, tested | 5dbbb18; tests/test_reelgames_unit.py (18 tests, all 46,656 Reactor X height configs) |
| V53-V57 client (games, lobby tiles) | Done, CI green (APK job runs the browser e2e against the real Flask server) | 1d9ddca; tools/test_ng_games_e2e.mjs |
| V58 animation engine | Canvas2D reel engine: dynamic resolution, low/medium/high/ultra budgets, idle stop, pause/resume | engine.mjs; tests/nextgen-reels.test.mjs |
| V59 audio engine | Synthesised per-game identities; silence on loss; ambience suspended when hidden/paused | audio.mjs |
| V60 consolidation | Presets incl. Ultra, battery saver, network recovery, version 60.0.0, settings copy, gated release workflow | 42d25ac, d5eec1b, 9af5b8e |
| Phase 3 table games | Own painted felt, rail and room for all 11 table/instant games; printed rules checked against the server; roulette standing-player camera | edb399d, 880f935 |

### V52.3 — second emulator cause (infrastructure)
Run https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49985035844 (1d9ddca) failed with `adb shell` unresponsive while the app was running (launched in 3.1 s,
1.3 GB guest memory free). Host diagnostics: 44% iowait, qemu mostly idle waiting on disk, guest logcat full of
Google Play services first-boot work (checkin, indexing, RCS) and "user setup not complete". The app uses no Play
services (google-services.json absent), so the smoke test now runs the AOSP `default` image, and the host page
cache is dropped before boot. All checks are unchanged.

| Commit | Emulator smoke | Debug APK (+ e2e) |
|---|---|---|
| eb033b0 | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49981171496 success | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49981171494 success |
| 1d9ddca | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49985035844 failure (V52.3 cause) | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49985035993 success |
| d0b81a3 | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49985886735 success | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49985886743 success |
| d5eec1b | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49986539893 success | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49986539963 success |
| a00792b | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49987360929 success | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49987360868 success |
| edb399d | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49997886292 success | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49997886277 failure (desktop roulette readiness) |
| 9af5b8e | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49999099252 success | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/49999099213 failure (same) |
| 880f935 | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/50000575037 success | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/50000575022 success |
| 770275c | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/50000694111 success | https://github.com/andrewmaxwell0711-cell/slot/actions/runs/50000694101 success |

### V60 so far
- Ultra preset honoured by reel games (settings.js `resolveGraphics`); battery saver when not charging and <= 20%.
- Capacitor `pause`/`resume` stop and wake the render loop and ambience.
- Network failures: offline message, error state (never shown as a win or loss), balance resync; a lost reply is
  retried once with the same play_id and the server replays the settled result (e2e covers both).
- Android versionName 60.0.0 / versionCode 60. V50 (release/android-v28) is versionCode 3, so V60 installs over V50;
  going back to V50 on a device needs an uninstall (Android refuses downgrades).

### Phase 3 and roulette
- assets/nextgen/tables/: per-game felt (printed rules), rail and room, painted once, no animation.
  tests/nextgen-tables.test.mjs checks every printed rule against side.catalogue(); tools/test_tables_e2e.mjs
  checks all 11 games on phone and desktop (THREE_DIR / CPU_THROTTLE options for local runs).
- Roulette (user request): idle camera from a standing player's eye line (48 deg), lacquered pockets, PBR Neutral
  tone mapping (ACES turned reds salmon), tilted SVG fallback wheel.
- CI runs 49997886277 and 49999099213 failed one check (desktop roulette environment not ready in 8 s while the
  real 3D wheel compiled shaders on the runner); 880f935 paints the room synchronously on open.

### Release
.github/workflows/nextgen-release.yml publishes a debug-signed pre-release for a v60.* tag only when the tagged
commit is on nextgen/v51-v60 and both the APK and emulator workflows passed for it. Notes: docs/v60/RELEASE_NOTES.md.

In progress (Claude Code): assets/nextgen/*, assets/graphics/{cinematicCamera,roulette3d,ultraRenderer}.js,
server/reelgames.py, casino.js (router hooks), index.html, assets/v23/quality.css, tools/test_*.mjs, workflows.
Not touched: release/android-v28, android-release.yml.
RELEASED: v60.0.0 at 9cc1871 (on nextgen/v51-v60; APK+e2e and emulator smoke green for that commit).
https://github.com/andrewmaxwell0711-cell/slot/releases/tag/v60.0.0 — files attached by release run
https://github.com/andrewmaxwell0711-cell/slot/actions/runs/50173991680 (the release itself was created in the
GitHub app). APK sha256 07b8ccfb9803676cdf2ecbf6f5a150c16ae69fcaf8de2b9deeb5323363cd2f71.
release/android-v28 still at 64ce03b (V50). Branch release/v60 only triggers the release workflow.
V52 lobby entrance (assets/nextgen/lobby/): first lobby visit per session the lacquered doors with the crystal
crest swing open (soft neutral door sound on the effects bus); every visit the headings draw a gold underline and
the first 20 headings/cards rise in sequence. CSS only, removed after ~2 s or on any tap; doors ignore touches;
none of it runs for reduced motion, reduced effects or Low. tools/test_lobby_entrance.mjs (in CI).
CI: 95bffe2 APK run 50242669666 failed (tap during cascade could be lost; fixed in ec894df), ec894df green:
emulator https://github.com/andrewmaxwell0711-cell/slot/actions/runs/50243751467, APK+e2e https://github.com/andrewmaxwell0711-cell/slot/actions/runs/50243751586.
Not in the published v60.0.0 APK (built from 9cc1871); ships in the next release.
Finding for the V51 owner (not changed): assets/nextgen/scene.mjs repaints the lobby canvas at 60 fps on High
for glows that drift over ~50 s; measured 60 rAF/s in the idle lobby with or without the entrance. Capping it
(e.g. 10 fps, or repaint only on change) would save battery on phones.
RELEASED: v60.1.0 at 47e4066 (lobby entrance, lobby scene capped at 12/8 fps, tap fix; version code 61).
https://github.com/andrewmaxwell0711-cell/slot/releases/tag/v60.1.0 — release run
https://github.com/andrewmaxwell0711-cell/slot/actions/runs/50246919597 (gates: APK+e2e 50245943956 and emulator
50245943930 green for 47e4066). APK sha256 5b39e3a2a97ee7ce15b04f0e84411cc7fedd6480270ac4ccca13d8b0c4914cd0.
The V51 scene finding above is resolved in 47e4066. release/android-v28 still at 64ce03b (V50).
Next: none planned by Claude Code; open to requests.

### 2821142 → follow-up (Claude)
- Release workflow now publishes new releases as full releases marked Latest (owner's choice).
- APK run 50264237918 failed on "a tap finishes the entrance": the test read state before the
  deliberately deferred (setTimeout 0) finish had run. The test now waits up to 500 ms for it; the
  entrance code is unchanged. Passes locally at CPU_THROTTLE 1 and 4.

