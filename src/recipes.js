// Saved recipes, in a D1 database: one row each, holding the Markdown. Photos are never stored.
const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (status, error) => json({ error }, status);
const done = () => new Response(null, { status: 204 });

let ready = false;
async function setup(db) {
  if (ready) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS recipes (id TEXT PRIMARY KEY, created INTEGER NOT NULL, updated INTEGER NOT NULL, md TEXT NOT NULL)").run();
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
    const ids = new URL(request.url).searchParams.get("ids")?.split(",").slice(0, 50);
    // The plain list is only ids and times, so it stays small. The page then asks for the ones it's missing.
    const query = ids
      ? db.prepare(`SELECT * FROM recipes WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids)
      : db.prepare("SELECT id, updated FROM recipes");
    return json((await query.all()).results);
  }

  if (method === "DELETE") {
    await db.prepare("DELETE FROM recipes WHERE id = ?").bind(id).run();
    return done();
  }
  if (method !== "PUT") return fail(405, "Use PUT or DELETE.");
  const r = await request.json().catch(() => null);
  const ok = r && typeof r.md === "string" && r.md.length <= 200_000 && Number.isSafeInteger(r.created) && Number.isSafeInteger(r.updated);
  if (!ok) return fail(400, "That recipe couldn't be saved.");
  // The newest edit wins, whichever device it reaches us from first.
  await db.prepare(`INSERT INTO recipes (id, created, updated, md) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT(id) DO UPDATE SET updated = ?3, md = ?4 WHERE ?3 >= updated`).bind(id, r.created, r.updated, r.md).run();
  return done();
}
