# Crystal Casino — Capacitor Android wrapper

Branch `android/capacitor` (off `graphics/roulette-premium`). The server parts (Capacitor CORS + Play Billing verify) landed on `main` with the 2026-12-06 release; the native project stays on this branch.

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
- sets `window.CC_NATIVE` / `window.CC_API_BASE`. `app.js` and `errors.js` prefix `/api/...` with the live API origin and send credentials.
- hides all Stripe UI. The shop reappears as a **Google Play Billing** shop only when `app.js` confirms Play works (server has
  credentials, `isBillingSupported`, products load from Play) and adds `html.cc-play`. Stripe checkout is unreachable in the app.
- opens Privacy / Terms on the live site (server-rendered pages).
- Google sign-in is off (guest only). Google's web sign-in script does not work in an Android WebView.

`capacitor.config.json` enables `CapacitorHttp` so `fetch` runs natively: no browser CORS, and the guest cookie (`fr_player`) is kept in the native cookie store.
The 18+ age gate and social-casino disclaimers are unchanged (the Play shop shows the full disclaimer). There is no cash-out anywhere.

## Server changes (on main and the live site as of the 2026-12-06 release)

- `server/app.py`: for requests whose `Origin` is `capacitor://localhost` or `https://localhost` (override with `CORS_ALLOWED_ORIGINS`):
  CORS preflight + `Access-Control-Allow-Origin/Credentials`, cookies issued `SameSite=None; Secure`, and the CSRF token returned as
  `csrf_token` in signed-in JSON (the app cannot read the `cc_csrf` cookie cross-site). Web requests are unchanged. Tests: `server/test_native_cors.py`.
- `/api/play/products`, `/api/play/verify`, `/api/play/consumed` + `server/play_billing.py` (below).
- `server/db.py`: `Cursor.rowcount` no longer turns `0` into `-1`. Every `INSERT ... ON CONFLICT DO NOTHING` idempotency guard
  (Stripe credits, clubs, season, live events) checks for `0`, so before this fix a conflicting insert looked like a fresh one.
  Those paths were still protected by their earlier SELECT under the player lock, but the guard itself didn't work.

## Google Play Billing

**Plugin:** `@capgo/native-purchases` 9.x. It is maintained (9.0.0 released 1 Dec 2026), its peer dependency is `@capacitor/core ^9`,
it is a native Capacitor plugin (no Cordova shim, no third-party backend such as RevenueCat), it uses Play Billing Library 9.1.0, and it
lets us turn off auto-acknowledge so the server verifies first. `cordova-plugin-purchase` was the alternative; it goes through
Capacitor's Cordova compatibility layer and its own validator abstraction, which we don't need.

**Products:** one source of truth, `server/game.py` `COIN_PACKS[*].play_product_id`:

| Play product ID | Pack | Coins | Web price (Stripe test) |
|---|---|---|---|
| `coins_small` | Pouch | 50,000 | A$4.99 |
| `coins_medium` | Sack | 120,000 | A$9.99 |
| `coins_large` | Chest | 280,000 | A$19.99 |
| `coins_xlarge` | Vault | 800,000 | A$49.99 |

The app shows Google's localized price (`priceString`); the Play price is whatever is set in Play Console.

**Flow**
1. App: `GET /api/play/products` → enabled flag, product list, `account_token` (UUIDv5 of the player id, used as Play's obfuscatedAccountId).
2. App: `purchaseProduct({productType:"inapp", isConsumable:false, autoAcknowledgePurchases:false, appAccountToken})`.
3. App: `POST /api/play/verify {productId, purchaseToken, orderId, packageName}`.
4. Server: `purchases.products.get` with the service account. Requires `purchaseState=0`, matching `productId`, matching `orderId`
   (if sent), package `com.crystalcasino.app` (if sent it must match; the API call itself is scoped to that package), and a matching
   `obfuscatedExternalAccountId` when present. `purchaseState=2` → `202 pending` (nothing stored or credited);
   `1` → `400 cancelled`; Google 4xx → `400`; Google 5xx, timeout or auth failure → `502` (no credit, app retries later).
5. Server credit in one DB transaction: row-lock player + balance, `INSERT ... ON CONFLICT DO NOTHING` into `play_purchases`
   (`purchase_token` primary key, unique `idempotency_key` and `order_id`), credit coins, `ledger_entries.kind='purchased'`.
   A repeated token returns the same result with `credited_now:false` and no Google call. A token already credited to another
   player → `409`.
6. Server acknowledges (`:acknowledge`, best effort). App then `consumePurchase` (consume also acknowledges) and
   `POST /api/play/consumed`. If the app dies mid-way, `getPurchases()` on start, shop open and resume re-verifies (idempotent) and consumes.
7. Refunds / chargebacks / voids: `python server/play_billing.py sync-voided [days]` polls the Voided Purchases API (last 30 days max),
   marks the purchase `voided` and claws back up to the coins the player still holds (never below 0, logged as `purchase_voided`).
   Run it daily (Render cron job) once deployed. RTDN (below) is the push alternative; a Pub/Sub push endpoint is not built yet.

**Server env (never commit):** `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (JSON text) or `GOOGLE_PLAY_SERVICE_ACCOUNT_FILE` (path, e.g. a Render secret file);
optional `PLAY_PACKAGE_NAME`. Without them `/api/play/verify` returns 503 and the in-app shop stays hidden.
Schema: `docs/migrations/2026-12-05-play-purchases.md`. Tests: `server/test_play_billing.py` (Google API mocked).

## Play Console setup (short version; the full step-by-step guide is `docs/android-release-guide.md`)

1. **App:** create the app with package `com.crystalcasino.app`. Upload a signed AAB to the internal testing track first;
   in-app products can't be created until a build with the Billing permission has been uploaded (the plugin adds
   `com.android.vending.BILLING`).
2. **In-app products:** Monetize → Products → In-app products → create `coins_small`, `coins_medium`, `coins_large`, `coins_xlarge`
   (one-time products; they are consumed by the app so they can be bought again). Set prices (e.g. A$4.99 / 9.99 / 19.99 / 49.99),
   titles and descriptions that say coins are virtual with no cash value, and activate them.
3. **Service account:** in Google Cloud (a project for the app) enable the *Google Play Android Developer API*, create a service account,
   create a JSON key, and store it only as a Render secret (env var or secret file). In Play Console → Users and permissions → invite the
   service-account email, app access to Crystal Casino, permissions **View financial data, orders and cancellation survey responses** and
   **Manage orders and subscriptions**. It can take up to 24-36 h before API calls stop returning 401/403.
4. **License testers:** Settings → License testing → add the testers' Google accounts (test cards, no real charges; "slow test card"
   options let you exercise pending purchases). Add the same accounts to the internal testing track and install from the Play opt-in link
   (sideloaded debug APKs can't buy; Play only sells to a Play-installed build signed with the uploaded key).
5. **RTDN (optional, recommended):** create a Pub/Sub topic, grant `google-play-developer-notifications@system.gserviceaccount.com`
   the Publisher role, set the topic in Monetize → Monetization setup → Real-time developer notifications, and send a test notification.
   A push endpoint (verify the Pub/Sub OIDC token, then handle `oneTimeProductNotification` and `voidedPurchaseNotification` by calling
   the same verify/void code) is a follow-up; until then run `sync-voided` daily.
6. **Policy:** Simulated Gambling declaration, 18+ target audience, content rating, Data safety (purchase history), privacy policy URL.

## Before Google Play

1. ~~Play Billing~~ (built on this branch; needs the Console setup above and a real purchase test).
2. Native Google sign-in (Credential Manager / Google Auth plugin) -> POST the ID token to `/api/auth/google`; the server must accept the
   Android/web client audience. Then in-app account deletion plus a web URL for the Data safety form. Note: purchases are tied to the
   guest player until sign-in exists; clearing app data loses a guest's coins.
3. Release signing (upload key kept OUTSIDE the repo), `bundleRelease` AAB, Play App Signing, bump `versionCode`.
4. Offline/backend-down UX (the app needs the Render API; free-tier cold starts take ~30-60 s), crash reporting, real-device test of the 3D roulette.
5. Confirm the live site has the CORS and Play endpoints (released 2026-12-06). Andrew still pastes `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` into Render himself. The `play_purchases` table is applied only with `ALLOW_SCHEMA_MIGRATE=1` or on local SQLite.
