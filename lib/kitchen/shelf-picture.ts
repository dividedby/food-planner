// How a food is drawn on a shelf (docs/branding.md "On kitchen shelves"): in its
// package, or loose produce in a Tub (fridge) or Basket (pantry).

import { matchFood } from "../ingredients";
import { GROUP_OF, type FoodId } from "../ingredients/foods";
import { STICKERS, type StickerId } from "../stickers";
import type { Place } from "./items";

// Foods whose catalog sticker isn't the package they come in. Listed by food,
// since many share a sticker: a cranberry must not get the strawberry box.
const PACKAGES: Partial<Record<StickerId, FoodId[]>> = {
  "chicken-tray": [
    "chicken",
    "chicken-drumstick",
    "chicken-thigh",
    "chicken-wing",
    "ground-chicken",
    "whole-chicken",
  ],
  "bacon-pack": ["bacon"],
  "deli-pack": ["ham", "pepperoni", "prosciutto", "salami"],
  "shrimp-bag": ["prawn", "shrimp"],
  "egg-carton": ["egg"],
  "milk-jug": ["milk"],
  "butter-box": ["butter"],
  "bread-bag": [
    "bagel",
    "bread",
    "dinner-roll",
    "english-muffin",
    "naan",
    "pita",
  ],
  "tortilla-pack": ["tortilla"],
  "cracker-box": ["cracker"],
  "flour-sack": ["almond-flour", "flour"],
  "rice-sack": ["arborio-rice", "couscous", "jasmine-rice", "quinoa", "rice"],
  "nut-bag": [
    "almond",
    "cashew",
    "hazelnut",
    "macadamia",
    "nut",
    "peanut",
    "pecan",
    "pine-nut",
    "pistachio",
    "sunflower-seed",
    "walnut",
  ],
  "mushroom-box": ["mushroom", "oyster-mushroom"],
  "salad-bag": ["arugula", "baby-spinach", "coleslaw-mix", "spinach"],
  "strawberry-box": ["strawberry"],
  "blueberry-box": ["blueberry"],
};

const PACKAGE = new Map<string, StickerId>(
  Object.entries(PACKAGES).flatMap(([sticker, foods]) =>
    foods.map((food) => [food, sticker as StickerId] as const),
  ),
);

// Produce that comes bottled or in a jar, with no sticker of one.
const BOTTLED = new Set<string>([
  "lemon-juice",
  "lemon-zest",
  "lime-juice",
  "lime-zest",
] satisfies FoodId[]);

export function shelfPicture(
  name: string,
  place: Place,
): { kind: "packaging" | "tub" | "basket"; sticker: StickerId } {
  const food = matchFood(name);
  // The wooden spoon, as for a recipe with nothing better.
  if (!food) return { kind: "packaging", sticker: "something-else" };

  const sticker = PACKAGE.get(food.id) ?? food.sticker;
  const group = GROUP_OF.get(food.id);
  const loose =
    (group === "produce" || group === "herbs") &&
    STICKERS[sticker] !== "packaging" &&
    !BOTTLED.has(food.id);
  if (!loose) return { kind: "packaging", sticker };
  return { kind: place === "fridge" ? "tub" : "basket", sticker };
}

/** Packaging first, then the loose produce, each in the order given. */
export function shelfOrder<T extends { name: string }>(
  items: readonly T[],
  place: Place,
) {
  const loose = (item: T) =>
    Number(shelfPicture(item.name, place).kind !== "packaging");
  return [...items].sort((a, b) => loose(a) - loose(b));
}
