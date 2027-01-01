// The foods "Fill your kitchen" offers: everyday ones, by catalog id.

import { getFood } from "../ingredients";
import type { FoodId } from "../ingredients/foods";
import type { Place } from "./items";

export const START: Record<Place, readonly FoodId[]> = {
  fridge: [
    "milk",
    "egg",
    "butter",
    "shredded-cheese",
    "parmesan",
    "yogurt",
    "sour-cream",
    "cream-cheese",
    "orange-juice",
    "mayonnaise",
    "ketchup",
    "mustard",
    "bacon",
    "chicken-breast",
    "ground-beef",
    "carrot",
    "celery",
    "lettuce",
    "bell-pepper",
    "lemon",
  ],
  pantry: [
    "bread",
    "tortilla",
    "flour",
    "sugar",
    "rice",
    "pasta",
    "oats",
    "cereal",
    "canned-tomatoes",
    "pasta-sauce",
    "chicken-broth",
    "black-beans",
    "peanut-butter",
    "olive-oil",
    "vegetable-oil",
    "salt",
    "black-pepper",
    "onion",
    "potato",
    "garlic",
    "banana",
  ],
};

/** What the item is called once added: "Eggs", "Milk". */
export function startName(id: FoodId) {
  const { name, plural = name } = getFood(id)!;
  return plural.charAt(0).toUpperCase() + plural.slice(1);
}
