// Small pieces every page shares.
import { esc, render, COSTS } from "./text.js";

export const ic = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
export const KINDS = { archetype: "classes", creature: "creatures", sigil: "sigils", item: "items", term: "words", rule: "rules" };
const COST_NAME = { ...COSTS, passive: "Always on", "board-turn": "Board Turn", rest: "Rest" };
export const costName = (c) => COST_NAME[c] || "Always on";
export const costIcon = (c) => ic(`i-${c in COST_NAME ? c : "passive"}`);
export const title = (s) => s === "npc" ? "NPC" : s ? s[0].toUpperCase() + s.slice(1).replaceAll("-", " ") : "";
const PER = { turn: "turn", combat: "combat", "short-rest": "Short Rest", "long-rest": "Long Rest", board: "board", game: "game", repair: "repair" };
export const PER_BACK = { turn: "Back next turn", combat: "Back after combat", "short-rest": "Back after a Short Rest", "long-rest": "Back after a Long Rest", board: "Back on the next board", game: "Does not come back by itself", repair: "Repair at a blacksmith" };

export const pips = (now, max) => max > 8 ? "" : `<span class="pips" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i${i < now ? ' class="on"' : ""}></i>`).join("")}</span>`;
export const seg = (now, max) => `<span class="seg" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i${i < now ? ' class="on"' : ""}></i>`).join("")}</span>`;
export const badge = (b) => b ? `<span class="badge b-${b}">${ic(`i-${b}`, "")}${title(b)}</span>` : "";
export const btn = (label, act, arg = "", o = {}) =>
  `<button type="button" class="btn ${o.cls || ""}" data-do="${act}" data-arg="${esc(arg)}" data-k="${esc(o.k || `${act}:${arg}`)}"${o.disabled ? " disabled" : ""}${o.label ? ` aria-label="${esc(o.label)}"` : ""}>${o.icon ? ic(o.icon) : ""}${label}</button>`;

export function makeRenderers(db) {
  const look = (kind, id) => db[kind]?.get(id);
  const t = (s) => render(s || "", look);
  const fields = (pairs) => { const p = pairs.filter(([, v]) => v); return p.length ? `<dl class="fields">${p.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>` : ""; };
  const lore = (x) => x ? `<p class="lore">${t(x)}</p>` : "";

  function featureFields(f) {
    const r = f.roll, vs = r && [r.stat ? title(r.stat) : "", r.against ? `against ${/^the |^your /.test(r.against) ? "" : "your "}${r.against}` : "", r.dc ? `DC ${r.dc}` : ""].filter(Boolean).join(", ");
    return fields([
      ["Trigger", t(f.trigger)], ["Needs", t(f.requires)], ["Target", t(f.target)], ["Range", t(f.range)], ["Effect", t(f.effect)],
      ["Check", r && t(vs)], ["Success", r && t(r.success)], ["Failure", r && t(r.failure)], ["Lasts", t(f.duration)], ["Limit", t(f.limit)],
      ["Rank", f.now && `${f.now} of 3`], ["Uses", f.uses && `${f.usesMax ?? f.uses.max} per ${PER[f.uses.per]}`], ["Armor", f.armor_uses && `${f.usesMax ?? f.armor_uses} uses, then it is Broken`], ["Ammo", t(f.ammo)], ["Price", t(f.price) || (f.gold && `${f.gold} Gold`)],
      ["Repair", f.repair_gold && `${f.repair_gold} Gold for each point lost`], ["Ranks", (f.ranks || []).map((x) => `<strong>Rank ${x.rank}:</strong> ${t(x.effect)}`).join("<br>")],
      ["Notes", (f.notes || []).length && `<ul>${f.notes.map((n) => `<li>${t(n)}</li>`).join("")}</ul>`]]);
  }
  const art = (id) => db.art.has(id) ? ic(`a-${id}`, "art") : "";
  const nums = (x) => x.atk === undefined && (x.def === undefined) ? "" : `<div class="big">${x.atk !== undefined ? `<div><span class="n">${x.atk}</span>ATK</div>` : ""}${x.def !== undefined ? `<div><span class="n">${x.def}</span>DEF</div>` : ""}</div>`;
  const head = (type, x) => `<div class="head"><span class="ty">${type}</span><h2 tabindex="-1">${esc(x.name)}</h2>${art(x.id)}${nums(x)}</div>`;
  const creatureCost = (c) => { const k = c.cost; if (!k || k.type === "free") return "Free"; const w = { sacrifice: ["Sacrifice", "Sacrifices"], bones: ["Bone", "Bones"], gold: ["Gold", "Gold"], pumpkin: ["Pumpkin", "Pumpkins"] }[k.type]; return `${k.amount ?? ""} ${w ? w[k.amount === 1 ? 0 : 1] : title(k.type)}`.trim(); };
  const sigilNames = (c) => (c.sigils || []).map((s) => `${look("sigil", s.id)?.name || title(s.id)}${s.value !== undefined ? ` (${s.value})` : ""}`);

  // The reading pane for anything you can tap.
  function detail(kind, x, foot = "", mid = "") {
    if (!x) return "";
    const end = `${mid}${foot ? `<div class="foot">${foot}</div>` : ""}`;
    if (kind === "term") return `${head(title(x.kind), x)}<div class="body"><p class="lead">${esc(x.short)}</p>${(x.text || []).map((p) => `<p>${t(p)}</p>`).join("")}${(x.see || []).length ? `<p><strong>See also:</strong> ${x.see.map((s) => t(`[[${s}]]`)).join(", ")}</p>` : ""}</div>${end}`;
    if (kind === "creature") return `${head(`${title(x.kind)}${x.role ? `, ${x.role}` : ""}`, x)}${lore(x.lore)}${fields([
      ["Cost", creatureCost(x)], ["Class", (x.class || []).map(title).join(", ")], ["Tribe", (x.tribes || []).map(title).join(", ")], ["Size", title(x.size)], ["Active", (x.period || []).map(title).join(", ")], ["Hostility", x.hostility !== undefined && String(x.hostility)],
      ["Becomes", (x.transforms_into || []).map((i) => t(`[[creature:${i}]]`)).join(", ")], ["Comes from", x.from && t(`[[creature:${x.from}]]`)]])}
      ${(x.sigils || []).length ? `<section class="sub"><h3>Sigils</h3>${x.sigils.map((s) => { const g = look("sigil", s.id); return g ? `<p>${t(`[[sigil:${s.id}]]`)}${s.value !== undefined ? ` (${s.value})` : ""}. ${t(s.value !== undefined ? g.effect.replaceAll("{x}", s.value) : g.effect.replaceAll("{x}", "the number shown"))}</p>` : ""; }).join("")}</section>` : ""}
      ${(x.routine || []).length ? `<section class="sub"><h3>Combat routine</h3><ul class="dots">${x.routine.map((r) => `<li>${t(r)}</li>`).join("")}</ul></section>` : ""}${end}`;
    if (kind === "sigil") return `${head(`Sigil, ${title(x.group)}`, x)}${lore(x.lore)}<div class="body"><p class="pow"><span class="n">${x.power}</span> Power</p></div>${featureFields({ ...x, effect: x.effect.replaceAll("{x}", "the number shown") })}${end}`;
    if (kind === "archetype") return `${head(`Class, complexity ${x.complexity} of 5`, x)}${lore(x.quote || x.lore)}<div class="body"><p class="lead">${t(x.summary)}</p></div>${fields([["Roles", (x.roles || []).map(title).join(", ")], ["Scale", x.stats.scale], ["Speed", `${x.stats.speed} Tiles`], ["Pack", x.stats.pack], ["Features", (x.features || []).map((f) => esc(f.name)).join(", ")]])}${end}`;
    return `${head(`${costIcon(f0(x))}${costName(f0(x))}${x.type ? `, ${esc(x.type)}` : x.kind ? `, ${x.kind}` : ""}`, x)}${lore(x.lore)}${featureFields(x)}${end}`;
  }
  const f0 = (x) => x.cost || "passive";
  const statLine = (s) => `<ul class="stats" aria-label="Stats">${s.map((x) => `<li><span class="nm">${t(`[[${x.id}]]`)}</span><span class="n">${x.score}</span></li>`).join("")}</ul>`;

  return { t, look, fields, featureFields, lore, detail, art, statLine, creatureCost, sigilNames, f0 };
}

// A list you can filter and sort. Each row opens its details in the pane, or under itself on a phone.
export function rows(list, sel, detailOf) {
  if (!list.length) return `<p class="empty">Nothing matches. Clear a filter or search for another word.</p>`;
  return `<ul class="rows">${list.map((r) => {
    const on = sel === r.key;
    return `<li class="${on ? "sel" : ""}${r.pick ? " pick" : ""}"><div class="line">${r.pick ? `<button type="button" class="radio${r.pick.on ? " on" : ""}" aria-pressed="${r.pick.on}" aria-label="Choose ${esc(r.name)}" data-do="${r.pick.act}" data-arg="${esc(r.pick.arg)}" data-k="pick:${esc(r.key)}">${ic("i-check")}</button>` : ""}
      <button type="button" class="row${/class="art"/.test(r.icon || "") ? " pic" : ""}" data-do="select" data-arg="${esc(r.key)}" data-k="${esc(r.key)}" aria-expanded="${on}"><span class="ty">${r.icon || ""}<span>${esc(r.type || "")}</span></span><span class="nm">${esc(r.name)}</span><span class="ef">${r.text || ""}</span><span class="q">${r.q || ""}</span>${ic("i-chev", "chev")}</button></div>
      ${on ? `<div class="inline">${detailOf(r.key)}</div>` : ""}</li>`;
  }).join("")}</ul>`;
}
export const chips = (act, items, now, label) => `<div class="chips" role="group" aria-label="${esc(label)}">${items.filter(Boolean).map(([v, name, n, icon]) =>
  `<button type="button" class="chip" aria-pressed="${v === now}" data-do="${act}" data-arg="${esc(v)}" data-k="${act}:${esc(v)}">${icon || ""}${esc(name)}${n === undefined ? "" : ` ${n}`}</button>`).join("")}</div>`;
export const sorter = (act, items, now) => `<label class="sort">Sort <select data-change="${act}" data-k="${act}">${items.map(([v, n]) => `<option value="${v}"${v === now ? " selected" : ""}>${n}</option>`).join("")}</select></label>`;
