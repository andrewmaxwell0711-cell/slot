# V33 — Internal testing
Do not create a release tag until signing secrets, environment protections and social-only deployment are verified. An authorized maintainer may tag the reviewed release branch commit internal-v33-1 and push the tag to trigger the signed workflow. Verify the upload certificate and version code against Play Console before upload.
Upload the resulting signed AAB to Play Console > Testing > Internal testing. Add consenting tester accounts and distribute the opt-in link. No production promotion.
## Acceptance matrix
- Fresh install, update, launch, age gate, guest session, reconnect and restart.
- Slots, Megaways, roulette, blackjack, baccarat, keno and other advertised games: correct balances, outcomes and history.
- Customs: purchase, duplicate prevention, insufficient balance, equip persistence, achievement unlock, actual artwork.
- Billing: licensed test accounts, pending/cancelled purchases, duplicate tokens, recovery, refund and revocation. No cash redemption or real-money links.
- Backend: separate social database, migrations, HTTPS, account isolation, privacy and deletion.
- UI: small screens, rotation, touch targets, accessibility, sound, reduced motion, background/resume.
- Record device, OS, build, expected/actual result, severity and reproduction steps. Block promotion on crashes, balance errors, security issues or broken purchase flows.
Status: plan only; no testers enrolled, no AAB uploaded, no device results recorded.
