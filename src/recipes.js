// Saved recipes, in a D1 database: one row each, holding the Markdown. Photos are never stored.
// A removed recipe can be restored for 30 days. After that its text is erased, but the row stays,
// so devices can tell "removed on purpose" from "missing because something went wrong".
const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (status, error) => json({ error }, status);
const done = () => new Response(null, { status: 204 });

const KEEP_REMOVED = 30 * 864e5;

let ready = false;
async function setup(db) {
  if (ready) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS recipes (id TEXT PRIMARY KEY, created INTEGER NOT NULL, updated INTEGER NOT NULL, md TEXT NOT NULL, removed INTEGER NOT NULL DEFAULT 0)").run();
  // Databases made by the first version don't have this column.
  const { results } = await db.prepare("SELECT name FROM pragma_table_info('recipes') WHERE name = 'removed'").all();
  if (!results.length) await db.prepare("ALTER TABLE recipes ADD COLUMN removed INTEGER NOT NULL DEFAULT 0").run();
  ready = true;
}

export async function recipes(request, env, path) {
  const db = env.DB, method = request.method;
  const [id] = path;
  if (path.length > 1) return fail(404, "Not found.");
  if (id !== undefined && !/^[\w.-]{1,64}$/.test(id)) return fail(400, "Bad recipe id.");
  await setup(db);

  if (id === undefined) {
    if (method !== "GET") return fail(405, "Use GET.");
    const params = new URL(request.url).searchParams;
    const ids = params.get("ids")?.split(",").slice(0, 50);
    // The plain list has no recipe text, so it stays small. The page then asks for the ones it's missing.
    const query = ids ? db.prepare(`SELECT * FROM recipes WHERE removed = 0 AND id IN (${ids.map(() => "?").join(",")})`).bind(...ids)
      : params.has("removed") ? db.prepare("SELECT * FROM recipes WHERE removed > ? ORDER BY removed DESC").bind(Date.now() - KEEP_REMOVED)
      : db.prepare("SELECT id, updated, removed FROM recipes");
    return json((await query.all()).results);
  }

  if (method === "DELETE") {
    const now = Date.now();
    await db.batch([
      db.prepare("UPDATE recipes SET removed = ? WHERE id = ? AND removed = 0").bind(now, id),
      db.prepare("UPDATE recipes SET md = '' WHERE removed > 0 AND removed <= ? AND md <> ''").bind(now - KEEP_REMOVED),
    ]);
    return done();
  }
  if (method !== "PUT") return fail(405, "Use PUT or DELETE.");
  const r = await request.json().catch(() => null);
  const ok = r && typeof r.md === "string" && r.md.length <= 200_000 && Number.isSafeInteger(r.created) && Number.isSafeInteger(r.updated) &&
    (r.base == null || Number.isSafeInteger(r.base));
  if (!ok) return fail(400, "That recipe couldn't be saved.");
  // "base" is the version this edit started from. If the saved one has moved on, nothing is overwritten and the page
  // gets the other version back. Sending the same save twice is fine. Saving a removed recipe restores it.
  const { meta } = await db.prepare(`INSERT INTO recipes (id, created, updated, md, removed) VALUES (?1, ?2, ?3, ?4, 0)
    ON CONFLICT(id) DO UPDATE SET updated = ?3, md = ?4, removed = 0 WHERE updated = ?5 OR (updated = ?3 AND md = ?4)`)
    .bind(id, r.created, r.updated, r.md, r.base ?? null).run();
  if (meta.changes) return done();
  const recipe = await db.prepare("SELECT * FROM recipes WHERE id = ?").bind(id).first();
  return json({ error: "This recipe was changed on another device. Reload the page.", recipe }, 409);
}
