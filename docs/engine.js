// Character rules for the builder and the manager. Pure functions: every change returns a new character.
// Numbers come from terms.json (scale, pack, hunger-point, rests, deck).

import { effectOf, counterList, costOf, usesFromRank, SEASONS, stockLimit, stockable } from "./special.js";

export const VERSION = 1;
export const HUNGER_MAX = 15;       // you count as Small
export const DECK = { min: 4, max: 12, copies: 3 };
export const LONG_REST_WAIT = 10;   // Board Turns
export const STATS = ["strength", "agility", "finesse", "knowledge", "instinct", "presence"];
const HISTORY = 30;

// A Skill Check: nothing is rolled. Meet or beat the DC and you succeed.
export const CHECK = { proficient: 2, advantage: 2, disadvantage: -2 };
export const meets = (score, dc, extra = 0) => score + extra >= dc;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const clone = (x) => JSON.parse(JSON.stringify(x));
const whole = (n) => (Number.isFinite(Number(n)) ? Math.trunc(Number(n)) : 0);

export function indexData(raw) {
  const by = (list) => new Map((list || []).map((x) => [x.id, x]));
  return { archetypes: by(raw.archetypes), items: by(raw.items), creatures: by(raw.creatures), sigils: by(raw.sigils), terms: by(raw.terms) };
}

const archetypeOf = (c, data) => {
  const a = data.archetypes.get(c.archetype);
  if (!a) throw new Error(`Unknown archetype: ${c.archetype}`);
  return a;
};
export const optionId = (o) => (typeof o === "string" ? o : o.id);
const bare = (ref) => ref.replace(/^item:/, "");

// Characters saved before a field existed get its default.
export const fill = (c) => ({ ...c, picks: c.picks || {}, raised: c.raised || [], ranks: c.ranks || {}, state: { ...c.state, counters: c.state.counters || {}, tile: c.state.tile || 1, save: c.state.save || 1, hungry: c.state.hungry || {}, equip: c.state.equip || {} } });

export function newCharacter(archetypeId, data, id = globalThis.crypto.randomUUID()) {
  const a = data.archetypes.get(archetypeId);
  if (!a) throw new Error(`Unknown archetype: ${archetypeId}`);
  return {
    version: VERSION, id, name: "", look: "", archetype: archetypeId,
    picks: {}, choices: {}, quirks: { positive: [], negative: [] },
    deck: starterDeck(a), favourite: null, pack: [], ranks: {}, raised: [], notes: "",
    state: {
      weight: 0, combatWeight: 0, foeWeight: 0, hunger: HUNGER_MAX, gold: a.gold || 0, bones: 0,
      used: {}, counters: {}, board: 1, turn: 0, lastLongRest: null, inCombat: false, round: 0, conditions: [],
      tile: 1, save: 1, hungry: {}, equip: {},
    },
    history: [],
  };
}

const starterDeck = (a, extra) => [...(a.starter?.creatures || []), ...(extra ? [extra] : []), ...(a.id === "unbound" ? ["unbound-card"] : [])];

// Ids of every Quirk and built-in choice you have, and what they add up to.
const chosenIds = (c) => [...c.quirks.positive, ...c.quirks.negative, ...Object.entries(c.choices).filter(([k]) => k !== "gift-2" || c.quirks.negative.length > 1).flatMap(([, v]) => v)];
const has = (c) => (id) => chosenIds(c).includes(id);
const effects = (c) => chosenIds(c).map(effectOf).filter(Boolean);
const total = (c, k) => effects(c).reduce((n, e) => n + (e[k] || 0), 0);
const last = (c, k) => effects(c).reduce((v, e) => (e[k] === undefined ? v : e[k]), undefined);
export const hungerMax = (c) => last(c, "hungerMax") ?? HUNGER_MAX;
export const startGold = (c, data) => (last(c, "goldSet") ?? (archetypeOf(c, data).gold || 0)) + total(c, "gold");
export const statScore = (c, a, id) => baseScore(c, a, id) + ((c.raised || []).includes(id) ? 2 : 0);
const baseScore = (c, a, id) => a.stats[id] + effects(c).reduce((n, e) => n + (e.stats?.[id] || 0), 0);
// Speed is a fixed number of Tiles, never below 2.
export function speedOf(c, a, worn = [], size = c.deck.length) {
  const base = a.stats.speed;
  const step = total(c, "step") - (has(c)("rebel-chains-of-leadership") ? (size >= 9 ? 2 : size >= 6 ? 1 : 0) : 0) - (worn.includes("plate-armor") ? 1 : 0) + ((c.raised || []).includes("agility") ? 1 : 0);
  return Math.max(2, base + step);
}
export function training(c, data) {
  const t = clone(archetypeOf(c, data).proficiencies || {});
  for (const e of effects(c)) for (const [k, v] of Object.entries(e.train || {})) t[k] = [...new Set([...(t[k] || []), ...v])];
  return t;
}
export function startingGear(c, data) {
  const a = archetypeOf(c, data), drop = effects(c).flatMap((e) => e.drop || []), unarmed = effects(c).some((e) => e.unarmed);
  const list = [...(a.gear || []), ...Object.values(c.choices).flat().filter((x) => x.startsWith("item:")), ...effects(c).flatMap((e) => e.give || []).filter((x) => !Object.values(c.choices).flat().includes(x))];
  return list.filter((x) => !drop.includes(x) && !(unarmed && data.items.get(bare(x))?.kind === "weapon"));
}
// A choice can stop mattering: no weapon for a Pacifist, no second gift with one Negative Quirk.
export function choiceSettled(c, ch, data) {
  if (ch.id === "gift-2" && c.quirks.negative.length < 2) return "Only with a second Negative Quirk";
  if (ch.id === "weapon" && effects(c).some((e) => e.unarmed)) return "Your Quirk leaves you without a weapon";
  if (effects(c).some((e) => e.settles === ch.id)) return "Your Quirk gives you both";
  return "";
}
// Building is over: the numbers that Quirks and gifts change are set once.
export function begin(c, data) {
  const n = clone(c); delete n.draft; n.history = [];
  n.state.gold = startGold(c, data); n.state.hunger = hungerMax(c);
  return n;
}

export const unboundTotal = (c) => (has(c)("unbound-species-birdman") ? 4 : 5) + (c.ranks?.["unbound-card"] > 1 ? 1 : 0);
const SPECIES = { goatkin: ["nature", "hooved", "diurnal", "toss"], giantborn: ["earth", "giant", "crepuscular", "regeneration"], wolfblood: ["nature", "canine", "nocturnal", "leader"], merthing: ["water", "amphibian", "crepuscular", "waterborne"], birdman: ["air", "avian", "diurnal", "airborne"], ratling: ["earth", "rodent", "nocturnal", "conceal"] };
// A card in your Deck. The Unbound's own card is made from the character.
export function cardOf(c, id, data) {
  if (id !== "unbound-card") return data.creatures.get(id) || data.items?.get(id);
  const t = unboundTotal(c), atk = clamp(c.picks?.atk ?? 2, 1, Math.min(4, t - 1)), s = SPECIES[(c.choices.species || [""])[0].replace("unbound-species-", "")];
  return { id, name: "Unbound Card", kind: "starter", atk, def: t - atk, cost: { type: "sacrifice", amount: 2 }, size: "medium", hostility: 0, class: s ? [s[0]] : [], tribes: s ? [s[1]] : [], period: s ? [s[2]] : [], sigils: s ? [{ id: s[3] }] : [] };
}
export function setUnbound(c, atk) { const n = clone(c); n.picks.atk = clamp(atk, 1, Math.min(4, unboundTotal(c) - 1)); return n; }

export const stockPower = (c, data) => (c.picks?.stock || []).reduce((n, id) => n + (data.sigils.get(id)?.power || 0), 0);
export function toggleStock(c, id, data) {
  const s = data.sigils.get(id), now = c.picks?.stock || []; if (!s || !stockable(s)) throw new Error(`Cannot stock: ${id}`);
  const n = clone(c);
  if (now.includes(id)) n.picks.stock = now.filter((x) => x !== id);
  else if (stockPower(c, data) + s.power <= stockLimit(c)) n.picks.stock = [...now, id];
  return n;
}
// Putting a Season in a Space swaps it with the one that was there.
const ORDERS = { "shaman-order-long-thaw": [1, 2, 0, 3], "shaman-order-warm-heart": [1, 0, 2, 3] };
export const ownYear = (c) => (c.choices.seasons || [])[0] === "shaman-order-own-year";
export const seasonOrder = (c) => (ownYear(c) && c.picks?.seasons) || (ORDERS[(c.choices.seasons || [])[0]] || [0, 1, 2, 3]).map((i) => SEASONS[i]);
export function setSeason(c, space, season) {
  const n = clone(c), o = [...seasonOrder(c)], from = o.indexOf(season); [o[space], o[from]] = [o[from], o[space]]; n.picks.seasons = o; return n;
}

// Building ------------------------------------------------------------------

export function pick(c, choiceId, option, data) {
  const choice = (archetypeOf(c, data).choices || []).find((x) => x.id === choiceId);
  if (!choice) throw new Error(`Unknown choice: ${choiceId}`);
  if (!choice.options.some((o) => optionId(o) === option)) throw new Error(`Not an option: ${option}`);
  const n = clone(c), now = n.choices[choiceId] || [];
  if (now.includes(option)) n.choices[choiceId] = now.filter((x) => x !== option);
  else if (choice.pick === 1) n.choices[choiceId] = [option];      // swapping is one tap
  else if (now.length < choice.pick) n.choices[choiceId] = [...now, option];
  if (choiceId === "extra-copy") {
    const a = archetypeOf(c, data), old = (c.choices[choiceId] || [])[0]?.split(":")[1], now2 = n.choices[choiceId][0]?.split(":")[1];
    if (old) n.deck.splice(n.deck.lastIndexOf(old), 1);
    if (now2) n.deck.splice(Math.min(a.starter.creatures.length, n.deck.length), 0, now2);
  }
  return n;
}

export function toggleQuirk(c, side, id, data) {
  const q = archetypeOf(c, data).quirks || {};
  if (!(q[side] || []).some((x) => x.id === id)) throw new Error(`Unknown quirk: ${id}`);
  const most = q.rule?.[side]?.[1] ?? 1;
  const n = clone(c), now = n.quirks[side];
  if (now.includes(id)) n.quirks[side] = now.filter((x) => x !== id);
  else if (most === 1) n.quirks[side] = [id];
  else if (now.length < most) n.quirks[side] = [...now, id];
  return n;
}

export function setFavourite(c, id) {
  if (!c.deck.includes(id)) throw new Error(`Not in your Deck: ${id}`);
  return { ...clone(c), favourite: c.favourite === id ? null : id };
}

// One entry per decision, with what is still missing in plain words.
export function progress(c, data) {
  const a = archetypeOf(c, data), out = [];
  for (const ch of a.choices || []) {
    const settled = choiceSettled(c, ch, data), left = settled ? 0 : Math.max(0, ch.pick - (c.choices[ch.id] || []).length);
    out.push({ id: ch.id, label: ch.label, left, done: left === 0, message: settled || (left ? `${left} ${left === 1 ? "choice" : "choices"} left` : "Done") });
  }
  if (a.id === "merchant") { const p = stockPower(c, data); out.push({ id: "stock", label: "Shop stock", left: p ? 0 : 1, done: p > 0, message: p ? `${p} of ${stockLimit(c)} Power` : "Pick at least 1 Sigil" }); }
  if (a.id === "unbound") { const u = cardOf(c, "unbound-card", data); out.push({ id: "unbound", label: "Your Unbound Card", left: 0, done: true, message: `${u.atk} ATK, ${u.def} DEF` }); }
  const q = a.quirks;
  if (q && ((q.positive || []).length || (q.negative || []).length)) {
    const [pMin] = q.rule?.positive || [0], [nMin] = q.rule?.negative || [0];
    const p = c.quirks.positive.length, n = c.quirks.negative.length;
    const needP = Math.max(0, pMin - p);
    const needN = Math.max(0, Math.max(nMin, q.rule?.linked ? p : 0) - n);
    const one = (q.negative || []).length ? "Quirk" : "Practiced skill", say = (k, w) => `Pick ${k} ${one === "Quirk" ? `${w} ` : ""}${one}${k === 1 ? "" : "s"}`;
    const msg = [needP && say(needP, "Positive"), needN && say(needN, "Negative")].filter(Boolean).join(". ");
    out.push({ id: "quirks", label: one === "Quirk" ? "Quirks" : "Practiced skill", left: needP + needN, done: !(needP + needN), message: msg || (p + n ? "Done" : "Optional") });
  }
  if (a.starter?.favourite_sigil) out.push({ id: "favourite", label: "Favourite creature", left: c.favourite ? 0 : 1, done: !!c.favourite, message: c.favourite ? "Done" : "Pick 1 creature" });
  const named = c.name.trim() !== "";
  out.push({ id: "name", label: "Name", left: named ? 0 : 1, done: named, message: named ? "Done" : "Give your character a name" });
  return out;
}
export const choicesLeft = (c, data) => progress(c, data).reduce((n, s) => n + s.left, 0);

// Everything the sheet shows, with the maths done ------------------------------

const ownItems = (c, data) => [...startingGear(c, data), ...c.pack].map(bare);

export function features(c, data) {
  const a = archetypeOf(c, data), q = a.quirks || {}, out = [];
  const add = (f, from) => f && !out.some((x) => x.id === f.id) && out.push({ ...f, from });
  for (const f of a.features || []) add(f, "trait");
  for (const ch of a.choices || []) for (const o of ch.options)
    if (typeof o === "object" && (c.choices[ch.id] || []).includes(o.id)) add(o, "choice");
  for (const side of ["positive", "negative"]) for (const f of q[side] || []) if (c.quirks[side].includes(f.id)) add(f, side);
  for (const id of ownItems(c, data)) if (!["trap", "totem"].includes(id)) add(data.items.get(id), "item");
  return out.map((f) => {
    const wear = f.kind === "weapon" && f.def ? Math.max(1, f.def + total(c, "weaponDef")) : undefined;
    const base = f.uses?.max ?? f.armor_uses ?? wear, rank = c.ranks?.[f.id] || 1;
    // A Rank with no text of its own gives 1 use, or 1 weapon DEF.
    let max = base;
    if (base !== undefined) for (let r = 2; r <= rank; r++) { const t = (f.ranks || []).find((x) => x.rank === r); if (!t) max++; else max = usesFromRank(t.effect, f) ?? max; }
    for (const e of effects(c)) if (e.uses?.[f.id]) max += e.uses[f.id];
    const pay = costOf(f, c, has(c));
    f = { ...f, pay, rank, canRank: base !== undefined || (f.ranks || []).length > 0 };
    const per = f.uses?.per ?? (max === undefined ? undefined : "repair");
    return max === undefined ? f : { ...f, usesMax: max, usesPer: per, usesLeft: Math.max(0, max - (c.state.used[f.id] || 0)) };
  });
}

// One Rank raise for each board you finish. Rank 3 is the most.
export const raisesLeft = (c) => Math.max(0, c.state.board - 1 - Object.values(c.ranks || {}).reduce((n, r) => n + r - 1, 0) - (c.raised || []).length);
// Instead of a Rank, a raise can add 2 to one stat, up to 16, once for each stat.
export const canRaiseStat = (c, id, data) => raisesLeft(c) > 0 && !(c.raised || []).includes(id) && statScore(c, archetypeOf(c, data), id) <= 14;
export const raiseStat = (c, id, data) => !STATS.includes(id) || !canRaiseStat(c, id, data) ? c : change(c, `Raised ${id[0].toUpperCase() + id.slice(1)} by 2`, (s, n) => { n.raised = [...(n.raised || []), id]; });
export const canRaise = (c, data) => raisesLeft(c) > 0 && (features(c, data).some((f) => f.canRank && f.rank < 3) || STATS.some((id) => canRaiseStat(c, id, data)));
export function raiseRank(c, id, data) {
  const f = features(c, data).find((x) => x.id === id);
  if (!f?.canRank || f.rank >= 3 || !raisesLeft(c)) return c;
  return change(c, `Raised ${f.name} to Rank ${f.rank + 1}`, (s, n) => { n.ranks = { ...n.ranks, [id]: f.rank + 1 }; });
}

// You equip one weapon and one set of armor. What you did not equip takes Pack slots.
export function equipped(c, data) {
  const own = ownItems(c, data), of = (kind) => own.filter((id) => data.items.get(id)?.kind === kind);
  const both = effects(c).some((e) => e.settles === "weapon"), w = of("weapon"), a = of("armor"), { weapon, armor } = c.state.equip || {};
  return [...(both ? w : [w.includes(weapon) ? weapon : w[0]]), a.includes(armor) ? armor : a[0]].filter(Boolean);
}
export const equip = (c, id, data) => { const i = data.items.get(id); return !i || c.state.inCombat || equipped(c, data).includes(id) ? c : change(c, `Equipped ${i.name}`, (s) => { s.equip = { ...s.equip, [i.kind]: id }; }); };

const takesSlot = (i, tools) => {
  if (!i) return 1;
  if (i.id === "trap" || i.id === "totem") return 0;
  if (i.kind === "tool" && (tools || []).some((t) => t === i.type || t === i.name || t === `${i.name}s`)) return 0;
  return i.slots ?? 1;
};

export function sheet(c, data) {
  const a = archetypeOf(c, data), s = c.state, weight = s.weight + s.combatWeight, scale = a.stats.scale;
  const t = training(c, data), packMax = a.stats.pack + total(c, "pack");
  const worn = equipped(c, data), free = [...worn], packUsed = ownItems(c, data).reduce((n, id) => { const at = free.indexOf(id); if (at >= 0) { free.splice(at, 1); return n; } return n + takesSlot(data.items.get(id), t.tools); }, 0);
  return {
    archetype: a,
    stats: STATS.map((id) => ({ id, score: statScore(c, a, id) })),
    speed: speedOf(c, a, worn, c.deck.filter((id) => cardOf(c, id, data)?.size).length) + (garbs(c, data, worn) ? 1 : 0), equipped: worn, training: t, counters: counters(c, data),
    scale: {
      max: scale, weight, left: Math.max(0, scale - weight), brink: weight < scale && scale - weight <= 2,
      outcome: weight > scale ? "die" : weight === scale ? "faint" : null,
      tipped: !s.inCombat || s.foeWeight === weight ? "level" : s.foeWeight > weight ? "favor" : "against",
    },
    hunger: { now: s.hunger, max: hungerMax(c), starving: s.hunger === 0 },
    pack: { used: packUsed, max: packMax, over: packUsed > packMax },
    features: features(c, data),
    longRest: longRestReady(c),
    deck: checkDeck(c.deck, data),
  };
}

// Pirate Garbs: +1 Speed with an Amphibian or Crustacean creature in the Deck, while the armor is not Broken.
const garbs = (c, data, worn) => worn.includes("pirate-garbs") && features(c, data).find((f) => f.id === "pirate-garbs")?.usesLeft > 0 && c.deck.some((id) => cardOf(c, id, data)?.tribes?.some((t) => t === "amphibian" || t === "crustacean"));

export function counters(c, data) {
  const a = archetypeOf(c, data);
  return counterList(c, a, ownItems(c, data).map((i) => data.items.get(i)), has(c)).map((k) => ({ ...k, now: c.state.counters?.[k.id] ?? k.start }));
}

export function checkDeck(deck, data) {
  const count = {}, problems = [];
  for (const id of deck) count[id] = (count[id] || 0) + 1;
  if (deck.length < DECK.min) problems.push(`Add ${DECK.min - deck.length} more. A Deck needs at least ${DECK.min} cards.`);
  if (deck.length > DECK.max) problems.push(`Remove ${deck.length - DECK.max}. A Deck holds at most ${DECK.max} cards.`);
  for (const [id, n] of Object.entries(count)) if (n > DECK.copies)
    problems.push(`Remove ${n - DECK.copies} ${cardOf({ picks: {}, choices: {}, quirks: { positive: [], negative: [] } }, id, data)?.name || id}. You can have ${DECK.copies} copies at most.`);
  return { size: deck.length, count, problems };
}

// Playing. change() keeps what undo needs. --------------------------------------

export function change(c, label, edit) {
  const before = clone({ state: c.state, pack: c.pack, deck: c.deck, ranks: c.ranks, raised: c.raised }), n = clone(c);
  edit(n.state, n);
  if (JSON.stringify(before) === JSON.stringify({ state: n.state, pack: n.pack, deck: n.deck, ranks: n.ranks, raised: n.raised })) return c;
  n.history = [...c.history, { label, before }].slice(-HISTORY);
  return n;
}
export function undo(c) {
  const last = c.history.at(-1);
  return last ? { ...clone(c), ...clone(last.before), history: c.history.slice(0, -1) } : c;
}

// Weight from the board stops at your Scale: you can Die only in combat.
export const takeWeight = (c, n, data) => change(c, `Took ${whole(n)} Weight`, (s) => {
  const add = Math.max(0, whole(n)); if (s.inCombat) s.combatWeight += add; else s.weight = Math.min(s.weight + add, data ? archetypeOf(c, data).stats.scale : Infinity);
});
export const removeWeight = (c, n) => change(c, `Restored ${whole(n)} Scale`, (s) => {
  let k = Math.max(0, whole(n)); const a = Math.min(k, s.combatWeight);
  s.combatWeight -= a; k -= a; s.weight = Math.max(0, s.weight - k);
});
export const foeWeight = (c, n) => change(c, "Changed your opponent's Weight", (s) => { s.foeWeight = Math.max(0, s.foeWeight + whole(n)); });
export const addGold = (c, n) => change(c, `${whole(n) < 0 ? "Spent" : "Gained"} ${Math.abs(whole(n))} Gold`, (s) => { s.gold = Math.max(0, s.gold + whole(n)); });
export const addBones = (c, n) => change(c, "Changed Bones", (s) => { s.bones = Math.max(0, s.bones + whole(n)); });
export const eat = (c, n) => change(c, `${whole(n) < 0 ? "Lost" : "Restored"} ${Math.abs(whole(n))} Hunger`, (s) => { s.hunger = clamp(s.hunger + whole(n), 0, hungerMax(c)); });

export function use(c, id, data) {
  const f = features(c, data).find((x) => x.id === id);
  if (!f) throw new Error(`You do not have: ${id}`);
  if ((f.usesMax === undefined && !f.pay.length) || cannotUse(c, f, data)) return c;
  return change(c, `Used ${f.name}`, (s) => {
    if (f.usesMax !== undefined) s.used[id] = (s.used[id] || 0) + 1;
    for (const p of f.pay) {
      if (p.counter) s.counters = { ...s.counters, [p.counter]: counterNow(c, p.counter, data) - p.n };
      if (p.uses) s.used[p.uses] = (s.used[p.uses] || 0) + p.n;
      if (p.gold) { s.gold -= p.gold; s.counters = { ...s.counters, [p.gain]: counterNow(c, p.gain, data) + 1 }; }
    }
  });
}
const counterNow = (c, id, data) => counters(c, data).find((k) => k.id === id)?.now ?? 0;
// Why a feature cannot be used now, in words, or "".
export function cannotUse(c, f, data) {
  if (f.usesMax !== undefined && f.usesLeft < 1) return f.usesPer === "repair" ? "Broken" : "No uses left";
  for (const p of f.pay || []) {
    if (p.counter && counterNow(c, p.counter, data) < p.n) return `Not enough ${counters(c, data).find((k) => k.id === p.counter)?.name || p.name}`;
    if (p.uses && !(features(c, data).find((x) => x.id === p.uses)?.usesLeft >= p.n)) return `No ${p.name} left`;
    if (p.gold) { const k = counters(c, data).find((x) => x.id === p.gain); if (c.state.gold < p.gold) return "Not enough Gold"; if (k.now >= k.hard) return `You cannot hold more ${k.name}`; }
  }
  return "";
}
export function count(c, id, d, data) {
  const k = counters(c, data).find((x) => x.id === id); if (!k) return c;
  const room = k.group === "Totem Heads" && d > 0 ? k.hard - counters(c, data).filter((x) => x.group === k.group).reduce((n, x) => n + x.now, 0) : Infinity;
  return change(c, `${d < 0 ? "Used" : "Added"} ${k.name}`, (s) => { s.counters = { ...s.counters, [id]: clamp(k.now + Math.min(d, room), 0, k.hard) }; });
}
export function turnHeads(c, id, data) {
  const k = counters(c, data).find((x) => x.id === id); if (!k?.turn || k.now < k.need) return c;
  return change(c, `Made 1 of ${k.name.replace("Heads", "Totems")}`, (s) => { s.counters = { ...s.counters, [id]: k.now - k.need, [k.turn]: counterNow(c, k.turn, data) + 1 }; });
}
export const giveBack = (c, id) => change(c, "Gave back 1 use", (s) => { if (s.used[id] > 1) s.used[id]--; else delete s.used[id]; });

const restore = (s, n, data, pers) => { for (const f of features(n, data)) if (pers.includes(f.usesPer)) delete s.used[f.id]; };
const boardTurn = (s, n, data) => {
  s.turn++; s.hunger = Math.max(0, s.hunger - 1);
  const h = {}; for (const k of data ? deckCards(n, data) : []) if (k.max) h[k.key] = Math.min(k.max, k.max - k.now + 1);
  s.hungry = h;
};
// Every card in the Deck by itself, with its own Hunger Points.
const FULL = { tiny: 15, small: 15, medium: 10, large: 8, huge: 6, gargantuan: 5 };
export function deckCards(c, data) {
  const seen = {};
  return c.deck.map((id, at) => { const n = seen[id] = (seen[id] ?? -1) + 1, key = `${id}#${n}`, card = cardOf(c, id, data), max = card?.size && id !== "unbound-card" && !card.sigils?.some((s) => s.id === "undead-nature") ? FULL[card.size] : 0; return { id, at, key, card, max, now: Math.max(0, max - (c.state.hungry?.[key] || 0)) }; });
}
export function feed(c, key, n, data) {
  const k = deckCards(c, data).find((x) => x.key === key); if (!k?.max) return c;
  const now = clamp(k.now + n, 0, k.max); return now === k.now ? c : change(c, `${n > 0 ? "Fed" : "Hunger of"} ${k.card.name}`, (s) => { s.hungry = { ...s.hungry, [key]: k.max - now }; });
}
export function release(c, key, data) {
  const all = deckCards(c, data), k = all.find((x) => x.key === key); if (!k) return c;
  return change(c, `Released ${k.card.name}`, (s, n) => { const h = all.filter((x) => x !== k).map((x) => x.max - x.now); n.deck.splice(k.at, 1); s.hungry = {}; deckCards(n, data).forEach((x, i) => { if (h[i]) s.hungry[x.key] = h[i]; }); });
}
export const move = (c, n) => change(c, n < 0 ? "Moved back" : "Moved", (s) => { s.tile = clamp(s.tile + n, 1, 999); });
export const setSave = (c) => change(c, "Set the Save Point", (s) => { s.save = s.tile; });
// How good a camp is: Instinct, plus 2 for each of fire, shelter and watch.
export const CAMP = 14;
export const camp = (c, data, extras) => statScore(c, archetypeOf(c, data), "instinct") + 2 * extras;

// After you Faint on the board you lose this turn and wake with no Weight.
export const nextBoardTurn = (c, data) => c.state.inCombat ? c : change(c, "Started a Board Turn", (s, n) => {
  boardTurn(s, n, data); if (data && s.weight >= archetypeOf(c, data).stats.scale) s.weight = 0;
});

// Starving: you start each combat with 1 Weight.
export const startCombat = (c) => c.state.inCombat ? c : change(c, "Started combat", (s) => {
  Object.assign(s, { inCombat: true, round: 1, foeWeight: 0, bones: 0, combatWeight: s.hunger === 0 ? 1 : 0 });
});
export const nextRound = (c, data) => !c.state.inCombat ? c : change(c, "Started the next Round", (s, n) => {
  if (s.round >= 10) { s.combatWeight += s.round - 9; s.foeWeight += s.round - 9; }   // Deep Freeze
  s.round++; restore(s, n, data, ["turn"]);
});
export const endCombat = (c, data) => !c.state.inCombat ? c : change(c, "Ended combat", (s, n) => {
  const { max } = { max: archetypeOf(n, data).stats.scale };
  if (s.weight + s.combatWeight > max) s.tile = s.save;            // you Died: back to your Save Point
  if (s.weight + s.combatWeight >= max) s.weight = 0;              // you Fainted or Died: no Weight left
  Object.assign(s, { inCombat: false, round: 0, foeWeight: 0, bones: 0, combatWeight: 0 });
  if (s.counters) { s.counters = { ...s.counters }; delete s.counters.fodder; }   // the Fodder Pool refills
  restore(s, n, data, ["turn", "combat"]);
});

export function longRestReady(c) {
  const last = c.state.lastLongRest, wait = last === null ? 0 : Math.max(0, LONG_REST_WAIT - (c.state.turn - last));
  return { ready: !c.state.inCombat && wait === 0, wait };
}
export const shortRest = (c, data) => c.state.inCombat ? c : change(c, "Took a Short Rest", (s, n) => {
  boardTurn(s, n, data); s.weight = 0; restore(s, n, data, ["short-rest"]);
});
// ok: false when a Camp card brings trouble, which leaves a Short Rest. safe: a Safe Rest sets the Save Point.
// mend: a weapon or armor that gets back 1 DEF or 1 use when the rest succeeds.
export function longRest(c, data, ok = true, mend, safe = false) {
  if (!longRestReady(c).ready) return c;
  return change(c, ok ? "Took a Long Rest" : "Trouble in camp: took a Short Rest", (s, n) => {
    boardTurn(s, n, data); if (!ok) { s.weight = 0; restore(s, n, data, ["short-rest"]); return; }
    if (safe) s.save = s.tile;
    s.weight = 0; s.lastLongRest = s.turn; s.conditions = s.conditions.filter((x) => x !== "injured");
    restore(s, n, data, ["short-rest", "long-rest"]);
    for (const k of counters(n, data)) if (k.rest && k.now < k.max) s.counters = { ...s.counters, [k.id]: k.rest === "full" ? k.max : Math.min(k.max, k.now + k.rest) };
    if (mend && s.used[mend] && --s.used[mend] === 0) delete s.used[mend];
  });
}
export const nextBoard = (c, data) => c.state.board >= 10 || c.state.inCombat ? c : change(c, `Reached Board ${c.state.board + 1}`, (s, n) => {
  s.board++; s.tile = 1; s.save = 1; restore(s, n, data, ["board"]);
});
export const repair = (c, id) => change(c, "Repaired gear", (s) => { delete s.used[id]; });

// Files ------------------------------------------------------------------------

export const toFile = (c) => JSON.stringify({ frigid: "character", ...c, history: [] }, null, 2);
export function fromFile(text, data) {
  let x; try { x = JSON.parse(text); } catch { throw new Error("This file is not a Frigid character."); }
  if (!x || x.frigid !== "character") throw new Error("This file is not a Frigid character.");
  if (x.version > VERSION) throw new Error("This character was made with a newer version of the site. Reload the page and try again.");
  if (!data.archetypes.has(x.archetype)) throw new Error("This character's archetype is not on the site any more.");
  const base = newCharacter(x.archetype, data), str = (v) => (typeof v === "string" ? v.slice(0, 5000) : "");
  const ids = (v) => (Array.isArray(v) ? v.filter((i) => typeof i === "string") : []);
  const a = data.archetypes.get(x.archetype), s = x.state || {}, num = (k, lo, hi) => clamp(Number.isFinite(s[k]) ? Math.trunc(s[k]) : base.state[k], lo, hi);
  const choices = {};
  for (const ch of a.choices || []) choices[ch.id] = ids(x.choices?.[ch.id]).filter((i) => ch.options.some((o) => optionId(o) === i)).slice(0, ch.pick);
  const quirk = (k) => ids(x.quirks?.[k]).filter((i) => (a.quirks?.[k] || []).some((f) => f.id === i));
  const used = {}; for (const [k, v] of Object.entries(s.used || {})) if (Number.isInteger(v) && v > 0) used[k] = v;
  const pk = x.picks || {}, picks = {}; if (Number.isInteger(pk.atk)) picks.atk = clamp(pk.atk, 1, 4);
  if (Array.isArray(pk.stock)) picks.stock = [...new Set(ids(pk.stock))].filter((i) => data.sigils.has(i) && stockable(data.sigils.get(i)));
  if (Array.isArray(pk.seasons) && SEASONS.every((q) => pk.seasons.includes(q)) && pk.seasons.length === 4) picks.seasons = [...pk.seasons];
  const count = {}; for (const [k, v] of Object.entries(s.counters || {})) if (Number.isInteger(v) && v >= 0 && v < 1000) count[k] = v;
  const ranks = {}; for (const [k, v] of Object.entries(x.ranks || {})) if (v === 2 || v === 3) ranks[k] = v;
  const big = 1e6;
  return {
    ...base, ranks, picks, raised: [...new Set(ids(x.raised))].filter((i) => STATS.includes(i)), name: str(x.name), look: str(x.look), notes: str(x.notes), favourite: str(x.favourite) || null, choices,
    quirks: { positive: quirk("positive"), negative: quirk("negative") },
    deck: Array.isArray(x.deck) ? ids(x.deck).filter((i) => data.creatures.has(i) || ["terrain", "stadium"].includes(data.items.get(i)?.kind) || (i === "unbound-card" && x.archetype === "unbound")) : base.deck,
    pack: ids(x.pack).filter((i) => data.items.has(bare(i))),
    state: {
      weight: num("weight", 0, 99), combatWeight: num("combatWeight", 0, 99), foeWeight: num("foeWeight", 0, 99), hunger: num("hunger", 0, HUNGER_MAX),
      gold: num("gold", 0, big), bones: num("bones", 0, 999), used, counters: count, board: num("board", 1, 10), turn: num("turn", 0, big),
      lastLongRest: Number.isInteger(s.lastLongRest) ? s.lastLongRest : null, inCombat: s.inCombat === true, round: num("round", 0, 999), conditions: ids(s.conditions),
      tile: num("tile", 1, 999), save: num("save", 1, 999), hungry: Object.fromEntries(Object.entries(s.hungry || {}).filter(([, v]) => Number.isInteger(v) && v > 0 && v < 16)),
      equip: Object.fromEntries(["weapon", "armor"].filter((k) => data.items.get(s.equip?.[k])?.kind === k).map((k) => [k, s.equip[k]])),
    },
  };
}
export { stockLimit, stockable } from "./special.js";
