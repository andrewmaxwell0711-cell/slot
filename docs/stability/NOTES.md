# Pre-launch stability notes (2026-12-07, Australia/Perth)

Worktree `/workspace/slot-stability`, branch `fix/android-stability` from `android/capacitor` (1a0439d).
Not merged to main, not uploaded to Play. Built APK/AAB (same versionCode 1, for sideload QA only):
`/workspace/stability-qa/builds/crystal-casino-1.0.0-stability-release.apk` and `.aab`.

## Environment limits
- `/dev/kvm` is root:pulse-access; the box user cannot use hardware acceleration. The emulator ran only with
  `ANDROID_I_WANT_MY_TCG=yes -accel off` (software CPU, tens of times slower than a phone). Frame rates and
  "too slow" lobby fallback on the emulator are not phone figures.
- AVDs in `/workspace/android-avd`:
  - `api30` (Google APIs, GMS): background ANRs in `com.google.android.gms` aborted monkey at event 503. Unusable for long runs.
  - `d30` (AOSP default, API 30, 2 GB, 1080×2340, 2 cores, WebView Chrome 83.0.4103.120). Primary device run.
  - `d26` (AOSP default, API 26, 2 GB, 1080×2340): `com.android.webview` is installed but RELRO creation timed out under TCG
    (`WebViewFactory: No WebView installed`). The app stayed alive and showed Capacitor's "This app requires a WebView to work"
    screen. Not a substitute for a real API 26 phone with System WebView.
- API 34+ and a 720p AVD were not booted (memory: two TCG emulators already exhausted the 16 GB box).
- Stock WebView on these images is Chromium 83 (real phones update WebView). This is a worst-case old-WebView check, not current Play devices.

## Fixes (on this branch)
1. **WebView renderer death killed the app** (`MainActivity`). Capacitor's default `onRenderProcessGone` returns false, so when
   Android kills the renderer (OOM on a 2 GB phone with the 3D lobby, or a crash) the OS also kills the process — Play counts it
   as a crash. Fix: listener returns true and `recreate()`s the activity (budget: 3 restarts / 60 s). Commit `95467e0`.
   **Verified on d30:** `kill -9` of the sandboxed WebView renderer:
   - Before: `aw_browser_terminator: ... wasn't handed by all associated webviews, killing application` and the app pid died.
   - After: `CrystalCasino: WebView renderer gone (didCrash=false, restart 1/3)`; app pid unchanged; new renderer; home came back
     with the same guest identity.
2. **Shed the 3D lobby on critical memory.** `onTrimMemory` at `TRIM_MEMORY_RUNNING_LOW` (10) and above dispatches
   `cc-low-memory` into the page; `casino.js` disposes the hall and will not remount it for the rest of the session when
   level ≥ 15 (`TRIM_MEMORY_RUNNING_CRITICAL`). Commit `95467e0`.
   **Verified:** `am send-trim-memory` delivered 10 and 15 to JS (MODERATE/COMPLETE are rejected on a foreground process).
   Host Chrome: level 10 keeps the live lobby; level 15 hides the host, 0 canvases, and a later re-entry stays on tiles.
3. **Chrome 83 Syntax/Type errors** (WebView on the API 30 image). Uncaught on route changes from
   `Element.replaceChildren` in `assets/v14/crystalPreview.js` (also `cardRenderer.js`, `kenoRenderer.js`) and `??=` in
   `assets/v13/particles.js`. Replaced with `textContent = ""` and `if (start == null) start = now`. Commit `d5481a1`.
   **Verified on d30 WebView 83:** a full route pass (lobby, slots, roulette, all tables, profile/clubs/season/events, home)
   after the fix: 0 console exceptions.

## What was tested

### Host Chrome (SwiftShader, 412×915 @3× and 360×780, CPU ×4 throttle, local Flask + bundled `dist/`)
- Age gate, then 10 loops of 20 routes (lobby, all 14 games, profile, clubs, season, events, home), 12 slot spins,
  roulette, WebGL `loseContext` on the live canvas, Low graphics preset.
- **0 page errors, 0 console errors, 0 failed API requests** (after pointing the bundle at the local API).
- DOM nodes and listeners **flat from loop 2 to loop 10**: home 4750/192, lobby 4797/205, roulette ~5300/252, keno 4955/272.
- JS heap at home: 5.6 MB (loop 1) → 6.6 MB (loop 10), about 0.1 MB/loop, not unbounded. At most one live WebGL canvas.
- Context loss: the app logs "Graphics context lost; showing the 2D wheel" and falls back (by design).
  `WEBGL_lose_context` was then reported unsupported, so a 3D restore could not be confirmed in this Chrome.

### Android emulator d30 (release APK, then debug APK with WebView CDP)
- Launch, age gate, home, Games tab, settings. Manifest portrait lock: `user_rotation=1` did not change the 393×754 layout.
- Auto graphics on this 2 GB / 2-core image resolves to **Low**, so the 3D hall is skipped (tiles only) — correct Auto behaviour.
  Forcing Medium mounts the V15 lite hall (live after ~20 s on TCG). Background (HOME) pauses the page (`visibilityState=hidden`);
  the hall may then self-protect ("too slow") and fall back to tiles on this software GPU — not evidence of a phone leak.
- `dumpsys meminfo` (release, home, idle): app PSS **96 MB** (native heap ~33 MB, Java ~8 MB) + WebView renderer PSS **87 MB**
  ≈ **183 MB** together; device MemAvailable ~1.1 GB of 2 GB. With the lite 3D lobby forced on: app PSS **126 MB**.
- No `AndroidRuntime` crash in the app process on launch or during the route pass. System UI ANR dialogs on the emulator
  were System UI / GMS under TCG load, not `com.crystalcasino.app`.
- Monkey: 2500 events started on the Google APIs image; aborted at **event 503** because of a GMS persistent ANR
  ("System appears to have crashed"). Not rerun on AOSP (time/memory). Not an app crash.
- APK static: v2 signature verifies; upload-key SHA-1 `B1:E3:5C:C3:1E:DF:E1:D8:C1:4A:81:B9:79:E3:8A:0C:C9:BB:2C:74`;
  `allowBackup=false`; permissions INTERNET, BILLING, ACCESS_NETWORK_STATE; R8/minify on; portrait; target 37 / min 26.

### Android emulator d26 (min SDK, short launch only)
- Release APK installed; process started (TotalTime 3215 ms) and stayed alive. WebView RELRO timed out under TCG, so the
  UI was Capacitor's missing-WebView screen. No further API 26 UI testing was possible here.

## Skipped / still needs a real device
- Mid-range **phone** FPS, 3D lobby and roulette quality, thermal/jank, a long session, and memory after 30+ minutes of play.
- A device with a **current WebView** (not Chrome 83).
- API 26/27/29 phones that actually have System WebView.
- 720p and API 34+ (not booted here).
- Full Play pre-launch report (Firebase / Play Console) and a complete monkey run on a quiet, non-GMS or real device.
- Play Billing, first launch while Render is waking, notifications permission (Android 13+), and a Play-installed build.
- `am send-trim-memory COMPLETE` on a backgrounded app (foreground rejects it); low-memory lobby shed was confirmed in
  host Chrome and by dispatching levels 10/15 on the emulator.
- WebGL restore after a real GPU reset (not `loseContext` in SwiftShader).

## Risks
- The 1.0.0 AAB already offered for Internal testing does **not** include these fixes. A Play upload needs a **versionCode bump**
  and Andrew's sign-off; do not reuse versionCode 1 if that AAB was already uploaded.
- Auto/Low on 2 GB phones will hide the 3D hall (tiles remain). That is intended.
- Renderer-restart budget: more than 3 deaths in 60 s still kills the app (avoids a crash loop).
- TCG emulator System UI "isn't responding" dialogs are load artefacts and were not treated as app ANRs.
