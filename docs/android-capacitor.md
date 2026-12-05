# Crystal Casino — Capacitor Android wrapper

Branch `android/capacitor` (off `graphics/roulette-premium`). Only the server parts (Capacitor CORS + Play Billing verify) and this doc are on `main` (release 2026-12-06); the native project stays on the branch.

## Build a debug APK (Linux/macOS/Windows)

Requirements: Node >= 24 (Capacitor 9), JDK 21, Android SDK (platform 37, build-tools 37.0.0).

```bash
export JAVA_HOME=/path/to/jdk-21 ANDROID_HOME=/path/to/android-sdk
echo "sdk.dir=$ANDROID_HOME" > android/local.properties   # git-ignored
npm install
npm run android:debug          # = build:web -> cap sync android -> ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk  (debug-signed only)
```

`npm run build:web` copies the static front end into `dist/` (git-ignored). `CC_API_BASE=https://host npm run build:web`
points the app at another API (must be https). Open in Android Studio with `npx cap open android`.
iOS needs a Mac: `npx cap add ios && npx cap sync ios && npx cap open ios` (not done here).

## How the native build differs from the website

`native/native-shell.js` is injected into `dist/index.html` only (the Render-served site never loads it). Inside Capacitor it:
- sets `window.CC_NATIVE` / `window.CC_API_BASE` — `app.js` and `errors.js` prefix `/api/...` with the live API origin and send credentials;
- hides the Stripe coin shop (Buy Coins, Shop, bottom-nav Shop, shop modal); `openModal("shop")` and `buyPack()` are also guarded in `app.js`;
- opens Privacy / Terms on the live site (server-rendered pages);
- Google sign-in is off (guest-only) — GIS does not work in an Android WebView.
`capacitor.config.json` enables `CapacitorHttp` so `fetch` runs natively: no browser CORS, and the guest cookie (`fr_player`) is kept in the native cookie store.
The 18+ age gate and social-casino disclaimers are unchanged. There is no cash-out anywhere.

## Server changes (in this branch, NOT deployed)

`server/app.py`: for requests whose `Origin` is `capacitor://localhost` or `https://localhost` (override with `CORS_ALLOWED_ORIGINS`):
CORS preflight + `Access-Control-Allow-Origin/Credentials`, cookies issued `SameSite=None; Secure`, and the CSRF token returned as
`csrf_token` in signed-in JSON (the app cannot read the `cc_csrf` cookie cross-site). Web requests are unchanged. Tests: `server/test_native_cors.py`.

## Before Google Play

1. Play Billing for coin packs (server verification of purchase tokens, idempotent ledger credit) and re-enable a shop UI that uses it. No Stripe in the app.
2. Native Google sign-in (Credential Manager / Google Auth plugin) -> POST the ID token to `/api/auth/google`; server must accept the Android/web client audience. Then account deletion in-app + web URL for the Data safety form.
3. Release signing (upload key kept OUTSIDE the repo), `bundleRelease` AAB, Play App Signing, bump `versionCode`.
4. Simulated Gambling declaration, age rating, content rating, Data safety form, privacy policy URL, 18+ target audience.
5. Offline/backend-down UX (the app needs the Render API; free-tier cold starts take ~30-60 s), crash reporting, real-device performance test of the 3D roulette on Low/Auto.
6. Deploy the CORS changes to Render (needs explicit sign-off) before any build can reach the live API with plain `fetch`.
