// Which sticker a recipe gets (docs/branding.md): the dish, then the main
// ingredient, then how it's cooked, then the wooden spoon.

import { getFood, matchFood, parseIngredient, type Food } from "../ingredients";
import { GROUP_OF } from "../ingredients/foods";
import { normalise } from "../ingredients/match";
import { STICKERS, type StickerId } from "../stickers";

// Words in a title that name the dish. Null is a phrase that only looks like one.
const DISHES: Record<string, StickerId | null> = {
  taco: "tacos",
  tacos: "tacos",
  soup: "soup",
  stew: "soup",
  pasta: "pasta",
  burger: "burgers",
  burgers: "burgers",
  cheeseburger: "burgers",
  cheeseburgers: "burgers",
  pizza: "pizza",
  salad: "salad",
  sandwich: "sandwich",
  sandwiches: "sandwich",
  spaghetti: "spaghetti",
  "eggplant parm": "eggplant",
  "eggplant parmesan": "eggplant",
  "eggplant parmigiana": "eggplant",
  lasagna: "lasagna",
  "mac and cheese": "mac-cheese",
  "macaroni and cheese": "mac-cheese",
  chili: "chili",
  ramen: "noodle-bowl",
  pho: "noodle-bowl",
  noodle: "noodle-bowl",
  noodles: "noodle-bowl",
  "lo mein": "noodle-bowl",
  sushi: "sushi",
  curry: "curry",
  casserole: "casserole",
  "pot pie": "pot-pie",
  dumpling: "dumplings",
  dumplings: "dumplings",
  potsticker: "dumplings",
  potstickers: "dumplings",
  gyoza: "dumplings",
  kebab: "kebabs",
  kebabs: "kebabs",
  kabob: "kebabs",
  kabobs: "kebabs",
  skewer: "kebabs",
  skewers: "kebabs",
  nugget: "nuggets",
  nuggets: "nuggets",
  "hot dog": "hot-dogs",
  "hot dogs": "hot-dogs",
  "chili dog": "hot-dogs",
  "chili dogs": "hot-dogs",
  fries: "fries",
  pancake: "pancakes",
  pancakes: "pancakes",
  waffle: "pancakes",
  waffles: "pancakes",
  burrito: "burrito",
  burritos: "burrito",
  quesadilla: "quesadillas",
  quesadillas: "quesadillas",
  enchilada: "enchiladas",
  enchiladas: "enchiladas",
  "enchilada sauce": null,
  tamale: "tamales",
  tamales: "tamales",
  queso: "queso",
  brisket: "brisket",
  kolache: "kolaches",
  kolaches: "kolaches",
  cookie: "cookies",
  cookies: "cookies",
  "cookie sheet": null,
  cupcake: "cupcakes",
  cupcakes: "cupcakes",
  "ice cream": "ice-cream",
  donut: "donuts",
  donuts: "donuts",
  doughnut: "donuts",
  doughnuts: "donuts",
};
const LONGEST = 4;

// A food's packaging drawing isn't the drawing for a dinner made of it.
const PLAIN: Partial<Record<StickerId, StickerId>> = {
  "chicken-tray": "chicken",
  "bacon-pack": "bacon",
  "shrimp-bag": "shrimp",
  "egg-carton": "eggs",
  "deli-pack": "ham-deli-meat",
  "shredded-cheese": "cheese",
  "bread-bag": "bread",
  "tortilla-pack": "tortillas",
  "rice-sack": "rice",
  "bean-sack": "beans",
  "mushroom-box": "mushrooms",
};
const plain = (food: Food) => PLAIN[food.sticker] ?? food.sticker;

const OTHER_PROTEINS = new Set([
  "egg",
  "tofu",
  "firm-tofu",
  "extra-firm-tofu",
  "silken-tofu",
  "tempeh",
  "frozen-shrimp",
  "canned-tuna",
  "chicken-nugget",
  "fish-stick",
]);
const isMeat = (food: Food) =>
  ["meat", "seafood"].includes(GROUP_OF.get(food.id)!);
const isProtein = (food: Food) => isMeat(food) || OTHER_PROTEINS.has(food.id);

// What can be the heart of a dinner when it's only in the ingredient list.
const MAINS = new Set<StickerId>([
  "dry-pasta",
  "rice",
  "beans",
  "potatoes",
  "sweet-potatoes",
  "mushrooms",
  "eggplant",
  "zucchini",
  "cauliflower",
  "pumpkin",
]);
// In a title, more foods say what the dinner is.
const isTitleMain = (food: Food) =>
  MAINS.has(plain(food)) ||
  GROUP_OF.get(food.id) === "produce" ||
  ["bread", "cheese", "oats", "tortillas"].includes(plain(food));

/** The longest known phrase at each place in the words, in order. */
function phrases<T>(words: string[], read: (phrase: string) => T | undefined) {
  const found: { value: T; end: number }[] = [];
  for (let at = 0; at < words.length;) {
    let end = Math.min(words.length, at + LONGEST);
    let value: T | undefined;
    for (; end > at; end -= 1) {
      value = read(words.slice(at, end).join(" "));
      if (value !== undefined) break;
    }
    if (value === undefined) at += 1;
    else {
      found.push({ value, end });
      at = end;
    }
  }
  return found;
}

function dish(words: string[]) {
  // "Pork chops with apple salad" is pork chops.
  const cut = words.indexOf("with");
  const head = cut > 0 ? words.slice(0, cut) : words;
  const found = phrases(head, (phrase) =>
    Object.hasOwn(DISHES, phrase) ? DISHES[phrase] : undefined,
  ).filter(
    // "Chili lime chicken" isn't chili.
    ({ value, end }) =>
      value !== null && (value !== "chili" || end === head.length),
  );
  // The last one names the dish: "taco soup" is soup.
  return found.at(-1)?.value ?? null;
}

function mainIngredient(words: string[], lines: string[]) {
  const title = phrases(words, (phrase) => matchFood(phrase) ?? undefined).map(
    ({ value }) => value,
  );
  const listed = lines.flatMap((line) =>
    parseIngredient(line).foods.flatMap(
      ({ foodId }) => (foodId && getFood(foodId)) || [],
    ),
  );
  const food =
    title.find(isProtein) ??
    title.findLast(isTitleMain) ??
    listed.find(isMeat) ??
    listed.find(isProtein) ??
    listed.find((item) => MAINS.has(plain(item)));
  return food ? plain(food) : null;
}

export function suggestSticker(
  title: string,
  lines: string[],
  /** The main category's sticker. The wooden spoon is the same as none. */
  categorySticker?: string,
): { sticker: StickerId; missing: boolean } {
  const words = normalise(title)
    // Not pasta: drawn like the other winter squash.
    .replace(/\bspaghetti squash\b/g, "butternut squash")
    .split(/[^a-z0-9%']+/)
    .filter(Boolean);
  const sticker =
    dish(words) ?? mainIngredient(words, lines) ?? categorySticker;
  return sticker &&
    sticker !== "something-else" &&
    Object.hasOwn(STICKERS, sticker)
    ? { sticker: sticker as StickerId, missing: false }
    : { sticker: "something-else", missing: true };
}
