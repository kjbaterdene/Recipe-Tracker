import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

// Just enough of D1's API, on top of Node's own SQLite.
function d1(sqlite = new DatabaseSync(":memory:")) {
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
  });
  return { prepare, batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; }, sqlite };
}
let copy = 0;
async function site(db = d1()) {
  const { recipes } = await import("../src/recipes.js?" + copy++); // a fresh Worker each time
  return async (method, path = "", body) => {
    const [id, query = ""] = path.split("?");
    const res = await recipes(new Request("http://x/?" + query, { method, body: body && JSON.stringify(body) }), { DB: db }, id ? id.split("/") : []);
    return { status: res.status, data: res.status === 204 ? null : await res.json() };
  };
}
const rec = (updated, md, base) => ({ created: 1, updated, md, base });

test("saves, lists and fetches", async () => {
  const go = await site();
  assert.equal((await go("PUT", "a", rec(10, "# Pie"))).status, 204);
  assert.deepEqual((await go("GET")).data.map(r => ({ ...r })), [{ id: "a", updated: 10, removed: 0 }]);
  assert.equal((await go("GET", "?ids=a,b")).data[0].md, "# Pie");
  for (const bad of [{ md: 5 }, rec("x", "y"), rec(1, "x".repeat(200_001)), rec(1, "x", "z")]) assert.equal((await go("PUT", "a", bad)).status, 400);
  assert.equal((await go("GET", "a/photos/0")).status, 404);
});
test("an edit never overwrites a version it hasn't seen", async () => {
  const go = await site();
  await go("PUT", "a", rec(10, "first"));
  assert.equal((await go("PUT", "a", rec(20, "phone", 10))).status, 204);
  const late = await go("PUT", "a", rec(30, "laptop", 10));
  assert.equal(late.status, 409);
  assert.equal(late.data.recipe.md, "phone");
  assert.equal((await go("PUT", "a", rec(20, "phone", 10))).status, 204); // the same save, sent twice
  assert.equal((await go("PUT", "a", rec(40, "no base"))).status, 409);
});
test("removed recipes can be restored for 30 days, then lose their text", async () => {
  const db = d1(), go = await site(db);
  await go("PUT", "a", rec(10, "keep")); await go("PUT", "b", rec(10, "old"));
  await go("DELETE", "a"); await go("DELETE", "b");
  assert.deepEqual((await go("GET", "?ids=a,b")).data, []);
  assert.equal((await go("GET", "?removed=1")).data.length, 2);
  db.sqlite.exec(`UPDATE recipes SET removed = ${Date.now() - 31 * 864e5} WHERE id = 'b'`);
  assert.deepEqual((await go("GET", "?removed=1")).data.map(r => r.id), ["a"]);
  await go("PUT", "c", rec(1, "c")); await go("DELETE", "c");
  assert.equal(db.sqlite.prepare("SELECT md FROM recipes WHERE id = 'b'").get().md, "");
  assert.equal((await go("GET")).data.length, 3); // the rows stay, so devices know it was on purpose
  await go("PUT", "a", rec(11, "keep", 10));
  assert.equal((await go("GET", "?ids=a")).data[0].md, "keep");
});
test("upgrades a database made by the first version", async () => {
  const db = d1();
  db.sqlite.exec("CREATE TABLE recipes (id TEXT PRIMARY KEY, created INTEGER NOT NULL, updated INTEGER NOT NULL, md TEXT NOT NULL); INSERT INTO recipes VALUES ('a', 1, 2, 'x')");
  assert.deepEqual({ ...(await (await site(db))("GET")).data[0] }, { id: "a", updated: 2, removed: 0 });
  assert.equal((await (await site(db))("GET")).status, 200);
});
