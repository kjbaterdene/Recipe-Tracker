// Talks to the Worker. The password is kept on this device and sent with each request.

export const password = {
  get: () => { try { return localStorage.getItem("password") || ""; } catch { return memory; } },
  set: v => { memory = v; try { localStorage.setItem("password", v); } catch {} },
};
let memory = "";

export async function api(path, options = {}, attempt = password.get()) {
  // encodeURIComponent, because a header can't hold every character a password can.
  const res = await fetch("/api/" + path, { ...options, headers: { authorization: "Bearer " + encodeURIComponent(attempt), ...options.headers } });
  if (res.ok) return res;
  const data = await res.json().catch(() => null);
  if (res.status === 401) dispatchEvent(new Event("signed-out"));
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
