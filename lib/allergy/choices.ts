// What can be picked as an allergy or a food to avoid, and what each is called.

import { getFood, matchFood } from "../ingredients";
import { normalise } from "../ingredients/match";
import type { Kind, RuleKey } from "./check";
import { ALLERGEN_FOODS } from "./families";
import { ALLERGENS, GROUPS, tagsOf, type Allergen, type Group } from "./tags";

const ALLERGEN_NAMES: Record<Allergen, string> = {
  milk: "milk",
  egg: "eggs",
  fish: "fish",
  shellfish: "shellfish",
  "tree-nut": "tree nuts",
  peanut: "peanuts",
  wheat: "wheat",
  soy: "soy",
  sesame: "sesame",
  gluten: "gluten",
};
const GROUP_NAMES: Record<Group, string> = {
  pork: "pork",
  beef: "beef",
  poultry: "poultry",
  meat: "meat",
  alcohol: "alcohol",
};

// Everyday words for allergens. Lactose intolerance isn't an allergy, but
// checking for milk is the cautious answer.
const EVERYDAY: [Allergen[], string][] = [
  [
    ["milk"],
    "dairy, dairy free, dairy product, dairy products, milk product, milk products, cow milk, cows milk, cow's milk, lactose, lactose intolerant, lactose intolerance, casein, whey",
  ],
  [["egg"], "albumen, albumin"],
  [["soy"], "soya, soya bean, soya beans"],
  [
    ["peanut"],
    "groundnut, groundnuts, ground nut, ground nuts, monkey nut, monkey nuts",
  ],
  [["tree-nut"], "treenut, treenuts"],
  [
    ["shellfish"],
    "crustacean, crustaceans, mollusc, molluscs, mollusk, mollusks, shell fish",
  ],
  [["fish", "shellfish"], "seafood, sea food"],
  [["gluten"], "celiac, coeliac, celiac disease, coeliac disease, gluten free"],
];

// Where the catalog's plural isn't what a cook would say.
const SINGULAR = new Set([
  "cabbage",
  "coconut",
  "crab",
  "duck",
  "lobster",
  "pineapple",
  "pumpkin",
  "rotisserie-chicken",
  "shrimp",
  "whole-chicken",
]);

/** The buttons of each list. Any other food is typed. */
export const CHOICES: Record<Kind, RuleKey[]> = {
  allergy: ALLERGENS.map((allergen) => `allergen:${allergen}` as const),
  avoid: [
    ...GROUPS.map((group) => `group:${group}` as const),
    "allergen:fish",
    "allergen:shellfish",
  ],
};

/** With a capital, for a button or a heading. */
export const capital = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** A stored key in words. One that means nothing here is shown as it is. */
export function ruleName(key: string): string {
  const [type, name = "", ...more] = key.split(":");
  if (more.length) return key;
  const names: Record<string, string> =
    type === "allergen" ? ALLERGEN_NAMES : type === "group" ? GROUP_NAMES : {};
  if (Object.hasOwn(names, name)) return names[name];
  const food = type === "food" ? getFood(name) : undefined;
  if (!food) return key;
  return SINGULAR.has(food.id) ? food.name : (food.plural ?? food.name);
}

const OR = new Intl.ListFormat("en", { type: "disjunction" });

const asAllergens = (allergens: Allergen[]) => ({
  keys: allergens.map((allergen) => `allergen:${allergen}` as const),
  note: `Saved as ${allergens.map((a) => ALLERGEN_NAMES[a]).join(" and ")}, ${
    allergens.length > 1 ? "two" : "one"
  } of the allergens.`,
});

/**
 * The keys to store for a typed food, and what to say if that isn't simply the
 * food typed. Undefined for a food Picnic doesn't know. `taken` is what's on the
 * allergy list already, so a note doesn't point at it.
 */
export function typedRules(
  kind: Kind,
  typed: string,
  taken: readonly string[] = [],
): { keys: RuleKey[]; note?: string } | undefined {
  // "Nut allergy" is nuts.
  const said = normalise(typed).replace(/ allerg(?:y|ies)$/, "");
  // "tree nut" is the button "tree nuts".
  const button = CHOICES[kind].find((key) =>
    [said, `${said}s`].includes(ruleName(key)),
  );
  if (button) return { keys: [button] };
  const everyday = EVERYDAY.find(([, words]) =>
    words.split(", ").includes(said),
  );
  if (everyday) return asAllergens(everyday[0]);
  const food = matchFood(said);
  if (!food) {
    // To avoid, an allergen with no button and no food of that name: "gluten".
    const allergen = ALLERGENS.find((a) =>
      [said, `${said}s`].includes(ALLERGEN_NAMES[a]),
    );
    return allergen && { keys: [`allergen:${allergen}`] };
  }
  const id = food.id as keyof typeof ALLERGEN_FOODS;
  const keys: RuleKey[] = [`food:${id}`];
  if (kind === "avoid") return { keys };
  // "Nuts" covers peanuts, which the tree nut allergen leaves out.
  if (id === "nut") {
    return {
      keys: ["allergen:tree-nut", "allergen:peanut"],
      note: `Saved as tree nuts and peanuts, since “${said}” could mean either.`,
    };
  }
  const whole = ALLERGEN_FOODS[id];
  if (whole) return asAllergens([whole]);
  // One food with an allergen in it isn't the allergen: shrimp leaves out crab.
  const more = ALLERGENS.filter(
    (a) => tagsOf(id).has.has(a) && !taken.includes(`allergen:${a}`),
  );
  if (!more.length) return { keys };
  const all = OR.format(more.map((a) => `all ${ALLERGEN_NAMES[a]}`));
  const tap = OR.format(more.map((a) => capital(ALLERGEN_NAMES[a])));
  return {
    keys,
    note: `Saved as ${ruleName(keys[0])} only. For ${all}, tap ${tap}.`,
  };
}
