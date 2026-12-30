import test from "node:test";
import assert from "node:assert/strict";
import { fromData, duration, cleanLink } from "../public/page.js";
import worker from "../src/index.js";
import { webAddress } from "../src/page.js";

test("reads a recipe from a page's data", () => {
  const data = JSON.stringify({ "@context": "https://schema.org", "@graph": [{ "@type": "WebPage" }, { "@type": ["Recipe", "NewsArticle"], name: "grandma&#39;s apple pie", description: "<p>Good &amp; simple.</p>",
    recipeYield: ["8", "8 servings"], cookTime: "PT1H5M", recipeCategory: ["Dessert"], recipeIngredient: ["1&amp;frac12; cups flour", "0.33333334 cup sugar", "2 ½ tsp salt , fine", "<b>3</b> apples ((peeled))", "1.5 cups water (, warm, $0.10*)", "1 egg ($0.25)", " "],
    recipeInstructions: [{ "@type": "HowToSection", name: "For the crust", itemListElement: [{ "@type": "HowToStep", text: "Preheat oven to 375 degrees F." }] }, { "@type": "HowToStep", name: "Bake", text: "Bake until\nset." }] }] });
  assert.equal(fromData(["{broken", data], "https://pie.example/pie?utm_source=x#top"), `# Grandma's Apple Pie

*Good & simple.*

**Type:** Dessert · **Serves:** 8 · **Cook:** 1 hr 5 min at 375°F

## Ingredients

- 1 1/2 cups flour
- 1/3 cup sugar
- 2 1/2 tsp salt, fine
- 3 apples (peeled)
- 1 1/2 cups water (warm)
- 1 egg

## Directions

### For the Crust

1. Preheat oven to 375 degrees F.
2. Bake until set.

*Source: https://pie.example/pie*
`);
});
test("copes with other shapes, and with none", () => {
  const md = fromData([JSON.stringify([{ "@type": "Recipe", name: "Tea", recipeYield: 2, recipeIngredient: "water", recipeInstructions: "<ol><li>Boil.</li><li># Steep to 205°F.</li></ol>" }])], "https://t.example/");
  assert.match(md, /\*\*Serves:\*\* 2\n[^]*1\. Boil\.\n2\. Steep to 205°F\./);
  for (const none of [[], ["[]"], ['{"@type":"Article"}'], ['{"@type":"Recipe","name":"x"}'], ["null"]]) assert.equal(fromData(none, "https://t.example/"), "");
  assert.deepEqual(["PT55M", "PT90M", "P0DT2H", "PT0M", "", "soon"].map(duration), ["55 min", "1 hr 30 min", "2 hr", "", "", ""]);
  assert.equal(cleanLink("https://a.example/?id=4&fbclid=z#c"), "https://a.example/?id=4");
});
test("only opens ordinary web addresses", () => {
  for (const bad of ["ftp://a.com", "file:///c:/x", "javascript:alert(1)", "http://localhost/", "http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "http://169.254.169.254/", "http://a.com:8080/", "http://me:pw@a.com/", "http://router.local/", "http://a.internal./", "nope"])
    assert.equal(webAddress(bad), null, bad);
  assert.equal(webAddress("https://www.example.com/a?b=1").href, "https://www.example.com/a?b=1");
});
test("fetches pages, and explains when it can't", async t => {
  const post = url => worker.fetch(new Request("http://x/api/page", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) }), {});
  const html = { "content-type": "text/html; charset=ISO-8859-1" };
  const pages = { "https://a.com/ok": new Response("<p>hi", { headers: html }), "https://a.com/away": new Response(null, { status: 301, headers: { location: "/ok" } }), "https://a.com/in": new Response(null, { status: 302, headers: { location: "http://127.0.0.1/" } }),
    "https://a.com/no": new Response("", { status: 403 }), "https://a.com/gone": new Response("", { status: 404 }), "https://a.com/pic": new Response("x", { headers: { "content-type": "image/png" } }), "https://a.com/big": new Response(new Uint8Array(5_000_000), { headers: html }) };
  t.mock.method(globalThis, "fetch", async url => pages[url.href]?.clone() ?? Promise.reject(new TypeError("down")));
  const res = await post("https://a.com/away");
  assert.equal(await res.text(), "<p>hi");
  assert.equal(res.headers.get("content-type"), "text/plain; charset=ISO-8859-1");
  assert.equal((await (await post("https://a.com/big")).arrayBuffer()).byteLength, 4_000_000);
  for (const [url, status] of Object.entries({ "https://a.com/in": 502, "https://a.com/no": 502, "https://a.com/gone": 422, "https://a.com/pic": 422, "https://a.com/down": 502, "http://localhost": 400 })) assert.equal((await post(url)).status, status, url);
});
test("page text goes to the AI when there's no data", async () => {
  let sent;
  const env = { MODEL: "m", AI: { run: async (_, input) => { sent = input.messages[1].content; return { choices: [{ message: { content: "# Pie" } }] }; } } };
  const post = text => worker.fetch(new Request("http://x/api/scan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }), env);
  assert.equal((await (await post("Pie. Ingredients: apples")).json()).markdown, "# Pie");
  assert.match(sent, /apples$/);
  assert.equal((await post("x".repeat(15_001))).status, 400);
  assert.equal((await post("")).status, 400);
});
