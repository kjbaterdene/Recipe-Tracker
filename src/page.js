// Fetches a recipe's web page for the browser, which can't do that itself. The browser does all the reading.
const MAX_BYTES = 4_000_000, HOPS = 5;
const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (status, error) => json({ error }, status);

const discard = res => { res.body?.cancel().catch(() => {}); };

// Only ordinary public web addresses: no logins, unusual ports, IP addresses or local names.
export function webAddress(text, base) {
  let url;
  try { url = new URL(text, base); } catch { return null; }
  const name = url.hostname;
  const ok = /^https?:$/.test(url.protocol) && !url.username && !url.password && !url.port &&
    /\.[a-z][a-z\d-]*$/i.test(name) && !/\.(localhost|local|internal|test|invalid|home|lan|arpa)$/i.test(name);
  return ok ? url : null;
}

export async function page(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415, "Send JSON.");
  const body = await request.json().catch(() => null);
  let url = typeof body?.url === "string" && body.url.length < 2000 ? webAddress(body.url) : null;
  if (!url) return fail(400, "That doesn't look like a web address.");

  let res;
  try {
    const signal = AbortSignal.timeout(15_000);
    for (let hop = 0; ; hop++) {
      res = await fetch(url, { redirect: "manual", signal, headers: { accept: "text/html,application/xhtml+xml", "accept-language": "en", "user-agent": "Mozilla/5.0 (compatible; RecipeTracker/1.0)" } });
      const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
      if (!next) break;
      discard(res);
      url = webAddress(next, url);
      if (!url || hop === HOPS) return fail(502, "That link leads somewhere this app can't open.");
    }
  } catch {
    return fail(502, "That site didn't answer. Check the link, or try again later.");
  }
  if (!res.ok) {
    discard(res);
    if (res.status === 404 || res.status === 410) return fail(422, "That page doesn't exist any more. Check the link.");
    return fail(502, "That site doesn't let apps read its pages. Take a screenshot of the recipe and add it as a photo instead.");
  }
  const type = res.headers.get("content-type") || "";
  if (!/html/i.test(type)) { discard(res); return fail(422, "That link isn't a web page. If it's a picture, add it as a photo instead."); }

  // Sent on as plain text, never as a page, so nothing in it can run on this site.
  let left = MAX_BYTES;
  const cut = new TransformStream({ transform(chunk, c) { c.enqueue(chunk.subarray(0, left)); left -= chunk.length; if (left <= 0) c.terminate(); } });
  const charset = type.match(/charset="?([\w-]+)/i)?.[1] || "utf-8";
  return new Response(res.body?.pipeThrough(cut) ?? "", { headers: { "content-type": `text/plain; charset=${charset}`, "x-content-type-options": "nosniff", "content-security-policy": "sandbox", "cache-control": "no-store" } });
}
