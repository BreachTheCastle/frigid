// Draws rules.json blocks.
import { esc } from "./text.js";
import { badge, costIcon, costName, ic } from "./ui.js";

export function blocks(list, R) {
  const { t } = R;
  const tree = (b) => {
    const node = new Map(b.nodes.map((n) => [n.id, n]));
    const draw = (id, seen) => {
      const n = node.get(id);
      if (!n) return "";
      if (n.result) return `<p class="res">${t(n.result)}</p>`;
      if (seen.includes(id)) return `<p class="res">Go back to “${t(n.question)}”</p>`;
      return `<div class="q"><p class="ask">${t(n.question)}</p><ul>${n.answers.map((a) => `<li><span class="ans">${esc(a.label)}</span>${draw(a.to, [...seen, id])}</li>`).join("")}</ul></div>`;
    };
    return `<figure class="tree"><figcaption>${t(b.title)}</figcaption>${draw(b.start, [])}</figure>`;
  };
  const feature = (f) => `<article class="feat" id="f-${f.id}"><header><span class="ty">${costIcon(f.cost)}${costName(f.cost)}</span><h3>${esc(f.name)}</h3></header>${R.lore(f.lore)}${R.featureFields(f)}</article>`;
  const one = {
    p: (b) => `<p>${t(b.text)}</p>`,
    list: (b) => `<ul class="dots">${b.items.map((i) => `<li>${t(i)}</li>`).join("")}</ul>`,
    steps: (b) => `<ol class="proc">${b.items.map((i, n) => `<li><span class="n" aria-hidden="true">${n + 1}</span><span>${t(i)}</span></li>`).join("")}</ol>`,
    table: (b) => `<div class="tbl" tabindex="0" role="region" aria-label="${esc(b.caption || "Table")}"><table>${b.caption ? `<caption>${t(b.caption)}</caption>` : ""}<thead><tr>${b.head.map((h) => `<th scope="col">${t(h)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c, i) => i ? `<td data-h="${esc(b.head[i] || "")}">${t(c)}</td>` : `<th scope="row">${t(c)}</th>`).join("")}</tr>`).join("")}</tbody></table></div>`,
    feature: (b) => feature(b.feature),
    example: (b) => `<aside class="box ex"><h3>${esc(b.title || "Example")}</h3><p>${t(b.text)}</p></aside>`,
    lore: (b) => R.lore(b.text),
    dm: (b) => `<aside class="box dm"><h3>For the DM: ${esc(b.title || "advice")}</h3><p>${t(b.text)}</p></aside>`,
    benchmarks: (b) => `<section class="bench"><h3>${esc(b.skill)}</h3><dl>${b.rows.map((r) => `<div><dt><span class="sr">DC </span><span class="n">${r.dc}</span></dt><dd>${t(r.text)}</dd></div>`).join("")}</dl></section>`,
    tree,
    option: (b) => `<aside class="box opt" id="o-${b.id}"><h3>${esc(b.title)} ${badge(b.badge || "optional")}</h3><p>${t(b.text)}</p><p><strong>Normally ${b.default ? "on" : "off"}.</strong></p></aside>`,
  };
  let html = "", run = false;                                  // benchmarks sit side by side
  for (const b of list) {
    const isB = b.type === "benchmarks";
    if (isB !== run) { html += isB ? '<div class="benches">' : "</div>"; run = isB; }
    html += (one[b.type] || (() => ""))(b);
  }
  return html + (run ? "</div>" : "");
}

export function rulesPage(rules, chapterId, sectionId, badgeFilter, R) {
  const ch = rules.find((c) => c.id === chapterId) || rules[0];
  const sections = ch.sections.filter((s) => badgeFilter === "all" || (s.badge || ch.badge) === badgeFilter);
  const used = [...new Set(ch.sections.map((s) => s.badge || ch.badge))];
  const i = rules.indexOf(ch), link = (c, w) => c ? `<a class="btn line" href="#/rules/${c.id}">${w}: ${esc(c.title)}</a>` : "<span></span>";
  return {
    title: ch.title,
    toc: `<nav class="toc" aria-label="Rules chapters"><h2>Rules</h2>${rules.map((c) => `<a href="#/rules/${c.id}"${c === ch ? ' aria-current="page"' : ""}>${esc(c.title)}${c.audience === "dm" ? " <small>DM</small>" : ""}</a>`).join("")}</nav>
      <nav class="tocsel" aria-label="Choose a chapter"><label for="chsel">Chapter</label> <select id="chsel" data-change="chapter" data-k="chapter">${rules.map((c) => `<option value="${c.id}"${c === ch ? " selected" : ""}>${esc(c.title)}</option>`).join("")}</select></nav>`,
    html: `<article class="read"><header class="rh"><h1 tabindex="-1">${esc(ch.title)}</h1><p class="lead">${R.t(ch.summary)}</p>
      ${used.length > 1 ? `<div class="chips" role="group" aria-label="Show">${["all", ...used].map((b) => `<button type="button" class="chip" data-do="badge" data-arg="${b}" data-k="badge:${b}" aria-pressed="${b === badgeFilter}">${b === "all" ? "All" : ic(`i-${b}`) + b[0].toUpperCase() + b.slice(1)}</button>`).join("")}</div>` : ""}
      <nav class="jump" aria-label="In this chapter">${sections.map((s) => `<a href="#/rules/${ch.id}/${s.id}">${esc(s.title)}</a>`).join("")}</nav></header>
      ${sections.map((s) => `<section id="s-${s.id}"><h2 tabindex="-1">${esc(s.title)} ${badge(s.badge || ch.badge)}</h2>${blocks(s.blocks, R)}</section>`).join("")}
      <div class="end">${link(rules[i - 1], "Back")}${link(rules[i + 1], "Next")}</div></article>`,
  };
}
