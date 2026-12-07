# Pre-launch stability notes (work log, 2026-12-07, AWST)

## Environment limits
- /dev/kvm is root:pulse-access, box user not in group => no hardware acceleration. Emulator runs only with
  ANDROID_I_WANT_MY_TCG=yes -accel off (single-threaded software CPU, ~20-50x slower than a phone).
- AVDs in /workspace/android-avd (ANDROID_AVD_HOME): api30 (google_apis, GMS noise: bg ANRs in com.google.android.gms made
  monkey abort at event 503 => unusable), d30 (AOSP default, API 30, WebView 83), d26 (AOSP default API 26, created not yet booted).
- Stock WebView on these images is Chromium 83 (real phones auto-update WebView, so this is a worst case).

## Findings so far
1. NATIVE (real): MainActivity never handled WebView onRenderProcessGone. Capacitor's client returns false => when Android kills
   the WebView renderer (OOM on 2 GB phones with the 3D lobby open, or a renderer crash) the OS kills the whole app: counted as a crash.
   Fix: listener returns true + recreate() (3 restarts / 60 s budget).
2. Host Chrome (SwiftShader, 360x780 @3x DPR, CPU x4 throttle, 4 loops through 20 routes incl. all 14 games, lobby, roulette):
   0 console errors / page errors / failed requests; DOM nodes and listeners flat from loop 2 to 4 (4746/191 at home, 5296/251 roulette,
   4793/204 lobby); JS heap 5.7->6.1 MB at home over 3 loops (~+0.15 MB/loop, ~noise); at most 1 live WebGL canvas at any time.
3. WebGL context loss on roulette => app logs "Graphics context lost; showing the 2D wheel" and falls back (by design).

## Emulator (AOSP API 30 x86_64 under TCG, WebView 83, 2 GB, 1080x2340)
- Release APK 1.0.0 (R8) installs and launches; age gate shows; home renders; no AndroidRuntime crash on launch.
- BASELINE BUG reproduced: `adb root; kill -9 <WebView renderer pid>` => logcat
  "aw_browser_terminator: Render process kill (OOM or update) wasn't handed by all associated webviews, killing application"
  and the app process dies.
- FIX VERIFIED (MainActivity.onRenderProcessGone -> recreate()): same kill => "CrystalCasino: WebView renderer gone
  (didCrash=false, restart 1/3)", app pid unchanged, new renderer started, home screen back with same guest identity.
