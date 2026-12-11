# Release checklist

Nothing is ticked unless it was actually verified. The pack's manual gates stay open until a person performs them on real
devices / production-like infrastructure. Automated notes below are evidence only for the stated scope.

## Manual release gates (not yet performed)
- [ ] Verify all V2–V13 integrations and asset licences; no missing resources or duplicate render loops.
- [ ] Test all 37 roulette outcomes against server results, including zero and correct colour.
- [ ] Verify slots, cards and Keno match server outcomes; hidden cards are not exposed early.
- [ ] Test concurrent requests, retries, duplicate submissions, insufficient funds, ledger reconciliation and interrupted sessions using isolated test accounts.
- [ ] Verify authentication, authorisation, CSRF protection where applicable, input validation, rate limiting, secure cookies and secret handling.
- [ ] Test Android Chrome, iOS Safari, desktop browsers, portrait/landscape, keyboard navigation and reduced motion.
- [ ] Test WebGL loss, SVG fallback, slow network, offline and audio mute. Never allow offline wagering.
- [ ] Measure FPS, memory and load times on real devices; confirm asset cache excludes private responses.
- [ ] Confirm backup restoration, HTTPS, production logs and rollback procedure.
- [ ] Review applicable legal, age, licensing and distribution requirements before public release.
- [ ] Andrew's sign-off before any production change or deploy.

## Automated checks completed (notes, not sign-off)
Run on branch `graphics/roulette-premium`, 2026-12-05 (AWST), local gunicorn on 127.0.0.1:8765 with a throw-away SQLite DB. Headless Chrome
used software GL (SwiftShader), so frame rates are a floor and are not a substitute for real-device measurements.

- `python3 tools/check_release.py` — required files, Python AST, `node --check` on root scripts and ES modules, index.html local
  references, banned labels, manifest/maskable icon, sw.js guards (never `/api/`, never Authorization, GET only), no bare `three`
  imports, no committed secrets: passed.
- `python3 tools/smoke_release.py http://127.0.0.1:8765 --pwa` — GET-only, local server, not production: all paths passed
  (including `/sw.js` no-cache + scope header, manifest and the three icons).
- Roulette (headless, Low preset, one spin): server number 20 = result badge 20 = 3D pocket 20 = SVG pocket 20. This is one spin,
  **not** the 37-outcome gate above.
- Audio: context unlocks on a user gesture, mute silences all voices, a hidden tab suspends the context and visibility resumes it,
  ambience defaults to off, none of the 8 cue names throws, and no page errors during the run.
- Lobby 3D: mounts on desktop and 390×844 with the 14 static tiles still present; no canvas and the host stays hidden on
  Low preset, reduced motion, save-data and with WebGL disabled; the canvas is removed on leaving the lobby.
  Software-GL frame rate on the lobby page: ~14 fps desktop (~17 fps with the 3D off), 53 fps at 390×844. Real-device fps is still open.

## V12 art pack (automated notes)
- Crystal flat (V12) is selectable in Settings (Automatic / Premium / Crystal flat). Automatic = Premium, except Save-Data and the Low
  preset use Crystal flat. Verified headless: normal -> premium, Low -> flat, Save-Data -> flat, explicit Premium beats both.
- Blackjack: the hidden dealer card renders as the shared back in both styles (checked in the DOM); no face URL is present for it.
- Premium image failures fall back to the V12 equivalent once per image (verified by blocking ruby/emerald/chip/back requests).
- Not verified: real-device look, a 37-outcome/paytable sweep in flat mode (art only; server ids and paytables untouched).

## V13 animation pack (automated notes)
- Wired only where fx.js had no equivalent: gem spin on winning gem symbols (slots, only when that spin paid more than the total bet),
  a small particle burst on a table round that paid more than the stake, and a back->face flip for the blackjack hole card once the server
  has revealed it. Reel spin, card deal arc, chip toss and view fade stay with fx.js (not doubled).
- Headless: 8 blackjack hands (hole card hidden before stand in all 8; flip fired 8/8; server cards == DOM; 1 net win -> 1 burst, 7 losses -> 0);
  gates (loss, push, below-stake, NaN, no bet) all refuse; slots classic + megaways, desktop + mobile: gem spin only when payout > bet,
  sub-stake wins never spin; mid-animation navigation leaves 0 canvases and 0 host classes; reduced effects = no burst, face untouched;
  rejected API call (6 taps) = no animation, error toast, deal button usable again; 8 rapid taps after recovery = one hand; hidden tab = nothing starts.
- Not verified: real-device smoothness, long auto-play sessions.

## V14 3D gem showcase (automated notes)
- Decorative 3-drum preview under Crystal Slots only (Crystal theme). aria-hidden; the reels, meters and message strip stay the accessible result UI.
- Shared three@0.170.0 +esm URL (not a second Three copy). Unknown symbol names use neutral charcoal, never the pack's "default to diamond".
- setSymbols only after the server result is on the reels, and only when that spin paid more than the total bet (headless: mid-spin last=[] always; a 3× Rose Quartz line of 360 coins on a 500-coin spin did not keep colours unless the spin's total win exceeded the stake — desktop win meter 3,940; mobile 1,120).
- Skipped (no canvas, host hidden, controls remain) on Low, reduced motion, Save-Data, Settings off, Dragon/Pharaoh/Neon themes, and no WebGL. Disposed on leaving to the lobby or roulette (0 V14 canvases; the lobby or wheel may then mount, never together).
- Phone Auto/Medium cap: 390×844 mounted at quality medium. Rejected /api/spin: no colours, "Failed to fetch" toast, Spin still present.
- Not verified: real-device fps or a long auto-play session.

## V16 roulette CSS (automated notes)
- Hand-merged into css/tables.css (end of the roulette section); the pack's install.py was NOT run (it appends to root styles.css, the noscript fallback only).
- Merged: dark-on-white focus ring for felt cells (global gold ring kept), portrait felt rows 24-28px -> 30px, chip arrows and view tabs 44px on coarse pointers, disabled-control styling. Action buttons, chips and number gradients were already at or beyond the pack.
- Skipped on purpose: `.rl-table.felt-table` green background with !important (replaces the V6 hall/marble table), `.wheel-stage` rotateX(43deg) + perspective + aspect-ratio and `.wheel-face` drop-shadow (would change the SVG fallback geometry and flatten the 3D stack), `.bowl-ring` conic wood background (rings are borders on transparent discs, a background would paint an opaque disc over the wheel), `#rl-spin` flat gradient and `.actions-row` rules (the V6 bottom bar replaces them), the pack's 2-column desktop `.roulette-wrap` (V6 puts the wide 3D wheel above the board), and number-button gradients (V6 already has equivalents with better contrast).
- Headless (software GL): desktop 1280x900, 390x844 portrait, 844x390 landscape, reduced motion, and no-WebGL SVG fallback: all nine bet kinds placed, server number = badge = 3D pocket = SVG pocket = last-number ring = history, one /api/side/roulette call per spin even with repeated taps, history grows, canvas removed on leaving and re-mounted on return, no horizontal overflow.

## V15 cinematic casino environment (automated notes)
- assets/graphics/cinematicLobby.js replaces the V9 lobby mount in casino.js (V9 `lobby.js` stays: shared skip rules, Three URL, and the fallback if the V15 module fails to import). Never both at once; one WebGL context on the lobby page (checked: 1 lobby canvas, the only other canvas is the 2D sparkle layer).
- The V15.1 pack (assets/v15 in the notes folder) was reviewed and NOT mounted via index.html: it loads a second Three copy (build/three.module.js), has 6 stations not 14, no Low/reduced-motion/Save-Data/no-WebGL skip, no phone cap, no gpuRecovery, and its own MutationObserver mount would run beside this lobby. Taken from it: marble veins, burgundy velvet wall, ivory plinths, ring chandeliers with crystal drops, eased look-at camera, reset-view button. Everything else is new (14 rooms, mirrored floor / env-map reflections, dealers, transition, explore mode, profiles, skip/fallback/dispose).
- Profiles: full (desktop High/Ultra: mirrored floor, light shafts, point light, AA, 33 ms frame cap) degrades to the lite look if it cannot hold ~13 fps, then to the tile grid; lite (Medium and all phones; Ultra preference on a phone resolves to Medium): env-map sheen, no mirror, 45 ms frame cap, no explore control ("Tap a room").
- Rooms click/tap -> short dolly (0.6 s, hard stop 0.8 s) -> router. Any pointer press, Escape, Enter or Space skips it. Tile-grid clicks navigate immediately (no cinematic). No server call is made or waited on by the lobby.
- Explore (desktop, fine pointer only): button, drag to look, W A S D, E opens the room in front, Esc stops; radius clamped inside the atrium. Keyboard / screen-reader use stays on the tile grid; the canvas host is aria-hidden.
- Dealers: faceless stylised figures, breathing/sway only, never deal or show cards or results; no cash, win or jackpot imagery or text (checked statically and in the DOM text).
- Headless (software GL, so fps are a floor, not a device figure): desktop full 7.9-8.5 fps (default protection steps down to lite at ~22 fps), desktop medium 18-19, 390x844 19 (page 41), 844x390 10. Route test: all 14 rooms reached by click (desktop) and tap (phone) with dolly 601-730 ms; skip by Esc/click lands in ~1-5 ms; failsafe fires at 0.8-0.9 s with frames frozen.
- Not verified: real-device fps, real GPU reflections quality, long sessions, screen-reader pass of the Explore button.
- sw.js cache name bumped to crystal-graphics-v8.

## V17 remaster pack (hand-merged, NOT installed)
- `install_v17.py --apply` was not run. The dry run targets the real `index.html` (not a stale root styles.css) but `--apply` would overwrite 7 live files (`audio/casinoAudio.js`, `graphics/{gpuRecovery,lobby,mobileEngine,performanceEngine}.js`, `v14/{render.css,renderer.mjs}`; `lobby.js` exports `THREE_URL`/`lobby3DSkipReason` that the V15 cinematic lobby needs), inject its own tags and add an "Explore 3D casino" button that mounts a second WebGL room with a second Three copy.
- Merged: only the phone lobby grid (2 columns between 341px and 600px, `css/lobby.css`; 1 column at 340px and below as before). Everything else in `remaster.css` is already matched or exceeded by the live css/*.css; its roulette rules are the V16 pack again and would break the wheel.
- Not merged: v17 integrate.mjs, v15 environment.mjs, pack audio panel (duplicates Settings sound controls), releaseMonitor/master modules.
- sw cache bumped to crystal-graphics-v10. Static test: server/test_v23_v17_remaster.py.

## V19 Advanced Roulette (adapted, pack CSS/JS mounted)
- Copied `assets/v19/roulette.css` and `assets/v19/roulette.mjs`; tagged in `index.html` after the last live stylesheet (there is no V17 remaster.css — V17 is the phone lobby grid in `css/lobby.css`). Script is after `casino.js`.
- Pack selectors match the live V6 table and the SVG fallback (`.rl-table.felt-table`, `.wheel-stage`, `.bowl-ring`, `.felt-eu`, gradient ids `rlWood`/`rlBrass`/…). The pack CSS was written for an older two-column CSS-tilt wheel: `rotateX(40deg)`, new perspective/aspect-ratio, bowl-ring fills, hall-photo-covering `!important` table background, `#rl-spin` restyle, 34px felt rows. Those rules are omitted so the V6 3D wheel, SVG `rotateX(48deg)` fallback, circular spin button and compact felt stay intact.
- The pack JS only recolours SVG stops when the stop count matches; live gradients have 4–9 stops vs the pack's 2–3, so it is a no-op on the live wheel (and never touches the 3D textures, rotor or payouts). MutationObserver is childList-only, once-per-SVG via WeakSet.
- sw cache bumped to crystal-graphics-v11. `/assets/` is already network-first cached; no separate precache list.
- Static test: server/test_v24_roulette_v19.py.

## V20 slot presentation pack (adapted)
- Copied `assets/v20/slots.css` and tagged in `index.html` after the V19 stylesheet. CSS only; no JS, no spin/payout changes, no V17 remaster.css.
- Selectors match live `.reels-frame` / `.mw-frame`. The pack does not target `.cabinet`, so Crystal / Dragon / Pharaoh / Neon cabinet identity is unchanged. The gold reel-window bezel is kept (it polishes the V6 gold double frame and looked better on every theme, including Neon).
- `.reel::after` only restyles the existing vignette; it does not collide with `.symbol.hi::after` or `.symbol.win::before`.
- Omitted: idle symbol drop-shadow (would override ruby/jade/sapphire hue-rotate skins) and `.mw-mult` (keeps the live 3D free-spin badge). Dim rule skips `.shatter` and does not use `!important`.
- sw cache bumped to crystal-graphics-v12. Static test: server/test_v25_slots_v20.py.

## Weekly Club Leagues (feature/club-leagues) - before merging
- [ ] Andrew has signed off the live schema change in `docs/migrations/2026-12-07-club-leagues.md` (6 tables + `ledger_league_reward_once`). Merging creates them on first boot because `ALLOW_SCHEMA_MIGRATE=1` is set.
- [ ] Take a database backup first (Render export / PITR).
- [ ] After deploy: open Clubs as a club member, play a round, confirm the League card shows tier and standings; confirm no console errors.
- [ ] First Monday after launch: confirm a finished week settles (promotion/demotion shown under "Last week's result") and a claim pays once.
- [ ] `sw.js` cache name conflicts with `graphics/v17` (both bump it); keep the higher number when merging.

## Release 1.0.1 (11 Dec 2026) - V25 / V26 / Leagues on Postgres
- V25 pack: `install_v25.py --apply` NOT run (it strips the live manifest link and injects 9 stylesheets + 5 modules incl. a second V19 roulette copy and the V17/V15 controllers). Hand-merged:
  - V21 `assets/v21/tables.css`: card-table polish; card rules skip `.art-flat` (keeps the V12 flat card art); dropped the phone rule that forced the video-poker hand onto one row (clipped the 5th card at 390px).
  - V22 dealer (`assets/v22/*`): card tables only (not roulette - the V6 3D wheel / V15 hall keep their own dealers), hidden at <=600px so Deal/Play/Fold stay above the bottom nav, image capped at 120px, Hide/Show remembered.
  - V23: `quality.css` + `engine.mjs` rewritten as a hook that mirrors the existing Settings > Graphics quality onto `html[data-crystal-quality]`; no second selector, no double import of V19 roulette.mjs, no V17 integrate.mjs.
  - V24: web install button (`assets/v24/mobile.{css,mjs}`), moved above the bottom nav and never shown in the Capacitor app (CC_NATIVE / Capacitor) or when already installed. Pack manifest and icons NOT used: the live manifest has the no-cash-value description and a maskable icon. Legacy v12-v15 / graphics / audio files in the pack NOT copied (live versions are newer or adapted).
  - Static test: server/test_v26_v25_pack.py.
- V26: `server/edition/` (fail-closed policy) + server/test_edition_policy.py. NOT imported by server/app.py; coin shop unchanged. Wiring it in needs CRYSTAL_EDITION on Render and is Andrew's call.
- Leagues on Postgres: the 48 league tests were run against a local Postgres 17. The concurrent-claim test deadlocked because `leagues.ensure_schema` ran CREATE ... IF NOT EXISTS (SHARE lock on ledger_entries) inside every spin/claim transaction. Fixed: on Postgres the hot path checks `to_regclass` for all league objects and skips DDL (boot still creates them). Test: server/test_leagues_pg_schema.py. Old-main schema -> release boot verified: 5 tables + ledger_league_reward_once created.
- sw cache: crystal-graphics-v13.

## Pre-launch stability (automated notes, 2026-12-07, not a device sign-off)
Run on branch `fix/android-stability` (from `android/capacitor` 1a0439d). Nothing was merged to main or uploaded to Play.
The box has no KVM, so Android emulators ran under TCG software CPU (slow, not a mid-range phone). Headless Chrome used SwiftShader.

- **Fixed:** WebView renderer death used to kill the whole app (`onRenderProcessGone` now recreates the activity, 3 restarts / 60 s).
  Critical memory (`cc-low-memory` level ≥ 15) disposes the 3D lobby for the rest of the session. Chrome 83-incompatible
  `replaceChildren` and `??=` were replaced so tables, Keno and the gem preview work on old WebViews.
  Verified: killing the renderer on an API 30 AOSP emulator no longer kills the app; host Chrome confirms the memory shed.
- **Host Chrome** (412×915, CPU ×4, 10 loops of all 14 games + lobby/roulette/settings): 0 console or page errors; DOM node and
  listener counts flat after loop 2; JS heap at home 5.6→6.6 MB; at most one live WebGL canvas. Context loss falls back to the 2D wheel.
- **Emulator API 30** (AOSP, 2 GB, 1080p, WebView 83): release APK launches, age gate and all routes render; Auto correctly
  skips the 3D hall on 2 GB; forced-Medium mounts the lite hall. Home PSS ≈ 96 MB app + 87 MB renderer. Portrait lock holds.
  Google APIs monkey run aborted at event 503 on a GMS ANR (not our process). API 26 AOSP image: APK installs and stays alive,
  but WebView failed to initialise under TCG (Capacitor missing-WebView screen).
- **Not a substitute for:** a real mid-range phone, current WebView, Play pre-launch report, purchases, or a long session.
  Full notes: `docs/stability/NOTES.md`.
