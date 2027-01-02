// Characters and reading settings stay in this browser. Nothing is sent anywhere.
const KEY = "frigid.characters", READ = "frigid.reading";
export const READING = {
  size: ["normal", "large", "larger"], spacing: ["normal", "wide", "wider"],
  paper: ["default", "cream", "white", "dark"], font: ["default", "opendyslexic"],
};
const read = (box, key, fallback) => { try { return JSON.parse(box.getItem(key)) ?? fallback; } catch { return fallback; } };
// Returns false when the browser refuses (private mode, full storage), so the page can say so.
const write = (box, key, v) => { try { box.setItem(key, JSON.stringify(v)); return true; } catch { return false; } };

export const listCharacters = (box = localStorage) => { const v = read(box, KEY, []); return Array.isArray(v) ? v : []; };
export function saveCharacter(c, box = localStorage) {
  const all = listCharacters(box), i = all.findIndex((x) => x.id === c.id);
  if (i < 0) all.push(c); else all[i] = c;
  return write(box, KEY, all);
}
export const removeCharacter = (id, box = localStorage) => write(box, KEY, listCharacters(box).filter((x) => x.id !== id));

export function getReading(box = localStorage) {
  const v = read(box, READ, {}), out = {};
  for (const [k, allowed] of Object.entries(READING)) out[k] = allowed.includes(v[k]) ? v[k] : allowed[0];
  return out;
}
export function setReading(key, value, box = localStorage) {
  if (!READING[key]?.includes(value)) throw new Error(`Unknown reading setting: ${key}=${value}`);
  const v = { ...getReading(box), [key]: value }; write(box, READ, v); return v;
}
export const applyReading = (v, root = document.documentElement) => { for (const k in READING) root.dataset[k] = v[k]; };
