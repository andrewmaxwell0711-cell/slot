# Account deletion page

Public URL (once merged and deployed): **https://slot-yqoa.onrender.com/delete-account**
Use this as the **Delete account URL** in Play Console → App content → Data safety.

- Same layout as /privacy, /terms and /responsible-play (`server/templates/delete_account.html`).
- Names the app (Crystal Casino, `com.crystalcasino.app`) and the developer (env `DEVELOPER_NAME`, default "Crystal Casino"; set it to the developer name shown on Play).
- Explains in-app deletion (Profile → Delete my account) and notes the Android app is guest-only today.
- Signed-in players can delete on the page (`POST /delete-account/confirm`, session CSRF token, confirmation checkbox). It calls the existing `auth.delete_account()`.
- Others can send a request (`POST /delete-account/request`: player ID or username, contact email, optional note). Stored in `account_deletion_requests`. Protected by a double-submit CSRF cookie (`cc_del_csrf`, HttpOnly), a honeypot, and rate limits (5 per IP per hour, 3 per email per day).
- Says what is deleted, what is kept (purchase records up to 7 years, unlinked; requests up to 90 days after closing) and the timeframe (immediate when signed in, within 30 days for requests).
- Linked from the privacy page, the site footer and Settings.
- Plain HTML forms, no JavaScript, no CSS `inset`: fine on Chrome 83 WebViews.
- Requests are **not** processed automatically. The operator reviews `account_deletion_requests` (status `pending`), verifies the requester by email, deletes the matched account/player, and sets `status`/`closed_at`.

Schema: see `docs/migrations/2026-12-12-account-deletion-requests.md` (additive, gated by `ALLOW_SCHEMA_MIGRATE`; merging is a live schema change).

Tests: `server/test_account_deletion.py`.
