// Unit tests for the Android free-coin reminder planner (native/reminders.js). Pure logic, no device.
const path = require("path");
const R = require(path.join(__dirname, "..", "native", "reminders.js"));
const assert = (c, m) => { if (!c) throw new Error("FAIL: " + m); };
const H = 3600 * 1000;

// Fixed time-zone offsets (minutes, UTC minus local) so the tests do not depend on the machine.
const perth = () => -480; // UTC+8
const la = () => 480;     // UTC-8
const nz = () => -780;    // UTC+13
const at = (iso) => Date.parse(iso);
const iso = (t) => new Date(t).toISOString();
const localHour = (t, off) => new Date(t - off(t) * 60000).getUTCHours();

// ---- Perth midnight (server day boundary)
assert(iso(R.nextPerthMidnight(at("2026-12-07T01:00:00Z"))) === "2026-12-07T16:00:00.000Z", "perth midnight same UTC day");
assert(iso(R.nextPerthMidnight(at("2026-12-07T17:00:00Z"))) === "2026-12-08T16:00:00.000Z", "perth midnight rolls");
assert(iso(R.nextPerthMidnight(at("2026-12-07T16:00:00Z"))) === "2026-12-08T16:00:00.000Z", "strictly after");

// ---- quiet hours: 09:00-21:00 local only
assert(iso(R.nextAllowed(at("2026-12-07T01:00:00Z"), perth)) === "2026-12-07T01:00:00.000Z", "09:00 Perth is allowed");
assert(iso(R.nextAllowed(at("2026-12-06T16:00:00Z"), perth)) === "2026-12-07T01:00:00.000Z", "midnight -> 09:00");
assert(iso(R.nextAllowed(at("2026-12-07T13:30:00Z"), perth)) === "2026-12-08T01:00:00.000Z", "21:30 -> next 09:00");
assert(iso(R.nextAllowed(at("2026-12-07T13:00:00Z"), perth)) === "2026-12-08T01:00:00.000Z", "21:00 exactly is outside");
assert(iso(R.nextAllowed(at("2026-12-07T12:59:00Z"), perth)) === "2026-12-07T12:59:00.000Z", "20:59 is inside");

// ---- break: nothing is planned, whatever is waiting
const now = at("2026-12-07T02:00:00Z"); // 10:00 Perth
let p = R.plan({ now, dailyAvailable: true, giftExpiries: [now + 48 * H], onBreak: true, offFn: perth });
assert(p.none === "break", "no reminder during a break");

// ---- daily available now: not sooner than 4 hours after the app last looked
p = R.plan({ now, dailyAvailable: true, giftExpiries: [], onBreak: false, offFn: perth });
assert(p.at >= now + R.MIN_DELAY_MS, "at least 4h after last look");
assert(p.body === R.TEXT.daily && p.kinds.join() === "daily", "daily wording");

// ---- daily already claimed: next Perth midnight, moved to 09:00 local (Perth user)
p = R.plan({ now, dailyAvailable: false, giftExpiries: [], onBreak: false, offFn: perth });
assert(iso(p.at) === "2026-12-08T01:00:00.000Z", "claimed daily -> tomorrow 09:00 Perth, got " + iso(p.at));
assert(p.body === R.TEXT.daily, "daily wording after claim");

// ---- other time zones: never before the daily is really ready, never outside 09:00-21:00 local
[[perth, "perth"], [la, "la"], [nz, "nz"]].forEach(([off, name]) => {
  for (let h = 0; h < 24; h++) {
    const n = at("2026-12-07T00:00:00Z") + h * H;
    const q = R.plan({ now: n, dailyAvailable: false, giftExpiries: [], onBreak: false, offFn: off });
    assert(q.at >= R.nextPerthMidnight(n), name + " h" + h + ": not before daily is ready");
    const lh = localHour(q.at, off);
    assert(lh >= 9 && lh < 21, name + " h" + h + ": inside window, got hour " + lh);
    assert(q.at - n <= 72 * H, name + " h" + h + ": within horizon");
    const w = R.plan({ now: n, dailyAvailable: true, giftExpiries: [], onBreak: false, offFn: off });
    assert(w.at >= n + R.MIN_DELAY_MS && localHour(w.at, off) >= 9 && localHour(w.at, off) < 21, name + " h" + h + ": available-now case");
  }
});

// ---- club gifts waiting
p = R.plan({ now, dailyAvailable: false, giftExpiries: [now + 3 * 24 * H], onBreak: false, offFn: perth });
assert(p.kinds.join() === "gift" && p.body === R.TEXT.gift, "gift only, daily not ready yet");
assert(p.at >= now + R.MIN_DELAY_MS && p.at < R.nextPerthMidnight(now) + 12 * H, "gift reminder comes first");
// a gift that expires before the reminder would fire is not worth a reminder
p = R.plan({ now, dailyAvailable: false, giftExpiries: [now + 2 * H], onBreak: false, offFn: perth });
assert(p.kinds.join() === "daily", "expiring-soon gift ignored, got " + p.kinds.join());
// both waiting at the same moment -> one combined message
p = R.plan({ now, dailyAvailable: true, giftExpiries: [now + 3 * 24 * H], onBreak: false, offFn: perth });
assert(p.kinds.join() === "daily,gift" && p.body === R.TEXT.both, "combined wording");
// invalid expiry values are ignored
p = R.plan({ now, dailyAvailable: false, giftExpiries: [NaN, undefined], onBreak: false, offFn: perth });
assert(p.kinds.join() === "daily", "NaN expiry ignored");

// ---- at most one per local day
const last = R.localDayKey(now, perth); // a reminder already went out today
p = R.plan({ now, dailyAvailable: true, giftExpiries: [now + 3 * 24 * H], onBreak: false, lastNotifyDay: last, offFn: perth });
assert(R.localDayKey(p.at, perth) !== last, "never a second reminder on the same local day");
assert(localHour(p.at, perth) === 9, "pushed to 09:00 the next day");

// ---- wording: plain, no urgency, no money language
const banned = /(!|\bhurry\b|\bdon't miss\b|\bexpire|\bexpiring\b|\blast chance\b|\bnow or\b|\blose\b|\bwin\b|\bcash\b|\bmoney\b|\bjackpot\b|\bprize\b|\bpayout\b|\bbet\b|\$)/i;
Object.values(R.TEXT).concat([R.TITLE]).forEach((t) => assert(!banned.test(t), "wording is plain: " + t));

// ---- delivered detection (a passed schedule time counts as sent; cancelled ones are not counted)
let s = R.settleFired({ enabled: true, pending: { at: now - H }, lastNotifyDay: null }, now, perth);
assert(s.pending === null && s.lastNotifyDay === R.localDayKey(now - H, perth), "passed reminder recorded as sent");
s = R.settleFired({ enabled: true, pending: { at: now + H }, lastNotifyDay: "2026-12-01" }, now, perth);
assert(s.pending && s.pending.at === now + H && s.lastNotifyDay === "2026-12-01", "future reminder untouched");
s = R.settleFired({ enabled: true, pending: null, lastNotifyDay: null }, now, perth);
assert(s.pending === null && s.lastNotifyDay === null, "nothing scheduled -> nothing sent");

// ---- off by default: the module never schedules anything on its own (controller only runs natively)
assert(typeof globalThis.CC_NATIVE === "undefined", "not native here");
console.log("ok reminders");
