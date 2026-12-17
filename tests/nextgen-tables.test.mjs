import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { TABLES, tableFor } from "../assets/nextgen/tables/tables.mjs";

// The felt is printed with rules. They must be the server's rules, or the table would misinform players.
const py = `import sys,json; sys.path.insert(0,'server'); import side, keno
c = side.catalogue()
print(json.dumps({k: c[k] for k in ('blackjack','baccarat','threecard','videopoker','war')} | {'keno': [keno.BALLS, keno.DRAWN]}))`;
const server = JSON.parse(execFileSync("python3", ["-c", py], { encoding: "utf8" }));

const printed = (id) => [TABLES[id].arc, TABLES[id].sub, TABLES[id].band].filter(Boolean).join(" · ");

test("every table and instant game has its own environment", () => {
  const ids = ["blackjack", "baccarat", "war", "highcard", "threecard", "videopoker", "dice", "mines", "scratch", "keno", "roulette"];
  for (const id of ids) assert.equal(tableFor("/" + id), id);
  assert.equal(tableFor("/poker/video"), "videopoker");
  assert.equal(tableFor("/poker"), null, "the poker menu is a chooser, not a table");
  const felts = ids.filter((id) => TABLES[id].felt).map((id) => TABLES[id].felt.join());
  assert.equal(new Set(felts).size, felts.length, "no two games share a cloth");
});

test("printed felt rules match the server", () => {
  const bj = server.blackjack;
  assert.equal(bj.blackjack_pays, "3:2"); assert.match(printed("blackjack"), /PAYS 3 TO 2/);
  assert.equal(bj.soft_17, "stand"); assert.match(printed("blackjack"), /STAND ON SOFT 17/);
  assert.equal(bj.insurance, true); assert.match(printed("blackjack"), /INSURANCE PAYS 2 TO 1/);
  const bac = server.baccarat.payouts;
  assert.match(bac.banker, /^0\.95:1/); assert.match(printed("baccarat"), /BANKER PAYS 0\.95 TO 1/);
  assert.equal(bac.tie, "8:1"); assert.match(printed("baccarat"), /TIE PAYS 8 TO 1/);
  assert.equal(bac.player_pair, "11:1"); assert.equal(bac.banker_pair, "11:1"); assert.match(printed("baccarat"), /PAIRS PAY 11 TO 1/);
  assert.equal(server.threecard.dealer_qualifies, "Q-high"); assert.match(printed("threecard"), /QUALIFIES WITH QUEEN HIGH/);
  assert.equal(server.videopoker.variant, "jacks_or_better"); assert.equal(server.videopoker.paytable, "9/6");
  assert.match(printed("videopoker"), /JACKS OR BETTER · 9\/6/);
  assert.equal(server.war.surrender, "half the ante"); assert.match(printed("war"), /SURRENDER HALF/);
  assert.deepEqual(server.keno, [80, 20]); assert.match(printed("keno"), /80 BALLS · 20 DRAWN/);
});
