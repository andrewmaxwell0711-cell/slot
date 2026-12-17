import test from "node:test";
import assert from "node:assert/strict";
import { filterCatalogue } from "../assets/nextgen/v61/catalogue.mjs";
const games = [
  {id:"pharaohfortune",name:"Pharaoh’s Fortune",category:"Next-Gen Slots",description:"Five reels · free spins"},
  {id:"pharaoh",name:"Pharaoh's Sun",category:"Slots",description:"Temple of Ra"},
  {id:"roulette",name:"European Roulette",category:"Table Games",description:"Single zero"},
  {id:"keno",name:"Keno",category:"Instant/Mini",description:"Pick 1–10"}
];
const ids = (q,c) => filterCatalogue(games,q,c).map(x=>x.id);
test("unfiltered catalogue keeps existing order and all entries", () => assert.deepEqual(ids("",""),games.map(g=>g.id)));
test("normalizes case, punctuation and accents", () => assert.deepEqual(ids(" PHÁRAOH'S   fortune "),["pharaohfortune"]));
test("search matches feature description and all tokens", () => assert.deepEqual(ids("zero european"),["roulette"]));
test("search and category combine, with exact category membership", () => {
  assert.deepEqual(ids("pharaoh","Slots"),["pharaoh"]);
  assert.deepEqual(ids("pharaoh","Next-Gen Slots"),["pharaohfortune"]);
  assert.deepEqual(ids("roulette","Slots"),[]);
});
test("empty results and punctuation-only input are safe", () => {
  assert.deepEqual(ids("<script>"),[]);
  assert.equal(ids("  !  ").length,4);
  assert.equal(games.length,4);
});
