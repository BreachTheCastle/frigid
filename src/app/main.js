import * as E from "./engine.js";
import * as S from "./store.js";
import { esc, plain } from "./text.js";
import { setupTooltips } from "./tooltip.js";
import { makeRenderers, rows, chips, sorter, btn, pips, seg, ic, title, costName, costIcon, KINDS, PER_BACK } from "./ui.js";
import { BY_HAND } from "./special.js";
import { rulesPage } from "./rulespage.js";

const raw = await (await fetch(new URL("data.json", import.meta.url))).json();
const ix = E.indexData(raw);
const db = { archetype: ix.archetypes, item: ix.items, creature: ix.creatures, sigil: ix.sigils, term: ix.terms,
  art: new Set([...document.querySelectorAll('symbol[id^="a-"]')].map((s) => s.id.slice(2))) };
const R = makeRenderers(db);
const app = document.getElementById("app"), live = document.getElementById("live");
const ui = { sel: null, filter: {}, sort: {}, q: "", badge: "all", amount: 1, more: 40, asking: null, warn: "" };
let hero = null;                                   // the character on screen
const SKEY = "frigid.current";

const ses = { get: () => { try { return localStorage.getItem(SKEY); } catch { return null; } }, set: (v) => { try { localStorage.setItem(SKEY, v); } catch {} } };
const power = (c) => `<span aria-hidden="true">${c.atk} / ${c.def}</span><span class="sr">${c.atk} ATK, ${c.def} DEF</span>`;
const usable = () => S.listCharacters().filter((c) => c?.state && ix.archetypes.has(c.archetype)).map(E.fill);
const say = (m) => { live.textContent = ""; requestAnimationFrame(() => (live.textContent = m)); };
function keep(c, msg) {
  hero = c; ses.set(c.id);
  ui.warn = S.saveCharacter(c) ? "" : "This browser is not saving. Download your character before you close the page.";
  if (msg) say(msg);
}

// Routes: #/sheet, #/build/step, #/rules/chapter/section, #/library/kind/id, #/class/id, #/search -----------------
const route = () => { const [v = "home", a, b] = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent); return { v: v || "home", a, b }; };
const go = (h) => { if (location.hash === h) draw(true); else location.hash = h; };
const hrefFor = (kind, id) => `#/library/${KINDS[kind]}/${id}`;

const NAV = [["sheet", "Sheet", "i-sheet"], ["build", "Build", "i-build"], ["rules", "Rules", "i-rules"], ["library", "Library", "i-library"], ["dm", "DM", "i-deck"], ["search", "Search", "i-search"]];
const nav = (cls, v) => `<nav class="${cls}" aria-label="Main">${cls === "rail" ? `<a class="logo" href="#/home"${v === "home" ? ' aria-current="page"' : ""}>Frigid</a>` : ""}${NAV.map(([id, n, i]) => `<a href="#/${id}"${(v === "class" ? "library" : v) === id ? ' aria-current="page"' : ""}>${ic(i, "")}${n}</a>`).join("")}${cls === "rail" ? `<button type="button" data-do="reading" data-k="reading">${ic("i-read", "")}Reading</button>` : ""}</nav>`;

// What a tapped row shows --------------------------------------------------------------------------------------
function detailOf(key) {
  if (!key) return "";
  const [kind, ...rest] = key.split(":"), id = rest.join(":");
  if (kind === "g") return gauge(id);
  if (kind === "s") return statPanel(id);
  if (kind === "own") {
    const k = E.deckCards(hero, ix).find((x) => x.key === id); if (!k?.card) return "";
    const feed = k.max ? `<section class="sub hpx"><h3>Hunger Points: ${k.now} of ${k.max}</h3>${amount(btn("Feed", "feed", `${id}:1`) + btn("Lose", "feed", `${id}:-1`, { cls: "line" }))}</section>` : "";
    return R.detail(!flat(k.card) ? "creature" : "feature", k.card, btn("Release", "release", id, { cls: "line", label: `Release ${k.card.name}` }), feed);
  }
  if (kind === "k") return tracker(id);
  if (kind === "stock") { const g = ix.sigils.get(id), on = (hero.picks.stock || []).includes(id); return g ? R.detail("sigil", g, btn(on ? "Remove" : "Put in stock", "stock", id)) : ""; }
  if (kind === "f") {
    const f = E.features(hero, ix).find((x) => x.id === id) || ix.items.get(id); if (!f) return "";
    let foot = ""; const at = hero.pack.findIndex((i) => i.replace("item:", "") === id), drop = at < 0 ? "" : btn("Drop", "drop", at, { cls: "line", label: `Drop ${f.name}` });
    if (!f.pay) return R.detail("feature", f, drop);
    if (["weapon", "armor"].includes(f.kind) && !E.equipped(hero, ix).includes(id)) foot += btn("Equip", "equip", id, { disabled: hero.state.inCombat });
    if (f.roll?.dc && f.roll.stat) { const v = E.sheet(hero, ix).stats.find((x) => x.id === f.roll.stat)?.score; if (v !== undefined) foot = `<p class="note in">Your ${title(f.roll.stat)} is ${v}. You ${E.meets(v, f.roll.dc) ? "succeed" : `need ${f.roll.dc - v} more to succeed`}.</p>`; }
    const no = E.cannotUse(hero, f, ix), price = f.pay.map((p) => `${p.n} ${p.name}`).join(", ");
    if (f.usesMax !== undefined || f.pay.length) foot += `${btn(no || `Use ${esc(f.name)}${price ? ` (${price})` : ""}`, "use", id, { icon: no ? "" : `i-${R.f0(f)}`, disabled: !!no })}${f.usesMax !== undefined && f.usesLeft < f.usesMax ? btn(f.usesPer === "repair" ? "Repair" : "Give back 1", f.usesPer === "repair" ? "repair" : "giveback", id, { cls: "line" }) : ""}`;
    if (f.canRank && f.rank < 3 && E.raisesLeft(hero)) foot += btn(`Raise to Rank ${f.rank + 1}`, "rank", id, { cls: "line", icon: "i-plus" });
    if (BY_HAND.has(id)) foot = `<p class="note in">The sheet does not change this for you. Apply it yourself when it comes up.</p>` + foot;
    foot += drop;
    return R.detail("feature", f.canRank ? { ...f, now: f.rank } : f, foot);
  }
  if (kind === "pick") { const [ch, ...o] = rest, opt = o.join(":"); return pickDetail(ch, opt); }
  if (kind === "quirk") { const [side, q] = rest, f = hero && ix.archetypes.get(hero.archetype).quirks[side].find((x) => x.id === q); return f ? R.detail("feature", f, btn(hero.quirks[side].includes(q) ? "Remove" : `Choose ${esc(f.name)}`, "quirk", `${side}:${q}`)) : ""; }
  if (kind === "fav") { const c = E.cardOf(hero, id, ix); return c ? R.detail("creature", c, btn(hero.favourite === id ? "Remove" : `Choose ${esc(c.name)}`, "fav", id)) : ""; }
  const x = id === "unbound-card" && hero ? E.cardOf(hero, id, ix) : R.look(kind, id);
  if (!x) return "";
  const foot = kind === "archetype" ? (route().v === "build" ? btn(hero?.archetype === id && hero.draft ? "Chosen" : `Choose ${esc(x.name)}`, "newchar", id) : `${btn(`Build ${/^[AEIOU]/.test(x.name) ? "an" : "a"} ${esc(x.name)}`, "newchar", id)}<a class="btn line" href="#/class/${id}">See everything</a>`) : "";
  return R.detail(kind, x, foot);
}
function pickDetail(ch, opt) {
  const a = ix.archetypes.get(hero.archetype), choice = a.choices.find((c) => c.id === ch), o = choice.options.find((x) => E.optionId(x) === opt);
  const [k, id] = typeof o === "string" ? o.split(":") : [];
  const x = typeof o === "object" ? o : R.look(k, id); if (!x) return "";
  return R.detail(k === "creature" ? "creature" : "feature", x, btn((hero.choices[ch] || []).includes(opt) ? "Remove" : `Choose ${esc(x.name)}`, "pick", `${ch}:${opt}`));
}

// Mana, Traps, Totems, ammunition and the other things one class counts.
function tracker(id) {
  if (id === "stock") { const have = (hero.picks.stock || []).map((x) => ix.sigils.get(x)).filter(Boolean); return gh("Shop stock", have.length, "Sigils", `<div class="body"><p>${E.stockPower(hero, ix)} Power in stock. Price: 3 Gold for each Power.</p><ul class="plainlist">${have.map((g) => `<li><span>${R.t(`[[sigil:${g.id}]]`)}, ${3 * g.power} Gold</span>${btn("Sold", "sold", g.id, { cls: "line sm", label: `Sold ${g.name}` })}</li>`).join("") || "<li>Nothing left. Fill it after a Long Rest.</li>"}</ul><div class="foot"><a class="btn line" href="#/build/gear">Change stock</a></div></div>`); }
  if (id === "seasons") return gh("Seasons", 4, "Spaces", `<div class="body"><ol class="proc">${E.seasonOrder(hero).map((x, i) => `<li><span class="n">${i + 1}</span><strong>${x}</strong></li>`).join("")}</ol><p>You can change the order after each Long Rest.</p><div class="foot"><a class="btn line" href="#/build/gear">Change order</a></div></div>`);
  const all = E.counters(hero, ix), list = all.filter((k) => (k.group || k.id) === id); if (!list.length) return "";
  const step = (k) => `<div class="cntr"><span>${esc(k.name)}</span>${btn("", "count", `${k.id}:-1`, { cls: "line sq", icon: "i-minus", label: `One less: ${k.name}`, disabled: k.now < 1 })}<output class="n">${k.now}</output>${btn("", "count", `${k.id}:1`, { cls: "line sq", icon: "i-plus", label: `One more: ${k.name}`, disabled: k.now >= k.hard })}${k.turn && k.now >= k.need ? btn("Make a Totem", "turnheads", k.id, { cls: "sm" }) : ""}</div>`;
  return gh(list[0].group || list[0].name, list.reduce((n, k) => n + k.now, 0), list.length === 1 && list[0].hard < 99 ? `of ${list[0].max}` : "", `<div class="body">${list[0].note ? `<p>${esc(list[0].note)}</p>` : ""}${list.map(step).join("")}</div>`);
}
function trackers() {
  const seen = new Map(); for (const k of E.counters(hero, ix)) { const id = k.group || k.id, v = seen.get(id) || { name: k.group || k.name, now: 0, max: k.group || k.hard > 99 ? 0 : k.max }; v.now += k.now; seen.set(id, v); }
  const out = [...seen].map(([id, v]) => [id, v.name, v.now, v.max ? `of ${v.max}` : ""]);
  if (hero.archetype === "merchant") out.push(["stock", "Shop stock", (hero.picks.stock || []).length, "Sigils"]);
  if (hero.archetype === "shaman") out.push(["seasons", "Seasons", E.seasonOrder(hero).map((x) => x.slice(0, 2)).join(" "), ""]);
  return out.length ? `<section class="sec"><h2>You also count</h2><ul class="trk">${out.map(([id, n, v, m]) => `<li><button type="button" data-do="select" data-arg="k:${id}" data-k="k:${id}" aria-expanded="${ui.sel === `k:${id}`}" class="${ui.sel === `k:${id}` ? "sel" : ""}"><span>${n}</span><span class="n${typeof v === "string" ? " w" : ""}" data-val="k-${id}">${v}</span><span>${m}</span></button></li>`).join("")}</ul>${ui.sel?.startsWith("k:") ? `<div class="inline gi">${detailOf(ui.sel)}</div>` : ""}</section>` : "";
}

const amount = (verbs) => `<div class="amt"><span id="amt">How much?</span><div class="stepper">${btn("", "amount", "-1", { cls: "line sq", icon: "i-minus", label: "One less" })}<output class="n" aria-labelledby="amt">${ui.amount}</output>${btn("", "amount", "1", { cls: "line sq", icon: "i-plus", label: "One more" })}</div><div class="foot">${verbs}</div></div>`;
const gh = (n, big, text, body) => `<div class="head"><span class="ty">Your numbers</span><h2 tabindex="-1">${n}</h2><div class="big"><div><span class="n">${big}</span>${text}</div></div></div>${body}`;
function gauge(id) {
  const s = E.sheet(hero, ix), st = hero.state;
  const body = (...p) => `<div class="body">${p.filter(Boolean).map((x) => `<p>${R.t(x)}</p>`).join("")}</div>`;
  if (id === "scale") {
    const o = s.scale.outcome, tip = { favor: "The Scale is [[tipped|Tipped in Your Favor]].", against: "The Scale is [[tipped|Tipped Against You]].", level: "The Scale is level." }[s.scale.tipped];
    return gh("Scale", s.scale.left, `of ${s.scale.max} left`, body(o === "faint" ? "**You [[faint]].** Your Weight equals your Scale." : o === "die" ? "**You [[die]].** Your Weight is past your Scale. You miss your next Board Turn." : s.scale.brink ? "You are [[brink|On the Brink]]." : "", `You carry ${s.scale.weight} [[weight]].`, st.inCombat && `Your opponent carries ${st.foeWeight}. ${tip}`)
      + amount(btn("Take", "weight", "", { cls: "" }) + btn("Restore", "heal", "", { cls: "line" }))
      + (st.inCombat ? `<div class="body"><h3>Opponent's Weight</h3><div class="foot">${btn("Add", "foe", "1", { cls: "line", icon: "i-plus" })}${btn("Remove", "foe", "-1", { cls: "line", icon: "i-minus" })}</div></div>` : ""));
  }
  if (id === "hunger") return gh("Hunger", st.hunger, `of ${s.hunger.max}`, body(st.hunger ? "You lose 1 [[hunger-point]] each [[board-turn]]." : "You are [[starving]]. You have [[disadvantage]] on every Skill Check.", "Food restores Hunger Points.") + amount(btn("Eat", "eat") + btn("Lose", "hungry", "", { cls: "line" })));
  if (id === "gold") return gh("Gold", st.gold, "Gold", body("Gold buys items, rooms and repairs.") + amount(btn("Gain", "gold", "1") + btn("Spend", "gold", "-1", { cls: "line", disabled: st.gold < ui.amount })));
  if (id === "bones") return gh("Bones", st.bones, "Bones", body("You gain 1 [[bone]] when one of your creatures Dies or is Sacrificed. Bones are gone after combat.") + amount(btn("Gain", "bones", "1") + btn("Spend", "bones", "-1", { cls: "line", disabled: st.bones < ui.amount })));
  if (id === "speed") return gh("Speed", s.speed, "Tiles", body("The most Tiles you may move on your [[board-turn]]."));
  if (id === "place") return gh("Where you are", st.tile, "Tile", body(`Board ${st.board} of 10. You have taken ${st.turn} [[board-turn|Board Turns]].`, `Your [[save-point]] is Tile ${st.save}. You go back there if you Die.`) + amount(btn("Move on", "move", "1") + btn("Move back", "move", "-1", { cls: "line", disabled: st.tile < 2 })) + `<div class="body"><div class="foot">${btn("Save Point here", "savehere", "", { cls: "line", disabled: st.save === st.tile })}</div></div>`);
  if (id === "raise") return gh("Raise a stat", E.raisesLeft(hero), "left", body("Instead of a [[rank]], add 2 to one stat. A stat stops at 16, and you can raise each one once.") + `<div class="body"><ul class="plainlist raise">${s.stats.map((x) => `<li><span>${title(x.id)} ${x.score}</span>${btn(E.canRaiseStat(hero, x.id, ix) ? `Raise to ${x.score + 2}` : (hero.raised || []).includes(x.id) ? "Raised" : x.score > 14 ? "At its limit" : "No raise left", "raisestat", x.id, { cls: "line sm", disabled: !E.canRaiseStat(hero, x.id, ix), label: `Raise ${title(x.id)}` })}</li>`).join("")}</ul></div>`);
  if (id === "pack") return gh("Pack", s.pack.used, `of ${s.pack.max} slots used`, body(s.pack.over && "**Too full.** Drop or store something.", "Equipped weapons, equipped armor and tools you are Proficient with take no slot."));
  return "";
}

// Sheet ------------------------------------------------------------------------------------------------------
const gaugeBox = (id, label, val, extra, cls = "") => `<button type="button" class="g ${cls}${ui.sel === `g:${id}` ? " sel" : ""}" data-do="select" data-arg="g:${id}" data-k="g:${id}" aria-expanded="${ui.sel === `g:${id}`}"><span class="lb">${label}</span><span class="n${String(val).length > 3 ? " w" : ""}" data-val="${id}">${val}</span>${extra}</button>`;
function featureRow(f) {
  const use = f.pay?.length && f.usesMax === undefined ? f.pay.map((p) => `${p.n} ${p.name}`).join(", ") : f.usesMax !== undefined ? `${pips(f.usesLeft, f.usesMax)}${f.usesLeft} of ${f.usesMax}` : f.atk !== undefined ? `${f.atk} ATK` : "";
  return { key: `f:${f.id}`, name: f.name, type: costName(f.cost), icon: costIcon(f.cost), text: R.t(f.effect).replace(/<\/?button[^>]*>/g, ""), q: use, group: f.type_of, cost: f.cost || "passive", left: f.usesLeft ?? 99 };
}
const order = ["action", "bonus", "free", "reaction", "rest", "board-turn", "passive"];
const sorts = { type: (a, b) => order.indexOf(a.cost) - order.indexOf(b.cost) || a.name.localeCompare(b.name), name: (a, b) => a.name.localeCompare(b.name), uses: (a, b) => a.left - b.left || a.name.localeCompare(b.name) };

function sheetPage() {
  const all = usable();
  if (!hero) { const last = ses.get(); hero = all.find((c) => c.id === last) || all[0] || null; }
  if (!hero) return { title: "Your characters", html: `<div class="sec empty-state"><h1 tabindex="-1">No characters yet</h1><p class="lead">Build one in a few steps. It is saved in this browser.</p><div class="foot">${`<a class="btn" href="#/build">Build a character</a>`}${btn("Open a character file", "import", "", { cls: "line" })}</div></div>` };
  const s = E.sheet(hero, ix), st = hero.state, left = E.choicesLeft(hero, ix);
  const weapons = s.features.filter((f) => f.kind === "weapon"), armor = s.features.filter((f) => f.kind === "armor"), quirks = s.features.filter((f) => f.from === "positive" || f.from === "negative");
  const abilities = s.features.filter((f) => ["trait", "choice"].includes(f.from) && !["weapon", "armor"].includes(f.kind)), owned = [...E.startingGear(hero, ix), ...hero.pack].map((i) => i.replace("item:", ""));
  const items = [...new Set(owned)].map((i) => s.features.find((f) => f.id === i) || ix.items.get(i)).filter((f) => f && !["weapon", "armor"].includes(f.kind)).map((f) => ({ ...f, n: owned.filter((i) => i === f.id).length }));
  for (const f of [...weapons, ...armor]) f.n = owned.filter((i) => i === f.id).length;
  const fr = abilities.map(featureRow), flt = ui.filter.sheet || "all", srt = ui.sort.sheet || "type";
  const costs = order.filter((c) => fr.some((f) => f.cost === c));
  const shown = fr.filter((f) => flt === "all" || f.cost === flt).sort(sorts[srt]);
  const act = (l, d, o = {}) => btn(l, d, "", { cls: "line", ...o });
  const play = st.inCombat
    ? `<b>Round ${st.round}</b><span>${{ favor: "Tipped in your favor", against: "Tipped against you", level: "Scale level" }[s.scale.tipped]}</span>${act("Next Round", "round")}${act("End combat", "endcombat")}`
    : `<button type="button" class="place${ui.sel === "g:place" ? " sel" : ""}" data-do="select" data-arg="g:place" data-k="g:place" aria-expanded="${ui.sel === "g:place"}"><b>Board ${st.board} of 10</b><span>Tile <span data-val="tile">${st.tile}</span>, Turn ${st.turn}</span></button>${act("Next Board Turn", "turn")}${act("Start combat", "startcombat", { icon: "i-action" })}${act("Rest", "restmenu", { icon: "i-rest" })}${st.board < 10 ? act("Next board", "board") : ""}`;
  const last = hero.history.at(-1), deckCount = E.checkDeck(hero.deck, ix);
  const inDeck = E.deckCards(hero, ix).filter((k) => k.card);
  return { title: hero.name || s.archetype.name, sel: ui.sel || (inDeck[0] ? `own:${inDeck[0].key}` : "g:scale"), html: `
    <div class="stick"><header class="top"><h1 tabindex="-1">${esc(hero.name || "No name yet")}</h1><p>${esc(s.archetype.name)}</p><div class="r">${btn("Characters", "charmenu", "", { cls: "line" })}</div></header>
    <section class="gauges${st.inCombat ? " fight" : ""}" aria-label="Your numbers">
      ${gaugeBox("scale", "Scale", s.scale.left, `${seg(s.scale.left, s.scale.max)}<small>of ${s.scale.max} left</small>`, s.scale.outcome || s.scale.brink ? "low" : "")}
      ${gaugeBox("hunger", "Hunger", st.hunger, `${seg(st.hunger, s.hunger.max)}<small>of ${s.hunger.max}</small>`, s.hunger.starving ? "low" : "")}
      ${st.inCombat ? gaugeBox("bones", "Bones", st.bones, "") : gaugeBox("gold", "Gold", st.gold, "")}
      ${gaugeBox("speed", "Speed", s.speed, "<small>Tiles</small>")}${gaugeBox("pack", "Pack", s.pack.used, `${seg(Math.min(s.pack.used, s.pack.max), s.pack.max)}<small>of ${s.pack.max}</small>`, `pk${s.pack.over ? " low" : ""}`)}</section></div>
    ${ui.sel?.startsWith("g:") ? `<div class="inline gi">${detailOf(ui.sel)}</div>` : ""}
    <section class="play" aria-label="Play">${play}${last ? btn("Undo", "undo", "", { cls: "line un", icon: "i-undo", label: `Undo: ${last.label}` }) : ""}</section>
    ${s.features.some((f) => BY_HAND.has(f.id)) ? `<p class="note hand">Apply by hand: ${s.features.filter((f) => BY_HAND.has(f.id)).map((f) => `<strong>${esc(f.name)}.</strong> ${R.t(f.effect)}`).join(" ")}</p>` : ""}${E.canRaise(hero, ix) ? `<p class="note">You can raise ${E.raisesLeft(hero) === 1 ? "1 Rank" : `${E.raisesLeft(hero)} Ranks`}. Open a Feature or piece of gear to raise it, or ${btn("add 2 to a stat", "select", "g:raise", { cls: "line sm" })}</p>` : ""}${left ? `<p class="note">${left} ${left === 1 ? "choice" : "choices"} left. <a href="#/build/review">Finish building</a></p>` : ""}${ui.warn ? `<p class="note bad">${ui.warn}</p>` : ""}
    ${statBar(s.stats)}${ui.sel?.startsWith("s:") ? `<div class="inline gi">${detailOf(ui.sel)}</div>` : ""}
    <nav class="jumpbar" aria-label="Parts of this sheet">${[["creatures", "Creatures", "i-deck"], ["abilities", "Abilities", "i-trait"], ["weapons", "Weapons", "i-weapon"], ["armor", "Armor", "i-armor"], ["items", "Items", "i-pack"], quirks.length && ["quirks", "Quirks", "i-quirk"], ["you", "You", "i-class"]].filter(Boolean).map(([id, n, i]) => `<button type="button" data-do="jump" data-arg="${id}" data-k="jump:${id}">${ic(i)}<span>${n}</span></button>`).join("")}</nav>
    <div class="parts">${trackers()}
    ${part("creatures", "Creature cards", "i-deck", `${deckCount.size} of ${E.DECK.max}<i class="lg"> in your Deck</i>`, `${deckCount.problems.map((p) => `<p class="note in">${esc(p)}</p>`).join("")}<ul class="cards">${inDeck.filter((k) => !flat(k.card)).map(creatureCard).join("")}</ul>
      <div class="adds">${adder("adddeck", "Add a card", raw.creatures.filter((c) => c.kind !== "fodder" && c.kind !== "token" && c.kind !== "transformed"))}</div>`)}
    ${part("terrain", "Terrain and Stadium cards", "i-terrain", `${inDeck.filter((k) => flat(k.card)).length}`, `${inDeck.some((k) => flat(k.card)) ? `<ul class="cards">${inDeck.filter((k) => flat(k.card)).map(creatureCard).join("")}</ul>` : `<p class="empty">None in your Deck. They count toward its 12 cards.</p>`}<div class="adds">${adder("adddeck", "Add a card", raw.items.filter((i) => ["terrain", "stadium"].includes(i.kind)))}</div>`)}
    ${part("abilities", "Abilities", "i-trait", `${abilities.length}`, `<div class="hd">${chips("sheetfilter", [["all", "All", fr.length], ...costs.map((c) => [c, costName(c), fr.filter((f) => f.cost === c).length, costIcon(c)])], flt, "Show")}${sorter("sheetsort", [["type", "by type"], ["name", "by name"], ["uses", "by uses left"]], srt)}</div>${groups(shown)}`)}
    <div class="pair">${part("weapons", "Weapons", "i-weapon", `${weapons.length}`, gearCards(weapons, "You carry no weapon."))}
    ${part("armor", "Armor", "i-armor", `${armor.length}`, gearCards(armor, "You wear no armor."))}</div>
    ${part("items", "Items", "i-pack", `Pack ${s.pack.used} of ${s.pack.max}`, `${gearCards(items, "Your Pack is empty.")}<div class="adds">${adder("additem", "Add an item, weapon or armor", raw.items.filter((i) => !["terrain", "stadium"].includes(i.kind)))}</div>`)}
    ${quirks.length ? part("quirks", "Quirks", "i-quirk", `${quirks.length}`, rows(quirks.map((f) => ({ ...featureRow(f), type: f.from === "positive" ? "Positive" : "Negative", icon: ic(f.from === "positive" ? "i-plus" : "i-minus") })), ui.sel, detailOf)) : ""}
    ${part("you", "Training, conditions and notes", "i-class", "", `<div class="two"><section><h3>Training</h3>${R.fields(Object.entries(s.training).map(([k, v]) => [title(k), esc(v.join(", "))]))}</section><section><h3>Conditions</h3><div class="chips">${["injured", "poisoned", "burning", "stunned", "hidden"].filter((i) => ix.terms.has(i)).map((i) => `<button type="button" class="chip" data-do="cond" data-arg="${i}" data-k="cond:${i}" aria-pressed="${st.conditions.includes(i)}">${esc(ix.terms.get(i).name)}</button>`).join("")}</div>${st.conditions.map((i) => `<p>${R.t(`[[${i}]]`)}: ${esc(ix.terms.get(i)?.short || "")}</p>`).join("")}
      <h3 class="gap"><label for="notes">Notes</label></h3><textarea id="notes" data-input="notes" rows="5">${esc(hero.notes)}</textarea></section></div>`)}</div>` };
}
// One part of the sheet: a heading band, then its own content.
const part = (id, name, icon, count, body) => `<section class="part" id="p-${id}" aria-labelledby="h-${id}"><header>${ic(icon)}<h2 id="h-${id}" tabindex="-1">${name}</h2><span>${count}</span></header><div class="pb">${body}</div></section>`;
const flat = (c) => ["terrain", "stadium"].includes(c.kind);
function creatureCard({ id, key, card: c, max, now }) {
  const k = `own:${key}`, on = ui.sel === k, twin = hero.deck.filter((x) => x === id).length > 1 ? Number(key.split("#")[1]) + 1 : 0, ty = flat(c);
  return `<li><button type="button" class="ccard${on ? " sel" : ""}" data-do="select" data-arg="${k}" data-k="${k}" aria-expanded="${on}"><span class="top1"><strong>${esc(c.name)}</strong>${twin ? `<b>#${twin}</b>` : ""}</span>${R.art(id) || `<span class="art none">${ic("i-deck")}</span>`}<span class="cost">${ty ? title(c.kind) : R.creatureCost(c)}${hero.favourite === id && twin < 2 ? ", favorite" : ""}</span><span class="sig">${ty ? esc(plain(c.effect || "", R.look)) : R.sigilNames(c).map(esc).join(", ") || "No Sigils"}</span>${max ? `<span class="hp${now ? "" : " low"}">${now ? `Hunger ${now} of ${max}` : "Starving"}${seg(now, max)}</span>` : ty ? "" : `<span class="hp">Never hungry</span>`}${c.atk === undefined && c.def === undefined ? "" : `<span class="ad"><span><b class="n">${c.atk ?? 0}</b> ATK</span><span><b class="n">${c.def}</b> DEF</span></span>`}</button>${on ? `<div class="inline">${detailOf(k)}</div>` : ""}</li>`;
}
// Recipes, Incantations and the like stand under their own small heading.
const GROUP = { ability: "Abilities", recipe: "Recipes", incantation: "Incantations", mantra: "Mantras", card: "Cards", con: "Cons", trick: "Tricks", creature: "Creatures" };
const groups = (list) => { const by = new Map(); for (const r of list) { const g = GROUP[r.group] ? r.group : "ability"; by.set(g, [...(by.get(g) || []), r]); }
  return by.size < 2 ? rows(list, ui.sel, detailOf) : Object.keys(GROUP).filter((g) => by.has(g)).map((g) => `<h3 class="grp">${GROUP[g]} <span>${by.get(g).length}</span></h3>${rows(by.get(g), ui.sel, detailOf)}`).join(""); };
function gearCards(list, none) {
  if (!list.length) return `<p class="empty">${none}</p>`;
  const worn = E.equipped(hero, ix);
  return `<ul class="gear">${list.map((f) => { const k = `f:${f.id}`, on = ui.sel === k, no = f.usesMax !== undefined && f.usesLeft < 1;
    const left = f.usesMax === undefined ? "" : `${pips(f.usesLeft, f.usesMax)}${no && f.usesPer === "repair" ? "Broken" : `${f.usesLeft} of ${f.usesMax} ${f.kind === "weapon" && f.usesPer === "repair" ? "DEF" : "uses"}`}`;
    return `<li><button type="button" class="gcard${on ? " sel" : ""}${no ? " out" : ""}" data-do="select" data-arg="${k}" data-k="${k}" aria-expanded="${on}">${R.art(f.id) || `<span class="art none">${ic("i-pack")}</span>`}<span class="tx"><strong>${esc(f.name)}${f.n > 1 ? ` ×${f.n}` : ""}</strong><span>${esc([f.type && `${f.type}${f.kind === "armor" ? " armor" : ""}`, f.kind !== "weapon" && f.kind !== "armor" && !f.type && title(f.kind), ["weapon", "armor"].includes(f.kind) && (worn.includes(f.id) ? "equipped" : "in your Pack")].filter(Boolean).join(", "))}</span>${left ? `<span class="us">${left}</span>` : f.kind === "weapon" || f.kind === "armor" ? "" : `<span class="ef">${esc(plain(f.effect || "", R.look))}</span>`}</span>${f.atk !== undefined ? `<span class="pw"><b class="n">${f.atk}</b> ATK</span>` : ""}</button>${on ? `<div class="inline">${detailOf(k)}</div>` : ""}</li>`; }).join("")}</ul>`;
}
const statBar = (stats) => `<ul class="stats" aria-label="Stats">${stats.map((x) => `<li><button type="button" class="${ui.sel === `s:${x.id}` ? "sel" : ""}" data-do="select" data-arg="s:${x.id}" data-k="s:${x.id}" aria-expanded="${ui.sel === `s:${x.id}`}"><span class="nm">${title(x.id)}</span><span class="n" data-val="s-${x.id}">${x.score}</span></button></li>`).join("")}</ul>`;
// What a stat beats. Nothing is rolled: you meet or beat the DC.
function statPanel(id) {
  const x = E.sheet(hero, ix).stats.find((q) => q.id === id), cell = (ok) => `<td class="${ok ? "yes" : "no"}">${ok ? "Succeed" : "Fail"}</td>`;
  return gh(title(id), x.score, "", `<div class="body"><p>${R.t(ix.terms.get(id)?.short || "")}</p><p>You succeed when your number is the same as the DC or higher. Nothing is rolled.</p></div><div class="body"><table class="dc"><caption>Your ${title(id)} against a DC</caption><thead><tr><th scope="col">DC</th><th scope="col">Plain</th><th scope="col">Plus 2</th><th scope="col">Plus 4</th></tr></thead><tbody>${[8, 10, 12, 14, 16].map((d) => `<tr><th scope="row">${d}</th>${[0, 2, 4].map((p) => cell(E.meets(x.score, d, p))).join("")}</tr>`).join("")}</tbody></table><p>Add 2 if you are [Proficient], and 2 more with [Advantage]. Take away 2 with [Disadvantage].</p></div>`.replace(/\[(\w+)\]/g, (_, w) => R.t(`[[${w.toLowerCase()}|${w}]]`)));
}
const adder = (act, label, list) => `<label class="adder">${label}<select data-change="${act}" data-k="${act}"><option value="">Choose…</option>${[...list].sort((a, b) => a.name.localeCompare(b.name)).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select></label>`;

// Builder ----------------------------------------------------------------------------------------------------
// Which builder step holds a decision.
const stepOf = (id) => id === "extra-copy" || id === "favourite" ? "creatures" : id.startsWith("gift") || id === "quirks" ? "quirks" : id === "name" ? "name" : "gear";
function steps() {
  const a = hero && ix.archetypes.get(hero.archetype), out = [["class", "Class"]];
  if (!a || !(a.choices || []).length || a) { if (a?.choices?.some((c) => stepOf(c.id) === "gear") || ["merchant", "unbound"].includes(a?.id)) out.push(["gear", "Choices"]); if (a?.quirks && (a.quirks.positive?.length || a.quirks.negative?.length)) out.push(["quirks", a.quirks.negative?.length ? "Quirks" : "Practiced skill"]); out.push(["creatures", "Creatures"]); }
  if (!a) out.push(["gear", "Choices"], ["quirks", "Quirks"], ["creatures", "Creatures"]);
  return [...out, ["name", "Name and look"], ["review", "Review"]];
}
function classRows(pickable) {
  const flt = ui.filter.classes || "all", srt = ui.sort.classes || "easy";
  return [...raw.archetypes].filter((a) => flt === "all" || (a.roles || []).includes(flt)).sort((a, b) => srt === "name" ? a.name.localeCompare(b.name) : srt === "scale" ? b.stats.scale - a.stats.scale || a.name.localeCompare(b.name) : a.complexity - b.complexity || a.name.localeCompare(b.name))
    .map((a) => ({ key: `archetype:${a.id}`, name: a.name, type: (a.roles || []).slice(0, 1).map(title).join(), icon: ic("i-class"), text: plain(a.summary, R.look), q: `${pips(a.complexity, 5)}<span class="sr">Complexity ${a.complexity} of 5</span>`, pick: pickable && { on: hero?.draft && hero.archetype === a.id, act: "newchar", arg: a.id } }));
}
const classTools = () => `${chips("classfilter", [["all", "All", raw.archetypes.length], ...[...new Set(raw.archetypes.flatMap((a) => a.roles || []))].sort().map((r) => [r, title(r), raw.archetypes.filter((a) => a.roles?.includes(r)).length])], ui.filter.classes || "all", "Role")}${sorter("classsort", [["easy", "easiest first"], ["name", "by name"], ["scale", "by Scale"]], ui.sort.classes || "easy")}`;

function buildPage(step) {
  if (!hero) { const last = ses.get(); hero = usable().find((c) => c.id === last) || null; }
  const list = steps(); if (!hero || !list.some(([id]) => id === step)) step = "class";
  const a = hero && ix.archetypes.get(hero.archetype), prog = hero ? E.progress(hero, ix) : [], i = list.findIndex(([id]) => id === step);
  const forStep = (id) => prog.filter((p) => stepOf(p.id) === id);
  const leftAt = (id) => id === "class" ? (hero ? 0 : 1) : id === "review" ? prog.reduce((n, p) => n + p.left, 0) : forStep(id).reduce((n, p) => n + p.left, 0);
  const left = leftAt(step), bar = `<div class="stepbar"><p><b>Step ${i + 1} of ${list.length}</b><span>${left ? `${left} ${left === 1 ? "choice" : "choices"} left${step === "review" ? "" : " here"}` : step === "quirks" && a.quirks.negative.length && !hero.quirks.positive.length && !hero.quirks.negative.length ? "Optional" : "All set"}</span></p><ol class="steps">${list.map(([id, n], k) => `<li class="${id === step ? "now" : hero && !leftAt(id) ? "done" : ""}"><a href="#/build/${id}"${id === step ? ' aria-current="step"' : ""}><span>${k + 1}</span> ${n}</a></li>`).join("")}</ol></div>`;
  let body = "", keys = [];
  const add = (l) => (keys.push(...l.map((r) => r.key)), rows(l, ui.sel && l.some((r) => r.key === ui.sel) ? ui.sel : keys[0] === l[0]?.key && !ui.sel ? l[0]?.key : null, detailOf));
  const fr = (key, x, on, actn, arg) => ({ key, name: x.name, type: costName(x.cost), icon: R.art(x.id) || costIcon(x.cost), text: plain(x.effect || "", R.look), q: x.atk === undefined ? "" : x.def === undefined ? `${x.atk} ATK` : `${x.atk} ATK / ${x.def} DEF`, pick: { on, act: actn, arg } });
  if (step === "class") body = `<section class="sec"><div class="hd"><h1 tabindex="-1">Choose a class</h1></div><p class="lead">Your class sets your stats, your gear and your first creatures. You can change it until you finish.</p><div class="hd">${classTools()}</div>${add(classRows(true))}</section>`;
  let first = true;
  const h = (t) => { const g = first ? "h1" : "h2"; first = false; return `<${g}${g === "h1" ? ' tabindex="-1"' : ""}>${esc(t)}</${g}>`; };
  const optRow = (c, o) => { const id = E.optionId(o), k = typeof o === "string" ? o.split(":")[0] : "", x = k ? R.look(...o.split(":")) : o; if (!x) return null; const row = fr(`pick:${c.id}:${id}`, x, (hero.choices[c.id] || []).includes(id), "pick", `${c.id}:${id}`); return k === "creature" ? { ...row, type: R.creatureCost(x), icon: R.art(x.id) || ic("i-deck"), text: R.sigilNames(x).map(esc).join(", "), q: power(x) } : row; };
  const choices = (where) => (a.choices || []).filter((c) => stepOf(c.id) === where).map((c) => { const off = E.choiceSettled(hero, c, ix); return `<section class="sec"><div class="hd">${h(c.label)}<span class="cnt">${off ? esc(off) : `${(hero.choices[c.id] || []).length} of ${c.pick} chosen`}</span></div>${off ? "" : add(c.options.map((o) => optRow(c, o)).filter(Boolean))}</section>`; }).join("");
  if (step === "gear") {
    body = choices("gear");
    if (E.ownYear(hero)) body += `<section class="sec"><h2>Your own order</h2><div class="adds">${E.seasonOrder(hero).map((x, n) => `<label class="adder">Space ${n + 1}<select data-change="season" data-arg="${n}" data-k="season:${n}">${["Summer", "Winter", "Spring", "Autumn"].map((y) => `<option${x === y ? " selected" : ""}>${y}</option>`).join("")}</select></label>`).join("")}</div></section>`;
    if (a.id === "unbound") { const u = E.cardOf(hero, "unbound-card", ix); body += `<section class="sec">${h("Your Unbound Card")}<p class="lead">You are a card in your own Deck. Split ${E.unboundTotal(hero)} points between ATK and DEF: at least 1 in each, and at most 4 ATK.</p><div class="ub"><div><span class="n">${u.atk}</span> ATK</div><div><span class="n">${u.def}</span> DEF</div>${btn("More ATK", "unbound", "1", { cls: "line", disabled: u.def < 2 || u.atk > 3 })}${btn("More DEF", "unbound", "-1", { cls: "line", disabled: u.atk < 2 })}</div></section>`; }
    if (a.id === "merchant") { const p = E.stockPower(hero, ix), lim = E.stockLimit(hero), have = hero.picks.stock || []; body += `<section class="sec"><div class="hd">${h("Shop stock")}<span class="cnt">${p} of ${lim} Power used</span></div><p class="lead">Pick different Yellow Sigils of Power 4 or less.</p>${add(raw.sigils.filter(E.stockable).sort((x, y) => have.includes(y.id) - have.includes(x.id) || x.name.localeCompare(y.name)).map((g) => ({ key: `stock:${g.id}`, name: g.name, type: title(g.group), icon: '<i class="dot d-yellow"></i>', text: esc(g.short || ""), q: `Power ${g.power}`, pick: { on: have.includes(g.id), act: "stock", arg: g.id } })))}</section>`; }
  }
  if (step === "quirks") {
    const msg = forStep("quirks").filter((p) => p.left), q = a.quirks, skill = !q.negative.length, must = q.rule?.linked === false;
    const intro = skill ? "Choose the one skill you practiced most." : must ? `${q.rule.negative[0]} Negative Quirk is required, and you may take ${q.rule.negative[1]}. Each one comes with a gift.` : "A Positive Quirk makes you stronger and costs you a Negative one. You can skip both.";
    body = `<div class="sec">${h(skill ? "Practiced skill" : "Quirks")}<p class="lead">${intro}</p>${msg.map((m) => `<p class="note in">${esc(m.id === "quirks" ? m.message : `${m.label}: ${m.message}`)}.</p>`).join("")}</div>` + ["positive", "negative"].filter((side) => q[side]?.length).map((side) => `<section class="sec"><div class="hd"><h2>${skill ? "Skills" : title(side)}</h2><span class="cnt">${hero.quirks[side].length} of ${q.rule?.[side]?.[1] ?? 1} chosen</span></div>${add(q[side].map((x) => fr(`quirk:${side}:${x.id}`, x, hero.quirks[side].includes(x.id), "quirk", `${side}:${x.id}`)))}</section>`).join("") + choices("quirks");
  }
  if (step === "creatures") { const fs = a.starter.favourite_sigil, g = fs && ix.sigils.get(fs.id); body = choices("creatures") + (fs ? `<section class="sec"><div class="hd">${h("Favourite creature")}<span class="cnt">${hero.favourite ? 1 : 0} of 1 chosen</span></div><p class="lead">It gains ${g ? R.t(`[[sigil:${g.id}]]`) : "an extra Sigil"}${fs.value !== undefined ? ` (${esc(fs.value)})` : ""}. ${g ? esc((g.short || "").replaceAll("{x}", fs.value ?? "")) : ""}</p>${add([...new Set(hero.deck)].map((id) => E.cardOf(hero, id, ix)).filter(Boolean).map((c) => ({ key: `fav:${c.id}`, name: c.name, type: R.creatureCost(c), icon: R.art(c.id) || ic("i-deck"), text: R.sigilNames(c).map(esc).join(", "), q: power(c), pick: { on: hero.favourite === c.id, act: "fav", arg: c.id } })))}</section>` : ""); }
  if (step === "name") body = `<section class="sec form"><h1 tabindex="-1">Name and look</h1><label for="nm">Name</label><input id="nm" data-input="name" maxlength="60" autocomplete="off" value="${esc(hero.name)}"><label for="lk">How you look (optional)</label><textarea id="lk" data-input="look" rows="4">${esc(hero.look)}</textarea></section>`;
  if (step === "review") body = `<section class="sec"><h1 tabindex="-1">${esc(hero.name || "Your character")}</h1><p class="lead">${esc(a.name)}. ${R.t(a.summary)}</p><ul class="check">${prog.map((p) => { const to = stepOf(p.id); return `<li class="${p.done ? "ok" : ""}">${p.done ? ic("i-check") : ic("i-passive")}<strong>${esc(p.label)}</strong><span>${esc(p.message)}</span><a href="#/build/${to}">Change<span class="sr"> ${esc(p.label)}</span></a></li>`; }).join("")}</ul></section>${R.statLine(E.sheet(hero, ix).stats)}<section class="sec">${(a.first_turns || []).length ? `<h2>Your first turns</h2><ol class="proc">${a.first_turns.map((x, n) => `<li><span class="n" aria-hidden="true">${n + 1}</span><span>${R.t(x)}</span></li>`).join("")}</ol>` : ""}</section>`;
  const end = `<div class="end">${i ? `<a class="btn line" href="#/build/${list[i - 1][0]}">Back: ${list[i - 1][1]}</a>` : "<span></span>"}${i === list.length - 1 ? btn("Open your sheet", "finish") : hero ? `<a class="btn" href="#/build/${list[i + 1][0]}">Next: ${list[i + 1][1]}</a>` : `<span>Choose a class to go on.</span>`}</div>`;
  const hd = hero && step !== "class" ? `<header class="hero"><div><p class="big-h">${esc(a.name)}</p></div><div class="meta"><span>Complexity ${a.complexity} of 5</span></div></header>` : "";
  return { title: `Build: ${list[i][1]}`, sel: keys.includes(ui.sel) ? ui.sel : keys[0], html: bar + hd + body + end };
}

// Library ----------------------------------------------------------------------------------------------------
const SECTION = new Map(raw.rules.flatMap((c) => c.sections.map((s) => [s.id, [c, s]])));
const LIB = [["classes", "Classes", "archetype"], ["creatures", "Creatures", "creature"], ["sigils", "Sigils", "sigil"], ["items", "Items", "item"], ["words", "Words", "term"]];
const LISTS = {
  creatures: { list: raw.creatures, group: (c) => [c.kind], sorts: [["name", "by name"], ["atk", "by ATK"], ["def", "by DEF"]], row: (c) => ({ type: R.creatureCost(c), icon: R.art(c.id), text: R.sigilNames(c).map(esc).join(", "), q: power(c) }) },
  sigils: { list: raw.sigils, group: (s) => [s.group], sorts: [["name", "by name"], ["power", "strongest first"]], row: (s) => ({ type: title(s.group), icon: `<i class="dot d-${s.color}"></i>`, text: esc(s.short || plain(s.effect, R.look)), q: `Power ${s.power}` }) },
  items: { list: raw.items, group: (i) => [i.kind], sorts: [["name", "by name"], ["gold", "cheapest first"]], row: (i) => ({ type: title(i.kind), icon: R.art(i.id), text: esc(plain(i.effect, R.look)), q: i.gold !== undefined ? `${i.gold} Gold` : i.atk !== undefined ? `${i.atk} ATK` : "" }) },
  words: { list: raw.terms, group: (t) => [t.kind], sorts: [["name", "by name"]], row: (t) => ({ type: title(t.kind), icon: ic("i-rules"), text: esc(t.short), q: "" }) },
};
function libraryPage(kind, id) {
  if (!LIB.some(([k]) => k === kind)) kind = "classes";
  const [, name, k] = LIB.find(([x]) => x === kind);
  const tabs = `<nav class="tabs" aria-label="Library">${LIB.map(([x, n]) => `<a href="#/library/${x}"${x === kind ? ' aria-current="page"' : ""}>${n}</a>`).join("")}</nav>`;
  const q = ui.q.trim().toLowerCase(), box = `<label class="find">${ic("i-search")}<span class="sr">Find in ${name}</span><input type="search" data-input="q" data-k="q" id="q" placeholder="Find in ${name.toLowerCase()}" value="${esc(ui.q)}"></label>`;
  let list, tools;
  if (kind === "classes") { tools = classTools(); list = classRows(false).filter((r) => !q || `${r.name} ${r.text}`.toLowerCase().includes(q)); }
  else {
    const L = LISTS[kind], flt = ui.filter[kind] || "all", srt = ui.sort[kind] || "name", count = {};
    for (const x of L.list) for (const g of L.group(x)) count[g] = (count[g] || 0) + 1;
    tools = `${chips("libfilter", [["all", "All", L.list.length], ...Object.keys(count).sort().map((g) => [g, title(g), count[g]])], flt, "Show")}${sorter("libsort", L.sorts, srt)}`;
    const num = (v) => (typeof v === "number" ? v : -1);
    const by = { name: () => 0, atk: (a, b) => num(b.atk) - num(a.atk), def: (a, b) => num(b.def) - num(a.def), power: (a, b) => b.power - a.power, gold: (a, b) => (a.gold ?? 1e9) - (b.gold ?? 1e9) }[srt];
    list = [...L.list].filter((x) => flt === "all" || L.group(x).includes(flt)).sort((a, b) => by(a, b) || a.name.localeCompare(b.name)).map((x) => ({ key: `${k}:${x.id}`, name: x.name, ...L.row(x) })).filter((r) => !q || `${r.name} ${r.text} ${r.type}`.toLowerCase().includes(q));
  }
  const want = id ? `${k}:${id}` : ui.sel, sel = list.some((r) => r.key === want) ? want : list[0]?.key;
  return { title: name, sel: id ? want : sel, html: `${tabs}<section class="sec"><div class="hd"><h1 tabindex="-1">${name}</h1><span>${list.length}</span>${box}</div><div class="hd">${tools}</div>${rows(list, id || ui.sel ? want : sel, detailOf)}</section>` };
}

function classPage(id) {
  const a = ix.archetypes.get(id); if (!a) return libraryPage("classes");
  const fs = (list, from) => list.map((f) => ({ ...featureRow(f), key: `x:${a.id}:${from}:${f.id}` }));
  const all = { traits: a.features || [], positive: a.quirks?.positive || [], negative: a.quirks?.negative || [], choice: (a.choices || []).flatMap((c) => c.options.map((o) => typeof o === "object" ? o : R.look(...o.split(":")))).filter((x) => x && !x.atk?.toFixed || x?.kind === "weapon"), gear: (a.gear || []).map((g) => R.look(...g.split(":"))).filter(Boolean) };
  const find = (key) => { const [, , from, ...r] = key.split(":"); return all[from]?.find((f) => f.id === r.join(":")); };
  const det = (key) => key.startsWith("x:") ? R.detail("feature", find(key)) : detailOf(key);
  const block = (h, from) => all[from].length ? `<section class="sec"><div class="hd"><h2>${h}</h2></div>${rows(fs(all[from], from), ui.sel || (from === "traits" ? `x:${a.id}:traits:${all.traits[0].id}` : null), det)}</section>` : "";
  const mods = E.STATS.map((s) => ({ id: s, score: a.stats[s] }));
  return { title: a.name, sel: ui.sel || `x:${a.id}:traits:${all.traits[0]?.id}`, det, html: `<header class="hero"><div><h1 class="big-h" tabindex="-1">${esc(a.name)}</h1>${a.quote ? `<p class="lore">${esc(a.quote)}</p>` : ""}</div><div class="meta"><span>Complexity ${a.complexity} of 5</span>${seg(a.complexity, 5)}${btn("Build this class", "newchar", a.id, { cls: "y" })}</div></header>
    <section class="gauges cg"><div class="g"><span class="lb">Scale</span><span class="n">${a.stats.scale}</span></div><div class="g"><span class="lb">Speed</span><span class="n">${E.speedOf({ quirks: { positive: [], negative: [] }, choices: {}, picks: {}, deck: [] }, a)}</span></div><div class="g"><span class="lb">Pack</span><span class="n">${a.stats.pack}</span></div><div class="g"><span class="lb">Plays as</span><p>${R.t(a.summary)}</p></div></section>${R.statLine(mods)}
    ${block("Traits", "traits")}${block("Choices at the start", "choice")}${block("Gear you start with", "gear")}${block(all.negative.length ? "Positive Quirks" : "Practiced skills, choose 1", "positive")}${block("Negative Quirks", "negative")}
    ${a.board_play ? `<section class="sec"><h2>On the board</h2><p class="lead">${R.t(a.board_play)}</p></section>` : ""}<div class="sec two"><section><h2>Training</h2>${R.fields(Object.entries(a.proficiencies || {}).map(([k, v]) => [title(k), esc(v.join(", "))]))}</section><section><h2>First creatures</h2><p>${(a.starter?.creatures || []).map((c) => R.t(`[[creature:${c}]]`)).join(", ")}</p></section></div>` };
}

// Search and home ----------------------------------------------------------------------------------------------
const INDEX = [
  ...raw.terms.map((x) => ["term", x.id, x.name, x.short]), ...raw.archetypes.map((x) => ["archetype", x.id, x.name, plain(x.summary || "", R.look)]),
  ...raw.archetypes.flatMap((a) => (a.features || []).map((f) => ["feat", a.id, f.name, `${a.name}. ${plain(f.effect, R.look)}`])),
  ...raw.creatures.map((x) => ["creature", x.id, x.name, R.sigilNames(x).join(", ")]), ...raw.sigils.map((x) => ["sigil", x.id, x.name, x.short || plain(x.effect, R.look)]), ...raw.items.map((x) => ["item", x.id, x.name, plain(x.effect, R.look)]),
  ...raw.rules.flatMap((c) => c.sections.map((s) => ["rule", `${c.id}/${s.id}`, s.title, `${c.title}. ${s.blocks.map((b) => plain([b.text, ...(b.items || []), ...(b.rows || []).flat().map((r) => r.text || r)].filter((v) => typeof v === "string").join(" "), R.look)).join(" ")}`])),
];
const LABEL = { term: "Word", archetype: "Class", feat: "Trait", creature: "Creature", sigil: "Sigil", item: "Item", rule: "Rule" };
function search(q) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean); if (!w.length) return [];
  return INDEX.map((e) => { const n = e[2].toLowerCase(), b = e[3].toLowerCase(); let s = 0; for (const x of w) { const k = n === x ? 9 : n.startsWith(x) ? 6 : n.includes(x) ? 4 : b.includes(x) ? 1 : 0; if (!k) return null; s += k; } if (n === w.join(" ")) s += 10; return [s, e]; }).filter(Boolean).sort((a, b) => b[0] - a[0] || a[1][2].localeCompare(b[1][2])).map((x) => x[1]).slice(0, 60);
}
function searchPage() {
  const r = search(ui.q);
  return { title: "Search", wide: true, html: `<section class="sec"><h1 tabindex="-1">Search everything</h1><label class="find wide">${ic("i-search")}<span class="sr">Search rules, classes, creatures, Sigils, items and words</span><input type="search" id="q" data-input="q" data-k="q" placeholder="Try “sneak” or “hunger”" value="${esc(ui.q)}"></label>
    <p class="cnt" aria-live="polite">${ui.q.trim() ? `${r.length === 60 ? "First 60" : r.length} ${r.length === 1 ? "result" : "results"}` : ""}</p><ul class="rows links">${r.map(([k, id, n, t]) => `<li><a class="row" href="${k === "rule" ? `#/rules/${id}` : k === "feat" ? `#/class/${id}` : hrefFor(k, id)}"><span class="ty"><span>${LABEL[k]}</span></span><span class="nm">${esc(n)}</span><span class="ef">${esc(t.slice(0, 130))}${t.length > 130 ? "…" : ""}</span>${ic("i-chev", "chev")}</a></li>`).join("")}</ul></section>` };
}
function homePage() {
  const all = usable(), card = (h, i, t, d) => `<li><a href="${h}">${ic(i, "")}<strong>${t}</strong><span>${d}</span></a></li>`;
  const cards = raw.creatures.length + raw.items.length + raw.sigils.length;
  const step = (art, t, d) => `<li>${R.art(art)}<h3>${t}</h3><p>${d}</p></li>`;
  return { title: "Frigid", wide: true, html: `<header class="front"><h1 tabindex="-1">Frigid</h1><p>A board game of creature cards and survival. Cross ten boards, and be first to the end.</p><div class="foot">${all.length ? `<a class="btn y" href="#/sheet">Open ${esc(all.find((c) => c.id === ses.get())?.name || all[0].name || "your character")}</a>` : ""}<a class="btn ${all.length ? "line" : "y"}" href="#/build">Choose a class and build</a><a class="btn line" href="#/rules/start">Learn to play</a></div>
    <ol class="track" aria-hidden="true">${["rabbit", "crane", "toad", "elk", "wolf", "root-tyrant", "thunder-ram", "pale-stalker", "barrow-giant", "the-grey-choir"].map((id, i) => `<li>${R.art(id)}<span>${i + 1}</span></li>`).join("")}</ol></header>
    <ul class="facts"><li><b>1 to 6</b> players and a DM</li><li><b>No dice</b> Your stats decide</li><li><b>${raw.archetypes.length}</b> classes</li><li><b>${cards}</b> cards: creatures, items and Sigils</li></ul>
    <section class="sec"><h2>How a game goes</h2><ol class="how">${step("stray-fodder", "Pick a class", "You get a Deck, your gear and a character sheet.")}${step("torn-map", "Cross the board", "Move up to your Speed in Tiles. Meet people, shop, rest and eat.")}${step("wolf", "Battle with cards", "Place creatures in 4 Spaces and Strike until the Scale tips.")}${step("the-hollow-throne", "Reach the end", "The first player or Team to finish Board 10 wins.")}</ol></section>
    <div class="sides"><section><h2>For players</h2><ul class="doors">${card("#/rules/start", "i-rules", "Learn to play", "The goal, what is on the table and your first game.")}${card("#/library/classes", "i-class", "Classes", "Compare how each one plays.")}${card("#/library/creatures", "i-deck", "Cards", "Every creature, item and Sigil, with filters.")}${card("#/library/words", "i-library", "Words", `${raw.terms.length} game words, each in one sentence.`)}</ul></section>
    <section><h2>For the DM</h2><ul class="doors">${card("#/dm", "i-deck", "Draw a card", "Shuffled decks for creatures, items and events.")}${card("#/rules/boards", "i-board-turn", "Set up a board", "What to place, and where.")}${card("#/rules/encounters", "i-weapon", "Fair fights", "Build a battle that fits your players.")}${card("#/rules/running", "i-rules", "Run the game", "People, trouble and how hard things are.")}</ul></section></div>` };
}

// DM page: shuffled decks, so nobody has to print or roll anything ------------------------------------------------
// A rules table with a "deck" name becomes a deck: one card for each row.
const bare = (x) => plain(String(x ?? ""), R.look).replaceAll("**", "");
const tableDeck = (id, name, sec) => { const [c, s] = SECTION.get(sec) || []; const b = s?.blocks.find((x) => x.type === "table"); if (!b) return [];
  return [{ id, name, rule: `#/rules/${c.id}/${sec}`, cards: b.rows.map((_, i) => i), plain: (i) => b.rows[i].map(bare),
    show: (i) => { const num = /^\d+$/.test(b.rows[i][0]), r = num ? b.rows[i].slice(1) : b.rows[i], h = num ? b.head.slice(1) : b.head, bold = /^\*\*(.+?)\.?\*\*\s*(.*)$/s.exec(r[0]), name1 = bold ? bold[1] : r.length > 1 ? r[0].replace(/^\d+\.\s*/, "") : name, rest = bold ? [[h[0], bold[2]], ...r.slice(1).map((v, k) => [h[k + 1], v])] : r.length > 1 ? r.slice(1).map((v, k) => [h[k + 1], v]) : [[h[0], r[0]]];
      return `<div class="head"><span class="ty">${name}</span><h2>${esc(bare(name1))}</h2></div><div class="body">${rest.filter(([, v]) => v).map(([k, v]) => `${rest.length > 1 ? `<h3>${R.t(k)}</h3>` : ""}<p class="lead">${R.t(v)}</p>`).join("")}</div>`; } }]; };
const DECKS = [
  ...tableDeck("event", "Event", "random-encounters"),
  ...(() => { const [c, s] = SECTION.get("benchmarks-skills") || [], rowsOf = (s?.blocks || []).filter((b) => b.type === "benchmarks").flatMap((b) => b.rows.map((r) => ({ ...r, skill: b.skill })));
    const stat = { World: "Instinct", Vehicle: "Agility", Hunting: "Instinct", Theatre: "Presence", Alchemy: "Knowledge", Tinkering: "Finesse", Arcane: "Knowledge" };
    return rowsOf.length ? [{ id: "challenge", name: "Challenge", rule: `#/rules/${c.id}/benchmarks-skills`, cards: rowsOf.map((_, i) => i), show: (i) => `<div class="head"><span class="ty">Challenge, ${rowsOf[i].skill}</span><h2>${esc(bare(rowsOf[i].text))}</h2><div class="big"><div><span class="n">${rowsOf[i].dc}</span>DC</div></div></div><div class="body"><p class="lead">Use your ${stat[rowsOf[i].skill]}. Add 2 if you are Proficient in ${rowsOf[i].skill}.</p></div>` }] : []; })(),
  ...tableDeck("hazard", "Hazard", "hazard-cards"), ...tableDeck("person", "Person", "person-cards"), ...tableDeck("mystery", "Mystery", "mystery-cards"), ...tableDeck("camp", "Camp", "camp-trouble"), ...tableDeck("curio", "Curio", "curios"), ...tableDeck("boss", "Boss", "bosses"),
  { id: "creature", name: "Creature", power: true, all: raw.creatures.filter((c) => !["fodder", "token", "transformed"].includes(c.kind) && c.power), show: (id) => R.detail("creature", ix.creatures.get(id)) },
  { id: "item", name: "Item", power: true, all: raw.items.filter((i) => !["terrain", "stadium"].includes(i.kind) && i.power), show: (id) => R.detail("item", ix.items.get(id)) },
  { id: "stadium", name: "Stadium", cards: raw.items.filter((i) => i.kind === "stadium").map((i) => i.id), show: (id) => R.detail("item", ix.items.get(id)) },
];
// Creature and item decks hold one band of Power at a time. Each band keeps its own pile.
const BANDS = { creature: [["2-4", "Boards 1 to 3"], ["3-5", "Boards 4 to 6"], ["4-8", "Boards 7 to 10"]], item: [["1-2", "Power 1 to 2"], ["3-4", "Power 3 to 4"], ["5-9", "Power 5 or more"]] };
const deckNow = (id) => { const d = DECKS.find((x) => x.id === id) || DECKS[0]; if (!d.power) return { ...d, pile: d.id }; const band = ui.band?.[d.id] || BANDS[d.id][0][0], [lo, hi] = band.split("-").map(Number); return { ...d, band, pile: `${d.id}:${band}`, cards: d.all.filter((x) => x.power >= lo && x.power <= hi).map((x) => x.id) }; };
const PILES = "frigid.piles";
const piles = { get: () => { try { return JSON.parse(localStorage.getItem(PILES)) || {}; } catch { return {}; } }, set: (v) => { try { localStorage.setItem(PILES, JSON.stringify(v)); } catch {} } };
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function dmPage() {
  const now = deckNow(ui.deck), p = piles.get()[now.pile], ok = p && p.size === now.cards.length, left = ok ? p.rest.length : now.cards.length, top = ok ? p.out.at(-1) : undefined;
  return { title: "DM", wide: true, html: `<section class="sec"><h1 tabindex="-1">Draw a card</h1><p class="lead">Pick a deck and draw. Each card comes up once before the deck is shuffled again.</p><div class="hd gap">${chips("deck", DECKS.map((d) => [d.id, d.name]), now.id, "Deck")}</div>${now.power ? `<div class="hd">${chips("band", BANDS[now.id].map(([b, n]) => [`${now.id}:${b}`, n]), now.pile, "Which cards")}</div>` : ""}
    <div class="drawn"><div class="pile"><span class="back">${ic("i-deck", "")}</span><p><b class="n">${left}</b> of ${now.cards.length} left</p>${btn(left ? "Draw" : "Shuffle and draw", "drawcard", now.id)}${ok && p.out.length ? btn("Shuffle all back", "shuffle", now.id, { cls: "line" }) : ""}${now.rule ? `<p><a href="${now.rule}">When to draw this</a></p>` : ""}</div><div class="face" id="face" tabindex="-1" role="group" aria-label="The card you drew">${top === undefined ? `<p class="empty">No card drawn yet.</p>` : now.show(top)}</div></div></section>
    <section class="sec"><h2>At the table</h2><ul class="doors">${[["boards", "i-board-turn", "Set up a board"], ["encounters", "i-weapon", "Build a fair fight"], ["running", "i-rules", "Run the game"], ["timing", "i-reaction", "Settle a timing question"]].filter(([id]) => raw.rules.some((c) => c.id === id)).map(([id, i, n]) => `<li><a href="#/rules/${id}">${ic(i, "")}<strong>${n}</strong><span>${raw.rules.find((c) => c.id === id).sections.map((s) => esc(s.title)).join(", ")}</span></a></li>`).join("")}</ul></section>` };
}

function legalPage() {
  const a = (u) => `<a href="${u}">${u}</a>`;
  return { title: "Legal", html: `<article class="read"><h1 tabindex="-1">Legal</h1><section><h2>Rules terms</h2>
    <p>This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at ${a("https://www.dndbeyond.com/srd")}. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at ${a("https://creativecommons.org/licenses/by/4.0/legalcode")}.</p><p>Frigid has modified this material.</p></section>
    <section><h2>Fonts</h2><p>These fonts are used under the SIL Open Font License: <a href="fonts/lexend-LICENSE.txt">Lexend</a>, <a href="fonts/atkinson-LICENSE.txt">Atkinson Hyperlegible Next</a> and <a href="fonts/opendyslexic-LICENSE.txt">OpenDyslexic</a>.</p></section></article>` };
}

// Drawing ------------------------------------------------------------------------------------------------------
let drawnRoute = "";
function draw(fresh = false) {
  const r = route(), focusKey = document.activeElement?.dataset?.k, caret = document.activeElement?.selectionStart, old = {};
  for (const el of app.querySelectorAll("[data-val]")) old[el.dataset.val] = el.textContent;
  const p = r.v === "sheet" ? sheetPage() : r.v === "build" ? buildPage(r.a) : r.v === "rules" ? rulesPage(raw.rules, r.a, r.b, ui.badge, R) : r.v === "library" ? libraryPage(r.a, r.b) : r.v === "class" ? classPage(r.a) : r.v === "search" ? searchPage() : r.v === "dm" ? dmPage() : r.v === "legal" ? legalPage() : homePage();
  const paneHtml = r.v === "rules" ? (ui.sel ? detailOf(ui.sel) : "") : p.sel ? (p.det || detailOf)(p.sel) : "";
  const paneTop = app.querySelector(".pane")?.scrollTop, samePane = app.dataset.sel === (p.sel || ui.sel || "");
  document.title = p.title === "Frigid" ? "Frigid" : `${p.title} · Frigid`;
  app.className = `v-${r.v}${p.toc ? " has-toc" : ""}${paneHtml ? " has-pane" : ""}`;
  app.innerHTML = `${nav("rail", r.v)}${p.toc || ""}<main id="main">${p.html}<footer class="ft"><a href="#/legal">Legal</a></footer></main>${paneHtml ? `<aside class="pane" aria-label="Details">${paneHtml}</aside>` : ""}${nav("bar", r.v)}<button type="button" class="readbtn" data-do="reading" data-k="reading2">${ic("i-read")}<span class="sr">Reading settings</span></button>`;
  app.dataset.sel = p.sel || ui.sel || "";
  if (samePane && paneTop) { const el = app.querySelector(".pane"); if (el) el.scrollTop = paneTop; }
  for (const el of app.querySelectorAll("[data-val]")) if (!fresh && old[el.dataset.val] !== undefined && old[el.dataset.val] !== el.textContent) el.classList.add("bump");
  if (fresh) {
    const el = r.v === "rules" && r.b && document.getElementById(`s-${r.b}`);
    if (el) { el.scrollIntoView(); el.querySelector("h2")?.focus({ preventScroll: true }); }
    else { const row = r.v === "library" && r.b && app.querySelector(".rows .sel"); scrollTo(0, 0); if (row) row.scrollIntoView({ block: "center" }); if (drawnRoute) app.querySelector("h1")?.focus({ preventScroll: true }); }
  } else if (focusKey) {
    const el = [...app.querySelectorAll(`[data-k="${CSS.escape(focusKey)}"]`)].find((x) => x.offsetParent !== null);
    el?.focus({ preventScroll: true }); if (caret != null && el?.setSelectionRange) try { el.setSelectionRange(caret, caret); } catch {}
  }
  drawnRoute = location.hash;
}

// Dialogs --------------------------------------------------------------------------------------------------------
const dlg = document.getElementById("dlg");
const openDlg = (h, body) => { if (dlg.open) dlg.close(); dlg.innerHTML = `<h2>${h}</h2>${body}<form method="dialog" class="foot"><button class="btn">Done</button></form>`; dlg.showModal(); };
function reading() {
  const v = S.getReading(), names = { size: ["Text size", { normal: "Normal", large: "Large", larger: "Larger" }], spacing: ["Letter and line spacing", { normal: "Normal", wide: "Wide", wider: "Wider" }], paper: ["Background", { default: "Slate", cream: "Cream", white: "White", dark: "Dark" }], font: ["Font", { default: "Atkinson", opendyslexic: "OpenDyslexic" }] };
  openDlg("Reading settings", Object.entries(S.READING).map(([k, vals]) => `<fieldset><legend>${names[k][0]}</legend>${vals.map((x) => `<label class="opt"><input type="radio" name="${k}" value="${x}" data-change="reading"${v[k] === x ? " checked" : ""}><span>${names[k][1][x]}</span></label>`).join("")}</fieldset>`).join("") + `<p>These stay on this device.</p>`);
}
function restMenu() {
  const lr = E.longRestReady(hero), worn = E.features(hero, ix).filter((f) => f.usesPer === "repair" && f.usesLeft < f.usesMax);
  openDlg("Rest", `<p>Every Rest takes a full Board Turn.</p><div class="stack">${btn("Short Rest", "shortrest")}<p>Removes your Weight and brings back Short Rest uses.</p>${worn.length ? `<label class="adder">A Long Rest also restores 1 DEF or use to <select id="mend">${worn.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join("")}</select></label>` : ""}${btn("Long Rest in a safe place", "longrest", "", { disabled: !lr.ready })}<p>A Tavern, a Guild or with a friendly NPC.</p>${btn("Long Rest anywhere else", "unsaferest", "", { disabled: !lr.ready })}<p>You need a bedroll and a good camp.</p>${lr.wait ? `<p class="note in">You can take a Long Rest again in ${lr.wait} Board Turn${lr.wait === 1 ? "" : "s"}.</p>` : ""}</div>`);
}
function charMenu() {
  openDlg("Your characters", `<ul class="chars">${usable().map((c) => `<li><div><strong>${esc(c.name || "No name yet")}</strong><span>${esc(ix.archetypes.get(c.archetype).name)}, Board ${c.state.board}</span></div>${btn(c.id === hero?.id ? "Open now" : "Open", "open", c.id, { cls: "line sm", disabled: c.id === hero?.id })}${ui.asking === c.id ? btn("Delete for good", "delete", c.id, { cls: "sm bad" }) : btn("Delete", "askdelete", c.id, { cls: "line sm" })}</li>`).join("")}</ul><div class="foot wrap">${btn("New character", "fresh")}${btn("Download this one", "export", "", { cls: "line" })}${btn("Open a file", "import", "", { cls: "line" })}${btn("Print", "print", "", { cls: "line" })}</div><p>Characters stay in this browser. Download a copy to move one to another device.</p>`);
}

// Everything you can press ------------------------------------------------------------------------------------------
const mend = () => document.getElementById("mend")?.value;
const played = (c) => { if (c !== hero) keep(c, c.history.at(-1)?.label); };
const ACT = {
  deck(id) { ui.deck = id; }, band(v) { const [d, b] = v.split(":"); ui.band = { ...ui.band, [d]: b }; }, shuffle(id) { const p = piles.get(); delete p[deckNow(id).pile]; piles.set(p); say("Shuffled"); },
  drawcard(id) { const d = deckNow(id), all = piles.get(); let p = all[d.pile]; if (!p || p.size !== d.cards.length || !p.rest.length) p = { size: d.cards.length, rest: shuffle(d.cards), out: [] }; p.out.push(p.rest.pop()); all[d.pile] = p; piles.set(all); requestAnimationFrame(() => document.getElementById("face")?.focus({ preventScroll: true })); },
  jump(id) { const el = document.getElementById(`p-${id}`); el.scrollIntoView(); el.querySelector("h2").focus({ preventScroll: true }); return true; },
  select(k) { ui.sel = ui.sel === k && document.documentElement.dataset.w === "phone" ? null : k; if (/^(g|own):/.test(k)) ui.amount = 1; if (ui.sel && document.documentElement.dataset.w === "wide") requestAnimationFrame(() => say(`${app.querySelector(".pane h2")?.textContent || ""}: details are in the Details area after the page.`)); if (route().v === "library" && route().b) { history.replaceState(null, "", `#/library/${route().a}`); } },
  reading, restmenu: restMenu, charmenu: charMenu,
  amount(d) { ui.amount = Math.min(999, Math.max(1, ui.amount + Number(d))); },
  weight() { played(E.takeWeight(hero, ui.amount, ix)); }, heal() { played(E.removeWeight(hero, ui.amount)); }, foe(d) { played(E.foeWeight(hero, Number(d))); },
  feed(a) { const i = a.lastIndexOf(":"); played(E.feed(hero, a.slice(0, i), Number(a.slice(i + 1)) * ui.amount, ix)); }, release(k) { ui.sel = null; played(E.release(hero, k, ix)); }, equip(id) { played(E.equip(hero, id, ix)); },
  move(d) { played(E.move(hero, Number(d) * ui.amount)); }, savehere() { played(E.setSave(hero)); },
  eat() { played(E.eat(hero, ui.amount)); }, hungry() { played(E.eat(hero, -ui.amount)); },
  gold(d) { played(E.addGold(hero, d * ui.amount)); }, bones(d) { played(E.addBones(hero, d * ui.amount)); },
  stock(id) { ui.sel = `stock:${id}`; keep(E.toggleStock(hero, id, ix)); }, sold(id) { const g = ix.sigils.get(id); keep(E.toggleStock(E.addGold(hero, 3 * g.power), id, ix), `Sold ${g.name} for ${3 * g.power} Gold`); },
  unbound(d) { keep(E.setUnbound(hero, E.cardOf(hero, "unbound-card", ix).atk + Number(d))); },
  count(a) { const [id, d] = a.split(":"); played(E.count(hero, id, Number(d), ix)); }, turnheads(id) { played(E.turnHeads(hero, id, ix)); },
  use(id) { played(E.use(hero, id, ix)); }, giveback(id) { played(E.giveBack(hero, id)); }, repair(id) { played(E.repair(hero, id)); },
  raisestat(id) { played(E.raiseStat(hero, id, ix)); }, rank(id) { played(E.raiseRank(hero, id, ix)); },
  turn() { played(E.nextBoardTurn(hero, ix)); }, startcombat() { played(E.startCombat(hero)); }, round() { played(E.nextRound(hero, ix)); }, endcombat() { played(E.endCombat(hero, ix)); }, board() { played(E.nextBoard(hero, ix)); },
  shortrest() { dlg.close(); played(E.shortRest(hero, ix)); }, longrest() { const m = mend(); dlg.close(); played(E.longRest(hero, ix, true, m, true)); },
unsaferest() { const m = mend() || "", v = E.sheet(hero, ix).stats.find((x) => x.id === "instinct").score;
    openDlg("How good is your camp?", `<p>Your Instinct is ${v}. Add 2 for each of these. You need ${E.CAMP}.</p><fieldset><legend>Your camp has</legend>${[["fire", "Fire"], ["shelter", "Shelter, or you are in Forest or Hills"], ["watch", "Someone on watch"]].map(([id, n]) => `<label class="opt"><input type="checkbox" name="camp" value="${id}"><span>${n}</span></label>`).join("")}</fieldset><div class="stack">${btn("Rest here", "restend", m)}</div>`); },
  restend(m) { const v = E.camp(hero, ix, document.querySelectorAll("[name=camp]:checked").length); dlg.close();
    if (v >= E.CAMP) { played(E.longRest(hero, ix, true, m)); openDlg("You rest", `<p class="lead">Your camp is ${v}. Your Weight is gone and your uses are back.</p>`); return; }
    const d = DECKS.find((x) => x.id === "camp"), i = d.cards[Math.floor(Math.random() * d.cards.length)], quiet = /quiet/i.test(d.plain(i)[0]);
    played(E.longRest(hero, ix, quiet, m)); openDlg(`Camp card: ${d.plain(i)[0].replace(/^\d+\.?\s*/, "")}`, `<p class="lead">Your camp is ${v}, so you draw a card. ${d.plain(i).slice(1).join(" ")}.</p><p>${quiet ? "Your Weight is gone and your uses are back." : "You get a Short Rest instead. Your sheet shows that. Apply the trouble on the card yourself."}</p>`); },
  undo() { const l = hero.history.at(-1)?.label; keep(E.undo(hero), `Undone: ${l}`); },
  cond(id) { played(E.change(hero, `Changed ${id}`, (s) => { s.conditions = s.conditions.includes(id) ? s.conditions.filter((x) => x !== id) : [...s.conditions, id]; })); },
  drop(i) { played(E.change(hero, "Dropped an item", (s, n) => { n.pack.splice(Number(i), 1); })); },
  sheetfilter(v) { ui.filter.sheet = v; ui.sel = null; }, classfilter(v) { ui.filter.classes = v; ui.sel = null; }, more() { ui.more += 40; }, libfilter(v) { ui.more = 40; ui.filter[route().a] = v; ui.sel = null; }, badge(v) { ui.badge = v; },
  newchar(id) { ui.sel = `archetype:${id}`; if (hero?.draft && hero.archetype === id) { go("#/build/" + steps()[1][0]); return; } const c = { ...E.newCharacter(id, ix, hero?.draft ? hero.id : undefined), draft: true }; if (hero?.draft) { c.name = hero.name; c.look = hero.look; } keep(c, `${ix.archetypes.get(id).name} chosen`); if (route().v !== "build") go("#/build/" + steps()[1][0]); },
  pick(a) { const [ch, ...o] = a.split(":"); ui.sel = `pick:${a}`; keep(E.pick(hero, ch, o.join(":"), ix)); }, quirk(a) { const [s, q] = a.split(":"); ui.sel = `quirk:${a}`; keep(E.toggleQuirk(hero, s, q, ix)); }, fav(id) { ui.sel = `fav:${id}`; keep(E.setFavourite(hero, id)); },
  finish() { keep(hero.draft ? E.begin(hero, ix) : hero, "Saved"); ui.sel = null; go("#/sheet"); },
  open(id) { hero = usable().find((c) => c.id === id); ses.set(id); ui.sel = null; dlg.close(); go("#/sheet"); }, fresh() { hero = null; ses.set(""); dlg.close(); ui.sel = null; go("#/build/class"); },
  askdelete(id) { ui.asking = id; dlg.close(); charMenu(); }, delete(id) { S.removeCharacter(id); ui.asking = null; if (hero?.id === id) hero = null; dlg.close(); say("Character deleted"); },
  export() { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([E.toFile(hero)], { type: "application/json" })); a.download = `${(hero.name || "character").replace(/[^\p{L}\p{N} -]/gu, "").trim() || "character"}.frigid.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); },
  import() { const i = document.createElement("input"); i.type = "file"; i.accept = ".json,application/json"; i.onchange = async () => { try { const c = E.fromFile(await i.files[0].text(), ix); dlg.close(); ui.sel = null; keep(c, "Character opened"); go("#/sheet"); } catch (e) { dlg.close(); openDlg("That file did not open", `<p>${esc(e.message)}</p>`); } }; i.click(); },
  print() { dlg.close(); setTimeout(() => print(), 50); },
};
const CHANGE = {
  sheetsort: (v) => (ui.sort.sheet = v), classsort: (v) => (ui.sort.classes = v), libsort: (v) => (ui.sort[route().a] = v), chapter: (v) => go(`#/rules/${v}`),
  reading: (v, el) => { S.applyReading(S.setReading(el.name, v)); width(); },
  season: (v, el) => keep(E.setSeason(hero, Number(el.dataset.arg), v)),
  adddeck: (v) => v && played(E.change(hero, `Added ${E.cardOf(hero, v, ix).name}`, (s, n) => n.deck.push(v))), 
  additem: (v) => v && played(E.change(hero, `Added ${ix.items.get(v).name}`, (s, n) => n.pack.push(v))),
};
document.addEventListener("click", (e) => {
  const skip = e.target.closest(".skip"); if (skip) { e.preventDefault(); app.querySelector("h1")?.focus(); return; }
  const open = e.target.closest(".tip a"); if (open && document.documentElement.dataset.w === "wide" && route().v === "rules") { e.preventDefault(); const [, , kind, id] = open.getAttribute("href").split("/"); ui.sel = `${Object.keys(KINDS).find((k) => KINDS[k] === kind)}:${id}`; draw(); app.querySelector(".pane h2")?.focus(); return; }
  const b = e.target.closest("[data-do]"); if (!b || b.disabled) return;
  if (ACT[b.dataset.do]?.(b.dataset.arg) !== true) draw();
});
document.addEventListener("change", (e) => { const k = e.target.dataset?.change; if (k) { CHANGE[k](e.target.value, e.target); if (k !== "reading") draw(); } });
document.addEventListener("input", (e) => { const k = e.target.dataset?.input; if (!k) return; if (k === "q") { ui.q = e.target.value; ui.sel = null; draw(); } else { hero = { ...hero, [k]: e.target.value }; keep(hero); } });
addEventListener("hashchange", () => { if (route().v !== drawnRoute.replace(/^#\/?/, "").split("/")[0]) ui.q = route().v === "search" ? ui.q : ""; ui.sel = null; draw(true); });
addEventListener("storage", (e) => { if (e.key === "frigid.characters" && hero) { hero = usable().find((c) => c.id === hero.id) || null; draw(); } });

function width() { const w = innerWidth / (parseFloat(getComputedStyle(document.documentElement).fontSize) / 17); document.documentElement.dataset.w = w <= 700 ? "phone" : w <= 1180 ? "mid" : "wide"; }
S.applyReading(S.getReading()); width(); addEventListener("resize", width);
setupTooltips((k, id) => R.look(k, id) && { name: R.look(k, id).name, short: R.look(k, id).short || plain(R.look(k, id).effect || R.look(k, id).summary || "", R.look) }, hrefFor);
draw(true);
