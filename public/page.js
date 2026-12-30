// Turns a recipe's web page into this app's Markdown. Most recipe sites include the recipe as data (schema.org),
// which is read as is, with no AI. The rest are sent to the AI as plain text.
import { emptyRecipe, toMarkdown, fixTitles, recipeType } from "./recipe.js";
import { show } from "./scale.js";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", deg: "°", frac12: "½", frac14: "¼", frac34: "¾", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", ntilde: "ñ", ouml: "ö", uuml: "ü", auml: "ä", icirc: "î", ucirc: "û", times: "×" };
const unescape = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => {
  if (e[0] !== "#") return ENTITIES[e] ?? all;
  try { return String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)); } catch { return ""; }
});
const GLYPHS = { "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅕": "1/5", "⅖": "2/5", "⅗": "3/5", "⅘": "4/5", "⅙": "1/6", "⅚": "5/6", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" };

// Plain text, one item per line. Entities are often doubled up, as in "&amp;frac12;".
function text(value) {
  if (value == null || typeof value === "object") return "";
  return unescape(unescape(String(value))).replace(/<\/?(?:p|div|br|li|ol|ul|h\d)\b[^>]*>/gi, "\n").replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/(\d)?\s?([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, (_, n, g) => (n ? n + " " : /^\s/.test(_) ? " " : "") + GLYPHS[g]).replace(/(\d)⁄(\d)/g, "$1/$2")
    .replace(/\b\d*\.\d{3,}\b/g, n => show(+n)) // 0.33333334
    .replace(/[^\S\n]+/g, " ").replace(/ ([,;.])(?=\s|$)/g, "$1").replace(/\(\((.*?)\)\)/g, "($1)")
    .replace(/\(\s*,\s*/g, "(").replace(/,?\s*\$\d+\.\d\d\**(?=\))/g, "").replace(/\s*\(\s*\)/g, "") // "(, melted)", "($0.18)"
    .replace(/\b\d*\.\d+(?=\s*(?:cups?|c\.|tbsps?|tablespoons?|tsps?|teaspoons?)\b)/gi, n => show(+n)) // "0.5 tsp"
    .split("\n").map(l => l.trim().replace(/^#+\s*/, "")).filter(Boolean).join("\n");
}
const line = value => text(value).replace(/\n/g, " ");
const list = value => value == null ? [] : Array.isArray(value) ? value : [value];

// "PT1H30M" → "1 hr 30 min"
export function duration(iso) {
  const m = String(iso ?? "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:[\d.]+S)?)?$/i);
  if (!m) return "";
  const minutes = (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0), h = Math.floor(minutes / 60);
  return [h && `${h} hr`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(" ");
}
function ovenTemperature(steps) {
  for (const s of steps.split(/\n|(?<=[a-z)])\.\s/)) {
    const m = /oven|bake|roast|preheat/i.test(s) && s.match(/\b(\d{2,3})\s*(?:°|º|degrees?)?\s*(F|C|Fahrenheit|Celsius)\b/i);
    if (m) return `${m[1]}°${m[2][0].toUpperCase()}`;
  }
  return "";
}
// A step can be text, a named step, or a group of steps.
function steps(value) {
  return list(value).flatMap(s => {
    if (typeof s !== "object") return text(s) || [];
    if (!s) return [];
    const inside = s.itemListElement ?? s.steps;
    if (inside) { const inner = steps(inside); return s.name && inner.length ? ["# " + line(s.name), ...inner] : inner; }
    return line(s.text ?? s.name ?? s.description) || [];
  });
}
const isRecipe = node => list(node["@type"]).some(t => /(^|\/)Recipe$/i.test(t));
function findRecipes(node, depth = 0) {
  if (!node || typeof node !== "object" || depth > 8) return [];
  if (Array.isArray(node)) return node.flatMap(n => findRecipes(n, depth + 1));
  return isRecipe(node) ? [node] : Object.values(node).flatMap(n => findRecipes(n, depth + 1));
}
function shorten(s, max = 200) {
  if (s.length <= max) return s;
  const end = s.slice(0, max).lastIndexOf(". ");
  return end > 40 ? s.slice(0, end + 1) : s.slice(0, max).replace(/\s+\S*$/, "") + "…";
}
export function cleanLink(link) {
  const url = new URL(link);
  url.hash = "";
  for (const k of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_|igsh|ref$)/i.test(k)) url.searchParams.delete(k);
  return url.href;
}

// scripts: the text of the page's <script type="application/ld+json"> tags. Returns "" when there's no recipe in them.
export function fromData(scripts, link) {
  const found = scripts.flatMap(s => { try { return findRecipes(JSON.parse(s.replace(/[\u0000-\u001f]/g, " "))); } catch { return []; } });
  const size = r => list(r.recipeIngredient ?? r.ingredients).length;
  const r = found.sort((a, b) => size(b) - size(a))[0];
  if (!r) return "";
  const ingredients = list(r.recipeIngredient ?? r.ingredients).map(i => text(i)).filter(Boolean).join("\n");
  const directions = steps(r.recipeInstructions).join("\n");
  if (!ingredients && !directions) return "";
  const serves = list(r.recipeYield ?? r.yield).map(line).sort((a, b) => b.length - a.length)[0] || "";
  return fixTitles(toMarkdown({ ...emptyRecipe(), title: line(r.name), description: shorten(line(r.description)), type: recipeType(list(r.recipeCategory).map(line).join(", ")),
    serves: serves.replace(/^(?:serves|makes|yields?)\s*:?\s*/i, "").replace(/\s*(?:servings?|people|persons?)$/i, ""), cook: duration(r.cookTime), temp: ovenTemperature(directions),
    ingredients, steps: directions, source: cleanLink(link) }));
}

// The page's own words, for sites without recipe data. The document never runs or loads anything.
export function pageText(doc, max = 14_000) {
  for (const el of doc.querySelectorAll("script,style,noscript,template,svg,iframe,form,nav,footer,aside")) el.remove();
  for (const el of doc.querySelectorAll("p,li,br,tr,div,h1,h2,h3,h4,h5,h6")) el.append("\n");
  const from = [...doc.querySelectorAll("article,main,[role=main]")].find(el => /ingredients/i.test(el.textContent)) || doc.body;
  const all = (from?.textContent || "").replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  const start = Math.max(0, all.search(/\bingredients\b/i) - 3000);
  return all.length <= max ? all : all.slice(start, start + max);
}
