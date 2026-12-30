// Cook mode: large text, the screen stays on, ingredients can be crossed off, and on a computer, times in the steps start timers.
import { parseRecipe, inline } from "./recipe.js";
import { findTimes, stepName, sayTime } from "./times.js";
import { canTime, startTimer } from "./timers.js";

const $ = id => document.getElementById(id);
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const html = text => el("span", { innerHTML: inline(text) }); // inline() escapes the text first
let place, title;   // place: { id, scale, step, crossed: [line numbers], at }, kept so a closed app opens where you were
let steps = [];

const KEY = "cooking";
const save = () => { place.at = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(place)); } catch {} };
function saved(id, scale) {
  try {
    const p = JSON.parse(localStorage.getItem(KEY));
    if (p?.id === id && p.scale === scale && Date.now() - p.at < 12 * 3600_000 && Array.isArray(p.crossed) && Number.isInteger(p.step)) return p;
  } catch {}
}

/* Keeping the screen on */
let lock, open = false;
async function stayOn() {
  if (!open || document.visibilityState !== "visible" || (lock && !lock.released)) return;
  try { lock = await navigator.wakeLock.request("screen"); if (!open) lock.release(); $("cook-note").hidden = true; }
  catch { $("cook-note").hidden = false; }
}
document.addEventListener("visibilitychange", stayOn); // phones let go of it whenever you switch apps

const lines = text => text.split("\n").filter(Boolean);
export function startCooking({ id, md, scale }) {
  const r = parseRecipe(md);
  title = r.title;
  place = saved(id, scale) || { id, scale, step: 0, crossed: [] };
  open = true;
  $("cook-title").textContent = title + (scale === 1 ? "" : ` (${$("scale").querySelector("[aria-pressed=true]").textContent})`);
  $("cook-items").replaceChildren(...lines(r.ingredients).map((line, i) => {
    if (line.startsWith("#")) return el("li", { className: "group", textContent: line.replace(/^#+\s*/, "") });
    const box = el("input", { type: "checkbox", checked: place.crossed.includes(i), onchange: () => { place.crossed = box.checked ? [...place.crossed, i] : place.crossed.filter(x => x !== i); save(); } });
    return el("li", {}, el("label", {}, box, html(line)));
  }));
  steps = [];
  $("cook-steps").replaceChildren(...lines(r.steps).map(line => {
    if (line.startsWith("#")) return el("li", { className: "group", textContent: line.replace(/^#+\s*/, "") });
    const n = steps.length, li = el("li", { className: "step", onclick: e => { if (!e.target.closest("button")) go(n); } }, el("b", { textContent: n + 1 }), el("div", {}, ...words(line, n + 1)));
    steps.push(li);
    return li;
  }));
  go(Math.min(place.step, Math.max(0, steps.length - 1)), false);
  stayOn();
}

// The step's text, with each time turned into a button.
function words(text, number) {
  const out = [], times = canTime ? findTimes(text) : [];
  let at = 0;
  const begin = (name, seconds) => { go(number - 1, false); startTimer(name, seconds); };
  for (const t of times) {
    const name = stepName(text, t.start, number);
    const b = el("button", { type: "button", className: "time", textContent: text.slice(t.start, t.end).replace(/\s*\[\?\]/, ""), onclick: () => begin(name, t.seconds) });
    b.setAttribute("aria-label", `Start a ${sayTime(t.seconds)} timer: ${name}`);
    out.push(html(text.slice(at, t.start)), b);
    at = t.end;
  }
  out.push(html(text.slice(at)));
  return out;
}

function go(n, scroll = true) {
  if (!steps.length) { $("cook-next").disabled = $("cook-prev").disabled = true; return; }
  place.step = n; save();
  steps.forEach((li, i) => { li.classList.toggle("past", i < n); if (i === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
  $("cook-prev").disabled = n === 0;
  $("cook-next").disabled = n === steps.length - 1;
  $("cook-next").textContent = n === steps.length - 1 ? "Last step" : "Next step";
  if (scroll) steps[n].scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
$("cook-prev").onclick = () => go(place.step - 1);
$("cook-next").onclick = () => go(place.step + 1);
$("cook-reset").onclick = () => {
  place.crossed = [];
  for (const box of $("cook-items").querySelectorAll("input")) box.checked = false;
  go(0, false);
  scrollTo(0, 0);
};

export function stopCooking() {
  open = false;
  lock?.release().catch(() => {});
  lock = null;
}
