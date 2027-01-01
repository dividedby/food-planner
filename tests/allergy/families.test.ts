// A rule for a food finds every food in the catalog that has its name, apart
// from the ones listed here, each of which is something else.

import { describe, expect, it } from "vitest";
import { checkRecipe, type Rules } from "@/lib/allergy/check";
import { wordsOf } from "@/lib/allergy/screen";
import { FOODS } from "@/lib/ingredients";

const OTHERWISE: Record<string, string> = {
  // An oil or a spray made from it isn't the food to skip. An allergy still gets
  // "may have", since the spray is a made food.
  avocado: "avocado-oil cooking-spray",
  olive: "cooking-spray extra-virgin-olive-oil olive-oil",
  "avocado-oil": "cooking-spray",
  "canola-oil": "cooking-spray",
  "olive-oil": "cooking-spray",
  "vegetable-oil": "cooking-spray",
  // Another plant or food that shares a word
  banana: "banana-pepper",
  grape: "grape-tomato",
  lemon: "lemongrass",
  orange: "orange-bell-pepper",
  potato: "sweet-potato",
  oyster: "oyster-mushroom",
  cloves: "garlic",
  sugar: "snap-pea",
  pumpkin: "pumpkin-pie-spice",
  steak: "tuna",
  "hot-dog": "hot-dog-bun",
  ice: "ice-cream water",
  "red-wine": "red-wine-vinegar",
  // Surimi is fish that imitates it
  crab: "imitation-crab",
  "crab-meat": "imitation-crab",
  // No dairy in these
  butter: "butter-lettuce almond-butter cashew-butter peanut-butter",
  cream: "creamed-corn cream-of-tartar coconut-cream",
  milk: "almond-milk cashew-milk coconut-milk oat-milk soy-milk mozzarella ricotta",
  // Cheese from whole milk: avoiding milk isn't avoiding cheese
  "whole-milk": "mozzarella ricotta",
  // Flavors and sauces without the food itself
  bagel: "everything-bagel-seasoning",
  pasta: "pasta-sauce",
  spaghetti: "spaghetti-squash pasta-sauce",
  vanilla: "yogurt",
  // Not bread, and not wheat flour
  bread: "bread-flour",
  flour: "almond-flour rice-flour",
};

const words = (text: string) => ` ${wordsOf(text).join(" ")} `;
const ingredients = FOODS.map(({ id, name }) => ({ id, text: name }));

/** The foods whose plain lines a rule surely finds. */
function found(rules: Rules) {
  const body = { ingredients, steps: [] };
  const { hits } = checkRecipe({ title: "", body }, rules);
  return new Set(
    hits.filter((hit) => hit.level === "has").map((hit) => hit.where.id),
  );
}

describe("a food's own name", () => {
  it.each(FOODS.map((food) => [food.id, food] as const))(
    "is found wherever %s is named",
    (id, food) => {
      const own = [food.name, food.plural ?? food.name].map(words);
      const named = FOODS.filter((other) =>
        [other.name, other.plural ?? "", ...other.aliases].some((name) =>
          own.some((word) => words(name).includes(word)),
        ),
      ).map((other) => other.id);
      const avoided = found({ allergies: null, avoid: [`food:${id}`] });
      const missed = named.filter((other) => !avoided.has(other));

      expect(missed.sort()).toEqual((OTHERWISE[id]?.split(" ") ?? []).sort());
    },
  );
});

describe("foods a name doesn't give away", () => {
  it.each([
    ["tofu", "14 oz firm tofu"],
    ["tofu", "1 block silken tofu"],
    ["flour", "2 cups bread flour"],
    ["paprika", "1 tsp smoked paprika"],
    ["soy-sauce", "2 tbsp low sodium soy sauce"],
    ["soy-sauce", "2 tbsp tamari"],
    ["chicken-broth", "2 cups low sodium chicken broth"],
    ["cream", "1 cup half and half"],
    ["milk", "1 cup buttermilk"],
    ["egg", "2 tbsp mayonnaise"],
    ["cheese", "1 box mac and cheese"],
    ["ham", "4 oz prosciutto"],
    ["pork", "1 tsp gelatin"],
    ["wheat", "2 slices bread"],
    ["pork-sausage", "1 lb italian sausage"],
  ])("finds %s in %s, to avoid or as an allergy", (food, text) => {
    const rule = `food:${food}`;
    const body = { ingredients: [{ id: "i1", text }], steps: [] };
    const level = (rules: Rules) =>
      checkRecipe({ title: "", body }, rules).hits.map((hit) => hit.level);

    expect(level({ allergies: null, avoid: [rule] })).toContain("has");
    expect(level({ allergies: [rule], avoid: [] })).toContain("has");
  });

  // Made with a food isn't a form of it, so it's never read backwards.
  it("doesn't read a product into its ingredient", () => {
    const body = { ingredients: [{ id: "i1", text: "parmesan" }], steps: [] };
    const rules = { allergies: ["food:pesto"], avoid: [] };

    expect(checkRecipe({ title: "", body }, rules).hits).toEqual([]);
  });
});
