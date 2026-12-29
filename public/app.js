import { emptyRecipe, parseRecipe, toMarkdown, toHtml, recipeKind, kindIcon, unclearCount, fileName, titleCase, fixTitles, markDoubts } from "./recipe.js";
import { FULL, isFull, turnCrop, render, strips, cropPhoto } from "./photo.js";
import { saveRecipe, savePhotos, deletePhotos, deleteRecipe, loadRecipes } from "./store.js";
import { api, send, password, upload, list, download, erase } from "./cloud.js";

const $ = id => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const MAX_PHOTOS = 4, AT_ONCE = 2;

/* ---------- Theme ---------- */
const root = document.documentElement;
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const syncTheme = () => {
  const dark = (root.dataset.theme || (darkQuery.matches ? "dark" : "light")) === "dark";
  root.classList.toggle("is-dark", dark);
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
  if (!$("capture").hidden && !$("crop").open && e.clipboardData?.files.length) { e.preventDefault(); addPhotos([...e.clipboardData.files]); }
});

/* ---------- Recipes: reading in the background, and the saved list ---------- */
// { id, created, photos, md, notice, error, state: "waiting" | "reading" | "ready" | "failed", seen,
//   updated: time of the last edit, synced: the edit Cloudflare has }
let recipes = [];
let current = null;   // the one open in the editor

const keep = recipe => saveRecipe(recipe).catch(() => { $("storage").hidden = false; });
function addRecipe(fields) {
  const recipe = { id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, created: Date.now(), updated: Date.now(), photos: [], md: "", notice: "", error: "", seen: false, ...fields };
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
  status("Reading in the background. You can start the next recipe now.");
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

async function scan(recipe, count) {
  const images = [];
  for (const p of recipe.photos) images.push(await strips(p, count));
  return (await api("scan", { ...send("POST", { images }), signal: recipe.abort.signal })).json();
}

async function read(recipe) {
  recipe.state = "reading";
  recipe.error = "";
  recipe.abort = new AbortController();
  try {
    // Two readings, cut at different places so they don't make the same mistakes. The first is the one kept.
    const count = Math.min(8, Math.floor(16 / recipe.photos.length));
    const [first, second] = await Promise.allSettled([scan(recipe, count), scan(recipe, Math.max(3, count - 2))]);
    if (first.status === "rejected" && second.status === "rejected") throw first.reason;
    const data = first.value ?? second.value;
    const checked = first.value && second.value;
    recipe.md = fixTitles(checked ? markDoubts(data.markdown, second.value.markdown) : data.markdown);
    const unclear = unclearCount(recipe.md);
    recipe.notice = [
      data.demo && "Demo mode: this is a sample recipe, not your photo.",
      !checked && "This one was only read once, so check the amounts with extra care.",
      data.truncated && "The recipe was too long to finish. Check the end.",
      unclear ? `${unclear} ${unclear === 1 ? "spot was" : "spots were"} uncertain. Look for [?] and check against the photo.` : "Check the amounts against the photo before saving.",
    ].filter(Boolean).join(" ");
    recipe.state = "ready";
  } catch (e) {
    recipe.state = "failed";
    recipe.error = e instanceof TypeError ? "Can't reach the server. Check your connection." : e.message;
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
  $("list").replaceChildren(...recipes.map(r => {
    const reading = r.state === "reading" || r.state === "waiting";
    const title = r.md ? titleOf(r) : reading ? "New recipe" : "Couldn't read this one";
    const note = { waiting: "Waiting its turn", reading: "Reading…", failed: r.error, ready: r.seen ? new Date(r.created).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "Ready to check" }[r.state];
    const button = (text, onclick, cls = "btn sm") => { const b = make("button", { type: "button", className: cls, textContent: text, onclick }); b.setAttribute("aria-label", `${text}: ${title}`); return b; };
    return make("li", { className: `item ${r.state}${r.state === "ready" && !r.seen ? " new" : ""}` },
      r.photos[0] ? make("img", { src: r.photos[0], alt: "" }) : make("span", { className: "nophoto", innerHTML: kindIcon(parseRecipe(r.md).type) }),
      make("div", { className: "what" }, make("strong", { textContent: title }), make("span", { className: "note", textContent: note })),
      make("div", { className: "row" },
        ...(r.state === "ready" ? [button("Open", () => openEditor(r), "btn sm" + (r.seen ? "" : " pri"))] : []),
        ...(r.state === "failed" ? [button("Try again", () => { r.state = "waiting"; pump(); }), button("Type it in", () => { r.state = "ready"; r.md = toMarkdown(emptyRecipe()); openEditor(r); })] : []),
        button("Remove", () => remove(r), "link sm")));
  }));
  const fresh = recipes.filter(r => r.state === "ready" && !r.seen).length;
  $("back").textContent = "← Recipes" + (fresh ? ` (${fresh} ready)` : "");
}

function remove(recipe) {
  const reading = recipe.state === "reading" || recipe.state === "waiting";
  if (!confirm(reading ? "Stop reading this recipe and remove its photos?" : `Remove ${recipe.md ? titleOf(recipe) : "this recipe"} from Cloudflare and all your devices? This can't be undone.`)) return;
  recipes = recipes.filter(r => r !== recipe);
  recipe.abort?.abort();
  forget(recipe);
  pump();
}
function forget(recipe) {
  deleteRecipe(recipe.id).catch(() => {});
  if (recipe.synced) { setErased([...erased(), recipe.id]); syncSoon(0); }
}
addEventListener("beforeunload", e => { if (tray.length || recipes.some(r => r.state === "reading" || r.state === "waiting")) e.preventDefault(); });

/* ---------- Editor ---------- */
const form = $("pane-edit");
const PANES = ["edit", "md", "view"];

function setMd(text, from) {
  current.md = text;
  if (from !== "form") { const r = parseRecipe(text); for (const k in r) form.elements[k].value = r[k]; }
  if (from !== "md") $("md").value = text;
  $("pane-view").innerHTML = toHtml(text);
  $("pane-view").dataset.kind = recipeKind(text);
  document.title = titleOf(current) + " · Recipe Tracker";
}
const edited = (text, from) => { setMd(text, from); touch(current); };
const fromForm = () => edited(toMarkdown(Object.fromEntries(new FormData(form))), "form");
form.oninput = fromForm;
// Tidy titles once you leave the box, not while you type. The Markdown tab leaves them as written.
form.onchange = e => {
  const { name, value } = e.target;
  if (name === "title") e.target.value = titleCase(value);
  else if (["ingredients", "steps", "notes"].includes(name)) e.target.value = value.replace(/^(\s*#+\s*)(.+)$/gm, (_, h, t) => h + titleCase(t));
  fromForm();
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
PANES.forEach((p, i) => {
  $("tab-" + p).onclick = () => showTab(p);
  $("tab-" + p).onkeydown = e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) showTab(PANES[(i + step + PANES.length) % PANES.length], true);
  };
});

function openEditor(recipe) {
  current = recipe;
  setMd(recipe.md);
  $("notice").textContent = recipe.notice; $("notice").hidden = !recipe.notice;
  if (!recipe.seen) { recipe.seen = true; keep(recipe); }
  $("photos").replaceChildren(...recipe.photos.map((src, i) => make("img", { src, alt: `Original photo ${i + 1}` })));
  $("originals").hidden = !recipe.photos.length;
  $("exported").textContent = "";
  $("capture").hidden = true; $("editor").hidden = $("back").hidden = false;
  drawList();
  showTab("edit");
  scrollTo(0, 0);
}
// Once a recipe has been checked, its photos and the reminder to compare them have done their job.
function dropPhotos(recipe) {
  if (!recipe.photos.length) return;
  recipe.photos = [];
  recipe.notice = "";
  deletePhotos(recipe.id).catch(() => {});
  keep(recipe);
}
const BLANK = toMarkdown(emptyRecipe());
$("blank").onclick = () => {
  openEditor(addRecipe({ md: BLANK, state: "ready" }));
  form.elements.title.value = "";
  form.elements.title.focus();
};
$("back").onclick = () => {
  // Don't keep a recipe that was opened to type in and left empty.
  if (current.md === BLANK && !current.photos.length) { recipes = recipes.filter(r => r !== current); forget(current); }
  dropPhotos(current);
  current = null;
  document.title = "Recipe Tracker";
  $("editor").hidden = $("back").hidden = true; $("capture").hidden = false;
  status();
  drawList();
  scrollTo(0, 0);
};

/* ---------- Export ---------- */
$("download").onclick = () => {
  const name = fileName(current.md);
  const url = URL.createObjectURL(new Blob([current.md], { type: "text/markdown;charset=utf-8" }));
  make("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  $("exported").textContent = `Downloaded ${name}`;
};
$("print").onclick = () => print();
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
  const text = problem || (recipes.some(unsaved) || erased().length ? "Saving…" : "Saved to Cloudflare");
  for (const el of document.querySelectorAll(".sync")) el.textContent = text;
}

async function sync() {
  if (syncing) { again = true; return; }
  if (!password.get()) return;
  syncing = true;
  try {
    for (const id of erased()) { await erase(id); setErased(erased().filter(x => x !== id)); }
    for (const r of recipes.filter(unsaved)) {
      r.synced = await upload(r);
      if (recipes.includes(r)) keep(r); else setErased([...erased(), r.id]); // removed while it was being sent
    }
    await pull();
    saySync();
  } catch (e) {
    saySync(e.status ? `Not saved yet. ${e.message}` : "Not saved to Cloudflare yet, but kept on this device. Check your connection or reload the page.");
    if (e.status !== 401) { clearTimeout(timer); timer = setTimeout(sync, 30_000); }
  }
  syncing = false;
  if (again) { again = false; syncSoon(0); }
}

// Brings in what other devices added, changed or removed.
async function pull() {
  const remote = new Map((await list()).map(r => [r.id, r.updated]));
  const local = new Map(recipes.map(r => [r.id, r]));
  for (const r of recipes) if (r.synced && !unsaved(r) && !remote.has(r.id) && r !== current) { recipes = recipes.filter(x => x !== r); deleteRecipe(r.id).catch(() => {}); }
  const gone = new Set(erased());
  const wanted = [...remote].filter(([id, updated]) => !gone.has(id) && (!local.has(id) || (updated > local.get(id).updated && local.get(id) !== current))).map(([id]) => id);
  for (const row of await download(wanted)) {
    let r = recipes.find(x => x.id === row.id);
    if (r && (r === current || r.updated >= row.updated)) continue;
    if (!r) recipes.push(r = { photos: [], error: "" });
    Object.assign(r, row, { seen: true, notice: "", state: "ready", synced: row.updated });
    keep(r);
  }
  recipes.sort((a, b) => b.created - a.created);
  drawList();
}
addEventListener("online", () => syncSoon(0));
document.addEventListener("visibilitychange", () => syncSoon(0)); // send edits when leaving, get news when returning

/* ---------- Password ---------- */
const showLogin = on => { $("login").hidden = !on; $("app").hidden = on; if (on) $("password").focus(); };
addEventListener("signed-out", () => { if ($("login").hidden) showLogin(true); });
$("login").onsubmit = async e => {
  e.preventDefault();
  const tried = $("password").value;
  $("enter").disabled = true;
  $("login-error").textContent = "";
  try {
    await api("recipes", {}, tried);
    password.set(tried);
    $("password").value = "";
    showLogin(false);
    sync();
  } catch (e) { $("login-error").textContent = e.status ? e.message : "Can't reach the server. Check your connection."; }
  $("enter").disabled = false;
};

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
if (password.get()) { saySync(); sync(); } else showLogin(true);
