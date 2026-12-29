// This device's copy of the recipes, so the app opens fast and nothing is lost offline.
// Photos stay here only until the recipe has been checked, and are never sent to storage. Photos sit in their own store so typing doesn't rewrite them.
let db;
const open = () => db ??= new Promise((resolve, reject) => {
  const r = indexedDB.open("recipes", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("recipes", { keyPath: "id" }); r.result.createObjectStore("photos"); };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
async function run(mode, work) {
  const t = (await open()).transaction(["recipes", "photos"], mode);
  const out = work(t.objectStore("recipes"), t.objectStore("photos"));
  return new Promise((resolve, reject) => { t.oncomplete = () => resolve(out); t.onerror = t.onabort = () => reject(t.error); });
}
export const saveRecipe = ({ photos, ...recipe }) => run("readwrite", r => { r.put(recipe); });
export const savePhotos = ({ id, photos }) => run("readwrite", (_, p) => { p.put(photos, id); });
export const deletePhotos = id => run("readwrite", (_, p) => { p.delete(id); });
export const deleteRecipe = id => run("readwrite", (r, p) => { r.delete(id); p.delete(id); });
export async function loadRecipes() {
  const [list, keys, photos] = await run("readonly", (r, p) => [r.getAll(), p.getAllKeys(), p.getAll()]);
  const byId = new Map(keys.result.map((k, i) => [k, photos.result[i]]));
  return list.result.map(r => ({ ...r, photos: byId.get(r.id) || [] })).sort((a, b) => b.created - a.created);
}
