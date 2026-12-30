// Talks to the Worker. Cloudflare Access handles signing in, before any request gets there.
export async function api(path, options) {
  const res = await fetch("/api/" + path, options);
  if (res.ok) return res;
  const data = await res.json().catch(() => null);
  throw Object.assign(new Error(data?.error || "Something went wrong. Try again."), { status: res.status, data });
}
export const send = (method, body) => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });

// "synced" is the version this edit started from, so the Worker can tell if another device got there first.
export async function upload({ id, created, updated, md, synced }) {
  await api(`recipes/${id}`, send("PUT", { created, updated, md, base: synced ?? null }));
  return updated;
}
export const list = async () => (await api("recipes")).json();
export async function download(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) out.push(...await (await api("recipes?ids=" + ids.slice(i, i + 50).join(","))).json());
  return out;
}
export const listRemoved = async () => (await api("recipes?removed=1")).json();
export const erase = id => api(`recipes/${id}`, { method: "DELETE" });
