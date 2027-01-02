// Turns the text marks in the data files into safe HTML. The page supplies names through `lookup(kind, id)`.
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ESC[ch]);
export const COSTS = { action: "Action", bonus: "Bonus Action", reaction: "Reaction", free: "Free" };

export function render(text, lookup) {
  return esc(text)
    .replace(/\[\[(?:(sigil|creature|item|archetype):)?([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g, (all, kind = "term", id, words) => {
      const found = lookup(kind, id);
      if (!found) return words || id.replaceAll("-", " ");
      return `<button type="button" class="term" data-kind="${kind}" data-id="${id}">${words || esc(found.name)}</button>`;
    })
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\{(action|bonus|reaction|free)\}/g, (all, c) => `<span class="cost cost-${c}"><svg aria-hidden="true"><use href="#i-${c}"/></svg>${COSTS[c]}</span>`);
}
export const plain = (text, lookup) => text
  .replace(/\[\[(?:(sigil|creature|item|archetype):)?([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g, (a, k = "term", id, w) => w || lookup(k, id)?.name || id.replaceAll("-", " "))
  .replace(/\*\*/g, "").replace(/\{(\w+)\}/g, (a, c) => COSTS[c] || a);
