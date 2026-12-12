# V32 — Signed Android App Bundle

Package: com.crystalcasino.app. Existing versionCode: 3; versionName: 28.5.3. Before uploading, confirm versionCode exceeds every previous Play upload and update it if necessary.

Prerequisites: successful debug build, device QA, verified social-only backend, artwork and database migration, verified billing, approved listing declarations.

Use the existing upload key if this package has already been registered. Otherwise generate an upload key locally using Android Studio's Generate Signed Bundle wizard. Enrol in Play App Signing. Keep an encrypted backup. Never send keys or passwords in chat or commit them.

From the repository root on Windows, run npm install, npm run test:android, npx cap sync android. Set CC_KEYSTORE_FILE, CC_KEYSTORE_PASSWORD, CC_KEY_ALIAS, CC_KEY_PASSWORD in a secure local environment. Then cd android and run gradlew.bat bundleRelease. On Linux use bash gradlew bundleRelease.

Expected output: android/app/build/outputs/bundle/release/app-release.aab. Verify the bundle signature with jarsigner -verify -verbose -certs and confirm the signing certificate matches the registered upload certificate. Do not upload an unsigned bundle.

Upload to Play Console internal testing first. Complete content rating, data safety, privacy, account deletion and billing declarations using verified implementation details. Do not promote to production until release gates pass.
