// What can be picked as an allergy or a food to avoid, and what each is called.

import { getFood, matchFood } from "../ingredients";
import { normalise } from "../ingredients/match";
import type { Kind, RuleKey } from "./check";
import { ALLERGEN_FOODS } from "./families";
import { ALLERGENS, GROUPS, type Allergen, type Group } from "./tags";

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
  const [type, name = ""] = key.split(":");
  const names: Record<string, string> =
    type === "allergen" ? ALLERGEN_NAMES : type === "group" ? GROUP_NAMES : {};
  if (Object.hasOwn(names, name)) return names[name];
  const food = type === "food" ? getFood(name) : undefined;
  return food ? (food.plural ?? food.name) : key;
}

/**
 * The keys to store for a typed food, and what to say if that isn't simply the
 * food typed. Undefined for a food Picnic doesn't know.
 */
export function typedRules(
  kind: Kind,
  typed: string,
): { keys: RuleKey[]; note?: string } | undefined {
  const said = normalise(typed);
  // "tree nut" is the button "tree nuts".
  const button = CHOICES[kind].find((key) =>
    [said, `${said}s`].includes(ruleName(key)),
  );
  if (button) return { keys: [button] };
  const food = matchFood(typed);
  if (!food) return;
  const id = food.id as keyof typeof ALLERGEN_FOODS;
  const allergen = kind === "allergy" ? ALLERGEN_FOODS[id] : undefined;
  if (!allergen) return { keys: [`food:${id}`] };
  // "Nuts" covers peanuts, which the tree nut allergen leaves out.
  if (id === "nut") {
    return {
      keys: ["allergen:tree-nut", "allergen:peanut"],
      note: `Saved as tree nuts and peanuts, since “${typed.trim()}” could mean either.`,
    };
  }
  return {
    keys: [`allergen:${allergen}`],
    note: `Saved as ${ALLERGEN_NAMES[allergen]}, one of the allergens.`,
  };
}
