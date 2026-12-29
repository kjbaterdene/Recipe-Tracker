import test from "node:test";
import assert from "node:assert/strict";
import { parseRecipe, toMarkdown, toHtml, recipeKind, fileName, unclearCount, titleCase, fixTitles, markDoubts } from "../public/recipe.js";
import { SAMPLE } from "../src/prompt.js";

test("sample survives a round trip unchanged", () => {
  assert.equal(toMarkdown(parseRecipe(SAMPLE)).trim(), SAMPLE);
});
test("fields are parsed", () => {
  const r = parseRecipe(SAMPLE);
  assert.equal(r.title, "Brown Butter Banana Bread");
  assert.equal(r.serves, "8");
  assert.equal(r.cook, "55 min");
  assert.equal(r.temp, "350°F");
  assert.match(r.ingredients, /\n# Topping\n/);
  assert.equal(r.source, "Handwritten card");
});
test("other layouts and unknown sections keep their text", () => {
  const r = parseRecipe("# Soup\n\n**Yield:** 2 bowls | **Cook Time:** 1 hr\n\n## Directions\n1) Boil\n2) Eat\n\n## Storage\nFreeze it");
  assert.equal(r.serves, "2 bowls");
  assert.equal(r.cook, "1 hr");
  assert.equal(r.steps, "Boil\nEat");
  assert.equal(r.notes, "# Storage\nFreeze it");
});
test("the type picks the header and is shown once", () => {
  assert.equal(recipeKind(SAMPLE), "dessert");
  assert.equal(recipeKind("# x\n\n**Type:** Beef stew"), "soup");
  assert.equal(recipeKind("# x\n\n**Type:** Casserole"), "main");
  assert.equal(recipeKind("# x"), "");
  assert.equal(toHtml(SAMPLE).match(/Dessert/g).length, 1);
  assert.doesNotMatch(toHtml("# x\n\n**Type:** <img src=x>"), /<img/);
  assert.doesNotMatch(toHtml("# x\n\n**Serves:** 2 · **Type:** Soup"), /·/);
});
test("older recipes with a Method heading still open", () => {
  assert.match(toMarkdown(parseRecipe("# x\n\n## Method\n\n1. Mix")), /## Directions\n\n1\. Mix/);
});
test("cook time and temperature work separately, and old prep times are dropped", () => {
  const cook = line => { const r = parseRecipe("# x\n\n" + line); return [r.cook, r.temp, r.description]; };
  assert.deepEqual(cook("**Prep:** 5 min · **Cook:** 1 hr · **Total:** 2 hr"), ["1 hr", "", ""]);
  assert.deepEqual(cook("**Cook:** at 180°C"), ["", "180°C", ""]);
  assert.deepEqual(cook("**Bake:** 10 min @ 450°F, then 20 min at 350°F"), ["10 min", "450°F, then 20 min at 350°F", ""]);
  assert.match(toMarkdown({ ...parseRecipe(""), temp: "180°C" }), /\*\*Cook:\*\* at 180°C\n/);
  assert.equal(recipeKind("# x\n\n**Type:** Side"), "side");
});
test("quantities are not mistaken for list numbers", () => {
  assert.match(toMarkdown({ ...parseRecipe(""), title: "x", ingredients: "2 eggs\n1.5 cups milk\n1/2 tsp salt" }), /- 2 eggs\n- 1\.5 cups milk\n- 1\/2 tsp salt/);
});
test("step numbers restart in each group", () => {
  assert.match(toMarkdown({ ...parseRecipe(""), steps: "# Dough\nMix\nRest\n# Bake\nBake" }), /1\. Mix\n2\. Rest\n\n### Bake\n\n1\. Bake/);
});
test("HTML in a recipe is escaped", () => {
  const h = toHtml('# <img src=x onerror=alert(1)>\n\n- <script>alert(1)</script>');
  assert.doesNotMatch(h, /<img|<script/);
});
test("file names", () => {
  assert.equal(fileName("# Crème Brûlée / 2!"), "creme-brulee-2.md");
  assert.equal(fileName("# Nana's Bread"), "nanas-bread.md");
  assert.equal(fileName("# ../../"), "recipe.md");
  assert.equal(unclearCount(SAMPLE), 2);
});
test("title caps", () => {
  const cases = { "brown butter banana bread": "Brown Butter Banana Bread", "MAC AND CHEESE WITH BACON": "Mac and Cheese with Bacon", "nana's stir-fry (no bake)": "Nana's Stir-Fry (No Bake)",
    "bbq McRib sauce": "BBQ McRib Sauce", "Crème Brûlée": "Crème Brûlée", "éclairs of the day": "Éclairs of the Day", "what to dip it in": "What to Dip It In", "2-ingredient dough": "2-Ingredient Dough" };
  for (const [from, to] of Object.entries(cases)) assert.equal(titleCase(from), to);
  assert.equal(fixTitles("# hot soup\n\n- red onion\n\n### for the top"), "# Hot Soup\n\n- red onion\n\n### For the Top");
});
test("two readings that disagree are flagged", () => {
  const doubt = (a, b) => markDoubts(a, b);
  assert.equal(doubt("- 1 1/2 cups orzo\n- 2 eggs", "- 1 1/3 cups orzo\n- 2 eggs"), "- 1 1/2 [?] cups orzo\n- 2 eggs");
  assert.equal(doubt("1. Bake at 425°F for 20 minutes.", "3. Bake at 425°F for 25 minutes."), "1. Bake at 425°F for 20 [?] minutes.");
  assert.equal(doubt("**Serves:** 4 · **Cook:** 55 min at 350°F", "**Serves:** 4 · **Cook:** 55 min at 330°F"), "**Serves:** 4 · **Cook:** 55 min at 350 [?]°F");
  // The same ingredient in two groups isn't a disagreement, and an existing mark isn't doubled.
  assert.equal(doubt("- 1 tsp salt\n- 2 tsp salt", "- 1 tsp salt\n- 2 tsp salt"), "- 1 tsp salt\n- 2 tsp salt");
  assert.equal(doubt("- 1/2 [?] tsp salt", "- 1/3 tsp salt"), "- 1/2 [?] tsp salt");
  assert.equal(doubt("- 3 lemons", "- salt"), "- 3 lemons");
  const same = SAMPLE; assert.equal(doubt(same, same), same);
});
