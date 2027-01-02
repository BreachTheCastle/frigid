// One tooltip for every linked word. Opens on hover, focus or tap; Escape closes it; the pointer can move onto it (WCAG 1.4.13).
import { esc } from "./text.js";

export function setupTooltips(lookup, hrefFor, doc = document) {
  const tip = doc.createElement("div");
  tip.className = "tip"; tip.id = "tip"; tip.role = "tooltip"; tip.hidden = true; doc.body.append(tip);
  let from = null, timer = 0, pinned = false;
  const hide = () => { clearTimeout(timer); tip.hidden = true; from?.removeAttribute("aria-describedby"); from = null; pinned = false; };
  const show = (el) => {
    clearTimeout(timer); if (from === el) return; hide();
    const { kind, id } = el.dataset, x = lookup(kind, id); if (!x) return;
    tip.innerHTML = `<strong>${esc(x.name)}</strong><p>${esc(x.short || "")}</p><a href="${esc(hrefFor(kind, id))}">Full rule</a>`;
    tip.hidden = false; from = el; el.setAttribute("aria-describedby", "tip");
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), W = doc.documentElement.clientWidth;
    const below = r.bottom + t.height + 8 < innerHeight || r.top < t.height + 8;
    tip.style.left = `${Math.max(8, Math.min(r.left, W - t.width - 8)) + scrollX}px`;
    tip.style.top = `${(below ? r.bottom + 6 : r.top - t.height - 6) + scrollY}px`;
  };
  const later = () => { if (!pinned) { clearTimeout(timer); timer = setTimeout(hide, 250); } };
  const term = (e) => e.target.closest?.(".term");
  doc.addEventListener("pointerover", (e) => { if (e.pointerType === "touch") return; const t = term(e); if (t) show(t); else if (tip.contains(e.target)) clearTimeout(timer); else if (from) later(); });
  doc.addEventListener("focusin", (e) => { const t = term(e); if (t) show(t); else if (!tip.contains(e.target)) hide(); });
  doc.addEventListener("click", (e) => { const t = term(e); if (t) { const again = pinned && from === t; if (again) hide(); else { show(t); pinned = true; } } else if (!tip.contains(e.target)) hide(); });
  doc.addEventListener("keydown", (e) => { if (e.key === "Escape" && from) { const back = tip.contains(doc.activeElement) ? from : null; hide(); back?.focus(); if (back) hide(); } });
  // The tooltip sits at the end of the page, so Tab is steered from the word into its link and back.
  doc.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !from) return;
    if (!e.shiftKey && doc.activeElement === from && pinned) { e.preventDefault(); tip.querySelector("a").focus(); }
    else if (tip.contains(doc.activeElement)) { const el = from; el.focus(); if (e.shiftKey) e.preventDefault(); else hide(); }
  });
}
