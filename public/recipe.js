// The recipe format: Markdown in, form fields out, and back again. No browser APIs, so it can be tested in Node.

export const emptyRecipe = () => ({ title: "", description: "", type: "", serves: "", cook: "", temp: "", ingredients: "", steps: "", notes: "", source: "" });

const FACTS = [["type", "Type"], ["serves", "Serves"], ["cook", "Cook"]];
const FACT_NAMES = { type: "type", category: "type", course: "type", serves: "serves", servings: "serves", yield: "serves", makes: "serves", cook: "cook", "cook time": "cook", bake: "cook", temp: "temp", temperature: "temp",
  // No longer used. Listed so older recipes that have them still open cleanly.
  prep: "unused", "prep time": "unused", total: "unused", "total time": "unused" };
const SECTIONS = { ingredients: "ingredients", method: "steps", instructions: "steps", directions: "steps", steps: "steps", preparation: "steps", notes: "notes", note: "notes", tips: "notes" };

const bullet = /^\s*(?:[-*+•]|\d+[.)])\s+/;
const lines = t => String(t || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);

// In the form, a list is one item per line, and a line starting with # is a group heading.
export function parseRecipe(md) {
  const r = emptyRecipe();
  const out = { ingredients: [], steps: [], notes: [] };
  let section = null;
  for (const raw of lines(md)) {
    let m;
    if ((m = raw.match(/^#\s+(.+)/)) && !r.title) { r.title = m[1].trim(); continue; }
    if ((m = raw.match(/^##\s+(.+)/))) {
      const name = m[1].trim();
      section = SECTIONS[name.toLowerCase().replace(/:$/, "")];
      // A section the form has no box for is kept, as a group in the notes.
      if (!section) { section = "notes"; out.notes.push("# " + name); }
      continue;
    }
    if ((m = raw.match(/^\*?Source:\s*(.+?)\*?$/i))) { r.source = m[1]; continue; }
    if (!section) {
      if (/^\*\*[^*]+:\*\*/.test(raw)) {
        let known = true;
        const facts = {};
        for (const part of raw.split(/\s+[·|]\s+/)) {
          const f = part.match(/^\*\*([^*]+):\*\*\s*(.*)$/);
          const key = f && FACT_NAMES[f[1].trim().toLowerCase()];
          if (key) facts[key] = f[2].trim(); else known = false;
        }
        delete facts.unused;
        // "55 min at 350°F" fills both boxes.
        const at = facts.cook?.match(/^(.*?)\s*(?:\bat\b|@)\s*(.+)$/i);
        if (at) { facts.cook = at[1]; facts.temp = at[2]; }
        Object.assign(r, facts);
        if (known) continue;
      }
      const text = raw.replace(/^\*(?!\*)(.+)\*$/, "$1");
      r.description = r.description ? r.description + " " + text : text;
      continue;
    }
    if ((m = raw.match(/^#{1,6}\s+(.+)/))) { out[section].push("# " + m[1].trim()); continue; }
    out[section].push(raw.replace(bullet, ""));
  }
  for (const k in out) r[k] = out[k].join("\n");
  return r;
}

export function toMarkdown(r) {
  const blocks = ["# " + (r.title.trim() || "Untitled recipe")];
  const one = s => lines(s).join(" ");
  if (one(r.description)) blocks.push(`*${one(r.description)}*`);
  const values = { ...r, cook: [r.cook.trim(), r.temp.trim() && "at " + r.temp.trim()].filter(Boolean).join(" ") };
  const facts = FACTS.filter(([k]) => values[k].trim()).map(([k, label]) => `**${label}:** ${values[k].trim()}`);
  if (facts.length) blocks.push(facts.join(" · "));
  const list = (heading, text, numbered) => {
    const items = lines(text);
    if (!items.length) return;
    blocks.push("## " + heading);
    let group = [], n = 0;
    const flush = () => { if (group.length) blocks.push(group.join("\n")); group = []; };
    for (const item of items) {
      const h = item.match(/^#+\s*(.+)/);
      if (h) { flush(); n = 0; blocks.push("### " + h[1]); }
      else group.push((numbered ? `${++n}. ` : "- ") + item.replace(bullet, ""));
    }
    flush();
  };
  list("Ingredients", r.ingredients);
  list("Directions", r.steps, true);
  list("Notes", r.notes);
  if (one(r.source)) blocks.push(`*Source: ${one(r.source)}*`);
  return blocks.join("\n\n") + "\n";
}

const esc = s => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const inline = s => esc(s)
  .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
  .replace(/\*(.+?)\*/g, "<em>$1</em>")
  .replace(/\[\?\]/g, '<mark title="Check this amount">?</mark>');

// The food type picks the icon and colour of the recipe's header. First match wins; style.css has the colours.
const KINDS = [
  ["breakfast", /breakfast|brunch|egg|pancake|waffle/, '<path d="M12 3c5 0 9 3 9 8s-3 5-5 8-7 3-10 0-4-7-2-11 4-5 8-5z"/><circle cx="12" cy="11" r="3.5"/>'],
  ["dessert", /dessert|cake|cookie|pie|sweet|candy|pudding|ice cream/, '<path d="M6 12h12l-2 8H8zM6 12a4 4 0 0 1 2-6 4.5 4.5 0 0 1 8 0 4 4 0 0 1 2 6"/>'],
  ["bread", /bread|bak|dough|roll|muffin/, '<path d="M5 11a4 4 0 0 1 3-6h8a4 4 0 0 1 3 6v8H5zM10 9v3M14 9v3"/>'],
  ["soup", /soup|stew|chili|broth|curry/, '<path d="M3 12h18a9 9 0 0 1-18 0zM9 8c-1-1.5 1-2.5 0-4M14 8c-1-1.5 1-2.5 0-4"/>'],
  ["salad", /salad|slaw/, '<path d="M5 19C4 9 10 4 20 4c0 10-5 16-15 15zM5 19l8-8"/>'],
  ["side", /side|vegetable/, '<path d="M14 8l2 2c-1 5-6 9-12 10 1-6 5-11 10-12zM15 9c0-3 1-5 3-6M15 9c3 0 5-1 6-3M9 12l2 2M7 15.5l1.5 1.5"/>'],
  ["snack", /snack|appeti[sz]er|starter|dip/, '<path d="M4 20l3-3M11 13l2-2M17 7l3-3"/><circle cx="9" cy="15" r="3"/><circle cx="15" cy="9" r="3"/>'],
  ["drink", /drink|cocktail|beverage|smoothie|juice|coffee|tea\b/, '<path d="M6 8h12l-1.5 13h-9zM6.6 13h10.800M12 8l1.5-5H17"/>'],
  ["sauce", /sauce|dressing|condiment|jam|marinade|spice/, '<path d="M8 3h8v3H8zM8 6c-2 2-3 3-3 6v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7c0-3-1-4-3-6"/>'],
  ["main", /./, '<path d="M7 3v7a2 2 0 0 0 4 0V3M9 3v18M17 3c-2 2-3 5-3 9h3v9"/>'],
];
const kindOf = type => KINDS.find(([, words]) => words.test(type.toLowerCase()));
export const kindIcon = type => `<svg viewBox="0 0 24 24" aria-hidden="true">${(type ? kindOf(type) : KINDS.at(-1))[2]}</svg>`;
// The nearest of the app's own types for a website's category, or nothing if it isn't clear.
export function recipeType(category) {
  if (/\bmain|dinner|entr[eé]e|lunch|supper/i.test(category)) return "Main";
  const kind = category && kindOf(category)[0];
  return !kind || kind === "main" ? "" : kind[0].toUpperCase() + kind.slice(1);
}
export const recipeKind = md => kindOf(parseRecipe(md).type)?.[0] || "";

// Covers what recipes use: headings, lists, bold, italics. All other text is escaped, so it can't inject HTML.
export function toHtml(md) {
  const { type } = parseRecipe(md);
  let html = "", open = "", intro = true;
  if (type) html = `<div class="kind">${kindIcon(type)}${esc(type)}</div>`;
  const to = tag => { if (open !== tag) { html += (open ? `</${open}>` : "") + (tag ? `<${tag}>` : ""); open = tag; } };
  for (let l of lines(md)) {
    let m;
    if (l.startsWith("## ")) intro = false;
    // The type is shown above the title, so it isn't repeated here.
    if (intro && type && l.startsWith("**")) {
      l = l.replace(/\*\*(?:type|category|course):\*\*[^·|]*(?:[·|]\s*)?/i, "").replace(/\s*[·|]\s*$/, "");
      if (!l) continue;
    }
    if ((m = l.match(/^(#{1,6})\s+(.+)/))) { to(""); const n = Math.min(m[1].length, 3); html += `<h${n}>${inline(m[2])}</h${n}>`; }
    else if ((m = l.match(/^[-*+]\s+(.+)/))) { to("ul"); html += `<li>${inline(m[1])}</li>`; }
    else if ((m = l.match(/^\d+[.)]\s+(.+)/))) { to("ol"); html += `<li>${inline(m[1])}</li>`; }
    else { to(""); html += `<p>${inline(l)}</p>`; }
  }
  to("");
  return html;
}

const SMALL = /^(a|an|and|as|at|but|by|en|for|from|in|la|le|nor|of|on|or|the|to|vs|with|de|du|al)$/i;
const CAPS = /^(BBQ|BLT|PB&J|DIY|NYC|USA)$/i;
export function titleCase(text) {
  const shouting = !/\p{Ll}/u.test(text); // ALL CAPS, common in cookbooks
  const words = text.trim().split(/\s+/);
  return words.map((w, i) => {
    const bare = w.replace(/[^\p{L}&]/gu, "");
    if (CAPS.test(bare)) return w.toUpperCase();
    if (!shouting && /\p{Lu}/u.test(w.slice(1)) && !/-/.test(w)) return w; // McIntosh, iPad
    const lower = shouting ? w.toLowerCase() : w;
    const edge = i === 0 || i === words.length - 1 || /[:–—]$/.test(words[i - 1]);
    if (!edge && SMALL.test(bare)) return w.toLowerCase();
    return lower.replace(/(^|[-/(“"])(\p{L})/gu, (_, before, c) => before + c.toUpperCase());
  }).join(" ");
}
export const fixTitles = md => md.replace(/^(#{1,6}\s+)(.+)$/gm, (_, h, t) => h + titleCase(t));

// Compares two separate readings of the same photos. Numbers they disagree on get a [?].
const NUMBER = /\d+ \d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?/g;
export function markDoubts(main, check) {
  const scan = line => {
    const text = line.replace(/^\s*(?:\d+[.)]\s|[-*+]\s|#+\s)/, "");
    return { nums: text.match(NUMBER) || [], words: new Set(text.replace(NUMBER, " ").toLowerCase().match(/\p{L}+/gu) || []) };
  };
  const others = lines(check).map(scan);
  const alike = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / Math.max(a.size, b.size, 1); };
  return main.split("\n").map(line => {
    const { nums, words } = scan(line);
    if (!nums.length || !words.size || line.startsWith("#")) return line;
    const scored = others.map(o => ({ ...o, score: alike(words, o.words) })).filter(o => o.score >= 0.6).sort((a, b) => b.score - a.score);
    const best = scored.filter(o => o.score === scored[0].score);
    if (!best.length || best.some(o => o.nums.join() === nums.join())) return line;
    const other = best[0].nums, start = line.match(/^\s*(?:\d+[.)]\s)?/)[0];
    let i = -1;
    // With a different count of numbers there's no telling which one is off, so only the first is marked.
    return start + line.slice(start.length).replace(NUMBER, n => { i++; return (other.length === nums.length ? other[i] !== n : i === 0) ? n + " [?]" : n; }).replace(/\[\?\]\s*\[\?\]/g, "[?]");
  }).join("\n");
}

export const unclearCount = md => (md.match(/\[\?\]/g) || []).length;

export function fileName(md) {
  const title = md.match(/^#\s+(.+)/m)?.[1] || "";
  const slug = title.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return (slug || "recipe") + ".md";
}
