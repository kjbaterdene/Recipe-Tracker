import test from "node:test";
import assert from "node:assert/strict";
import { scaleLine, scaleRecipe } from "../public/scale.js";

const check = (by, cases) => { for (const [from, to] of Object.entries(cases)) assert.equal(scaleLine(from, by), to, `${from} × ${by}`); };

test("doubles amounts", () => check(2, {
  "1 1/2 cups flour": "3 cups flour", "1 cup sugar": "2 cups sugar", "½ tsp salt": "1 tsp salt", "1½ cups milk": "3 cups milk", "1/3 cup oil": "2/3 cup oil",
  "2-3 cloves garlic": "4-6 cloves garlic", "1 to 2 lemons": "2 to 4 lemons", "1 or 2 cloves": "2 or 4 cloves", "250g butter": "500g butter", "1.5 kg beef": "3 kg beef", "1,000 g flour": "2000 g flour", "1,5 l water": "3 l water",
  "3 large eggs": "6 large eggs", "Juice of 1 lemon": "Juice of 2 lemon", "Butter, 2 tbsp": "Butter, 4 tbsp", "Eggs 3": "Eggs 6", "about 2 cups stock": "about 4 cups stock", "half an onion": "1 onion", "Two eggs": "4 eggs",
  "2 cups plus 1 tbsp flour": "4 cups plus 2 tbsp flour", "2 1/4 cups flour, plus 2 tbsp for dusting": "4 1/2 cups flour, plus 4 tbsp for dusting", "1 1/2 [?] cups orzo": "3 [?] cups orzo", "1 box pasta": "2 boxes pasta", "2 eggs plus 1 egg yolk": "4 eggs plus 2 egg yolk",
}));
test("converts the same amount given twice, but not package sizes", () => check(2, {
  "2 cups (240 g) flour": "4 cups (480 g) flour", "1 cup (2 sticks) butter": "2 cups (4 sticks) butter", "1 cup/240 ml milk": "2 cups/480 ml milk", "1 cup sugar, divided (3/4 cup and 1/4 cup)": "2 cups sugar, divided (1 1/2 cups and 1/2 cup)",
  "1 (14 oz) can tomatoes": "2 (14 oz) can tomatoes", "1 can (14 oz) tomatoes": "2 cans (14 oz) tomatoes", "2 14-oz cans beans": "4 14-oz cans beans", "2 x 400g tins": "4 x 400g tins", "2 chicken breasts (about 6 oz each)": "4 chicken breasts (about 6 oz each)",
}));
test("leaves sizes and percentages alone", () => check(2, {
  "1 cup 2% milk": "2 cups 2% milk", "1 lb 80/20 ground beef": "2 lb 80/20 ground beef", "1 9-inch pie crust": "2 9-inch pie crust", "1 9x13 pan": "2 9x13 pan", "Salt and pepper": "Salt and pepper", "A pinch of salt": "A pinch of salt", "1 cup water at 110°F": "2 cups water at 110°F",
}));
test("marks what it can't be sure of", () => check(2, {
  "1/2-inch piece ginger": "1/2 [?]-inch piece ginger", "4 potatoes (1 lb)": "8 potatoes (1 [?] lb)", "An onion": "An onion [?]", "Type 00 flour": "Type 00 [?] flour",
}));
test("halves and triples into fractions cooks use", () => {
  check(.5, { "2 cups milk": "1 cup milk", "1/3 cup oil": "1/6 cup oil", "3 eggs": "1 1/2 eggs", "1/4 tsp salt": "1/8 tsp salt", "125 g rice": "62.5 g rice", "1 cup sugar": "1/2 cup sugar" });
  check(3, { "1/3 cup oil": "1 cup oil", "3/4 cup oil": "2 1/4 cups oil" });
  check(1.5, { "1 cup oil": "1 1/2 cups oil", "1/8 tsp salt": "3/16 tsp salt" });
});
test("a whole recipe: ingredients and serves, nothing else", () => {
  const md = "# 7 Layer Dip\n\n*Feeds 4*\n\n**Type:** Snack · **Serves:** 4 to 6 · **Cook:** 25 min at 350°F\n\n## Ingredients\n\n- 1 cup beans\n\n### Top 2\n\n- 2 eggs\n\n## Directions\n\n1. Add 1 cup beans.\n";
  assert.equal(scaleRecipe(md, 2), "# 7 Layer Dip\n\n*Feeds 4*\n\n**Type:** Snack · **Serves:** 8 to 12 · **Cook:** 25 min at 350°F · **Scaled:** 2×\n\n## Ingredients\n\n- 2 cups beans\n\n### Top 2\n\n- 4 eggs\n\n## Directions\n\n1. Add 1 cup beans.\n");
  assert.equal(scaleRecipe(md, 1), md);
});
