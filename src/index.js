import { PROMPT, SAMPLE } from "./prompt.js";
import { recipes } from "./recipes.js";
import { page } from "./page.js";

const MAX_PHOTOS = 4, MAX_STRIPS = 16;
const MAX_TEXT = 15_000;
const MAX_BYTES = 6_000_000; // whole request; the page sends well under 4 MB

const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (status, error) => json({ error }, status);

// There is no sign-in here: Cloudflare Access must cover this Worker (see README).
export default {
  async fetch(request, env) {
    const [, , area, ...path] = new URL(request.url).pathname.split("/");
    try {
      if (area === "recipes") return await recipes(request, env, path);
      if (!["scan", "page"].includes(area) || path.length) return fail(404, "Not found.");
      if (request.method !== "POST") return fail(405, "Use POST.");
      if (await tooMany(request, env)) return fail(429, "That's a lot of recipes at once. Wait a minute, then try again.");
      return await (area === "page" ? page(request) : scan(request, env));
    } catch (e) {
      console.error(e);
      return fail(500, "Cloudflare couldn't finish that. Try again.");
    }
  },
};

const tooMany = async (request, env) => env.SCAN_LIMIT && !(await env.SCAN_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") || "local" })).success;

async function scan(request, env) {
  // Requiring JSON also stops other websites from posting here: browsers block it without CORS.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415, "Send JSON.");
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES) return fail(413, "Those photos are too large. Try fewer at once.");

  let images, text;
  try {
    const body = await request.text();
    if (body.length > MAX_BYTES) return fail(413, "Those photos are too large. Try fewer at once.");
    ({ images, text } = JSON.parse(body));
  } catch {
    return fail(400, "The photos didn't arrive properly. Try again.");
  }
  // Only inline images: a web address here would make the AI service fetch it.
  // Each photo arrives as a list of overlapping strips, top to bottom.
  const isPage = typeof text === "string"; // the words of a web page, instead of photos
  const ok = isPage ? text.length > 0 && text.length <= MAX_TEXT : Array.isArray(images) && images.length > 0 && images.length <= MAX_PHOTOS &&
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
          content: isPage ? "Transcribe the recipe in this text from a web page, following the same rules as for photos. Ignore comments, ads and links to other recipes.\n\n" + text : [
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
  if (!markdown || /^NO_RECIPE\b/.test(markdown)) return fail(422, isPage ? "No recipe found on that page." : "No recipe found in that photo. Try a closer, brighter shot.");
  return json({ markdown, truncated: choice?.finish_reason === "length", usage: result.usage });
}

// Models sometimes wrap Markdown in a code fence even when told not to.
export function clean(text) {
  return String(text).trim().replace(/^```(?:markdown|md)?\s*\n/i, "").replace(/\n```$/, "").trim();
}
