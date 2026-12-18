# Crystal Casino V61–V70 progress

Branch: `nextgen/v61-v70` only. Base: tagged V60.0.0 commit `9cc1871dcfb6420ba0775f061268b7757c2b5efb`.
V60 APK CI 50171460725 and emulator CI 50171460475 both passed for that exact SHA.
V60 release attachment repair is separate work on nextgen/v51-v60 / release/v60; do not modify those branches or V50 (`release/android-v28`).
User requested V60 to V70; roadmap below is the engineering proposal. Each milestone requires real code and CI evidence before verification.

| Milestone | Scope | Status |
|---|---|---|
| V61 | Mobile accessible lobby search, categories, empty state and focus | Verified on f3330ffa: Android debug 50180795539 and emulator 50180795595 passed |
| V62 | Next-gen cabinet presentation and accessible reel result details | Verified on 7ad78faf: Android debug 50215400110 and emulator 50215400147 passed |
| V63 | Distinct original cabinet art and responsive game HUDs | Pending |
| V64 | Table-game presentation and readable game history | Pending |
| V65 | User-controlled audio, focus and lifecycle fixes | Pending |
| V66 | Network recovery and pending transaction reconciliation | Pending |
| V67 | Device performance budgets, asset sizing and WebView compatibility | Pending |
| V68 | Accessibility and responsible-play settings regression pass | Pending |
| V69 | Cross-device QA, build integrity and release workflow | Pending |
| V70 | Consolidated APK and web package, exact-commit CI, artifact/sha256 verification | Pending |

V61 adds read-only local filtering of the existing catalogue. No new server calls, stake changes, odds changes, autoplay, recommendation ranking, or payment features. Existing routes remain authoritative. Android debug version set to 61.0.0. Existing CI workflows expanded to include this branch; existing tests and acceptance criteria retained.

Local verification: `node --test tests/nextgen-catalogue.test.mjs` (5/5), `node --check` for catalogue and e2e scripts passed. Browser fixture could not launch locally because /usr/bin/chromium points to a missing executable; actual phone/desktop browser assertions were added to the existing GitHub Actions e2e script. APK and emulator verification pending.

Active work: V63 (ChatGPT). Coordinate here before any overlapping changes. Preserve nonredeemable social coins, server outcomes, transaction integrity, responsible play, accessibility, and true net-win presentation. No claims of cinematic fidelity or performance without measured evidence.

2026-12-18: V61 exact-commit CI passed browser/server e2e, Android build, emulator, reel maths, economy, ledger and responsible-play tests. V62 adds expandable settled-spin text (stake, return, net, reel symbols and bonus details), using only server response. Targeted browser assertions and cabinet styling remain pending. No protected branch changes.

2026-12-18: V62 exact implementation head 7ad78faf5b6704bc1edc7662266bc12ffcc36204 passed both Android workflows (50215400110, 50215400147), including the targeted settlement browser assertions. V63 begins with distinct static cabinet trim and narrow-screen HUD layout; visual quality remains unmeasured.
