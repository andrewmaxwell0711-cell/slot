# Android "free coins are ready" reminders

Optional, off by default, Android app only. The website never loads this code.

## What the player sees
- Settings > **Reminders** > "Free coin reminders" switch (only inside the app).
- Turning it on makes Android 13+ ask for notification permission. If the player says no, the switch goes back off with a plain note. Below Android 13 there is no prompt.
- At most **one** reminder a day, between **09:00 and 21:00 local time**, only while something is actually waiting:
  - "Your free daily coins are ready."
  - "A club gift is waiting for you."
  - "Your free daily coins and a club gift are ready."
- Never during a **Take a break** cool-off. Starting a break cancels the pending reminder. The end of a break is not announced.
- No amounts, no countdown, no "you will lose", no cash words.

## How it works (no push server, no FCM)
`native/reminders.js` (bundled as `reminders.js` by `tools/build_web.mjs`) uses `@capacitor/local-notifications`. After the app starts, comes back to the front, leaves the front, or after a bonus/gift claim or a break starts, it reads `GET /api/playtime`, `GET /api/balance` and `GET /api/clubs/gifts`, then replaces one pending local notification (id 7101):

| Waiting | When it is scheduled |
|---|---|
| Daily coins not claimed today | 4 hours after the app last looked |
| Daily coins already claimed | next Perth midnight (the server's day), moved into 09:00-21:00 local time |
| Club gift(s) pending (and not expiring first) | 4 hours after the app last looked |

Rules: skip when on a break; a second reminder on the same local day is pushed to 09:00 the next day; nothing is scheduled more than 72 hours ahead. The free **hourly** bonus is deliberately not reminded (it is always ready an hour after a claim, so it would turn into a daily nag). Scheduling uses an **inexact** alarm (`allowWhileIdle`), so no exact-alarm permission or settings screen is involved; `SCHEDULE_EXACT_ALARM` is removed from the merged manifest.

Settings are stored on the device (`localStorage` key `crystal-casino-reminders-v1`); nothing is sent to the server. Deleting the account clears and cancels them.

## Known limits (be honest about these)
- It is local scheduling: the phone only knows what the app last saw. A gift that arrives while the app is closed does not trigger a notification by itself. A reminder planned for "daily coins" can still show if the coins were claimed on another device (the web) in the meantime. A break started on another device stays unknown to this phone until the app is opened; a reminder planned before that can still appear once.
- Android may delay inexact alarms by minutes under battery saver; some manufacturers kill background alarms.
- Reboot: the plugin restores scheduled notifications after boot.

## Permissions added to the manifest
`POST_NOTIFICATIONS` (runtime prompt on 13+), `RECEIVE_BOOT_COMPLETED` (restore after reboot), `WAKE_LOCK` (deliver the notification). No Play permission declaration form applies to these.

## Play Data Safety / privacy
No new data types are collected: local notifications need no push token and nothing leaves the phone. `/privacy` has a new "Optional reminders (Android app only)" paragraph (`server/legal.py`); it must be live before the Play listing is submitted.

## Tests
- `node tools/test_reminders.js` - planner: quiet hours, daily cap, break, gifts, time zones, wording.
- `cd server && python3 -m unittest test_android_reminders` - runs the node test and checks the web page and manifest.
- Browser run of the real bundle against a local server with a mocked plugin: toggle off by default, permission granted/denied/revoked, break cancels, claim re-plans (see the QA notes in the company log).
