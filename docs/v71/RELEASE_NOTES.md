# Crystal Casino V71 — next-generation build

Social casino for entertainment only. Virtual coins have no cash value and cannot be redeemed. 18+.
Every game result is decided and settled by the server; the app only displays it.

This is a **debug-signed release** from `nextgen/v61-v70`, built by CI only after the APK + browser e2e
workflow and the Android emulator smoke test passed for the same commit. The stable store build is still
V50 on `release/android-v28`, which is unchanged. The V60 and V70 releases are also unchanged.

## Important: the live server
The app talks to the hosted server, which is deployed from `main`. Until this branch is merged into `main`,
the hosted server does not know the next-gen slots (Lucky 777, Pharaoh's Fortune, Crown Jewels, Underworld
Empire, Reactor X) and answers "Unknown game" for them. Tables, Crystal Slots, Dragon, Pharaoh and Neon work.
A server built from this release (`server/app.py`) runs every game.

## New in 71.0.0

**Underworld Empire is now a full video slot with its own engine**
- 5 reels × 4 rows, 10, 25 or 50 paylines, line bets 2 to 200 (stake up to 10,000 coins).
- Neon Wild substitutes for every paying symbol; five Wilds pay as The Boss.
- **Free spins:** 3, 4 or 5 Safehouses pay 2×, 10× or 50× the stake and award 10, 15 or 20 free spins.
  Free-spin wins are doubled and can retrigger, up to 100 free spins. "Skip to total" jumps to the result.
- **Vault bonus:** an Empire Token on reels 1, 3 and 5 opens the vault clip and the three deposit boxes. The
  server fixes the prize when the bonus triggers: 10×, 20× or 50× the stake, or an Empire Jackpot.
- **Empire Jackpots:** Mini, Major and Grand progressive pools of virtual coins, held on the server (seeds
  20,000, 100,000 and 1,000,000). 2% of every stake is added to them. A jackpot pays your stake's share of
  its pool (the whole pool at the maximum stake); the pool keeps the rest and is topped up to its seed.
  Live meters show the server's pools.
- **Return to player:** 95.09% (93.09% from lines, free spins and fixed vault prizes, 2% through the
  jackpots), calculated exactly. A 400,000-spin simulation of the server's spin gives 93.30% ± 0.53% for the
  fixed part. Free spins about 1 spin in 80, the vault about 1 in 168. High variance: most spins return nothing.
- The rules screen lists every pay, all 50 lines, the vault odds and how the jackpots pay.
- Its own screen, reels, film-noir sound and art. None of it is shared with any other slot, and Underworld's
  code was removed from the shared next-gen engine. The story chapters and trailer still play.
- A net loss makes no sound and is never shown as a win; a partial return is shown as a return.

**One server for every game**
- `main` (account deletion, card albums, translations, server-side Crystal Customs, Chrome 83 fixes) is
  merged into the next-gen branch.
- Google Play purchases keep the stricter checks: the purchase must belong to the signed-in account, be
  unconsumed and have quantity 1. A purchase consumed before the server verified it is refused.

**Fixes**
- Table chip and roulette Stats buttons: screen-reader labels start with their visible text again.

## Install
- **Android:** download `crystal-casino-v71.*-debug.apk`, allow installs from your browser or file
  manager, and open it. Package `com.crystalcasino.app`, version 71.0.0 (code 73). It installs over earlier
  debug builds. Android refuses it over a Play Store install (different signing key): uninstall that first.
  Coins of a signed-in account are kept on the server; a guest session stored only in the app is lost on
  uninstall, so sign in first.
- **App Bundle:** `crystal-casino-v71.*-debug.aab` is a debug-signed bundle for testing with bundletool.
  It can't be uploaded to Google Play.
- **Browser:** unzip `crystal-casino-v71.*-web.zip` and serve it from the Flask server (`server/app.py`),
  or use the hosted site.
- Check downloads against `SHA256SUMS.txt`.

## Roll back
- **To V70:** uninstall V71 (Android won't install an older version over a newer one), then install the APK
  from the v70.1.0 release.
- **To V60:** uninstall V71 (Android won't install an older version over a newer one), then install the APK
  from the v60.1.0 or v60.0.0 release.
- **To V50 on a phone:** uninstall, then install the V50 build (`release/android-v28`, versionName 28.5.3).
  Signed-in coins and profile are kept on the server.
- **In the repository:** V50 is untouched on `release/android-v28` at
  `64ce03b2a69d961e230d8689e7492d62fb87a053`. Build it with that branch's `Android debug APK` workflow, or
  the signed AAB with `android-release.yml`. V60 is on `nextgen/v51-v60`, V70 is the v70.1.0 tag.

## Known limitations
- The hosted server needs this branch merged into `main` before the next-gen slots work in the app (above).
- Debug-signed. A Play Store release needs the Play keystore and the signed workflow, which runs only from
  `release/android-v28` or `internal-v33-*` tags.
- The slots and tables are drawn with Canvas2D. Only the roulette wheel is 3D (three.js).
- Performance figures come from headless Chromium and the Android emulator, not a physical device.
- Audio is synthesised in the app, not recorded.
- The emulator test uses the AOSP system image, without Google Play services.
