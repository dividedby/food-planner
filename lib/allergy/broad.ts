// Names that cover kinds with different things in them, so naming the kind can
// settle a "may have". Written out: a food's family also holds what isn't a kind
// of it, and most other "may"s are only about the label.

import { matchFood } from "../ingredients";
import type { FoodId } from "../ingredients/foods";
import { normalise } from "../ingredients/match";
import { isHeading } from "./check";
import { screen } from "./screen";

const OILS: FoodId[] = [
  "avocado-oil",
  "canola-oil",
  "coconut-oil",
  "extra-virgin-olive-oil",
  "olive-oil",
  "peanut-oil",
  "sesame-oil",
  "toasted-sesame-oil",
  "vegetable-oil",
];
const BROTHS: FoodId[] = [
  "beef-broth",
  "beef-stock",
  "chicken-broth",
  "chicken-stock",
  "fish-stock",
  "low-sodium-chicken-broth",
  "vegetable-broth",
  "vegetable-stock",
];

/** By the food's id. The catalog has no plain "bouillon". */
export const BROAD: ReadonlyMap<string, readonly FoodId[]> = new Map<
  string,
  FoodId[]
>([
  ["oil", OILS],
  ["broth", BROTHS],
  ["stock", BROTHS],
  [
    "bouillon",
    [...BROTHS, "beef-bouillon", "chicken-bouillon", "vegetable-bouillon"],
  ],
  ["tortilla", ["corn-tortilla", "flour-tortilla", "whole-wheat-tortilla"]],
  [
    "sausage",
    [
      "breakfast-sausage",
      "chorizo",
      "italian-sausage",
      "kielbasa",
      "pork-sausage",
    ],
  ],
  [
    "vinegar",
    [
      "apple-cider-vinegar",
      "balsamic-vinegar",
      "red-wine-vinegar",
      "rice-vinegar",
      "white-vinegar",
    ],
  ],
  [
    "nut",
    [
      "almond",
      "cashew",
      "hazelnut",
      "macadamia",
      "peanut",
      "pecan",
      "pine-nut",
      "pistachio",
      "walnut",
    ],
  ],
]);

const BOUILLON = new Set(["bouillon", "bouillon cube", "bouillon cubes"]);

const kindsOf = (name: string) =>
  BROAD.get(
    BOUILLON.has(normalise(name)) ? "bouillon" : (matchFood(name)?.id ?? ""),
  );

/** Whether `wording` is exactly the name of a kind of what `words` names. */
export function isKind(words: string, wording: string) {
  const id = matchFood(wording)?.id;
  return Boolean(kindsOf(words)?.some((kind) => kind === id));
}

/** Whether a line names a food too broadly to say what's in it. */
export const isBroad = (line: string) =>
  !isHeading(line) && screen(line).some(({ name }) => kindsOf(name));
