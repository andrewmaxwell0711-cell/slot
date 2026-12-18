# Crystal Casino V60.1 — next-generation build

Social casino for entertainment only. Virtual coins have no cash value and cannot be redeemed. 18+.
Every game result is decided and settled by the server; the app only displays it.

This is a **debug-signed pre-release** from `nextgen/v51-v60`, built by CI only after the APK + browser e2e
workflow and the Android emulator smoke test passed for the same commit. The stable store build is still
V50 on `release/android-v28`, which is unchanged.

## New in 60.1.0
- **Lobby entrance.** The first time you open the Games lobby in a session, a pair of lacquered casino doors
  with a crystal crest swing open onto the game floor, with a soft door sound. Every visit, the section
  headings draw a gold underline and the game cards rise in one after another. It takes about 2 seconds,
  any tap finishes it, the doors never block a tap, and it is off for reduced motion, reduced effects
  and the Low graphics preset.
- **Lighter lobby background.** The lobby's animated background now redraws about 12 times a second on
  High (8 on Medium) instead of 60. On a phone-sized test page the idle lobby's main-thread time fell from
  58% to 28%, which saves battery while you browse games.
- Fixed: a tap on a game card while the cards were still rising could be lost.
- Version 60.1.0 (code 61); installs over 60.0.0.

## What's new since V50

**Five new slots (V53–V57), each with its own cabinet, artwork, scene and sound**
- **Lucky 777 Classic** — 3 mechanical reels, 5 lines, fruit/BAR/bell/seven symbols. RTP 94.55%.
- **Pharaoh's Fortune** — 5 reels, 10 lines, wild on reels 2–4, scatter-triggered free spins at ×3. RTP 95.00%.
- **Crown Jewels Progressive** — 20 lines, server-managed progressive: 1% of each stake goes to it, it is
  won with five natural crowns on a line, then reseeds at 500,000. A stake of 10,000 or more wins the whole
  amount; smaller stakes win the same share of it as their stake is of 10,000.
  RTP 94.00% base + 1.00% progressive. (Named "Crown Jewels" because the existing Crystal Slots jackpot is
  already called "Crystal Crown".)
- **Underworld Empire** — original neon-noir city, scatter pays and a vault pick bonus. RTP 94.96%.
- **Reactor X** — 6 reels whose heights change every spin (2–7 rows), up to 117,649 ways. RTP 94.93%.

All RTPs are exact values computed from the server's reel weights and pay tables, and shown in each
game's paytable. A spin carries a one-time ID: if the connection drops, the app retries once with the
same ID and the server returns the original result instead of charging again.

**Table and instant games (Phase 3)** — blackjack, baccarat, roulette, Casino War, High Card, Three Card
Poker, video poker, Lucky Dice, Crystal Mines, Dragon Scratch and Keno each now have their own painted
felt, rail material and room. Rules printed on a felt are checked against the server's rules in CI.

**Engine, audio, graphics (V58–V60)**
- Canvas2D reel engine with Low / Medium / High / Ultra budgets, adaptive render resolution, and no
  rendering while idle, hidden or in the background.
- Synthesised per-game audio on separate music and effects buses. Losing spins are silent; spins that
  return less than the stake get a neutral tick, never a win sound.
- Auto graphics picks Low, Medium or High per device. Low stops decorative loops across the app.
- Next-gen slots reduce effects on battery at 20% or less when not charging.
- Reduced-motion and reduced-effects settings are honoured everywhere.

## Measured
- Idle home screen (headless Chromium, software GPU): 130% → 20% browser CPU, 0 animation frames/s at Low.
- Android emulator (API 35, 2 cores, software GPU): app cold start 1.4–3.6 s (`am start -W`), still
  running and in front 30 s later. APK size about 24.9 MB.

## Install
- **Android:** download `crystal-casino-v60.*-debug.apk`, allow installs from your browser or file
  manager, and open it. Package `com.crystalcasino.app`, version 60.1.0 (code 61). It installs over an
  earlier debug build. Android refuses it over a Play Store install (different signing key): uninstall that
  first. Coins of a signed-in account are kept on the server; a guest session stored only in the app is lost
  on uninstall, so sign in first.
- **Browser:** unzip `crystal-casino-v60.*-web.zip` and serve it from the Flask server (`server/app.py`),
  or use the hosted site.
- Check downloads against `SHA256SUMS.txt`.

## Roll back to V50
- **On a phone:** Android won't install an older version over a newer one. Uninstall V60, then install the
  V50 build (`release/android-v28`, versionName 28.5.3). Signed-in coins and profile are kept on the server.
- **In the repository:** V50 is untouched on `release/android-v28` at `64ce03b2a69d961e230d8689e7492d62fb87a053`.
  Build it with that branch's `Android debug APK` workflow, or the signed AAB with `android-release.yml`.

## Known limitations
- Debug-signed. A Play Store release needs the Play keystore and the signed workflow, which runs only from
  `release/android-v28` or `internal-v33-*` tags.
- Underworld Empire is high-variance: about two-thirds of its return comes from the vault bonus, so most
  base-game spins return little or nothing.
- Battery-aware rendering uses the Battery Status API, which some browsers don't provide; the next-gen
  slots then simply use the chosen preset.
- The emulator test uses the AOSP system image, without Google Play services.
- Slot audio is synthesised in the app rather than recorded; there are no separate audio files.
- The visuals are original Canvas2D painting and CSS, not 3D-rendered or film-quality art.
