import test from "node:test";
import assert from "node:assert/strict";
import { lineUnits, fixUnits } from "../public/units.js";

test("ingredients use one spelling", () => {
  for (const [from, to] of Object.entries({
    "2 Tablespoons butter": "2 tbsp butter", "1 Tbsp. Dijon": "1 tbsp Dijon", "3 TBSP oil": "3 tbsp oil", "1 T sugar": "1 tbsp sugar", "2 Tbs salt": "2 tbsp salt", "1 tblsp oil": "1 tbsp oil", "1 tbl. oil": "1 tbsp oil",
    "1 teaspoon salt": "1 tsp salt", "1/2 t. salt": "1/2 tsp salt", "½ Tsp salt": "½ tsp salt", "2 tsps. vanilla": "2 tsp vanilla", "a teaspoon of salt": "a tsp of salt",
    "1 C. flour": "1 cup flour", "2 c flour": "2 cups flour", "2 Cup flour": "2 cups flour", "1 cups milk": "1 cup milk", "1/2 cups milk": "1/2 cup milk", "1 1/2 cup milk": "1 1/2 cups milk", "1½ cup milk": "1½ cups milk", "¾ Cups milk": "¾ cup milk", "1.5 cup milk": "1.5 cups milk", "0.5 cups milk": "0.5 cup milk", "1 [?] cups milk": "1 [?] cup milk", "1-2 cup rice": "1-2 cups rice", "1 heaping cup oats": "1 heaping cup oats",
    "8 ounces cheese": "8 oz cheese", "8 OZ. cheese": "8 oz cheese", "1 (14-ounce) can": "1 (14-oz) can", "2 lbs. beef": "2 lb beef", "one pound beef": "one lb beef", "250G butter": "250g butter", "500 grams rice": "500 g rice", "2 Kilos potatoes": "2 kg potatoes", "100 mL cream": "100 ml cream", "1 litre stock": "1 L stock", "2 l stock": "2 L stock", "4 fl. oz. rum": "4 fl oz rum", "1 qt. stock": "1 quart stock", "2 pts cream": "2 pints cream",
    "1 T-bone steak": "1 T-bone steak", "2 chicken thighs": "2 chicken thighs", "1 cupcake": "1 cupcake", "2 tomatoes": "2 tomatoes", "1 lemon": "1 lemon", "1 large carrot": "1 large carrot", "1 can cola": "1 can cola", "7 g yeast": "7 g yeast", "1 cup-sized bowl": "1 cup-sized bowl",
  })) { assert.equal(lineUnits(from), to); assert.equal(lineUnits(to), to); }
});
test("directions stay readable", () => {
  for (const [from, to] of Object.entries({
    "Add 2 Tablespoons. Stir.": "Add 2 tbsp. Stir.", "Add 1 Tbsp. of oil.": "Add 1 tbsp of oil.", "Pound the chicken thin.": "Pound the chicken thin.", "Bake at 180 C for 1 hour.": "Bake at 180 C for 1 hour.", "Drop by tablespoonfuls.": "Drop by tablespoonfuls.", "Pour in a cup of milk": "Pour in a cup of milk", "Reserve 1 Cup.": "Reserve 1 cup.",
  })) assert.equal(lineUnits(from, false), to);
});
test("a whole recipe: names and headings are left alone", () => {
  assert.equal(fixUnits("# 1 Cup Pancakes\n\n**Serves:** 2 Cups\n\n## Ingredients\n\n### 2 Tablespoons Mix\n\n- 1 C milk\n\n## Directions\n\n1. Add 1 Teaspoon salt.\n\n*Source: 5 Ounces*"),
    "# 1 Cup Pancakes\n\n**Serves:** 2 Cups\n\n## Ingredients\n\n### 2 Tablespoons Mix\n\n- 1 cup milk\n\n## Directions\n\n1. Add 1 tsp salt.\n\n*Source: 5 Ounces*");
});
