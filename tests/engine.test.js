import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as E from "../src/app/engine.js";
import { render, plain } from "../src/app/text.js";
import * as S from "../src/app/store.js";

const data = E.indexData({
  items: [
    { id: "cutlass", name: "Cutlass", kind: "weapon", type: "Swords", atk: 1, def: 2, effect: "x" },
    { id: "flintlock", name: "Flintlock", kind: "weapon", effect: "x", uses: { max: 1, per: "combat" } },
    { id: "garbs", name: "Pirate Garbs", kind: "armor", armor_uses: 2, effect: "x" },
    { id: "machete", name: "Machete", kind: "tool", effect: "x" }, { id: "bedroll", name: "Bedroll", kind: "gear", effect: "x" },
    { id: "anvil", name: "Anvil", kind: "gear", slots: 6, effect: "x" }],
  creatures: [{ id: "crab", name: "Blue Crab" }, { id: "shark", name: "Shark Pup" }],
  archetypes: [{
    id: "buccaneer", name: "Buccaneer", gold: 12, gear: ["item:garbs", "item:machete", "item:bedroll"],
    stats: { scale: 6, speed: 5, strength: 10, agility: 12, finesse: 10, knowledge: 8, instinct: 12, presence: 10, pack: 6 },
    proficiencies: { tools: ["Machetes"] },
    features: [{ id: "plunder", name: "Plunder", effect: "x", uses: { max: 2, per: "long-rest" } }, { id: "dash", name: "Dash", effect: "x", uses: { max: 1, per: "short-rest" } }, { id: "jab", name: "Jab", effect: "x", uses: { max: 1, per: "turn" } }],
    choices: [{ id: "weapon", label: "Weapon", pick: 1, options: ["item:cutlass", "item:flintlock"] }, { id: "trade", label: "Trades", pick: 2, options: [{ id: "a", name: "A", effect: "x" }, { id: "b", name: "B", effect: "x" }, { id: "c", name: "C", effect: "x" }] }],
    quirks: { positive: [{ id: "p1", name: "P1", effect: "x" }, { id: "p2", name: "P2", effect: "x" }], negative: [{ id: "n1", name: "N1", effect: "x" }], rule: { positive: [0, 1], negative: [0, 1], linked: true } },
    starter: { creatures: ["crab", "shark"] },
  }],
});
const fresh = () => E.newCharacter("buccaneer", data, "t");
const left = (c) => E.sheet(c, data).scale.left;
const uses = (c, id) => E.features(c, data).find((f) => f.id === id).usesLeft;

test("a Skill Check is met at the same number or higher", () => assert.deepEqual([[13, 12], [12, 12], [11, 12], [10, 12, 2]].map((x) => E.meets(...x)), [true, true, false, true]));
test("speed is a number of Tiles", () => assert.equal(E.sheet(fresh(), data).speed, 5));

test("one-pick choices swap, multi-pick choices stop when full", () => {
  let c = E.pick(E.pick(fresh(), "weapon", "item:cutlass", data), "weapon", "item:flintlock", data);
  assert.deepEqual(c.choices.weapon, ["item:flintlock"]);
  for (const x of ["a", "b", "c"]) c = E.pick(c, "trade", x, data);
  assert.deepEqual(c.choices.trade, ["a", "b"]);
  assert.deepEqual(E.pick(c, "trade", "a", data).choices.trade, ["b"]);
  assert.throws(() => E.pick(c, "trade", "zzz", data));
});
test("a Positive Quirk asks for a Negative one", () => {
  const at = (c) => E.progress(c, data).find((s) => s.id === "quirks");
  let c = fresh(); assert.equal(at(c).message, "Optional");
  c = E.toggleQuirk(c, "positive", "p1", data); assert.equal(at(c).message, "Pick 1 Negative Quirk");
  c = E.toggleQuirk(c, "negative", "n1", data); assert.ok(at(c).done);
});
test("choices left counts to zero", () => {
  let c = fresh(); assert.equal(E.choicesLeft(c, data), 4);
  c = E.pick(E.pick(E.pick(c, "weapon", "item:cutlass", data), "trade", "a", data), "trade", "b", data);
  assert.equal(E.choicesLeft({ ...c, name: "Mara" }, data), 0);
});
test("Pack ignores equipped gear and proficient tools", () => {
  const c = E.pick(fresh(), "weapon", "item:cutlass", data);
  assert.equal(E.sheet(c, data).pack.used, 1);
  assert.ok(E.sheet({ ...c, pack: ["anvil"] }, data).pack.over);
});

test("combat Weight goes after combat, board Weight stays", () => {
  let c = E.startCombat(E.takeWeight(fresh(), 1));
  c = E.takeWeight(c, 2); assert.equal(left(c), 3);
  assert.equal(left(E.endCombat(c, data)), 5);
});
test("Faint at the Scale, Die past it, On the Brink within 2", () => {
  const at = (n) => E.sheet(E.takeWeight(E.startCombat(fresh()), n), data).scale;
  assert.equal(at(3).brink, false); assert.equal(at(4).brink, true); assert.equal(at(5).outcome, null);
  assert.equal(at(6).outcome, "faint"); assert.equal(at(7).outcome, "die"); assert.equal(at(7).left, 0);
  assert.equal(left(E.endCombat(E.takeWeight(E.startCombat(E.takeWeight(fresh(), 2)), 4), data)), 6);
});
test("the Scale tips toward whoever carries more", () => {
  const tip = (c) => E.sheet(c, data).scale.tipped; const c = E.startCombat(fresh());
  assert.equal(tip(c), "level"); assert.equal(tip(E.foeWeight(c, 1)), "favor"); assert.equal(tip(E.takeWeight(c, 1)), "against");
});
test("Starving adds 1 Weight at the start of combat", () => {
  let c = fresh(); for (let i = 0; i < 20; i++) c = E.nextBoardTurn(c);
  assert.equal(c.state.hunger, 0); assert.equal(left(E.startCombat(c)), 5);
});
test("Deep Freeze starts at the end of Round 10 and grows", () => {
  let c = E.startCombat(fresh()); for (let i = 1; i < 10; i++) c = E.nextRound(c, data);
  assert.equal(c.state.round, 10); assert.equal(c.state.combatWeight, 0);
  c = E.nextRound(c, data); assert.equal(c.state.combatWeight, 1);
  c = E.nextRound(c, data); assert.equal(c.state.combatWeight, 3); assert.equal(c.state.foeWeight, 3);
});
test("uses run out and come back at the right time", () => {
  let c = fresh(); for (let i = 0; i < 3; i++) c = E.use(c, "plunder", data);
  c = E.use(E.use(c, "dash", data), "jab", data);
  assert.deepEqual([uses(c, "plunder"), uses(c, "dash"), uses(c, "jab")], [0, 0, 0]);
  const s = E.shortRest(c, data); assert.deepEqual([uses(s, "plunder"), uses(s, "dash")], [0, 1]);
  const l = E.longRest(c, data); assert.deepEqual([uses(l, "plunder"), uses(l, "dash")], [2, 1]);
  assert.equal(uses(E.nextRound(E.startCombat(c), data), "jab"), 1);
});
test("gear gets back 1 on a Long Rest if you choose it, and all of it from a repair", () => {
  let c = E.use(E.pick(fresh(), "weapon", "item:cutlass", data), "cutlass", data);
  assert.equal(uses(E.longRest(c, data), "cutlass"), 1); assert.equal(uses(E.repair(c, "cutlass"), "cutlass"), 2);
  assert.equal(uses(E.longRest(c, data, true, "cutlass"), "cutlass"), 2); assert.equal(uses(E.longRest(c, data, false, "cutlass"), "cutlass"), 1);
});
test("Long Rest waits 10 Board Turns; trouble in camp leaves a Short Rest", () => {
  let c = E.longRest(E.takeWeight(fresh(), 2), data, false);
  assert.equal(left(c), 6); assert.equal(c.state.lastLongRest, null); assert.equal(c.state.turn, 1); assert.ok(E.longRestReady(c).ready);
  c = E.longRest(c, data); assert.equal(left(c), 6); assert.equal(E.longRestReady(c).wait, 10);
  assert.equal(E.longRest(c, data), c);
  for (let i = 0; i < 10; i++) c = E.nextBoardTurn(c); assert.ok(E.longRestReady(c).ready);
});
test("undo steps back and nothing changes the original", () => {
  const a = fresh(), b = E.addGold(a, 5), c = E.takeWeight(b, 2);
  assert.equal(a.state.gold, 12); assert.equal(E.undo(c).state.combatWeight + E.undo(c).state.weight, 0);
  assert.equal(E.undo(E.undo(c)).state.gold, 12); assert.equal(E.undo(a), a);
  assert.equal(E.addGold(a, 0), a);
});
test("deck limits are explained in words", () => {
  assert.match(E.checkDeck(["crab"], data).problems[0], /Add 3 more/);
  assert.match(E.checkDeck(Array(4).fill("crab"), data).problems[0], /Remove 1 Blue Crab/);
  assert.deepEqual(E.checkDeck(["crab", "crab", "shark", "shark"], data).problems, []);
});
test("a character survives export and import; bad files are refused or cleaned", () => {
  const c = { ...E.use(E.pick(fresh(), "weapon", "item:cutlass", data), "plunder", data), name: "Mara" };
  const back = E.fromFile(E.toFile(c), data);
  assert.equal(back.name, "Mara"); assert.deepEqual(back.choices.weapon, ["item:cutlass"]); assert.equal(uses(back, "plunder"), 1);
  assert.throws(() => E.fromFile("{", data), /not a Frigid/); assert.throws(() => E.fromFile("null", data), /not a Frigid/);
  const bad = E.fromFile(JSON.stringify({ frigid: "character", version: 1, archetype: "buccaneer", choices: { weapon: ["item:nuke"] }, deck: ["no"], state: { gold: -5, hunger: 999, used: { x: "y" } } }), data);
  assert.deepEqual([bad.choices.weapon, bad.deck, bad.state.gold, bad.state.hunger, bad.state.used], [[], [], 0, 15, {}]);
});
test("text marks become links and never raw HTML", () => {
  const look = (k, id) => (id === "strike" ? { name: "Strike" } : null);
  assert.equal(render("<b>", look), "&lt;b&gt;");
  assert.match(render("[[strike|Hit]] **now** {action}", look), /data-id="strike">Hit<.*<strong>now<.*cost-action/);
  assert.equal(render("[[no-such]]", look), "no such"); assert.equal(plain("[[strike]] {bonus}", look), "Strike Bonus Action");
});
test("storage copes with broken or blocked browsers", () => {
  const m = new Map(), box = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  S.saveCharacter(fresh(), box); S.saveCharacter({ ...fresh(), name: "B" }, box);
  assert.equal(S.listCharacters(box).length, 1); S.removeCharacter("t", box); assert.equal(S.listCharacters(box).length, 0);
  m.set("frigid.characters", "{oops"); assert.deepEqual(S.listCharacters(box), []);
  assert.equal(S.saveCharacter(fresh(), { getItem: () => null, setItem() { throw new Error("full"); } }), false);
  assert.equal(S.setReading("size", "large", box).size, "large"); assert.throws(() => S.setReading("size", "huge", box));
});

test("Weight from the board stops at the Scale, and you wake with none", () => {
  const c = E.takeWeight(fresh(), 9, data); assert.equal(E.sheet(c, data).scale.outcome, "faint");
  assert.equal(left(E.nextBoardTurn(c, data)), 6);
});
test("one Rank raise per finished board, up to Rank 3", () => {
  let c = fresh(); assert.equal(E.raiseRank(c, "plunder", data), c);
  c = E.raiseRank(E.nextBoard(c, data), "plunder", data); assert.equal(uses(c, "plunder"), 3); assert.equal(E.raisesLeft(c), 0);
  for (let i = 0; i < 4; i++) c = E.nextBoard(c, data);
  c = E.raiseRank(E.raiseRank(c, "plunder", data), "plunder", data); assert.equal(uses(c, "plunder"), 4); assert.equal(E.raisesLeft(c), 3);
  assert.equal(E.fromFile(E.toFile(c), data).ranks.plunder, 3); assert.equal(uses(E.undo(c), "plunder"), 3);
});

test("the newest Quirks, armor and creatures change the right numbers", () => {
  const R = (n) => JSON.parse(fs.readFileSync(new URL(`../data/v2/${n}.json`, import.meta.url)));
  const by = (n) => new Map(R(n).map((x) => [x.id, x])), real = { archetypes: by("archetypes"), creatures: by("creatures"), items: by("items"), sigils: by("sigils") };
  const all = [...real.creatures.values()], dead = all.find((x) => x.sigils?.some((s) => s.id === "undead-nature")), fish = all.find((x) => x.tribes?.includes("amphibian") || x.tribes?.includes("crustacean")), dry = all.find((x) => !fish.tribes.some((t) => x.tribes?.includes(t)) && !x.tribes?.some((t) => t === "amphibian" || t === "crustacean"));
  const c = E.newCharacter("unbound", real, "t"); c.deck = ["unbound-card", dead.id, dry.id];
  assert.deepEqual(E.deckCards(c, real).map((k) => k.max > 0), [false, false, true]);
  const points = (r) => { c.ranks["unbound-card"] = r; return E.unboundTotal(c); }; assert.deepEqual([1, 2, 3].map(points), [5, 6, 6]);
  const r = E.newCharacter("rebel", real, "t"); r.quirks.negative = ["rebel-chains-of-leadership"]; const sp = (n) => { r.deck = Array(n).fill(dry.id); return E.sheet(r, real).speed; };
  assert.deepEqual([sp(6), sp(9)], [sp(5) - 1, sp(5) - 2]);
  const b = E.newCharacter("buccaneer", real, "t"); b.deck = [dry.id]; const was = E.sheet(b, real); b.deck = [fish.id];
  if (was.equipped.includes("pirate-garbs")) assert.equal(E.sheet(b, real).speed, was.speed + 1); else assert.fail("Pirate Garbs should be worn at the start");
  const k = E.newCharacter("baron", real, "t"); k.quirks.positive = ["baron-trained-enforcer"];
  assert.equal(E.sheet(k, real).features.find((f) => f.id === "shortsword").usesLeft, 1);
});
