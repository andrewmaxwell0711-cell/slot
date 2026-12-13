// i18n runtime: t(), plurals, English fallback, locale choice, number formatting, server-message and
// content translation. Runs under plain Node (no DOM): node tools/test_i18n.js
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const root = path.join(__dirname, "..");

const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.__ccNoReload = true;
require(path.join(root, "i18n-en.js"));
require(path.join(root, "i18n.js"));
const I = globalThis.CCI18N;
const cat = (c) => JSON.parse(fs.readFileSync(path.join(root, "i18n", c + ".json"), "utf8"));
const use = (code, saved) => {
  Object.keys(store).forEach((k) => delete store[k]);
  if (saved) store["crystal-casino-settings-v12"] = JSON.stringify({ language: saved });
  if (code !== "en") store["crystal-casino-i18n-v1:" + code] = JSON.stringify({ at: 1, data: cat(code) });
  I._init();
};

// --- English
use("en");
assert.strictEqual(I.locale(), "en");
const en = cat("en");
assert.strictEqual(globalThis.t("legal.simulated"), "Practice or success at social casino gaming does not imply future success at real money gambling.");
assert.strictEqual(globalThis.t("no.such.key"), "no.such.key", "unknown key returns the key");
assert.strictEqual(I.msg("anything"), "anything", "English server text passes through");
assert.strictEqual(I.num(1234567), "1,234,567");

// --- normalize / detect
assert.strictEqual(I.normalize("es-MX"), "es");
assert.strictEqual(I.normalize("pt"), "pt-BR");
assert.strictEqual(I.normalize("pt_PT"), "pt-BR");
assert.strictEqual(I.normalize("de-AT"), "de");
assert.strictEqual(I.normalize("fr"), null);
assert.strictEqual(I.normalize(""), null);

// --- saved setting beats navigator, auto defers to navigator
Object.keys(store).forEach((k) => delete store[k]);
store["crystal-casino-settings-v12"] = JSON.stringify({ language: "de" });
assert.strictEqual(I.detect(), "de");
store["crystal-casino-settings-v12"] = JSON.stringify({ language: "auto" });
globalThis.navigator = undefined;
assert.strictEqual(I.detect(), "en", "no navigator -> English");
store["crystal-casino-settings-v12"] = "{broken";
assert.strictEqual(I.detect(), "en", "corrupt settings -> English");

// --- other locales: translated, with English fallback for a missing key
for (const code of ["es", "pt-BR", "de"]) {
  use(code, code);
  assert.strictEqual(I.locale(), code);
  const c = cat(code);
  assert.strictEqual(globalThis.t("legal.simulated"), c["legal.simulated"], code + " disclaimer");
  assert.notStrictEqual(globalThis.t("legal.simulated"), en["legal.simulated"], code + " disclaimer is translated");
  assert.strictEqual(globalThis.t("shop.legal"), c["shop.legal"]);
  // params
  const k = Object.keys(en).find((x) => typeof en[x] === "string" && /\{n\}/.test(en[x]) && !/\{[a-z_]+\}.*\{[a-z_]+\}/.test(en[x]));
  assert.ok(globalThis.t(k, { n: 7 }).includes("7"), code + " params filled: " + k);
  // missing key in the active catalog falls back to English
  delete I._catalogs[code]["legal.simulated"];
  assert.strictEqual(globalThis.t("legal.simulated"), en["legal.simulated"], code + " falls back to English");
}

// --- plurals
use("en");
assert.strictEqual(globalThis.t("pt.minutes", { count: 1 }), "1 minute");
assert.strictEqual(globalThis.t("pt.minutes", { count: 5 }), "5 minutes");
use("de", "de");
assert.strictEqual(globalThis.t("pt.minutes", { count: 1 }), "1 Minute");
assert.strictEqual(globalThis.t("pt.minutes", { count: 5 }), "5 Minuten");
use("es", "es");
assert.strictEqual(globalThis.t("pt.minutes", { count: 1 }), "1 minuto");
assert.strictEqual(globalThis.t("pt.minutes", { count: 5 }), "5 minutos");
use("pt-BR", "pt-BR");
assert.strictEqual(globalThis.t("pt.minutes", { count: 0 }), "0 minuto", "pt-BR: 0 is singular");
assert.strictEqual(globalThis.t("pt.minutes", { count: 2 }), "2 minutos");

// --- numbers follow the locale
use("de", "de");
assert.strictEqual(I.num(1234567), "1.234.567");
use("es", "es");
assert.ok(/^1\.?234\.?567$/.test(I.num(1234567)), "es grouping");
use("pt-BR", "pt-BR");
assert.strictEqual(I.num(1234567), "1.234.567");

// --- server messages: exact, pattern, unknown
use("de", "de");
const srvKey = Object.keys(en.server).find((k) => k.indexOf("{") < 0 && /Not enough coins/i.test(k));
if (srvKey) assert.strictEqual(I.msg(srvKey), cat("de").server[srvKey]);
assert.strictEqual(I.msg("A message nobody translated."), "A message nobody translated.");
assert.strictEqual(I.msg("Select exactly 4 numbers"), "Wähle genau 4 Zahlen", "pattern entry");
assert.strictEqual(I.msg("Select exactly 1 number"), "Wähle genau 1 Zahl");
assert.strictEqual(I.msg("50 coins per play, up to 3 plays"), "50 Münzen pro Spiel, bis zu 3 Spiele");
assert.strictEqual(I.msg("1,500 coins after 5 plays"), "1.500 Münzen nach 5 Spielen", "grouped numbers follow the locale");

// --- API content: whitelisted display fields only, in place
const data = { legal: en.server["Keno pays are fixed multipliers of your stake. Coins have no cash value."], reward_label: "2× club weekly points", ends_at_label: "4 Dec 2026, 00:00 Australia/Perth", id: "Bronze", n: 5 };
I.content(data);
assert.strictEqual(data.legal, cat("de").server["Keno pays are fixed multipliers of your stake. Coins have no cash value."]);
assert.strictEqual(data.reward_label, "2× wöchentliche Club-Punkte");
assert.ok(/^4\. Dez/.test(data.ends_at_label), "date label: " + data.ends_at_label);
assert.strictEqual(data.id, "Bronze", "ids are never translated");
use("en");
const d2 = { legal: "x", reward_label: "2× club weekly points" };
I.content(d2);
assert.strictEqual(d2.reward_label, "2× club weekly points", "English is untouched");

// --- every key the code asks for exists in English (t("...") literals in the root scripts)
const files = ["app.js", "casino.js", "clubs.js", "events.js", "fx.js", "lobby.js", "playtime.js", "season.js", "settings.js", "errors.js", "albums.js", "assets/customs/customs.js"];
const missing = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(root, f), "utf8");
  const re = /\b(?:t|tr)\(\s*"([a-z0-9_]+\.[A-Za-z0-9_.]+)"/g; let m;
  while ((m = re.exec(src))) if (!(m[1] in en)) missing.push(f + ": " + m[1]);
}
assert.deepStrictEqual(missing, [], "t() keys missing from en.json: " + missing.slice(0, 5).join(", "));

// --- static markup keys
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const hk = []; const hre = /data-i18n(?:-html)?="([^"]+)"/g; let hm;
while ((hm = hre.exec(html))) if (!(hm[1] in en)) hk.push(hm[1]);
assert.deepStrictEqual(hk, [], "index.html keys missing from en.json");

console.log("i18n tests ok");
