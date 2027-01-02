// What single classes, Quirks and choices do to the numbers on the sheet. Keys are feature ids from archetypes.json.
// pack, gold, scale: added. goldSet, hungerMax: replaced. step: added to Speed. drop, give: starting gear.
export const EFFECTS = {
  "buccaneer-stashed-fortune": { goldSet: 40 }, "buccaneer-armed-to-the-teeth": { give: ["item:cutlass", "item:flintlock"], settles: "weapon" },
  "baron-trained-enforcer": { give: ["item:shortsword"], uses: { shortsword: -1 }, train: { weapons: ["Swords"], armor: ["Heavy"] } }, "minstrel-dodge": { uses: { "performer-garbs": -1 } },
  "botanist-pack-mule": { pack: 2 }, "curator-pack-mule": { pack: 2 }, "forge-pack-mule": { pack: 2 }, "merchant-pack-mule": { pack: 2 }, "swindler-two-sets-of-pockets": { pack: 1 },
  "shaman-malnourished": { pack: -2 }, "wretched-malnourished": { pack: -2 },
  "curator-bigbelly": { hungerMax: 10 }, "forge-bigbelly": { hungerMax: 10 }, "gourmet-bigbelly": { hungerMax: 10 },
  "forge-the-beard-remains": { stats: { agility: 2 }, step: 1 }, "forge-bad-knees": { step: -1 }, "shaman-wanderlust": { step: -1 },
  "cultist-genuine-joy": { drop: ["item:sacrificial-dagger"], weaponDef: -1 }, "miller-manual-laborer": { drop: ["item:scythe"] },
  "inquisitor-pacifist": { unarmed: true }, "knight-unarmed-wall": { unarmed: true }, "shaman-pacifist": { unarmed: true, goldSet: 0 },
  "minstrel-born-with-a-tune": { unarmed: true, drop: ["item:performer-garbs"], gold: 15 },
  "wretched-gift-purse": { gold: 5 }, "wretched-gift-purse-2": { gold: 5 }, "wretched-gift-cower": { uses: { "wretched-hide-behind": 1 } }, "wretched-gift-cower-2": { uses: { "wretched-hide-behind": 1 } },
  "magician-graduate": { mana: 2 },
};
const KNACK = { tool: "tools", weapon: "weapons", skill: "skills" };
export function effectOf(id) {
  const k = /^minstrel-knack-(tool|weapon|skill)-(.+)$/.exec(id);
  return k ? { train: { [KNACK[k[1]]]: [k[2][0].toUpperCase() + k[2].slice(1)] } } : EFFECTS[id];
}

export const CLASSES = ["fire", "water", "earth", "air", "nature", "void", "storm"];
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// Things a class counts besides uses. max is where a refill stops; hard is the most you can hold.
export function counterList(c, a, items, has) {
  const rank = (id) => c.ranks?.[id] || 1, out = [];
  const add = (id, name, start, o = {}) => out.push({ id, name, start, max: start, hard: start, note: "", ...o });
  const pool = has("tamer-dingo-pack") ? 7 + rank("tamer-dingo-pack") : 6;
  add("fodder", "Fodder Pool", pool, { hard: pool, note: "Free 0 ATK, 1 DEF creatures. Play up to 2 a turn from the Pool. It refills after each combat." });
  if (a.id === "magician") { const m = 8 + 2 * rank("magician-grimoire") + (has("magician-graduate") ? 2 : 0); add("mana", "Mana", m, { hard: m + 7, term: "mana", rest: "full", note: "A Long Rest refills it. Study can take it above the maximum." }); }
  if (a.id === "buccaneer") add("drink", "Drinks", 2, { note: "Refill the bottle at a Tavern." });
  if (a.id === "trapper") add("trap", "Traps", 3, { max: rank("trapper-traps") > 1 ? 4 : 3, hard: rank("trapper-traps") > 1 ? 4 : 3, rest: 1, note: "Traps on the board count toward what you can hold. Each Long Rest gives you 1." });
  if (a.id === "oracle") {
    const extra = rank("oracle-premonition-deck") > 1 ? 1 : 0, back = rank("oracle-premonition-deck") > 2 ? 4 : 3, note = `A Long Rest returns any ${back} used cards. Add back the ones you choose.`;
    for (const [id, n] of [["alacrity", 2], ["cruelty", 2], ["duality", 3]]) add(id, cap(id), n, { hard: n + extra, note, group: "Premonition cards" });
  }
  if (a.id === "shaman") {
    add("totem", "Plain Totems", 2, { hard: 20, note: "A Totem that survives a battle comes back to you.", group: "Totems" });
    for (const k of CLASSES) add(`totem-${k}`, `${cap(k)} Totems`, 0, { hard: 20, group: "Totems" });
    const need = rank("shaman-totem-heads") > 1 ? 2 : 3, hold = rank("shaman-totem-heads") > 2 ? 8 : 6;
    for (const k of CLASSES) add(`head-${k}`, `${cap(k)} Heads`, 0, { hard: hold, need, group: "Totem Heads", turn: `totem-${k}`, note: `Hold up to ${hold} Heads in all. Turn ${need} of one Class into a Totem.` });
  }
  const ammo = new Set(items.map((i) => i?.ammo).filter(Boolean));
  for (const k of ammo) add(k, cap(k), 5, { hard: 999, note: "10 pieces fill 1 Pack slot." });
  return out;
}

// What one use of a feature costs, apart from its own uses.
export function costOf(f, c, has) {
  const pay = [], p = (f.price || "").replace(/\[\[(?:\w+:)?([a-z-]+)(?:\|([^\]]+))?\]\]/g, (_, id, w) => w || id);
  const n = (re) => { const m = re.exec(p); return m ? Number(m[1]) : 0; };
  let mana = n(/(\d+) Mana\b/);
  if (mana) { for (const r of f.ranks || []) { const m = /^It costs (\d+) Mana/.exec(r.effect); if (m && r.rank <= (c.ranks?.[f.id] || 1)) mana = Number(m[1]); } if (f.id === "magician-invisibility" && has("magician-abracadabra")) mana--; pay.push({ counter: "mana", n: mana, name: "Mana" }); }
  const t = n(/(\d+) Trap\b/) || (f.id === "trapper-traps" ? 1 : 0); if (t) pay.push({ counter: "trap", n: t, name: t === 1 ? "Trap" : "Traps" });
  if (/\bdrink\b/.test(p)) pay.push({ counter: "drink", n: 1, name: "drink" });
  if (f.ammo) pay.push({ counter: f.ammo, n: 1, name: f.ammo.replace(/s$/, "") });
  if (/Mantra Point/.test(p)) pay.push({ uses: "hermit-mantra", n: 1, name: "Mantra Point" });
  if (/Sleight of Hand/.test(p)) pay.push({ uses: "swindler-sleight-of-hand", n: 1, name: "use of Sleight of Hand" });
  const card = /^oracle-(alacrity|cruelty|duality)$/.exec(f.id); if (card) pay.push({ counter: card[1], n: 1, name: "card" });
  const g = n(/(\d+) gold\b/i); if (g && f.id === "trapper-new-traps") pay.push({ gold: g, n: g, name: "Gold", gain: "trap" });
  return pay;
}

// "3 uses per Long Rest", "twice per combat", "The Cane has 4 DEF": the new number, or undefined when the Rank does something else.
export function usesFromRank(text, f) {
  const num = (m) => (m ? Number(m) : undefined);
  if (f.kind === "weapon" && !f.uses) return num(/(\d+) (?:weapon )?DEF/.exec(text)?.[1]);
  if (f.armor_uses) return num(/(\d+) (?:armor )?uses/.exec(text)?.[1]);
  const plain = /(\d+) (?:uses|Mantra Points)\b/.exec(text); if (plain) return Number(plain[1]);
  if (f.uses?.per !== "combat") return undefined;
  const per = /(?:(twice)|(\d+) (?:times|meals)) per combat/.exec(text); return per ? (per[1] ? 2 : Number(per[2])) : undefined;
}

export const SEASONS = ["Summer", "Winter", "Spring", "Autumn"];
export const stockLimit = (c) => 12 + 3 * (c.ranks?.["merchant-vendor"] || 1);
export const stockable = (s) => s.color === "yellow" && s.power <= 4;

// Quirks that depend on where you are or how a battle went. The sheet reminds you instead of guessing.
export const BY_HAND = new Set(["buccaneer-stormbound", "wretched-faltering", "minstrel-sore-loser", "merchant-bad-deal", "swindler-sore-winner", "miller-deep-roots"]);
