import { emptyRecipe, parseRecipe, toMarkdown, toHtml, recipeKind, kindIcon, unclearCount, fileName, titleCase, fixTitles, markDoubts } from "./recipe.js";
import { scaleRecipe } from "./scale.js";
import { zip, unzip } from "./zip.js";
import { startCooking, stopCooking } from "./cook.js";
import { fixUnits } from "./units.js";
import { fromData, pageText } from "./page.js";
import { FULL, isFull, turnCrop, render, strips, cropPhoto } from "./photo.js";
import { saveRecipe, savePhotos, deletePhotos, deleteRecipe, loadRecipes } from "./store.js";
import { api, send, upload, list, listRemoved, download, erase } from "./cloud.js";

const $ = id => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const MAX_PHOTOS = 4, AT_ONCE = 2;

/* ---------- Theme ---------- */
const root = document.documentElement;
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const syncTheme = () => {
  const dark = (root.dataset.theme || (darkQuery.matches ? "dark" : "light")) === "dark";
  root.classList.toggle("is-dark", dark);
  for (const m of document.querySelectorAll("meta[name=theme-color]")) m.content = dark ? "#141311" : "#f6f4ef"; // the phone's status bar
  $("theme").setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
};
$("theme").onclick = () => {
  root.dataset.theme = root.classList.contains("is-dark") ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
  syncTheme();
};
darkQuery.addEventListener("change", syncTheme);
syncTheme();

/* ---------- Photos for the next recipe ---------- */
let tray = [];      // { file, turns, crop, src }; src is the finished JPEG
let busy = false;   // a photo is being prepared

function status(text = "", kind = "") { $("status").textContent = text; $("status").className = "status " + kind; }

// Runs one photo job at a time, so a recipe can't be sent with a half-finished photo.
async function prepare(work) {
  if (busy) return;
  busy = true;
  status("Preparing photos…", "busy");
  drawTray();
  let problem = "";
  try { problem = await work() || ""; } catch { problem = "Something went wrong with that photo. Try again."; }
  busy = false;
  drawTray();
  status(problem, problem ? "bad" : "");
}

const addPhotos = files => files.length && prepare(async () => {
  for (const file of files) {
    if (tray.length >= MAX_PHOTOS) return `Only the first ${MAX_PHOTOS} photos were kept. Each recipe can have ${MAX_PHOTOS}.`;
    const photo = { file, turns: 0, crop: FULL };
    try { photo.src = await render(photo); } catch { return `Couldn't open ${file.name || "that file"}. Try a JPEG or PNG.`; }
    tray.push(photo);
    drawTray();
  }
});
const change = (photo, next) => prepare(async () => { const src = await render({ ...photo, ...next }); Object.assign(photo, next, { src }); });

function drawTray() {
  $("thumbs").replaceChildren(...tray.map((photo, i) => {
    const button = (text, onclick) => {
      const b = make("button", { type: "button", className: "link", textContent: text, onclick, disabled: busy });
      b.setAttribute("aria-label", `${text} photo ${i + 1}`);
      return b;
    };
    const crop = async () => {
      const c = await cropPhoto(photo).catch(() => null);
      if (c) change(photo, { crop: c });
    };
    return make("li", {},
      make("button", { type: "button", className: "thumb", title: "Crop", onclick: crop, disabled: busy }, make("img", { src: photo.src, alt: `Crop photo ${i + 1}` })),
      make("div", {},
        button("Crop", crop),
        button("Rotate", () => change(photo, { turns: (photo.turns + 1) % 4, crop: isFull(photo.crop) ? FULL : turnCrop(photo.crop) })),
        button("Remove", () => { tray.splice(i, 1); drawTray(); status(); })));
  }));
  const any = tray.length > 0;
  $("thumbs").hidden = $("read").hidden = !any;
  $("hint").hidden = any;
  $("take").textContent = any ? "Add another page" : "Take a photo";
  $("take").hidden = $("choose").hidden = tray.length >= MAX_PHOTOS;
  for (const id of ["take", "choose", "read"]) $(id).disabled = busy;
}

$("take").onclick = () => $("camera").click();
$("choose").onclick = () => $("files").click();
for (const id of ["camera", "files"]) $(id).onchange = async e => { await addPhotos([...e.target.files]); e.target.value = ""; };
const drop = $("drop");
drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); addPhotos([...e.dataTransfer.files]); };
addEventListener("paste", e => {
  if (!current && !$("crop").open && e.clipboardData?.files.length) { e.preventDefault(); showHome("add"); addPhotos([...e.clipboardData.files]); }
});

/* ---------- Recipes: reading in the background, and the saved list ---------- */
// { id, created, photos, url (when it comes from a website), md, notice, error, state: "waiting" | "reading" | "ready" | "failed", seen,
//   updated: time of the last edit, synced: the edit Cloudflare has }
let recipes = [];
let current = null;   // the one open in the editor
let missing = new Set(); // ids saved to Cloudflare before, but no longer there
const newest = (a, b) => b.created - a.created;

const keep = recipe => saveRecipe(recipe).catch(() => { $("storage").hidden = false; });
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
function addRecipe(fields) {
  const recipe = { id: newId(), created: Date.now(), updated: Date.now(), photos: [], md: "", notice: "", error: "", seen: false, ...fields };
  recipes.unshift(recipe);
  keep(recipe);
  if (recipe.photos.length) savePhotos(recipe).catch(() => {});
  return recipe;
}

$("read").onclick = () => {
  if (busy || !tray.length) return;
  addRecipe({ photos: tray.map(p => p.src), state: "waiting" });
  tray = [];
  drawTray();
  clearFind();
  status("Reading in the background. You can start the next recipe now.");
  pump();
};
$("link-form").onsubmit = e => {
  e.preventDefault();
  const text = $("link").value.trim();
  let url;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text); } catch {}
  if (!url?.hostname.includes(".")) { $("link-status").textContent = "That doesn't look like a web address."; $("link-status").className = "status bad"; return; }
  addRecipe({ url: url.href, state: "waiting" });
  $("link").value = "";
  $("link-status").textContent = "Converting in the background. You can add another now.";
  $("link-status").className = "status";
  clearFind();
  pump();
};

function pump() {
  // Oldest first, a couple at a time.
  while (recipes.filter(r => r.state === "reading").length < AT_ONCE) {
    const next = recipes.findLast(r => r.state === "waiting");
    if (!next) break;
    read(next);
  }
  drawList();
}

const tidy = md => fixUnits(fixTitles(md));
const site = url => new URL(url).hostname.replace(/^www\./, "");
async function scan(recipe, count) {
  const images = [];
  for (const p of recipe.photos) images.push(await strips(p, count));
  return (await api("scan", { ...send("POST", { images }), signal: recipe.abort.signal })).json();
}

async function readPhotos(recipe) {
    // Two readings, cut at different places so they don't make the same mistakes. The first is the one kept.
    const count = Math.min(8, Math.floor(16 / recipe.photos.length));
    const [first, second] = await Promise.allSettled([scan(recipe, count), scan(recipe, Math.max(3, count - 2))]);
    if (first.status === "rejected" && second.status === "rejected") throw first.reason;
    const data = first.value ?? second.value;
    const checked = first.value && second.value;
    // Tidied before comparing, so "Tbsp" and "tbsp" don't look like a disagreement.
    recipe.md = checked ? markDoubts(tidy(data.markdown), tidy(second.value.markdown)) : tidy(data.markdown);
    const unclear = unclearCount(recipe.md);
    recipe.notice = [
      data.demo && "Demo mode: this is a sample recipe, not your photo.",
      !checked && "This one was only read once, so check the amounts with extra care.",
      data.truncated && "The recipe was too long to finish. Check the end.",
      unclear ? `${unclear} ${unclear === 1 ? "spot was" : "spots were"} uncertain. Look for [?] and check against the photo.` : "Check the amounts against the photo before saving.",
    ].filter(Boolean).join(" ");
}

async function readLink(recipe) {
  const signal = recipe.abort.signal;
  const res = await api("page", { ...send("POST", { url: recipe.url }), signal });
  const charset = res.headers.get("content-type")?.match(/charset=([\w-]+)/)?.[1];
  let html;
  try { html = new TextDecoder(charset); } catch { html = new TextDecoder(); }
  // A parsed document doesn't run scripts or load anything.
  const doc = new DOMParser().parseFromString(html.decode(await res.arrayBuffer()), "text/html");
  const md = fromData([...doc.querySelectorAll('script[type="application/ld+json" i]')].map(s => s.textContent), recipe.url);
  if (md) {
    recipe.md = tidy(md);
    recipe.notice = `Copied from ${site(recipe.url)}. Check it, and pick a type if it's blank.`;
    return;
  }
  const text = pageText(doc);
  if (text.length < 200) throw new Error("No recipe found on that page. Take a screenshot of it and add it as a photo instead.");
  const data = await (await api("scan", { ...send("POST", { text }), signal })).json();
  const r = parseRecipe(data.markdown);
  recipe.md = tidy(toMarkdown({ ...r, source: r.source || recipe.url }));
  recipe.notice = [data.demo && "Demo mode: this is a sample recipe, not the one on that page.", data.truncated && "The recipe was too long to finish. Check the end.",
    `Read from ${site(recipe.url)} by AI, so check the amounts against the page.`].filter(Boolean).join(" ");
}

async function read(recipe) {
  recipe.state = "reading";
  recipe.error = "";
  recipe.abort = new AbortController();
  try {
    await (recipe.url ? readLink(recipe) : readPhotos(recipe));
    delete recipe.url;
    recipe.state = "ready";
  } catch (e) {
    recipe.state = "failed";
    recipe.error = e instanceof TypeError ? "Can't reach the server. Check your connection, or reload the page to sign in again." : e.message;
  }
  delete recipe.abort;
  if (!recipes.includes(recipe)) return pump(); // removed while it was being read
  touch(recipe);
  $("announce").textContent = recipe.state === "ready" ? `${titleOf(recipe)} is ready to check.` : `A recipe couldn't be read. ${recipe.error}`;
  pump();
}

const titleOf = r => r.md.match(/^#\s+(.+)/m)?.[1] || "Untitled recipe";

function drawList() {
  $("recipes").hidden = !recipes.length;
  $("empty").hidden = recipes.length > 0;
  drawTypes();
  const shown = found();
  $("nothing").hidden = shown.length > 0;
  $("list").replaceChildren(...shown.map(r => {
    const reading = r.state === "reading" || r.state === "waiting";
    const title = r.md ? titleOf(r) : r.url ? site(r.url) : reading ? "New recipe" : "Couldn't read this one";
    const note = { waiting: "Waiting its turn", reading: "Reading…", failed: r.error, ready: r.seen ? new Date(r.created).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "Ready to check" }[r.state];
    const button = (text, onclick, cls = "btn sm") => { const b = make("button", { type: "button", className: cls, textContent: text, onclick }); b.setAttribute("aria-label", `${text}: ${title}`); return b; };
    return make("li", { className: `item ${r.state}${r.state === "ready" && !r.seen ? " new" : ""}` },
      r.photos[0] ? make("img", { src: r.photos[0], alt: "" }) : make("span", { className: "nophoto", innerHTML: kindIcon(parseRecipe(r.md).type) }),
      make("div", { className: "what" }, make("strong", { textContent: title }), make("span", { className: "note", textContent: note })),
      make("div", { className: "row" },
        ...(r.state === "ready" ? [button("Open", () => openRecipe(r), "btn sm" + (r.seen ? "" : " pri"))] : []),
        ...(r.state === "failed" ? [button("Try again", () => { r.state = "waiting"; pump(); }), button("Type it in", () => { r.state = "ready"; r.md = toMarkdown(emptyRecipe()); openRecipe(r, true); })] : []),
        button("Remove", () => remove(r), "link sm")));
  }));
  const count = printable().length;
  $("print-all").hidden = !count;
  $("print-all").textContent = finding() ? (count === 1 ? "Print this one" : `Print these ${count}, A to Z`) : "Print all, A to Z";
  $("download-all").hidden = !recipes.some(finished);
  const fresh = recipes.filter(r => r.state === "ready" && !r.seen).length;
  if (!cooking) $("back").textContent = "← Recipes" + (fresh ? ` (${fresh} ready)` : "");
  $("tab-book").textContent = "Recipes" + (fresh ? ` (${fresh} ready)` : "");
  const busyCount = recipes.filter(r => r.state === "reading" || r.state === "waiting").length, failed = recipes.filter(r => r.state === "failed").length;
  const line = [busyCount && `${busyCount} being read.`, fresh && `${fresh} ready to check.`, failed && `${failed} couldn't be read.`].filter(Boolean).join(" ");
  if ($("queue").dataset.line !== line) {
    $("queue").dataset.line = line;
    $("queue").hidden = !line;
    $("queue").replaceChildren(line, make("button", { type: "button", className: "link", textContent: "See them", onclick: () => showHome("book") }));
  }
}

/* Search, type and sorting */
const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); // "creme" finds "Crème"
const typeOf = r => { const t = parseRecipe(r.md).type; return t ? titleCase(t) : "No type"; };
const finding = () => Boolean($("search").value.trim() || $("find-type").value);
const byTitle = (a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: "base", numeric: true });
function found() {
  const words = fold($("search").value).split(/\s+/).filter(Boolean), type = $("find-type").value;
  const list = finding() ? recipes.filter(r => r.state === "ready" && (!type || typeOf(r) === type) && words.every(w => fold(r.md).includes(w))) : [...recipes];
  // Recipes still being read stay on top.
  return $("sort").value === "az" ? list.sort((a, b) => (a.state === "ready") - (b.state === "ready") || byTitle(a, b)) : list;
}
function drawTypes() {
  const select = $("find-type"), types = [...new Set(recipes.filter(r => r.state === "ready").map(typeOf))].sort();
  if (types.join("|") === select.dataset.types) return; // rebuilding would close it while it's open
  select.dataset.types = types.join("|");
  const chosen = select.value;
  select.replaceChildren(new Option("All types", ""), ...types.map(t => new Option(t, t)));
  select.value = types.includes(chosen) ? chosen : "";
}
function clearFind() { $("search").value = $("find-type").value = ""; }
$("search").oninput = $("find-type").onchange = drawList;
$("sort").onchange = () => { try { localStorage.setItem("sort", $("sort").value); } catch {} drawList(); };
try { if (localStorage.getItem("sort") === "az") $("sort").value = "az"; } catch {}

/* Removing and bringing back */
let toastTimer;
function toast(text, action, onclick) {
  $("toast").replaceChildren(make("span", { textContent: text }), ...(action ? [make("button", { type: "button", className: "link", textContent: action, onclick: () => { $("toast").hidden = true; onclick(); } })] : []));
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 10_000);
}
function remove(recipe) {
  const reading = recipe.state === "reading" || recipe.state === "waiting";
  if (reading && !confirm("Stop reading this recipe and remove it?")) return;
  recipes = recipes.filter(r => r !== recipe);
  recipe.abort?.abort();
  forget(recipe);
  pump();
  if (!reading) toast(`Removed ${recipe.md ? titleOf(recipe) : "the recipe"}.`, "Undo", () => restore(recipe));
}
function forget(recipe) {
  deleteRecipe(recipe.id).catch(() => {});
  missing.delete(recipe.id);
  if (recipe.synced) { setErased([...erased(), recipe.id]); syncSoon(0); }
}
// Saving a removed recipe again is what restores it in Cloudflare.
function restore(recipe) {
  setErased(erased().filter(id => id !== recipe.id));
  if (!recipes.some(r => r.id === recipe.id)) recipes.push(recipe);
  recipes.sort(newest);
  if (recipe.photos.length) savePhotos(recipe).catch(() => {});
  touch(recipe);
  drawList();
}
async function drawRemoved() {
  if (!$("removed").open) return;
  let rows;
  try { rows = await listRemoved(); } catch { $("removed-note").textContent = "Can't reach Cloudflare to look. Check your connection."; return; }
  rows = rows.filter(row => !recipes.some(r => r.id === row.id));
  $("removed-note").textContent = rows.length ? "Kept for 30 days." : "Nothing removed in the last 30 days.";
  $("removed-list").replaceChildren(...rows.map(row => {
    const days = Math.max(1, Math.ceil((row.removed + 30 * 864e5 - Date.now()) / 864e5));
    const b = make("button", { type: "button", className: "btn sm", textContent: "Restore", onclick: () => { restore(fromCloud(row)); b.closest("li").remove(); } });
    b.setAttribute("aria-label", `Restore: ${titleOf(row)}`);
    return make("li", { className: "item" }, make("div", { className: "what" }, make("strong", { textContent: titleOf(row) }), make("span", { className: "note", textContent: `${days} ${days === 1 ? "day" : "days"} left` })), make("div", { className: "row" }, b));
  }));
}
$("removed").ontoggle = drawRemoved;
addEventListener("beforeunload", e => { if (tray.length || recipes.some(r => r.state === "reading" || r.state === "waiting")) e.preventDefault(); });

/* ---------- Editor ---------- */
const form = $("pane-edit");
const PANES = ["edit", "md"]; // two ways to edit; the recipe itself shows when not editing

function setMd(text, from) {
  current.md = text;
  if (from !== "form") { const r = parseRecipe(text); for (const k in r) form.elements[k].value = r[k]; }
  if (from !== "md") $("md").value = text;
  drawView();
  $("pane-view").dataset.kind = recipeKind(text);
  document.title = titleOf(current) + " · Recipe Tracker";
}
let scale = 1; // for the preview and printing only; the saved recipe keeps its own amounts
function drawView() {
  $("pane-view").innerHTML = toHtml(scaleRecipe(current.md, scale));
  for (const b of $("scale").querySelectorAll("button")) b.setAttribute("aria-pressed", +b.value === scale);
  $("scale-note").hidden = scale === 1;
  $("print").textContent = scale === 1 ? "Print" : `Print (${$("scale").querySelector("[aria-pressed=true]").textContent})`;
}
$("scale").onclick = e => { if (e.target.value) { scale = +e.target.value; drawView(); } };
const edited = (text, from) => { setMd(text, from); touch(current); };
const fromForm = () => edited(toMarkdown(Object.fromEntries(new FormData(form))), "form");
form.oninput = fromForm;
// Tidy titles once you leave the box, not while you type. The Markdown tab leaves them as written.
form.onchange = e => {
  const { name, value } = e.target;
  if (name === "title") e.target.value = titleCase(value);
  else if (["ingredients", "steps", "notes"].includes(name)) e.target.value = value.replace(/^(\s*#+\s*)(.+)$/gm, (_, h, t) => h + titleCase(t));
  fromForm();
  const text = fixUnits(current.md);
  if (text !== current.md) edited(text);
};
form.onsubmit = e => e.preventDefault();
$("md").oninput = () => edited($("md").value, "md");

function showTab(name, focus) {
  for (const p of PANES) {
    $("pane-" + p).hidden = p !== name;
    $("tab-" + p).setAttribute("aria-selected", p === name);
    $("tab-" + p).tabIndex = p === name ? 0 : -1;
  }
  if (focus) $("tab-" + name).focus();
}
let editing = false;
function setEditing(on) {
  editing = on;
  $("edit-tabs").hidden = !on;
  $("scaler").hidden = $("pane-view").hidden = on;
  $("edit").textContent = on ? "Done" : "Edit";
  $("edit").classList.toggle("pri", on);
  $("cook-start").hidden = on || !/^## (?:Ingredients|Directions)$/m.test(current.md);
  if (on) showTab("edit"); else for (const p of PANES) $("pane-" + p).hidden = true;
  scrollTo(0, 0);
}
$("edit").onclick = () => setEditing(!editing);
const HOME = ["book", "add"];
function showHome(name, focus) {
  for (const p of HOME) {
    $("pane-" + p).hidden = p !== name;
    $("tab-" + p).setAttribute("aria-selected", p === name);
    $("tab-" + p).tabIndex = p === name ? 0 : -1;
  }
  if (focus) $("tab-" + name).focus();
}
for (const [names, show] of [[PANES, showTab], [HOME, showHome]]) names.forEach((p, i) => {
  $("tab-" + p).onclick = () => show(p);
  $("tab-" + p).onkeydown = e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) show(names[(i + step + names.length) % names.length], true);
  };
});
$("first").onclick = () => showHome("add", true);

const drawNotice = () => { $("notice").textContent = current.notice; $("notice").hidden = !current.notice; };
function openRecipe(recipe, edit = false) {
  current = recipe;
  scale = 1;
  setMd(recipe.md);
  drawNotice();
  if (!recipe.seen) { recipe.seen = true; keep(recipe); }
  $("photos").replaceChildren(...recipe.photos.map((src, i) => make("img", { src, alt: `Original photo ${i + 1}` })));
  $("originals").hidden = !recipe.photos.length;
  $("exported").textContent = "";
  // So the phone's own back button returns to the list instead of closing the app.
  history.pushState({ open: "recipe" }, "");
  $("home").hidden = true; $("editor").hidden = $("back").hidden = false;
  drawList();
  setEditing(edit);
}
// Once a recipe has been checked, its photos and the reminder to compare them have done their job.
function dropPhotos(recipe) {
  if (!recipe.photos.length && !recipe.notice) return;
  recipe.photos = [];
  recipe.notice = "";
  deletePhotos(recipe.id).catch(() => {});
  keep(recipe);
}
const BLANK = toMarkdown(emptyRecipe());
$("blank").onclick = () => {
  openRecipe(addRecipe({ md: BLANK, state: "ready" }), true);
  form.elements.title.value = "";
  form.elements.title.focus();
};
// Cooking uses the amounts on screen, so scale first.
let cooking = false;
function showCook(on) {
  cooking = on;
  $("cook").hidden = !on; $("editor").hidden = on;
  $("back").textContent = on ? "← Stop cooking" : "← Recipes";
  if (on) startCooking({ id: current.id, md: scaleRecipe(current.md, scale), scale }); else { stopCooking(); drawList(); }
  scrollTo(0, 0);
}
$("cook-start").onclick = () => { history.pushState({ open: "cook" }, ""); showCook(true); };
$("back").onclick = () => history.back();
addEventListener("popstate", () => { if (cooking) showCook(false); else if (current) closeRecipe(); });
function closeRecipe() {
  // Don't keep a recipe that was opened to type in and left empty.
  if (current.md === BLANK && !current.photos.length) { recipes = recipes.filter(r => r !== current); forget(current); }
  else dropPhotos(current);
  current = null;
  document.title = "Recipe Tracker";
  $("editor").hidden = $("back").hidden = true; $("home").hidden = false;
  showHome("book");
  status();
  drawList();
  scrollTo(0, 0);
}

/* ---------- Export ---------- */
$("download").onclick = () => {
  const name = fileName(current.md);
  saveFile(new Blob([current.md], { type: "text/markdown;charset=utf-8" }), name);
  $("exported").textContent = `Downloaded ${name}`;
};
function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  make("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
$("download-all").onclick = () => {
  const used = new Set();
  const files = recipes.filter(finished).sort(byTitle).map(r => {
    let name = fileName(r.md);
    for (let n = 2; used.has(name); n++) name = fileName(r.md).replace(/\.md$/, `-${n}.md`);
    used.add(name);
    return { name, text: r.md };
  });
  saveFile(zip(files), `recipes-${new Date().toLocaleDateString("sv")}.zip`); // "sv" writes dates as 2026-12-30
};
$("import").onclick = () => $("import-files").click();
$("import-files").onchange = async e => {
  const picked = [...e.target.files];
  e.target.value = "";
  const have = new Set(recipes.map(r => r.md.trim())), now = Date.now();
  let added = 0, same = 0, bad = 0;
  for (const file of picked) {
    let files = [];
    try { files = /\.zip$/i.test(file.name) ? await unzip(file) : file.size > 1_000_000 ? [] : [{ name: file.name, text: await file.text() }]; } catch {}
    if (!files.length) bad++;
    for (const { name, text } of files) {
      let md = text.replace(/\r\n?/g, "\n").trim();
      if (!md || md.includes("\0") || md.length > 190_000) { bad++; continue; }
      if (!/^#\s+\S/m.test(md)) md = `# ${titleCase(name.replace(/^.*\//, "").replace(/\.\w+$/, "").replace(/[-_]+/g, " "))}\n\n${md}`;
      md = fixUnits(md);
      if (have.has(md)) { same++; continue; }
      have.add(md);
      addRecipe({ md: md + "\n", state: "ready", seen: true, created: now - added++ });
    }
  }
  recipes.sort(newest);
  clearFind();
  drawList();
  syncSoon(0);
  const say = (n, text) => n && `${n} ${text}`;
  toast([say(added, added === 1 ? "recipe added." : "recipes added."), say(same, "already here."), say(bad, "couldn't be read.")].filter(Boolean).join(" ") || "Nothing to import.");
};
$("print").onclick = () => print();

// Every finished recipe, or the ones a search found, A to Z, each starting on a new page. Printing from the browser's menu on the list does the same.
const finished = r => r.state === "ready" && r.md !== BLANK;
const printable = () => found().filter(finished).sort(byTitle);
function fillPrintout() {
  $("printout").replaceChildren(...(current ? [] : printable()).map(r => {
    const page = make("article", { className: "recipe page", innerHTML: toHtml(r.md) });
    page.dataset.kind = recipeKind(r.md);
    return page;
  }));
}
addEventListener("beforeprint", fillPrintout);
$("print-all").onclick = () => { fillPrintout(); print(); };
/* ---------- Saving to Cloudflare ---------- */
// Every change is kept on this device first, then sent. If sending fails, it's tried again later.
const erased = () => { try { return JSON.parse(localStorage.getItem("erased") || "[]"); } catch { return []; } };
const setErased = ids => { try { localStorage.setItem("erased", JSON.stringify([...new Set(ids)])); } catch {} };
const unsaved = r => r.state === "ready" && r.synced !== r.updated && r.md !== BLANK;

function touch(recipe) {
  recipe.updated = Math.max(Date.now(), (recipe.updated || 0) + 1);
  keep(recipe);
  if (recipe.state === "ready") syncSoon();
}
let timer, syncing = false, again = false;
function syncSoon(ms = 900) {
  clearTimeout(timer);
  timer = setTimeout(sync, ms);
  saySync();
}
function saySync(problem = "") {
  const text = problem || (recipes.some(unsaved) || erased().length ? "Saving…" : missing.size ? "Some recipes are only on this device" : "Saved to Cloudflare");
  for (const el of document.querySelectorAll(".sync")) el.textContent = text;
}

async function sync() {
  if (syncing) { again = true; return; }
  syncing = true;
  try {
    for (const id of erased()) { await erase(id); setErased(erased().filter(x => x !== id)); }
    for (const r of recipes.filter(unsaved)) {
      try { r.synced = await upload(r); }
      catch (e) {
        if (e.status !== 409 || !e.data?.recipe) throw e;
        settle(r, e.data.recipe);
        again = true;
        continue;
      }
      if (recipes.includes(r)) keep(r); else setErased([...erased(), r.id]); // removed while it was being sent
    }
    await pull();
    standardize();
    saySync();
    drawRemoved();
  } catch (e) {
    saySync(e.status ? `Not saved yet. ${e.message}` : "Not saved to Cloudflare yet, but kept on this device. Check your connection or reload the page.");
    clearTimeout(timer);
    timer = setTimeout(sync, 30_000);
  }
  syncing = false;
  if (again) { again = false; syncSoon(0); }
}

const fromCloud = ({ id, created, updated, md }) => ({ id, created, updated, md, synced: updated, state: "ready", seen: true, notice: "", error: "", photos: [] });

// Another device saved this recipe after we last saw it. Both versions are kept.
function settle(r, theirs) {
  if (theirs.removed || theirs.md === r.md) {
    // Removed there but edited here: the edit is kept, and the next save restores it.
    r.synced = theirs.updated;
    if (!theirs.removed) r.updated = theirs.updated;
    if (recipes.includes(r)) keep(r);
    return;
  }
  if (!recipes.includes(r)) return;
  deleteRecipe(r.id).catch(() => {});
  Object.assign(r, { id: newId(), synced: undefined, md: r.md.replace(/^#\s+.+/m, title => title + " (Your Version)"),
    notice: "This recipe was also changed on another device. This is your version. The other one is in your list, so you can compare them and remove one." });
  keep(r);
  if (r.photos.length) savePhotos(r).catch(() => {});
  const other = fromCloud(theirs);
  recipes.push(other);
  recipes.sort(newest);
  keep(other);
  if (r === current) { setMd(r.md); drawNotice(); }
  else toast(`${titleOf(other)} was changed on two devices. Both versions are in your list.`);
}

// Recipes saved before measurements were standardized. After a pull, so it starts from the newest version.
function standardize() {
  for (const r of recipes) {
    if (r.state !== "ready" || r === current || missing.has(r.id)) continue;
    const md = fixUnits(r.md);
    if (md !== r.md) { r.md = md; touch(r); again = true; }
  }
}

// Brings in what other devices added, changed or removed.
async function pull() {
  const remote = new Map((await list()).map(r => [r.id, r]));
  const gone = new Set(erased());
  missing = new Set();
  for (const r of recipes) {
    if (!r.synced || unsaved(r)) continue;
    const there = remote.get(r.id);
    // Removed recipes stay on Cloudflare's list, so one that isn't there at all was lost. Never delete our copy of those.
    if (!there) missing.add(r.id);
    else if (there.removed && r !== current) { recipes = recipes.filter(x => x !== r); deleteRecipe(r.id).catch(() => {}); }
  }
  const local = new Map(recipes.map(r => [r.id, r]));
  const wanted = [...remote.values()].filter(({ id, updated, removed }) => !removed && !gone.has(id) && (!local.has(id) || (!unsaved(local.get(id)) && local.get(id).synced !== updated))).map(r => r.id);
  for (const row of await download(wanted)) {
    let r = recipes.find(x => x.id === row.id);
    if (erased().includes(row.id) || (r && unsaved(r))) continue; // changed here while we were fetching
    if (r) Object.assign(r, fromCloud(row), { photos: r.photos, notice: r.notice }); else recipes.push(r = fromCloud(row));
    keep(r);
    if (r === current) setMd(r.md);
  }
  recipes.sort(newest);
  drawMissing();
  drawList();
}
function drawMissing() {
  const n = missing.size;
  $("missing").hidden = !n;
  $("missing-text").textContent = `${n} ${n === 1 ? "recipe is" : "recipes are"} on this device but missing from Cloudflare. Nothing has been deleted here.`;
}
$("put-back").onclick = () => {
  for (const r of recipes) if (missing.has(r.id)) { r.synced = undefined; keep(r); }
  missing.clear(); drawMissing(); syncSoon(0);
};
$("let-go").onclick = () => {
  if (!confirm(`Delete ${missing.size === 1 ? "this recipe" : `these ${missing.size} recipes`} from this device? This can't be undone.`)) return;
  for (const id of missing) deleteRecipe(id).catch(() => {});
  recipes = recipes.filter(r => !missing.has(r.id));
  missing.clear(); drawMissing(); drawList(); saySync();
};
addEventListener("online", () => syncSoon(0));
document.addEventListener("visibilitychange", () => syncSoon(0)); // send edits when leaving, get news when returning

/* ---------- Start ---------- */
drawTray();
try {
  const saved = await loadRecipes();
  for (const r of saved) if (r.state === "reading" || r.state === "waiting") Object.assign(r, { state: "failed", error: "Interrupted when the page closed." });
  recipes = [...recipes, ...saved];
} catch { $("storage").hidden = false; }
for (const r of recipes) {
  r.updated ??= r.created; // saved by an earlier version
  if (r.state === "ready" && r.seen) dropPhotos(r);
}
// Bring over the single draft that earlier versions kept.
try {
  const draft = localStorage.getItem("recipe-draft");
  if (draft) { addRecipe({ md: draft, state: "ready", seen: true }); localStorage.removeItem("recipe-draft"); }
} catch {}
drawList();
syncSoon(0);
// Browsers that can install the app say so with this event. On an iPhone it's Share, then Add to Home Screen.
let installer;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installer = e; $("install").hidden = false; });
addEventListener("appinstalled", () => { $("install").hidden = true; });
$("install").onclick = () => { installer?.prompt(); $("install").hidden = true; };
navigator.serviceWorker?.register("/sw.js").catch(() => {}); // opens the app without a connection
