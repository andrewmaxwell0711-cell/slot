# Crystal Casino: Google Play release guide (for Andrew)

Plain steps from nothing to a test install, then to production. Release files and listing material are in `/workspace/crystal-casino-notes/android/`:
- `crystal-casino-1.0.0.aab`: the file you upload to Play.
- `crystal-casino-1.0.0-release.apk`: signed, for sideload testing only. Purchases do not work in a sideloaded APK.
- `play-listing/`: descriptions, icon, feature graphic, 8 screenshots, Data safety and content rating notes.

## What I built (1.0.0, versionCode 1)
- Capacitor 9 Android app, package `com.crystalcasino.app`, portrait only, target SDK 37, min SDK 26.
- Signed with the **upload key** below. With Play App Signing, Google re-signs what users download with its own key.
- The app loads its screens from inside the app and talks to the live site `https://slot-yqoa.onrender.com` for coins, games and purchases.
- Coin packs use Google Play Billing (no Stripe in the app). Guest play only; Google sign-in comes later.
- **Needs a rebuild once the release lands on main** (see "Rebuild" at the end).

### Upload key (keep safe)
- File: `/workspace/crystal-casino-secrets/crystal-casino-upload.jks`, password in `keystore-password.txt` next to it (both mode 600, outside the repo, never committed).
- **Back both up somewhere off the box** (password manager plus an encrypted copy). If you lose the upload key you can ask Play to reset it, but it takes days.
- Certificate fingerprints (public, Play may ask for them, and Google sign-in / API setups need them):
  - SHA-1: `B1:E3:5C:C3:1E:DF:E1:D8:C1:4A:81:B9:79:E3:8A:0C:C9:BB:2C:74`
  - SHA-256: `A0:07:15:85:57:19:D8:0D:6F:9B:32:DF:A5:2A:0C:09:87:35:08:CF:F0:BC:02:D9:5F:B1:A3:8E:37:F1:83:5E`

## Step 1: Create a Google Play developer account (US$25 once)
1. Go to https://play.google.com/console/signup with the Google account you want to own the app.
2. Pick **Personal** or **Organisation**. Organisation needs a D-U-N-S number and takes longer to verify. Personal accounts must also pass a closed test before production (Step 9).
3. Pay the one-time US$25 fee, then verify your identity (government ID, phone, sometimes address). This can take days.
4. In the Console, set up a **payments profile** (Settings > Payments profile). You need it to sell in-app products.

## Step 2: Create the app
1. Console > **Create app**. Name `Crystal Casino`, language English, type **Game**, **Free**.
2. Tick the declarations (Developer Program Policies, US export laws).

## Step 3: Turn on Play App Signing and upload the AAB to Internal testing
1. Left menu > Test and release > Testing > **Internal testing** > Create new release.
2. When it asks about app signing, choose **Use Play App Signing** (recommended, and required for new apps).
3. Upload `crystal-casino-1.0.0.aab`. Play checks it is signed with the upload key above (fingerprints at the top).
4. Name the release `1.0.0 (1)`, add a short note, **Save**, then **Next** and **Start rollout to Internal testing**.
5. Testers tab > create an email list, add your testers' Google accounts, and copy the **opt-in link**. Testers open the link on their Android phone, accept, then install from the Play Store.

## Step 4: Create the four coin products
Needs a build with billing already uploaded (Step 3). Monetize with Play > Products > **In-app products** > Create product. Use these exact product IDs (they are fixed in the server code):

| Product ID | Name | Coins | Suggested price |
|---|---|---|---|
| `coins_small` | Pouch | 50,000 | A$4.99 |
| `coins_medium` | Sack | 120,000 | A$9.99 |
| `coins_large` | Chest | 280,000 | A$19.99 |
| `coins_xlarge` | Vault | 800,000 | A$49.99 |

For each: add a title and a description such as "50,000 virtual coins for entertainment. No cash value.", set the price, then **Activate**. They are consumable (the app consumes them after crediting so they can be bought again).

## Step 5: Service account so the server can check purchases
1. Go to https://console.cloud.google.com, create (or pick) a project, and enable the **Google Play Android Developer API**.
2. IAM & Admin > Service accounts > **Create service account** (name `crystal-casino-play`). No roles needed in Google Cloud.
3. Open it > Keys > **Add key > Create new key > JSON**. A file downloads. Treat it like a password and never send it in chat or commit it.
4. In Play Console > **Users and permissions** > Invite new users, paste the service account's email, and give it these permissions for Crystal Casino:
   - **View financial data, orders and cancellation survey responses**
   - **Manage orders and subscriptions**
5. In **Render** > the Crystal Casino web service > Environment > add `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` and paste the whole contents of the JSON file as the value (you do this yourself). Save, and let Render redeploy.
6. Allow up to a day or two for Google to accept the new service account (early calls may get 401/403).
The server (`/api/play/verify`) refuses to credit anything if this is not set, and the Shop stays hidden in the app.

## Step 6: Licence testers
1. Console home > Settings > **License testing** > add the Gmail accounts of your testers. They can buy without being charged (test cards).
2. Make sure the same accounts are in the Internal testing tester list (Step 3). Install from the opt-in link. Use a Play-installed build: sideloaded APKs cannot make purchases.
3. Test: buy `coins_small`, check coins arrive once and the Shop lets you buy again. Try cancelling a purchase.

## Step 7: Optional refund notifications (RTDN)
Refunds are handled by running `python server/play_billing.py sync-voided` daily (a Render cron job). For instant notices: create a Pub/Sub topic, give `google-play-developer-notifications@system.gserviceaccount.com` the Publisher role, then set the topic in Monetize with Play > Monetization setup > Real-time developer notifications. The server does not have a push endpoint yet, so this is a later job.

## Step 8: Store listing and policy forms
Left menu > Grow users > Store presence > **Main store listing**: use the files in `play-listing/` (name, short description, full description, icon `icon-512.png`, feature graphic, screenshots). Then Policy and programs > **App content**:
1. **Privacy policy**: `https://slot-yqoa.onrender.com/privacy` (returns 200 as of the 2026-12-06 release).
2. **App access**: all functionality available without login.
3. **Ads**: No.
4. **Content rating**: run the IARC questionnaire with `content-rating-iarc-notes.md` (simulated gambling = **Yes**, real-money gambling = No).
5. **Target audience**: **18 and over only**. Not for children.
6. **Data safety**: use `data-safety-draft.md`.
7. **Gambling**: the app has no real-money gambling. Check each country you roll out to, some restrict simulated gambling.
8. Government, Financial features, Health: No.
Add a **contact email** (public) in Store settings.

## Step 9: Testing requirement, then production
- **Personal** developer accounts created recently must run a **closed test** with a minimum number of testers (currently 12) opted in for 14 days before they can apply for production. Check Dashboard > "Set up your app / Run a closed test" for the current numbers. Organisation accounts skip this.
- Closed testing is Test and release > Testing > Closed testing. Upload the same AAB, add testers, and keep them opted in.
- Then Dashboard > **Apply for production**, create a Production release (upload an AAB with a higher versionCode if you changed anything), and send for review. First reviews can take several days.

## Later rebuilds
This 1.0.0 build already includes `origin/main` at 46c3b6a. For any later upload, bump `versionCode` first (Play rejects a repeated versionCode):
```bash
cd /workspace/slot-android && git fetch && git merge origin/main     # resolve conflicts if any
source /workspace/android-tools/env.sh
export CC_KEYSTORE_PROPERTIES=/workspace/crystal-casino-secrets/keystore.properties
npm run cap:sync && cd android && ./gradlew bundleRelease assembleRelease
```

## Pre-launch stability
A first pass was run on 7 Dec 2026 (Australia/Perth) on branch `fix/android-stability` (not merged, not uploaded).
The build box has no KVM, so emulators used software CPU emulation (TCG): useful for crashes and old-WebView bugs, not for
frame rate or "how it feels on a mid-range phone." Headless Chrome (SwiftShader) covered route loops and leak checks.

What turned up and was fixed on that branch (needs a new build with a **versionCode bump** if 1.0.0 is already in Play):
- If Android killed the WebView renderer (low memory or a crash), the whole app died. It now restarts the screen instead.
- On a critical memory warning the 3D lobby is torn down for the rest of the session so the game tiles stay usable.
- A couple of newer JavaScript APIs broke tables, Keno and the gem preview on Chrome 83 WebView (API 30 stock image). Those calls were replaced.

Release APK on an API 30 AOSP emulator (2 GB, 1080p): launches, age gate, all 14 games and settings, portrait stays locked.
Memory at home was about 96 MB (app) + 87 MB (WebView renderer). Ten host-Chrome loops of every screen showed no growing
DOM or listener leak. A monkey run on a Google-APIs image was cut short by a Google Play services ANR, not by our app.

Still do this on a real phone through Internal testing before promoting anything: 3D lobby and roulette on a mid-range
device, first launch while the Render server is waking up, a Play-installed purchase, current WebView (not Chrome 83),
and the closed-test devices Play requires. Full notes: `docs/stability/NOTES.md`.
