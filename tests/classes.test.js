// Builds and plays every class with the published data.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as E from "../src/app/engine.js";
const load = (n) => JSON.parse(readFileSync(new URL(`../data/v2/${n}.json`, import.meta.url)));
const raw = { archetypes: load("archetypes"), items: load("items"), creatures: load("creatures"), sigils: load("sigils"), terms: load("terms") }, data = E.indexData(raw);

function build(id, want = {}) {
  const a = data.archetypes.get(id); let c = { ...E.newCharacter(id, data, "t"), draft: true, name: "T" };
  for (const q of want.quirks || []) c = E.toggleQuirk(c, a.quirks.positive.some((x) => x.id === q) ? "positive" : "negative", q, data);
  const rule = a.quirks.rule; 
  for (const side of ["positive", "negative"]) while (c.quirks[side].length < Math.max(rule[side][0], side === "negative" && rule.linked ? c.quirks.positive.length : 0)) c = E.toggleQuirk(c, side, a.quirks[side].find((q) => !c.quirks[side].includes(q.id)).id, data);
  for (const ch of a.choices || []) for (const o of ch.options.slice(0, ch.pick)) c = E.pick(c, ch.id, (want[ch.id] && !(c.choices[ch.id] || []).length) ? want[ch.id] : E.optionId(o), data);
  if (id === "merchant") c = E.toggleStock(c, raw.sigils.find((s) => s.color === "yellow" && s.power === 4).id, data);
  return E.begin(E.setFavourite(c, c.deck[0]), data);
}
const f = (c, id) => E.features(c, data).find((x) => x.id === id), k = (c, id) => E.counters(c, data).find((x) => x.id === id).now;
const boards = (c, n) => { for (let i = 0; i < n; i++) c = E.nextBoard(c, data); return c; };

for (const a of raw.archetypes) test(`${a.name}: build, use everything, rest, save`, () => {
  let c = build(a.id); assert.equal(E.choicesLeft(c, data), 0, JSON.stringify(E.progress(c, data).filter((p) => p.left)));
  const s = E.sheet(c, data); assert.deepEqual(s.deck.problems, []); assert.ok(!s.pack.over, `Pack ${s.pack.used}/${s.pack.max}`);
  assert.ok(Number.isInteger(s.speed) && s.speed > 0, `Speed ${s.speed}`);
  for (const x of s.features) { const u = E.use(c, x.id, data); if (x.usesMax || x.pay.length) if (x.id !== "trapper-new-traps") assert.notEqual(u, c, `${x.id} cannot be used: ${E.cannotUse(c, x, data)}`); for (const q of E.counters(u, data)) assert.ok(q.now >= 0); }
  for (const x of s.features) c = E.use(c, x.id, data);
  c = E.longRest(c, data); for (const x of E.features(c, data)) if (["long-rest", "short-rest"].includes(x.usesPer)) assert.equal(x.usesLeft, x.usesMax, x.id);
  const r = boards(c, 9); let n = r; for (const x of E.features(r, data)) for (let i = 0; i < 2; i++) n = E.raiseRank(n, x.id, data);
  for (const x of E.STATS) n = E.raiseStat(n, x, data); assert.equal(E.canRaise(n, data), false); for (const x of E.features(n, data)) if (x.usesMax !== undefined) assert.ok(x.usesMax >= E.features(r, data).find((y) => y.id === x.id).usesMax, `${x.id} lost uses at Rank ${x.rank}`);
  const back = E.fromFile(E.toFile(n), data); assert.deepEqual(E.sheet(back, data), E.sheet(n, data));
});
// Every Quirk alone must build and give sane numbers.
test("every Quirk builds", () => { for (const a of raw.archetypes) for (const q of [...a.quirks.positive, ...a.quirks.negative]) { const s = E.sheet(build(a.id, { quirks: [q.id] }), data); assert.ok(s.pack.max > 0 && s.hunger.now === s.hunger.max && !s.pack.over, `${q.id} pack ${s.pack.used}/${s.pack.max}`); } });

test("Quirks change the numbers they name", () => {
  assert.equal(build("buccaneer", { quirks: ["buccaneer-stashed-fortune"] }).state.gold, 40);
  assert.equal(build("shaman", { quirks: ["shaman-pacifist"] }).state.gold, 0);
  const b = E.sheet(build("forge", { quirks: ["forge-the-beard-remains", "forge-bigbelly"] }), data), plain = E.sheet(build("forge"), data);
  assert.equal(b.hunger.max, 10); assert.equal(b.speed, plain.speed + 1); assert.equal(b.stats[1].score, plain.stats[1].score + 2);
  assert.ok(f(build("buccaneer", { quirks: ["buccaneer-armed-to-the-teeth"] }), "flintlock") && f(build("buccaneer", { quirks: ["buccaneer-armed-to-the-teeth"] }), "cutlass"));
  assert.ok(!f(build("inquisitor", { quirks: ["inquisitor-pacifist"] }), "cane"));
  assert.ok(E.sheet(build("baron", { quirks: ["baron-trained-enforcer"] }), data).training.weapons.includes("Swords"));
});
test("Magician spends and refills Mana", () => {
  let c = build("magician", { quirks: ["magician-graduate"] }); assert.equal(k(c, "mana"), 12);
  c = E.use(E.use(c, "magician-polymorph", data), "magician-polymorph", data); assert.equal(k(c, "mana"), 4); c = E.use(c, "magician-ward", data); assert.equal(k(c, "mana"), 1);
  assert.match(E.cannotUse(c, f(c, "magician-ward"), data), /Not enough Mana/); assert.equal(k(E.longRest(c, data), "mana"), 12);
  const a = build("magician", { quirks: ["magician-abracadabra"] }); assert.equal(k(E.use(a, "magician-invisibility", data), "mana"), 8);
});
test("Hermit Mantras share 4 points", () => { let c = build("hermit"); for (const m of ["denial", "reflection", "simplicity", "summoning", "denial"]) c = E.use(c, `hermit-mantra-of-${m}`, data); assert.equal(f(c, "hermit-mantra").usesLeft, 0); assert.match(E.cannotUse(c, f(c, "hermit-mantra-of-denial"), data), /No Mantra Point/); });
test("Trapper holds 3 Traps, or 4 at Rank 2", () => {
  let c = build("trapper"); assert.match(E.cannotUse(c, f(c, "trapper-new-traps"), data), /cannot hold more/);
  c = E.use(c, "trapper-traps", data); assert.equal(k(c, "trap"), 2); assert.equal(k(E.longRest(c, data), "trap"), 3);
  const g = c.state.gold; c = E.use(c, "trapper-new-traps", data); assert.equal(c.state.gold, g - 10); assert.equal(k(c, "trap"), 3);
  c = E.raiseRank(E.nextBoard(c, data), "trapper-traps", data); assert.equal(k(E.count(c, "trap", 5, data), "trap"), 4);
});
test("Shaman turns 3 Heads into a Totem and holds 6 Heads", () => {
  let c = build("shaman"); for (let i = 0; i < 4; i++) c = E.count(c, "head-fire", 1, data); for (let i = 0; i < 4; i++) c = E.count(c, "head-air", 1, data);
  assert.equal(k(c, "head-air"), 2); c = E.turnHeads(c, "head-fire", data); assert.equal(k(c, "head-fire"), 1); assert.equal(k(c, "totem-fire"), 1);
  c = E.pick(c, "seasons", "shaman-order-own-year", data); c = E.setSeason(c, 0, "Autumn"); assert.deepEqual([...E.seasonOrder(c)].sort(), ["Autumn", "Spring", "Summer", "Winter"]); assert.equal(E.seasonOrder(c)[0], "Autumn");
});
test("Merchant stock stops at 15 Power", () => { let c = build("merchant"); for (const s of raw.sigils.filter((s) => s.color === "yellow" && s.power <= 4)) if (!c.picks.stock.includes(s.id)) c = E.toggleStock(c, s.id, data); assert.ok(E.stockPower(c, data) <= 15 && E.stockPower(c, data) >= 12); });
test("Unbound Card splits its points within the limits", () => {
  let c = build("unbound", { species: "unbound-species-goatkin" }); const card = (x) => E.cardOf(x, "unbound-card", data);
  assert.equal(card(c).atk + card(c).def, 5); c = E.setUnbound(c, 9); assert.deepEqual([card(c).atk, card(c).def], [4, 1]); c = E.setUnbound(c, 0); assert.equal(card(c).atk, 1);
  const b = E.setUnbound(build("unbound", { species: "unbound-species-birdman" }), 9); assert.deepEqual([card(b).atk, card(b).def], [3, 1]);
});
test("Wretched: 1 or 2 Negative Quirks, a gift for each", () => {
  const q = data.archetypes.get("wretched").quirks.negative; const need = (c, id) => E.progress(c, data).find((p) => p.id === id).left;
  let c = E.newCharacter("wretched", data, "t"); assert.equal(need(c, "quirks"), 1); c = E.toggleQuirk(c, "negative", q[0].id, data); assert.equal(need(c, "quirks"), 0); assert.equal(need(c, "gift-2"), 0);
  c = E.toggleQuirk(c, "negative", q[1].id, data); assert.equal(need(c, "gift-2"), 1);
  c = E.pick(E.pick(c, "gift", "wretched-gift-cower", data), "gift-2", "wretched-gift-purse-2", data); assert.equal(f(c, "wretched-hide-behind").usesMax, 4); assert.equal(E.startGold(c, data), 5);
});
test("the second copy swaps and never piles up", () => { let c = build("knight"); const n = c.deck.length; c = E.pick(c, "extra-copy", "creature:horse", data); assert.equal(c.deck.length, n); assert.equal(c.deck.filter((x) => x === "horse").length, 2); });
test("a raise can add 2 to a stat once, up to 16", () => {
  let c = boards(build("shaman"), 9); const st = (x, id) => E.sheet(x, data).stats.find((q) => q.id === id); const before = st(c, "agility").score;
  c = E.raiseStat(c, "agility", data); assert.equal(st(c, "agility").score, before + 2); assert.equal(E.raiseStat(c, "agility", data), c); assert.equal(E.raisesLeft(c), 8);
  assert.deepEqual(E.fromFile(E.toFile(c), data).raised, ["agility"]); assert.deepEqual(E.undo(c).raised, []);
  const m = boards(build("magician"), 2); assert.equal(E.raiseStat(m, "knowledge", data), m);
});
test("every class can spend all 9 raises", () => { for (const a of raw.archetypes) { let c = boards(build(a.id), 9); for (const x of E.STATS) c = E.raiseStat(c, x, data); for (const x of E.features(c, data)) for (let i = 0; i < 2; i++) c = E.raiseRank(c, x.id, data); assert.equal(E.raisesLeft(c), 0, a.id); } });
test("Totem Heads Ranks change how many Heads you need and hold", () => {
  let c = boards(build("shaman"), 2); const k = (x, id) => E.counters(x, data).find((q) => q.id === id);
  c = E.raiseRank(c, "shaman-totem-heads", data); c = E.count(c, "head-fire", 2, data); c = E.turnHeads(c, "head-fire", data); assert.equal(k(c, "head-fire").now, 0); assert.equal(k(c, "totem-fire").now, 1);
  c = E.raiseRank(c, "shaman-totem-heads", data); for (let i = 0; i < 12; i++) c = E.count(c, i % 2 ? "head-air" : "head-fire", 1, data); assert.equal(k(c, "head-air").now + k(c, "head-fire").now, 8);
});
test("each card has its own Hunger Points, and they follow it when a card leaves", () => {
  let c = build("buccaneer"); const k = (x, key) => E.deckCards(x, data).find((q) => q.key === key)?.now;
  c.deck = ["blue-crab", "octopus", "blue-crab"]; c = E.nextBoardTurn(c, data); assert.equal(k(c, "blue-crab#1"), 7); c = E.feed(c, "blue-crab#1", 5, data); assert.equal(k(c, "blue-crab#1"), 8); assert.equal(k(c, "blue-crab#0"), 7);
  c = E.release(c, "blue-crab#0", data); assert.equal(k(c, "blue-crab#0"), 8); assert.equal(c.deck.length, 2); for (let i = 0; i < 20; i++) c = E.nextBoardTurn(c, data); assert.equal(k(c, "octopus#0"), 0);
});
test("equipped gear is free, spare gear takes a slot", () => {
  let c = build("buccaneer"); const used = (x) => E.sheet(x, data).pack.used, u = used(c); c.pack = ["item:longsword"]; assert.equal(used(c), u + 1);
  c = E.equip(c, "longsword", data); assert.equal(used(c), u + 1); assert.ok(E.equipped(c, data).includes("longsword"));
});
test("Tiles, Save Point and camp", () => {
  let c = E.move(build("buccaneer"), 11); c = E.longRest(c, data, true, "", true); assert.equal(c.state.save, 12); c = E.startCombat(E.move(c, 5)); c = E.takeWeight(c, 9, data); c = E.endCombat(c, data); assert.equal(c.state.tile, 12);
  assert.equal(E.camp(c, data, 1), 14); assert.equal(E.nextBoard(c, data).state.tile, 1); assert.equal(E.fromFile(E.toFile(c), data).state.save, 12);
});
