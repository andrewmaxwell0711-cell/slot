const path = require("path");
require(path.join(__dirname, "..", "i18n-en.js")); require(path.join(__dirname, "..", "i18n.js"));
const settings = require(path.join(__dirname, "..", "settings.js"));
const fx = require(path.join(__dirname, "..", "fx.js"));
const assert = (c, m) => { if (!c) { throw new Error(m); } };

const store = {};
const mem = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = String(v); } };

// persistence
const saved = settings.save({ master: 40, sfx: false, music: true, haptics: false, reduceEffects: true }, mem);
assert(saved.master === 40, "master saved");
assert(saved.sfx === false, "sfx saved");
assert(saved.haptics === false, "haptics saved");
assert(saved.reduceEffects === true, "reduce saved");
assert(mem.getItem(settings.KEY), "wrote key");
const loaded = settings.load(mem.getItem(settings.KEY), { osReduce: false });
assert(loaded.master === 40, "master loaded");
assert(loaded.sfx === false, "sfx loaded");
assert(loaded.reduceEffects === true, "reduce loaded");

// defaults + os reduce defaulting
const fresh = settings.load("{}", { osReduce: true });
assert(fresh.reduceEffects === true, "os reduce defaults the flag");
const freshOff = settings.load("{}", { osReduce: false });
assert(freshOff.reduceEffects === false, "no os reduce stays off");
const userOn = settings.load(JSON.stringify({ reduceEffects: false }), { osReduce: true });
assert(userOn.reduceEffects === false, "explicit user value preserved");

// effectsOn respects both flags
assert(settings.effectsOn({ reduceEffects: false }, { osReduce: false }) === true, "effects on");
assert(settings.effectsOn({ reduceEffects: true }, { osReduce: false }) === false, "user reduce");
assert(settings.effectsOn({ reduceEffects: false }, { osReduce: true }) === false, "os reduce wins");

// clamp
assert(settings.clamp(120, 0, 100) === 100, "clamp hi");
assert(settings.clamp(-5, 0, 100) === 0, "clamp lo");

// anticipation: only when the bonus will actually complete, and one more is needed
assert(fx.shouldAnticipate(2, [1], 3) === true, "2 landed + last will hit");
assert(fx.shouldAnticipate(2, [0], 3) === false, "2 landed + last miss is not teased");
assert(fx.shouldAnticipate(1, [1, 1], 3) === false, "too early (only 1 landed)");
assert(fx.shouldAnticipate(0, [1, 1, 1], 3) === false, "nothing genuine landed yet");
assert(fx.shouldAnticipate(3, [0], 3) === false, "already complete");
assert(fx.shouldAnticipate(2, [0, 1], 3) === true, "will complete on a later reel");
// celebrate multiplier must never disagree with the visible count-up
assert(fx.formatCelebrateSub("149× your total bet", 0, 59777) === "", "hide multiplier at 0");
assert(fx.formatCelebrateSub("149× your total bet", 43155, 59777) === "108× your total bet", "multiplier scales with count");
assert(fx.formatCelebrateSub("149× your total bet", 59777, 59777) === "149× your total bet", "final multiplier");
assert(fx.formatCelebrateSub("Progressive jackpot — the live ticker pot", 100, 500) === "", "non-mult sub hidden mid-count");
assert(fx.formatCelebrateSub("Progressive jackpot — the live ticker pot", 500, 500) === "Progressive jackpot — the live ticker pot", "non-mult sub at end");

// table win presentation: small wins toast, big/natural overlay, themed art
assert(fx.TABLE_OVERLAY_X === 5, "overlay threshold is 5x");
assert(fx.tableWinPresentation({ payout: 0, net: 0, bet: 400 }).mode === "none", "zero is none");
assert(fx.tableWinPresentation({ payout: 400, net: 0, bet: 400 }).mode === "none", "push is none");
assert(fx.tableWinPresentation({ payout: 800, net: 400, bet: 400 }).mode === "toast", "even money is a toast");
assert(fx.tableWinPresentation({ payout: 1996, net: 1596, bet: 400 }).mode === "toast", "just under 5x is a toast");
assert(fx.tableWinPresentation({ payout: 2000, net: 1600, bet: 400 }).mode === "overlay", "5x is an overlay");
const bj = fx.tableWinPresentation({ payout: 1000, net: 600, bet: 400, natural: true, game: "blackjack", title: "BLACKJACK" });
assert(bj.mode === "overlay", "blackjack natural is an overlay even under 5x");
assert(bj.kicker === "NATURAL", "natural kicker");
assert(bj.game === "blackjack", "blackjack game id");
assert(fx.tableWinPresentation({ payout: 800, net: 400, bet: 400, game: "blackjack" }).mode === "toast", "plain blackjack even-money stays a toast");
const art = fx.tableMedallion("blackjack");
assert(art.indexOf("greentea") < 0 && art.indexOf("Green Tea") < 0, "no tea bag on blackjack");
assert(art.indexOf("/assets/chips/") >= 0 && art.indexOf("/assets/cards/") >= 0, "blackjack uses chips and cards");
assert(fx.tableMedallion("roulette").indexOf("art-wheel") >= 0, "roulette wheel art");
assert(fx.tableMedallion("keno").indexOf("art-keno-ball") >= 0, "keno ball art");
assert(fx.normalizeTableGame("", "CASINO WAR") === "war", "title maps to war");

// graphics presets: persisted, validated, Auto resolves per device
assert(settings.load("{}", { osReduce: false }).graphics === "auto", "graphics defaults to auto");
const gSaved = settings.save({ graphics: "ultra" }, mem);
assert(gSaved.graphics === "ultra", "graphics saved");
assert(settings.load(mem.getItem(settings.KEY), { osReduce: false }).graphics === "ultra", "graphics loaded");
assert(settings.load(JSON.stringify({ graphics: "potato" }), { osReduce: false }).graphics === "auto", "bad graphics value falls back to auto");
["low", "medium", "high", "ultra"].forEach((g) => assert(settings.resolveGraphics(g, {}) === g, "explicit " + g + " kept"));
const phoneWeak = { coarse: true, minScreen: 390, cores: 4, memory: 3 };
const phoneGood = { coarse: true, minScreen: 393, cores: 8, memory: 8 };
const desktop = { coarse: false, minScreen: 1080, cores: 8, memory: 8 };
assert(settings.resolveGraphics("auto", phoneWeak) === "low", "auto: weak phone -> low");
assert(settings.resolveGraphics("auto", phoneGood) === "medium", "auto: good phone -> medium");
assert(settings.resolveGraphics("auto", desktop) === "high", "auto: desktop -> high");
assert(settings.resolveGraphics("auto", { coarse: false, minScreen: 1080, cores: 2, memory: 2 }) === "medium", "auto: weak desktop -> medium");
assert(settings.resolveGraphics("auto", { coarse: false, minScreen: 700, cores: 8, memory: 8 }) === "medium", "auto: small screen counts as phone");
assert(["low", "medium"].indexOf(settings.resolveGraphics("auto", phoneGood)) >= 0, "auto never picks high/ultra on phones");

console.log("settings and anticipation tests ok");


// V7: detectDevice signals folded into Auto
assert(settings.resolveGraphics("auto", { cores: 8, memory: 8, webgl2: false }) === "low", "no WebGL2 -> low");
assert(settings.resolveGraphics("auto", { cores: 8, memory: 8, saveData: true }) === "low", "Save-Data -> low");
assert(settings.resolveGraphics("auto", { cores: 8, memory: 8, maxTextureSize: 2048 }) === "low", "small GPU texture limit -> low");
assert(settings.resolveGraphics("auto", { cores: 8, memory: 8, maxTextureSize: 16384 }) === "high", "strong desktop stays high (Ultra is player-only)");
assert(settings.resolveGraphics("ultra", { webgl2: false }) === "ultra", "manual preset wins");
assert(settings.graphicsAutomatic("auto") === true && settings.graphicsAutomatic(undefined) === true, "auto is automatic");
assert(settings.graphicsAutomatic("high") === false, "manual preset disables automatic");
console.log("v7 device tests ok");

// V8: ambience is opt-in and persists
assert(settings.load("{}", { osReduce: false }).ambience === false, "ambience off by default");
assert(settings.load(JSON.stringify({ ambience: true }), { osReduce: false }).ambience === true, "ambience on when saved");
assert(settings.load(JSON.stringify({ ambience: "yes" }), { osReduce: false }).ambience === false, "only literal true enables ambience");
console.log("v8 audio settings tests ok");

// V12: art style preference
assert(settings.load("{}", { osReduce: false }).artStyle === "auto", "art style defaults to auto");
assert(settings.load(JSON.stringify({ artStyle: "neon" }), { osReduce: false }).artStyle === "auto", "bad art style -> auto");
assert(settings.load(JSON.stringify({ artStyle: "flat" }), { osReduce: false }).artStyle === "flat", "flat persists");
assert(settings.resolveArtStyle({ artStyle: "auto", graphics: "auto" }, { cores: 8, memory: 8 }) === "premium", "auto art: Premium on a normal device");
assert(settings.resolveArtStyle({ artStyle: "auto", graphics: "low" }, { cores: 8, memory: 8 }) === "flat", "auto art: Low preset -> Crystal flat");
assert(settings.resolveArtStyle({ artStyle: "auto", graphics: "auto" }, { cores: 8, memory: 8, saveData: true }) === "flat", "auto art: Save-Data -> Crystal flat");
assert(settings.resolveArtStyle({ artStyle: "auto", graphics: "auto" }, { coarse: true, minScreen: 390, cores: 4, memory: 3 }) === "flat", "auto art: weak phone (Auto -> Low) -> Crystal flat");
assert(settings.resolveArtStyle({ artStyle: "premium", graphics: "low" }, { saveData: true }) === "premium", "explicit Premium wins over Low/Save-Data");
assert(settings.resolveArtStyle({ artStyle: "flat", graphics: "ultra" }, {}) === "flat", "explicit flat wins");
console.log("v12 art style tests ok");

// V14: 3D gem showcase preference (on by default; explicit false persists)
assert(settings.load("{}", { osReduce: false }).gemShowcase === true, "showcase on by default");
assert(settings.load(JSON.stringify({ gemShowcase: false }), { osReduce: false }).gemShowcase === false, "explicit off persists");
assert(settings.load(JSON.stringify({ gemShowcase: "no" }), { osReduce: false }).gemShowcase === true, "only literal false disables the showcase");
console.log("v14 gem showcase settings tests ok");

// V65: ambience volume (default keeps the mixed level; clamped; 0 silences)
assert(settings.load("{}", { osReduce: false }).ambienceVolume === 40, "ambience volume defaults to 40");
assert(settings.ambienceGain(settings.load("{}", { osReduce: false })) === 1, "default ambience gain is the mixed level");
assert(settings.load(JSON.stringify({ ambienceVolume: 250 }), { osReduce: false }).ambienceVolume === 100, "ambience volume clamps high");
assert(settings.load(JSON.stringify({ ambienceVolume: "x" }), { osReduce: false }).ambienceVolume === 0, "bad ambience volume -> 0");
assert(settings.ambienceGain({ ambienceVolume: 0 }) === 0, "ambience volume 0 is silent");
assert(settings.ambienceGain({ ambienceVolume: 100 }) === 2.5, "ambience volume 100 is 2.5x");
console.log("v65 ambience volume settings tests ok");
