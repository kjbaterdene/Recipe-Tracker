// Talks to the Worker. Cloudflare Access handles signing in, before any request gets there.
export async function api(path, options) {
  const res = await fetch("/api/" + path, options);
  if (res.ok) return res;
  const data = await res.json().catch(() => null);
  throw Object.assign(new Error(data?.error || "Something went wrong. Try again."), { status: res.status });
}
export const send = (method, body) => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });

export async function upload({ id, created, updated, md }) {
  await api(`recipes/${id}`, send("PUT", { created, updated, md }));
  return updated;
}
export const list = async () => (await api("recipes")).json();
export async function download(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) out.push(...await (await api("recipes?ids=" + ids.slice(i, i + 50).join(","))).json());
  return out;
}
export const erase = id => api(`recipes/${id}`, { method: "DELETE" });
