# Crystal Casino V70 — next-generation build

Social casino for entertainment only. Virtual coins have no cash value and cannot be redeemed. 18+.
Every game result is decided and settled by the server; the app only displays it.

This is a **debug-signed release** from `nextgen/v61-v70`, built by CI only after the APK + browser e2e
workflow and the Android emulator smoke test passed for the same commit. The stable store build is still
V50 on `release/android-v28`, which is unchanged. The V60 releases (v60.0.0, v60.1.0) are also unchanged.

## New in 70.1.0

**Underworld Empire becomes an interactive story slot**
- It now has its own lobby category, **Story Slots**.
- A first visit plays the 60-second trailer, then the Boss's scene. Skip, Mute, Replay and Close are always on
  screen; with reduced motion on, nothing plays by itself (still frame, transcript and a Play button).
- Branching scenes built from the owner's cinematic clips: the Boss (with subtitles), the Underground Club and
  the singer's stage performance, the vault and the getaway. Chapter buttons under the reels reopen any scene.
- Story choices make no server calls and change nothing about any result.
- **Vault bonus:** when the server awards it, the vault clip plays and you pick one of three deposit boxes.
  Only your box opens and shows the server's prize; the screen says every box held the same prize, and the
  other boxes stay closed (no "you could have won" reveal). The balance always equals the server's.
- The full-quality trailer files (portrait and landscape, MP4 and WebM) are attached to this release.

**Slots**
- The five next-gen slots have rebuilt cabinets based on the owner's reference designs.
- Reactor X has its own electric sound (charging buzz while spinning, a zap on each reel stop), so no two
  slots sound alike in the measured audio check.

**Fixes and tests**
- The story header wraps on 360 px phones so Close never leaves the screen during playback.
- The blackjack replay test handles the insurance offer and natural blackjacks exactly (the server was right).
- The audio identity check is now fully repeatable; the lobby entrance test waits for the entrance to finish.
- Version 70.1.0 (code 72); installs over 70.0.x. The APK is about 5 MB larger because of the in-app videos.

## New in 70.0.1
- **Fixed: the bet + button was half hidden on phones.** On Crystal Slots, Dragon's Gold, Pharaoh's Sun and
  Neon, four or five meters shared one row, so the bet buttons spilled out of the BET box and the + sat under
  the WAYS (or TOTAL BET) box. On screens up to 820 px wide the bet controls now have their own row, keeping
  their 48 px touch size. Also fixed in 25-lines mode on tablets.
- A new CI test checks every bet button in those four games, in both modes, at 360–768 px wide: inside its
  box, the element a tap at its centre hits, at least 44 px, on screen, and SPIN on screen.
- Version 70.0.1 (code 71); installs over 70.0.0.

## New in 70.0.0

**Slots (V62–V63)**
- Every slot's reels now look and move like physical drums: curved shading, a highlight, shadowed edges,
  a small kick-back, a continuous strip and a braking stop with overshoot. This applies to the five
  next-gen slots and to Crystal Slots, Dragon's Gold, Pharaoh's Sun and Neon.
- The five next-gen slots each have a rebuilt cabinet and scene: a chrome and enamel cabinet for Lucky 777,
  a lamp-lit temple for Pharaoh's Fortune, a gem vault for Crown Jewels, a rainy neon street for
  Underworld Empire and a reactor hall with arcing plasma for Reactor X.
- Every reel uses the same speed and stopping motion on every spin, whatever lands. Unit tests check that
  each reel stops exactly on the server's result. With reduced motion on, the reels don't scroll.

**Table and instant games (V64)**
- All 11 table and instant games have their own room, shaped table, rail and equipment (card shoe, chip
  tray, discard holder), drawn once when the table opens.
- Crystal Mines has crystal tiles and a drawn mine instead of an emoji; Dragon Scratch has gold foil
  panels over painted symbols; Lucky Dice shows real pips (screen readers still announce the number).
- Browser tests check that the dice, mines and scratch graphics show exactly the server's result.
- The roulette wheel is viewed from a standing player's height, with lacquered pockets and corrected colour.

**Audio (V65)**
- Synthesised, outcome-true sounds: clay chips, card slides, a roulette ball that rattles and settles on
  a fixed timeline that doesn't know the winning number, and per-cabinet reel motors.
- A net loss is silent; a partial return gets a quiet neutral tick; only a net win plays a win sound.
- A browser test renders every sound and checks levels, silence after stopping, and mute.

**Reliability (V66)**
- Every paid action (slot spins and every table action, including blackjack hits and Mines picks) carries
  a one-time play ID. If the connection drops, the app retries once with the same ID; the server returns
  the original result instead of charging again. If the retry fails, the balance is refreshed from the server.
- Going offline charges nothing and says so.

**Performance and WebView (V67)**
- The 3D roulette wheel stops drawing when nothing moves (was 60 frames a second while idle).
- CSS that older Android WebViews (Chrome < 88) silently ignored has been rewritten.
- CI enforces asset budgets: no file over 1 MB, assets under 24 MB, no oversized PNGs.

**Accessibility (V68)**
- An axe-core WCAG 2.0/2.1 A and AA audit of 20 screens now finds 0 violations and runs in CI
  (fixed: chip names, Mines tile names, roulette stats label, brand link names, footer link contrast).
- With reduced motion on, 5 checked screens run no endless animations.

**Release checks (V69)**
- The emulator test now also fails if the installed app's versionName differs from the build, or if the
  WebView logs an uncaught JavaScript TypeError, ReferenceError, SyntaxError or RangeError.
- The release workflow checks the built APK's package name, versionName and versionCode before publishing.

70.0.0 was version code 70; it installs over V60 debug builds.

## Measured
Headless Chromium at phone size, 4× CPU slowdown (`tools/bench_graphics.mjs`, files in `docs/v70/bench/`):
- Next-gen slots on High, script time per spinning frame (before → after the graphics rebuild):
  Lucky 777 1.7 → 4.1 ms, Pharaoh's Fortune 2.2 → 2.5 ms, Crown Jewels 1.5 → 2.3 ms,
  Underworld 1.8 → 2.5 ms, Reactor X 3.5 → 3.4 ms. A 60 fps frame is 16.7 ms.
- Idle tables and idle slots on Low: 0 frames drawn. Idle 3D roulette: under 2 frame requests a second.
- Table backgrounds are painted once on opening, in 19–74 ms.
- On the CI runner without throttling: 0.4–0.8 ms per spinning frame.

None of this was measured on a physical phone.

## Install
- **Android:** download `crystal-casino-v70.*-debug.apk`, allow installs from your browser or file
  manager, and open it. Package `com.crystalcasino.app`, version 70.1.0 (code 72). It installs over earlier
  debug builds. Android refuses it over a Play Store install (different signing key): uninstall that first.
  Coins of a signed-in account are kept on the server; a guest session stored only in the app is lost on
  uninstall, so sign in first.
- **App Bundle:** `crystal-casino-v70.*-debug.aab` is a debug-signed bundle for testing with bundletool.
  It can't be uploaded to Google Play.
- **Browser:** unzip `crystal-casino-v70.*-web.zip` and serve it from the Flask server (`server/app.py`),
  or use the hosted site.
- Check downloads against `SHA256SUMS.txt`.

## Roll back
- **To V60:** uninstall V70 (Android won't install an older version over a newer one), then install the APK
  from the v60.1.0 or v60.0.0 release.
- **To V50 on a phone:** uninstall, then install the V50 build (`release/android-v28`, versionName 28.5.3).
  Signed-in coins and profile are kept on the server.
- **In the repository:** V50 is untouched on `release/android-v28` at
  `64ce03b2a69d961e230d8689e7492d62fb87a053`. Build it with that branch's `Android debug APK` workflow, or
  the signed AAB with `android-release.yml`. V60 is on `nextgen/v51-v60`.

## Known limitations
- Debug-signed. A Play Store release needs the Play keystore and the signed workflow, which runs only from
  `release/android-v28` or `internal-v33-*` tags.
- The slots and tables are drawn with Canvas2D. Only the roulette wheel is 3D (three.js).
- Performance figures come from headless Chromium and the Android emulator, not a physical device.
- Audio is synthesised in the app, not recorded.
- Underworld Empire's scene has no human characters; blackjack's card-dealing animation is unchanged.
- Underworld Empire is high-variance: about two-thirds of its return comes from the vault bonus.
- Some older server test files (`server/test_*.py`) are not run in CI and have known failures that
  predate V61; the suites CI runs all pass.
- The emulator test uses the AOSP system image, without Google Play services.
