const path = require("path");
require(path.join(__dirname, "..", "i18n-en.js")); require(path.join(__dirname, "..", "i18n.js"));
const pt = require(path.join(__dirname, "..", "playtime.js"));
const assert = (c, m) => { if (!c) { throw new Error(m); } };

assert(pt.formatDuration(0) === "1 minute", "never shows 0 minutes");
assert(pt.formatDuration(59) === "1 minute", "under a minute rounds up to 1 minute");
assert(pt.formatDuration(60) === "1 minute", "1 minute");
assert(pt.formatDuration(1805) === "30 minutes", "30 minutes");
assert(pt.formatDuration(3600) === "1 hour", "1 hour");
assert(pt.formatDuration(3900) === "1 hour 5 minutes", "1 hour 5 minutes");
assert(pt.formatDuration(7200) === "2 hours", "2 hours");
assert(pt.formatDuration(7260) === "2 hours 1 minute", "2 hours 1 minute");

assert(pt.formatNet(-12400) === "This session: 12,400 coins down.", "down is neutral wording");
assert(pt.formatNet(3200) === "This session: 3,200 coins up.", "up");
assert(pt.formatNet(0) === "This session: even (0 coins up or down).", "even");
assert(!/win|lose|lost|jackpot|!/.test(pt.formatNet(-5)), "no celebratory or loaded wording");

const now = Date.UTC(2026, 11, 5, 4, 0, 0);
assert(pt.projectedEnd(null, 86400, now) === new Date(now + 86400000).toISOString(), "24h from now");
const longEnd = new Date(now + 7 * 86400000).toISOString();
assert(pt.projectedEnd(longEnd, 86400, now) === longEnd, "a shorter choice never moves the end earlier");
assert(pt.projectedEnd(new Date(now + 4 * 3600000).toISOString(), 86400, now) === new Date(now + 86400000).toISOString(), "extends");

const local = pt.formatLocal("2026-12-05T04:00:00Z", "en-AU");
assert(/Dec/.test(local) && /\d/.test(local), "formats a local date: " + local);
assert(pt.formatLocal("not a date") === "", "bad dates render empty");
console.log("playtime tests ok");
