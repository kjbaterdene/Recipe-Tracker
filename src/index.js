import { PROMPT, SAMPLE } from "./prompt.js";
import { recipes } from "./recipes.js";

const MAX_PHOTOS = 4, MAX_STRIPS = 16;
const MAX_BYTES = 6_000_000; // whole request; the page sends well under 4 MB

const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (status, error) => json({ error }, status);

export default {
  async fetch(request, env) {
    const [, , area, ...path] = new URL(request.url).pathname.split("/");
    if (!env.APP_PASSWORD) return fail(503, "This site has no password set yet. Add the APP_PASSWORD secret in Cloudflare.");
    if (!passwordOk(request, env)) {
      const slow = env.SCAN_LIMIT && !(await env.SCAN_LIMIT.limit({ key: "password:" + visitor(request) })).success;
      return slow ? fail(429, "Too many tries. Wait a minute, then try again.") : fail(401, "That password isn't right.");
    }
    try {
      if (area === "recipes") return await recipes(request, env, path);
      if (area !== "scan" || path.length) return fail(404, "Not found.");
      if (request.method !== "POST") return fail(405, "Use POST.");
      return await scan(request, env);
    } catch (e) {
      console.error(e);
      return fail(500, "Cloudflare couldn't finish that. Try again.");
    }
  },
};

const visitor = request => request.headers.get("cf-connecting-ip") || "local";

function passwordOk(request, env) {
  const enc = new TextEncoder();
  const got = enc.encode((request.headers.get("authorization") || "").replace(/^Bearer /, ""));
  const want = enc.encode(encodeURIComponent(env.APP_PASSWORD));
  return got.byteLength === want.byteLength && crypto.subtle.timingSafeEqual(got, want);
}

async function scan(request, env) {
  // Requiring JSON also stops other websites from posting here: browsers block it without CORS.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415, "Send JSON.");
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES) return fail(413, "Those photos are too large. Try fewer at once.");

  if (env.SCAN_LIMIT) {
    const { success } = await env.SCAN_LIMIT.limit({ key: visitor(request) });
    if (!success) return fail(429, "That's a lot of scans at once. Wait a minute, then try again.");
  }

  let images;
  try {
    const body = await request.text();
    if (body.length > MAX_BYTES) return fail(413, "Those photos are too large. Try fewer at once.");
    images = JSON.parse(body).images;
  } catch {
    return fail(400, "The photos didn't arrive properly. Try again.");
  }
  // Only inline images: a web address here would make the AI service fetch it.
  // Each photo arrives as a list of overlapping strips, top to bottom.
  const ok = Array.isArray(images) && images.length > 0 && images.length <= MAX_PHOTOS &&
    images.every(p => Array.isArray(p) && p.length > 0) && images.flat().length <= MAX_STRIPS &&
    images.flat().every(i => typeof i === "string" && i.startsWith("data:image/jpeg;base64,"));
  if (!ok) return fail(400, `Send 1 to ${MAX_PHOTOS} JPEG photos.`);

  if (env.DEMO) return json({ markdown: SAMPLE, demo: true });

  let result;
  try {
    result = await env.AI.run(env.MODEL, {
      messages: [
        { role: "system", content: PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: "Transcribe this recipe. Each photo is cut into overlapping strips, top to bottom. Write text that appears in two strips once." },
            ...images.flatMap((strips, i) => [
              { type: "text", text: `Photo ${i + 1} of ${images.length}:` },
              ...strips.map(url => ({ type: "image_url", image_url: { url } })),
            ]),
          ],
        },
      ],
      max_completion_tokens: 3000,
      temperature: 0,
      // Copying text doesn't need reasoning, and reasoning is billed as output.
      chat_template_kwargs: { enable_thinking: false },
    });
  } catch (e) {
    console.error("AI error", e?.message);
    // 3036 / 4006: the account's free daily allowance is used up.
    if (/\b(3036|4006)\b|daily free allocation|neurons/i.test(e?.message || ""))
      return fail(503, "Today's free scans are used up. They reset at midnight UTC. You can still type the recipe in.");
    return fail(502, "The photo reader isn't responding. Try again in a moment.");
  }

  const choice = result?.choices?.[0];
  const markdown = clean(choice?.message?.content ?? result?.response ?? "");
  if (!markdown || /^NO_RECIPE\b/.test(markdown)) return fail(422, "No recipe found in that photo. Try a closer, brighter shot.");
  return json({ markdown, truncated: choice?.finish_reason === "length", usage: result.usage });
}

// Models sometimes wrap Markdown in a code fence even when told not to.
export function clean(text) {
  return String(text).trim().replace(/^```(?:markdown|md)?\s*\n/i, "").replace(/\n```$/, "").trim();
}
