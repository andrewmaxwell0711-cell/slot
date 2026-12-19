# Crystal Casino V61–V70 progress

Branch: `nextgen/v61-v70` only. Base: tagged V60.0.0 commit `9cc1871dcfb6420ba0775f061268b7757c2b5efb`.
V60 APK CI 50171460725 and emulator CI 50171460475 both passed for that exact SHA.
V60 release attachment repair is separate work on nextgen/v51-v60 / release/v60; do not modify those branches or V50 (`release/android-v28`).
User requested V60 to V70; roadmap below is the engineering proposal. Each milestone requires real code and CI evidence before verification.

| Milestone | Scope | Status |
|---|---|---|
| V61 | Mobile accessible lobby search, categories, empty state and focus | Verified on f3330ffa: Android debug 50180795539 and emulator 50180795595 passed |
| V62 | Next-gen cabinet presentation and accessible reel result details | Verified on 7ad78faf: Android debug 50215400110 and emulator 50215400147 passed |
| V63 | Distinct original cabinet art and responsive game HUDs | Verified on e3619b52: Android debug 50238152161 and emulator 50238152063 passed |
| V64 | Table-game presentation and readable game history | Verified: ChatGPT roulette history e8600b9 (50246232107/50246232122); Claude table rebuild eeeef23 (50430490505/50430490566) |
| V65 | User-controlled audio, focus and lifecycle fixes | Verified: 8b51973 (50345101547/50345101351), d0ce7f1+540c3ea settings/volume, later commits green |
| V66 | Network recovery and pending transaction reconciliation | Pending |
| V67 | Device performance budgets, asset sizing and WebView compatibility | Pending |
| V68 | Accessibility and responsible-play settings regression pass | Pending |
| V69 | Cross-device QA, build integrity and release workflow | Pending |
| V70 | Consolidated APK and web package, exact-commit CI, artifact/sha256 verification | Pending |

V61 adds read-only local filtering of the existing catalogue. No new server calls, stake changes, odds changes, autoplay, recommendation ranking, or payment features. Existing routes remain authoritative. Android debug version set to 61.0.0. Existing CI workflows expanded to include this branch; existing tests and acceptance criteria retained.

Local verification: `node --test tests/nextgen-catalogue.test.mjs` (5/5), `node --check` for catalogue and e2e scripts passed. Browser fixture could not launch locally because /usr/bin/chromium points to a missing executable; actual phone/desktop browser assertions were added to the existing GitHub Actions e2e script. APK and emulator verification pending.

Active work: V66-V70 (Claude, user-requested 2026-12-19). ChatGPT has not committed since 0107dca. Coordinate here before any overlapping changes. Preserve nonredeemable social coins, server outcomes, transaction integrity, responsible play, accessibility, and true net-win presentation. No claims of cinematic fidelity or performance without measured evidence.

2026-12-18: V61 exact-commit CI passed browser/server e2e, Android build, emulator, reel maths, economy, ledger and responsible-play tests. V62 adds expandable settled-spin text (stake, return, net, reel symbols and bonus details), using only server response. Targeted browser assertions and cabinet styling remain pending. No protected branch changes.

2026-12-18: V62 exact implementation head 7ad78faf5b6704bc1edc7662266bc12ffcc36204 passed both Android workflows (50215400110, 50215400147), including the targeted settlement browser assertions. V63 begins with distinct static cabinet trim and narrow-screen HUD layout; visual quality remains unmeasured.

2026-12-18: V63 artwork implementation e3619b52ea233897faa62566fd29c01f3efb3b35 passed both workflows (50238152161, 50238152063). V64 roulette history accessibility implementation e8600b90949b1224a786fa7f03d403f6d0abc3f9 passed both workflows (50246232107, 50246232122); V64 remains pending additional table presentation and targeted tests. No visual performance measurement claimed.

2026-12-18 (Claude): merged verified V60.1 (nextgen/v51-v60) into this branch so V70 consolidates it (lobby entrance, lobby scene battery cap, table felt fixes, roulette camera, release workflow). Only conflict was versionName; kept 61.0.0 / code 61.
V62 reel realism (Claude, files: assets/nextgen/reels/engine.mjs, scenes.mjs, tests/nextgen-reel-physics.test.mjs): reels drawn as lit drums (cylinder projection, strip seams, shading), continuous strip that rolls into the server grid with one fixed speed profile, start kick and stop settle, motion blur. Fairness unchanged: same profile every spin, fixed filler cycle, stop exactly on the server grid (unit-tested). Local: node tests 17/17, ng games browser e2e 290 PASS / 0 FAIL. ChatGPT keeps V64 (tables); Claude is not editing table files.

2026-12-18 (ChatGPT, user-requested slot artwork pass, alongside reel physics): five original rendered 768x768 transparent WebP symbol atlases, 1,062,512 bytes total, replacing the basic vector symbols in live reels when loaded. Fixed ID mapping; the classic blank stays blank; WILD/BONUS/VAULT labels are drawn for clarity. Per-game lazy load, cached sprites invalidated on successful load, fallback vectors on failure. Only artwork integration, app lifecycle hook, and tests changed; engine/scenes, game math, ledger, and V64 table work untouched. Local nextgen-reels tests 6/6, syntax checks passed. Added browser e2e atlas-ready assertions for all five games. CI and device screenshot review pending; no milestone completion or measured performance claim.
CI: 34bf850 (reel drums) Android debug 50308887100 and emulator 50308887165 passed; 5936834 (Crystal Slots/Megaways drum lighting, assets/nextgen/reels/drums.css, sw cache v19) Android debug 50309609829 and emulator 50309609840 passed. ChatGPT's 0107dca premium symbol art renders correctly on the drums (checked by screenshot, mid-spin and at rest).
Next (Claude): V65 audio (mechanical reel, roulette ball and card/chip sounds, outcome-true cues). Files will be listed here before editing. ChatGPT keeps V64 tables.

2026-12-18 (Claude) V65 audio part 1 — physical sound models. Files: assets/audio/physical.mjs (new), assets/audio/crystalAudio.js, assets/audio/casinoAudio.js (ALIAS), assets/nextgen/reels/audio.mjs, assets/nextgen/reels/app.mjs (spinStart passes reel count; one line), tests/audio-physical.test.mjs, tools/test_audio_render.mjs, CI android-debug.yml, sw cache v20. casino.js untouched (ChatGPT V64).
- Chips, card deal/flip, roulette ball, ball settle and keno balls are modal/friction models (synthesised, original, no downloads) on the existing sfx bus, so mute, effects volume and hidden-tab/Android pause still apply.
- Roulette follows the wheel animation's fixed 5.2 s timeline (roll, deflector, pocket bounces, rattle) — same every spin, never outcome-dependent; a unit test guards that casino.js still uses that timeline.
- Each next-gen slot has its own reel motor and brake (mechanical, stone, glass, felt, turbine); motor stops with the last reel and on pause.
- Measured (OfflineAudioContext render in Chromium): all sounds audible, peak <= 0.13 (no clipping), silent afterwards; roulette impacts on the timeline; motor silent after last stop; muted host renders nothing; net loss silent; partial return 0.048 peak vs net win 0.156.
- Local: node tests 24/24, audio render 16/16, ng games e2e 305 PASS, tables e2e 82 PASS, all 0 FAIL.
Next (Claude, V65 part 2): Settings — separate ambience volume and game-sound identity check on device; CI evidence below once green.
CI for V65 part 1: 8b51973 Android debug 50345101547 (incl. 24 unit tests and the audio render checks) and emulator 50345101351 passed. On the way: 50341562096 failed because the new audio test needed the playwright-core fallback (fixed 7f87d28); 50342877080 hit an intermittent lobby-entrance test fault (forced tap on a card under the fixed tab bar) - test now taps mid-screen and asserts the card is the hit target (stricter).

2026-12-19 (Claude) V65 part 2 — independent volume controls and distinct game sounds. Files: settings.js (ambienceVolume, ambienceGain), index.html (three Settings volume rows), app.js (bindSettings volume wiring only), fx.css (volume row style), assets/audio/casinoAudio.js and assets/nextgen/reels/audio.mjs (live ambience level), assets/audio/physical.mjs (Underworld motor), tools/test_audio_render.mjs, tools/test_settings.js, CI android-debug.yml (now also runs tools/test_settings.js), sw cache v21.
- Settings now has Effects, Music and Ambience volume sliders on every device (the header sliders are desktop-only). Effects/Music share the header's saved values; Ambience volume (default 40 = mixed level, 0 silent, 100 = 2.5x) applies live to the table room tone and each slot's atmosphere, still under the Music volume and mute.
- Measured identity check: each slot's spin + five stops rendered offline, 12-band spectra compared. It found Pharaoh's Fortune and Underworld Empire too alike (distance 0.11 of 1); Underworld was redesigned (film-projector reel clatter, upright-bass pluck + brushed snare on stop). Closest pair now ~0.3; the test requires >= 0.2.
- Local: node tests 24/24, settings tests ok, audio render all PASS (incl. phone Settings checks), ng games e2e 305 PASS, lobby entrance and idle render PASS, 0 FAIL.
- Not done: listening on a physical Android device (no device in this environment); the emulator CI covers install/launch only.

2026-12-19 (Claude) Graphics overhaul (user request, all slots and tables), one game per commit with before/after screenshots in docs/v70/screens/{before,after}.
- Lucky 777 rebuilt (assets/nextgen/reels/scenes.mjs lucky777 only; engine.mjs: theme windowSide + L.paylines/L.rowY; app.mjs: stage.paylines from server rules): chrome cabinet with mirror reflections and brushed grain, chrome pillars, backlit sunburst marquee glass with enamel lettering, socketed bulbs with bloom, deep chrome reel bezel with numbered payline lamps generated from the server's LINES_3, front-glass reflection. ChatGPT's symbol art and V63 DOM header unchanged.
- Order: Lucky 777 -> other four slots -> tables. Tables are ChatGPT's V64 area: Claude will list exact files here before editing any table visuals.


2026-12-19 (Claude) Graphics overhaul, part 2: Reactor X and all table games.
- Reactor X rebuilt (scenes.mjs reactorx only, 232119b): riveted steel bulkheads, coolant pipes with bolted flanges, glass containment vessel with a plasma core, tesla terminals, chamfered steel window frame with bolts and LEDs; plasma motion and arcs only on ambient budgets; reel-height readouts kept on digital displays.
- Tables (files: assets/nextgen/tables/tables.mjs, assets/nextgen/tables/tables.css, tools/test_tables_e2e.mjs, tools/bench_graphics.mjs (new), sw.js cache v22, CI android-debug.yml runs the benchmark). casino.js, game logic and server maths untouched.
  - Every felt is cut to its table's shape (kidney blackjack/three-card, oval baccarat, rectangular cabinets) and framed by a painted padded rail: tube-shaded leather with saddle stitching and grain, or a metal bezel for video poker, mines and keno.
  - Blackjack has a dealer chip float and card shoe; Casino War a shoe.
  - Each game has its own room: walnut salon with sconces and mirror (blackjack), velvet privee with chandelier (baccarat), war room with campaign map (war), art-deco arches (high card), poker room with green pendant lamps (three card), arcade row with neon (video poker), riverboat portholes (dice), crystal cave (mines), lantern hall (scratch), wall keno board (keno), grand salon with arched windows (roulette); perspective casino carpet per room.
  - Crystal Mines: faceted slab tiles, opened slabs, and a drawn mine replacing the emoji. Dragon Scratch: gold foil panels, printed ticket with a painted symbol for each server symbol (dragon, orb, fire, scale, pearl, claw). Lucky Dice: pips instead of digits (digit kept as aria-label). Keno: brass ball cabinet.
  - All static bitmaps: idle tables request 0 frames/s (measured).
- Tests: node unit 24/24; tables e2e 94 PASS / 0 FAIL (new: dice pips equal the server value and keep an aria-label; mines tiles painted and the mine is the drawn object; every scratch panel prints the server's symbol; rounds settle to the server balance); next-gen slots e2e passed.
- Measured (tools/bench_graphics.mjs, headless Chromium, 412x915 @2x, 4x CPU throttle; docs/v70/bench/): slot script time per spinning frame before/after, High: Lucky 777 1.7/4.1 ms, Pharaoh 2.2/2.5, Crown Jewels 1.5/2.3, Underworld 1.8/2.5, Reactor X 3.5/3.4 (all far under a 16.7 ms frame). Low presets still request 0 frames/s at rest. Table felt bitmaps paint once per table in 19-74 ms (before: 14-78 ms), rooms 2-16 ms. Not measured on a physical device. Roulette 3D wheel was not loaded in the benchmark (CDN blocked here), so its numbers are the SVG fallback.
- Screenshots: docs/v70/screens/{before,after}/ (slots) and docs/v70/screens/{before,after}/tables/.
- CI on eeeef23: Android debug APK 50430490505 and emulator 50430490566 passed (232119b: 50428038471 / 50428038457 passed). CI benchmark (runner, no throttle): slot script time per spinning frame at High 0.4-0.8 ms (worst 2.1 ms); Low slots and all static tables request 0 frames/s at rest. Roulette's 3D wheel (unchanged V60 code, loaded in CI) renders 60 frames/s at rest on High.
- CI reliability: actions/setup-java now caches Gradle dependencies (cache: gradle) in both Android workflows. Three runs failed this week only because Maven Central answered HTTP 429 (50427158470, 50427301341, 50426214861).

2026-12-19 (Claude) V66 network recovery and replay protection. Files: server/ledger.py (settle_round play_id reservation; check_play_id; record_play_response; side games record every settled action, not only finished hands), server/app.py (/api/spin replay), app.js (playApi: play_id + one retry with the same id + balance resync; classic spin uses it), casino.js (api(): paid /api/side/* actions use playApi; one function only), tests/test_replay_v66.py (new), tools/test_network_recovery.mjs (new), android-debug.yml.
- Gap found and fixed: classic/Megaways /api/spin had no replay guard, so a retried request could be charged twice; table clients never sent play_id; multi-step table actions (deal, hit, mines pick) were not recorded, so a retried deal was refused instead of replayed.
- Local: test_replay_v66 8/8; reelgames 18/18; play verification, economy, ledger integrity, responsible play, customs OK; node 24/24; network recovery e2e (reply dropped after the server settled: same play_id retried, exactly one settlement, HUD equals server; offline: no coins moved, player told) PASS; ng, tables, audio e2e PASS.
- Legacy server/test_*.py (not run in CI): 17 failures, identical before and after this change (play billing, edition policy, playtime route classification, v13 club hook, v22 lobby, a statistical war edge test). Recorded as a known limitation, not introduced here.

2026-12-19 (Claude) V67 device performance and WebView compatibility. Files: assets/graphics/roulette3d.js (render loop sleeps when idle; markDirty wakes it), assets/v23/quality.css, assets/v21/tables.css, assets/customs/skins.css (:is() expanded to plain selectors), tools/expand_is.py (new), tools/test_roulette_3d.mjs (new), tests/webview-compat.test.mjs (new), sw.js cache v23, android-debug.yml.
- Roulette 3D wheel: measured 60 animation frames/s at rest before (an empty frame request every 16 ms, keeping the CPU awake on a still screen); 0.0/s after, at rest and again after a spin. Spin rendering unchanged (9.0 vs 9.5 frames/s under software GL locally, same before/after). Result shown is the server's number and the balance equals the server.
- Old WebView bug: 23 rules used :is(), which Android System WebView < 88 drops entirely (minSdk 26 devices can run such versions). That silently disabled the Low preset's shadow/filter removals, the v21 card-table styling and its reduced-motion rule there. Expanded mechanically; a test now fails on any new :is()/:where().
- Asset budgets (test): no shipped file over 1 MB; assets 20 MB of a 24 MB budget; no PNG over 200 KB outside launcher icons.
- Local: node 27/27; roulette 3D, tables, lobby, settings tests pass.

2026-12-19 (Claude) V68 accessibility and responsible-play pass. Files: index.html (brand link name; hero dots role group), casino.js (chip, roulette stats and Mines tile accessible names; hero dot aria-current), assets/v12/art.js (chip face text spacing), css/core.css (footer link contrast), server/templates/legal.html (brand link name), tools/test_a11y.mjs (new, axe-core 4 WCAG 2.0/2.1 A+AA), sw.js v24, android-debug.yml.
- Found by axe on 20 screens at phone size: header logo link with no name (every screen); Responsible play / Privacy / Terms footer links at 2.1:1 contrast (browser default blue on black); chip buttons whose spoken name did not contain their visible value (WCAG 2.5.3); 25 unnamed Mines tile buttons; invalid tablist on the home carousel; unnamed logo link on the legal and responsible-play pages.
- After: 0 violations of any impact on all 20 screens and the responsible-play page. Reduced motion: no endless animations on home, slots, Lucky 777, blackjack, keno. Responsible-play unit tests pass (limits, reminders, breaks unchanged).
