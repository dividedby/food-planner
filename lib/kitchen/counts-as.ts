// Foods we may hold that do for the one a recipe line asks for, used only to say
// what the kitchen has. NEVER use any of this for allergies or foods to avoid: a
// stand-in can hold what the food asked for doesn't. lib/allergy doesn't import
// this file, and this file imports nothing from lib/allergy.

import type { FoodId } from "../ingredients/foods";

/** Each of a group does for any other in it. */
const GROUPS: readonly (readonly FoodId[])[] = [
  ["milk", "whole-milk", "two-percent-milk", "low-fat-milk", "skim-milk"],
  ["butter", "salted-butter", "unsalted-butter"],
  ["onion", "yellow-onion", "white-onion", "sweet-onion"],
  ["salt", "kosher-salt", "sea-salt"],
  ["rice", "white-rice"],
  ["oil", "vegetable-oil", "canola-oil"],
  ["olive-oil", "extra-virgin-olive-oil"],
  ["chicken-broth", "chicken-stock", "low-sodium-chicken-broth"],
  ["beef-broth", "beef-stock"],
  ["vegetable-broth", "vegetable-stock"],
  ["broth", "stock"],
  ["soy-sauce", "low-sodium-soy-sauce"],
  ["oats", "rolled-oats"],
  ["yeast", "active-dry-yeast"],
  ["vinegar", "white-vinegar"],
  ["spinach", "baby-spinach"],
  ["cheddar", "sharp-cheddar"],
  ["cherry-tomato", "grape-tomato"],
  ["tomato", "roma-tomato"],
  ["red-bell-pepper", "orange-bell-pepper", "yellow-bell-pepper"],
  ["mushroom", "button-mushroom", "cremini-mushroom"],
  ["pea", "frozen-peas"],
  ["corn", "frozen-corn", "canned-corn"],
  ["shrimp", "prawn", "frozen-shrimp"],
  ["canned-tomatoes", "diced-tomatoes", "whole-tomatoes"],
  ["pasta-sauce", "marinara"],
  ["firm-tofu", "extra-firm-tofu", "tofu"],
  ["chocolate-chips", "semisweet-chocolate-chips"],
  ["bread", "sandwich-bread", "white-bread"],
];

const BROTHS: readonly FoodId[] = [
  "chicken-broth",
  "chicken-stock",
  "low-sodium-chicken-broth",
  "beef-broth",
  "beef-stock",
  "vegetable-broth",
  "vegetable-stock",
];

/** One way: what also does for the food asked for, and not the reverse. */
const ALSO: Partial<Record<FoodId, readonly FoodId[]>> = {
  "black-pepper": ["peppercorn"],
  cream: ["heavy-cream"],
  onion: ["red-onion"],
  "lemon-juice": ["lemon"],
  "lemon-zest": ["lemon"],
  "lime-juice": ["lime"],
  "lime-zest": ["lime"],
  "egg-white": ["egg"],
  "egg-yolk": ["egg"],
  "bell-pepper": [
    "green-bell-pepper",
    "red-bell-pepper",
    "orange-bell-pepper",
    "yellow-bell-pepper",
  ],
  potato: ["russet-potato", "yukon-gold-potato", "red-potato", "baby-potato"],
  lettuce: ["romaine-lettuce", "butter-lettuce"],
  carrot: ["baby-carrot"],
  mushroom: ["shiitake-mushroom", "oyster-mushroom", "portobello-mushroom"],
  chicken: [
    "chicken-breast",
    "chicken-thigh",
    "chicken-drumstick",
    "whole-chicken",
  ],
  beef: ["stew-meat", "chuck-roast"],
  pork: ["pork-chop", "pork-shoulder", "pork-tenderloin"],
  steak: ["flank-steak"],
  sausage: ["italian-sausage", "pork-sausage"],
  fish: ["cod", "tilapia", "salmon"],
  crab: ["crab-meat"],
  cheese: [
    "cheddar",
    "sharp-cheddar",
    "monterey-jack",
    "mozzarella",
    "swiss-cheese",
    "american-cheese",
    "provolone",
    "pepper-jack",
    "mexican-cheese-blend",
    "shredded-cheese",
  ],
  "shredded-cheese": [
    "mexican-cheese-blend",
    "cheddar",
    "sharp-cheddar",
    "monterey-jack",
    "mozzarella",
  ],
  rice: ["basmati-rice", "jasmine-rice", "brown-rice"],
  pasta: ["spaghetti", "penne", "macaroni", "fettuccine"],
  noodle: ["egg-noodle"],
  tortilla: ["flour-tortilla", "corn-tortilla", "whole-wheat-tortilla"],
  bread: ["whole-wheat-bread", "baguette"],
  breadcrumbs: ["panko", "italian-breadcrumbs"],
  broth: BROTHS,
  stock: BROTHS,
  oil: ["olive-oil", "extra-virgin-olive-oil", "avocado-oil"],
  bean: ["black-beans", "kidney-beans", "pinto-beans", "white-beans"],
  "canned-tomatoes": ["crushed-tomatoes"],
  yogurt: ["greek-yogurt"],
  mustard: ["dijon-mustard"],
  "soy-sauce": ["tamari"],
  nut: ["almond", "cashew", "pecan", "walnut", "mixed-nuts"],
};

/** The food and those that do for it both ways. */
export const groupOf = (food: FoodId): readonly FoodId[] =>
  GROUPS.find((group) => group.includes(food)) ?? [food];

/** The other foods that do for this one. Nothing chains. */
export const standsIn = (needed: FoodId): readonly FoodId[] => [
  ...groupOf(needed).filter((food) => food !== needed),
  ...(ALSO[needed] ?? []),
];

/** Basics we're taken to have until the kitchen says otherwise. */
export const STAPLES: ReadonlySet<FoodId> = new Set<FoodId>([
  "salt",
  "kosher-salt",
  "sea-salt",
  "black-pepper",
  "peppercorn",
  "oil",
  "vegetable-oil",
  "canola-oil",
  "olive-oil",
  "extra-virgin-olive-oil",
  "cooking-spray",
  "flour",
  "sugar",
]);
