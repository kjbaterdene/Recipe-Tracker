import test from "node:test";
import assert from "node:assert/strict";
import worker, { clean } from "../src/index.js";

import { timingSafeEqual } from "node:crypto";
crypto.subtle.timingSafeEqual ??= (a, b) => timingSafeEqual(a, b); // the Workers runtime has this built in

const photo = "data:image/jpeg;base64,AAAA";
const post = (body, env, headers = {}) => worker.fetch(new Request("http://x/api/scan", {
  method: "POST", headers: { "content-type": "application/json", authorization: "Bearer pw", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body),
}), { APP_PASSWORD: "pw", ...env });
const reply = (content, extra) => ({ MODEL: "m", AI: { run: async (model, input) => { reply.input = input; return { choices: [{ message: { content }, ...extra }], usage: { prompt_tokens: 1 } }; } } });

test("returns the recipe and sends every photo", async () => {
  const res = await post({ images: [[photo, photo], [photo]] }, reply("```markdown\n# Pie\n```"));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).markdown, "# Pie");
  assert.equal(reply.input.messages[1].content.filter(c => c.type === "image_url").length, 3);
});
test("rejects bad input", async () => {
  const env = reply("# x");
  assert.equal((await post("nope", env)).status, 400);
  assert.equal((await post({ images: [] }, env)).status, 400);
  assert.equal((await post({ images: Array(5).fill([photo]) }, env)).status, 400);
  assert.equal((await post({ images: [Array(17).fill(photo)] }, env)).status, 400);
  assert.equal((await post({ images: [photo, photo] }, env)).status, 400);
  assert.equal((await post({ images: [["https://evil.example/a.jpg"]] }, env)).status, 400);
  assert.equal((await post({ images: [[photo]] }, env, { "content-type": "text/plain" })).status, 415);
  assert.equal((await post({ images: [[photo + "A".repeat(6_000_000)]] }, env)).status, 413);
});
test("explains failures", async () => {
  assert.equal((await post({ images: [[photo]] }, reply("NO_RECIPE"))).status, 422);
  const broken = msg => ({ AI: { run: async () => { throw new Error(msg); } } });
  assert.equal((await post({ images: [[photo]] }, broken("4006: you have used up your daily free allocation of 10,000 neurons"))).status, 503);
  assert.equal((await post({ images: [[photo]] }, broken("boom"))).status, 502);
  assert.equal((await post({ images: [[photo]] }, { SCAN_LIMIT: { limit: async () => ({ success: false }) } })).status, 429);
});
test("flags a cut-off recipe", async () => {
  assert.equal((await (await post({ images: [[photo]] }, reply("# Pie", { finish_reason: "length" }))).json()).truncated, true);
});
test("clean leaves plain Markdown alone", () => assert.equal(clean("# A\n\n- b"), "# A\n\n- b"));
test("everything needs the password", async () => {
  const get = (env, auth) => worker.fetch(new Request("http://x/api/recipes", { headers: auth ? { authorization: auth } : {} }), env);
  assert.equal((await get({})).status, 503); // no password set: closed, not open
  assert.equal((await get({ APP_PASSWORD: "" }, "Bearer ")).status, 503);
  assert.equal((await get({ APP_PASSWORD: "pw" })).status, 401);
  assert.equal((await get({ APP_PASSWORD: "pw" }, "Bearer pX")).status, 401);
  assert.equal((await post({ images: [[photo]] }, reply("# x"), { authorization: "Bearer no" })).status, 401);
});
