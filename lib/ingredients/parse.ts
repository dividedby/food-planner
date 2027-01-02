// Reads one ingredient line. Allergy checks trust `recognised`, so this never
// guesses: a food is a whole name from the catalog, and a word that isn't
// understood ends up in `unread` or in an unknown food's text.

import { tagsOf } from "../allergy/tags";
import { GROUP_OF, type FoodId, type Group } from "./foods";
import { LIMIT, LONGEST_NAME, lookup, normalise } from "./match";
import { twoAmounts } from "./two-amounts";
import type {
  Amount,
  Food,
  FoodRef,
  ParsedLine,
  Quantity,
  Unit,
} from "./types";
import { CONTAINERS, MEASURES, readAmount, readUnit } from "./units";

// Preparation words. Each one is set aside for any food, so a word belongs here
// only if it can't turn one food into another.
const ADVERBS = new Set(
  "finely coarsely roughly thinly thickly freshly lightly firmly well very".split(
    " ",
  ),
);
const EITHER_END = [
  ..."chopped diced minced sliced grated shredded peeled".split(" "),
  ..."cored pitted trimmed rinsed drained crushed melted softened".split(" "),
  ..."sifted beaten whisked halved quartered cubed julienned".split(" "),
  ..."crumbled toasted packed divided thawed cooled chilled".split(" "),
  ..."deveined shelled stemmed washed torn zested juiced".split(" "),
  ..."shaved flaked cooked uncooked optional organic warmed".split(" "),
  ..."undrained smashed hulled".split(" "),
  ..."slivered salted unsalted".split(" "),
  "full fat",
  "no salt added",
  ..."large small medium jumbo big".split(" "),
  "extra large",
];
const FRONT = new Set([
  ...EITHER_END,
  ..."heaping scant level rounded generous about approximately".split(" "),
  ..."squeezed cold warm lukewarm leftover stale".split(" "),
  "day old",
]);
const PURPOSES = [
  ..."serving garnish garnishing topping dipping drizzling".split(" "),
  ..."sprinkling dusting brushing greasing frying coating rolling".split(" "),
].map((purpose) => `for ${purpose}`);
const BACK = new Set([
  ...EITHER_END,
  ...PURPOSES,
  ...PURPOSES.flatMap((purpose) => [
    `plus more ${purpose}`,
    `plus extra ${purpose}`,
  ]),
  "for greasing the pan",
  "for the pan",
  // When to use the other choice in a bracket.
  "for gluten free",
  "for whole30",
  "for whole30/gluten free",
  "to serve",
  "to garnish",
  "to taste",
  "or to taste",
  "or more to taste",
  "plus more to taste",
  "plus more",
  "plus extra",
  "as needed",
  "or as needed",
  "if needed",
  "if desired",
  "if you like",
  "mashed",
  "pounded",
  "separated",
  "patted dry",
  "pressed",
  "room temperature",
  "at room temperature",
  "juice only",
  "zest only",
  "zest and juice",
  "juice and zest",
]);
// How it's sold or made. Only said of a food the catalog has as a made product,
// whose tags allow for that: ready-made rice may be seasoned with anything.
const SOLD = [
  "premade",
  "pre made",
  "ready made",
  "readymade",
  "store bought",
  "storebought",
  "prepared",
];
// Set aside only for these groups: "fresh" pasta and "seeded" bread are
// different foods, and a bought roast or "raw" sugar isn't the plain one.
const LIMITED = new Map<string, Group[]>([
  ...SOLD.map((words): [string, Group[]] => [words, ["other", "spices"]]),
  ["roasted", ["produce", "spices", "other"]],
  ["raw", ["produce", "herbs", "meat", "seafood"]],
  ["tail on", ["seafood"]],
  ["fresh", ["produce", "herbs", "meat", "seafood"]],
  ["ripe", ["produce"]],
  ["soft boiled", ["other"]],
  ["hard boiled", ["other"]],
  ["seeded", ["produce"]],
  ["deseeded", ["produce"]],
  ["boneless", ["meat", "seafood"]],
  ["skinless", ["meat", "seafood"]],
  ["bone in", ["meat", "seafood"]],
  ["skin on", ["meat", "seafood"]],
  ["thick cut", ["meat"]],
  ["casing removed", ["meat"]],
  ["casings removed", ["meat"]],
]);
const LONGEST_PHRASE = 6;
const CUT_VERBS = new Set(["cut", "sliced", "chopped", "diced", "torn"]);
const CUT =
  /^(?:cut|sliced|chopped|diced|torn) (?:into|in) (?:(?:\d+ \d+\/\d+|\d+\/\d+|\d+) inch |thin |thick |small |large |bite sized )*(?:pieces|cubes|chunks|strips|slices|rounds|wedges|florets|half moons|half|halves|quarters)$/;

const LEAD_INS = [
  "juice and zest of",
  "zest and juice of",
  "juice from",
  "juice of",
  "zest of",
];

// The sides of a choice can share an ending, as in "chicken or vegetable
// broth". So beside a side with a longer name, each side first borrows that
// name's ending if this gives a food. If not, it is taken on its own only when
// it already ends in a word that says what kind of thing it is, such as "soy
// sauce", or the other side's ending,
const COMPLETE = new Set(
  [
    "broth stock oil vinegar sauce dressing butter milk cream cheese flour sugar",
    "syrup powder paste juice noodle noodles tortilla tortillas bun buns bread",
    "soup seasoning extract mix salt tofu seed seeds chip chips",
  ]
    .join(" ")
    .split(" "),
);
// or it is listed here for that ending,
const ALONE_BEFORE = new Map(
  Object.entries({
    oil: "butter ghee margarine lard shortening water salt kosher-salt sea-salt",
    cream: "milk yogurt",
    broth: "water stock white-wine red-wine",
    stock: "water broth white-wine red-wine",
    juice: "vinegar",
    salt: "salt black-pepper garlic",
    sauce: "tamari coconut-aminos",
  }).map(([ending, ids]) => [ending, new Set(ids.split(" "))]),
);
// or the other side is a food from these groups,
const PLAIN_GROUPS = new Set<Group>(["produce", "herbs", "meat", "seafood"]);
// other than these: "turkey or italian sausage" is turkey sausage, and
// "pineapple or lime juice" pineapple juice. Anything else stays unknown.
const PRODUCTS = new Set(
  [
    "bacon turkey-bacon pancetta prosciutto ham deli-ham deli-turkey salami",
    "pepperoni chorizo kielbasa sausage italian-sausage breakfast-sausage",
    "hot-dog imitation-crab lemon-juice lime-juice lemon-zest lime-zest",
  ]
    .join(" ")
    .split(" "),
);
// Borrowed names that may not be what was meant: "pasta and tomato sauce" isn't
// pasta sauce, and "oyster or button mushrooms" may mean oysters.
const DOUBTFUL = new Set([
  "pasta-sauce",
  "butter-lettuce",
  "oyster-mushroom",
  "tortilla-chips",
]);
const MOST_CHOICES = 4;
const MOST_WORDS = 100;

const SALTS = new Set(["salt", "kosher-salt", "sea-salt"]);
const PINCHES = new Set<Unit>(["tsp", "pinch", "dash"]);
const SUFFIX_UNITS = new Map<string, Unit>([
  ["garlic clove", "clove"],
  ["garlic cloves", "clove"],
  ["celery stalk", "stalk"],
  ["celery stalks", "stalk"],
  ["lemongrass stalk", "stalk"],
  ["lemongrass stalks", "stalk"],
  ["bread slice", "slice"],
  ["bread slices", "slice"],
  ["bacon slice", "slice"],
  ["bacon slices", "slice"],
]);

// A food named only when it's written whole: "lemon and black pepper" is no
// blend, and "chili and black beans" aren't chili beans.
const NEVER_BORROWED = new Set(["lemon pepper"]);
const NEVER_BORROWED_FOODS = new Set(["chili-beans", "chili-pepper"]);

/** `sold` is for the words in SOLD, whatever adverb comes before them. */
type Prep = { text: string; only?: Group[]; sold?: boolean };

/** The words as preparation, or null if any of them is something else. */
function readPreparation(
  words: string[],
  end: "front" | "back",
): Prep[] | null {
  const known = end === "front" ? FRONT : BACK;
  const preps: Prep[] = [];
  let adverbs: string[] = [];

  for (let at = 0; at < words.length;) {
    const word = words[at];
    if (ADVERBS.has(word)) {
      adverbs.push(word);
      at += 1;
      continue;
    }
    if (word === "and" && preps.length && at + 1 < words.length) {
      at += 1;
      continue;
    }
    if (end === "back" && CUT_VERBS.has(word)) {
      const rest = words.slice(at).join(" ");
      if (CUT.test(rest)) {
        preps.push({ text: [...adverbs, rest].join(" ") });
        return preps;
      }
    }

    let found: Prep | null = null;
    let length = Math.min(LONGEST_PHRASE, words.length - at);
    for (; length > 0; length -= 1) {
      const phrase = words.slice(at, at + length).join(" ");
      const only = LIMITED.get(phrase);
      if (only || known.has(phrase)) {
        found = {
          text: [...adverbs, phrase].join(" "),
          only,
          sold: SOLD.includes(phrase),
        };
        break;
      }
    }
    if (!found) return null;
    preps.push(found);
    adverbs = [];
    at += length;
  }

  // In "freshly ground pepper" the adverb goes with the food's own words.
  if (adverbs.length) {
    if (end === "back") return null;
    preps.push({ text: adverbs.join(" ") });
  }
  return preps;
}

/** Whether every word is preparation, before a food's name or after it. */
export const isPreparation = (words: string[], end: "front" | "back") =>
  readPreparation(words, end) !== null;

const allows = (preps: Prep[], food: Food) =>
  preps.every(
    (prep) =>
      (!prep.only || prep.only.includes(GROUP_OF.get(food.id)!)) &&
      (!prep.sold || tagsOf(food.id as FoodId).made),
  );

type Match = { food: Food; words: string[]; preps: Prep[] };

/** The longest catalog name in the words with only preparation around it. */
function matchPhrase(words: string[]): Match | null {
  if (words.length > MOST_WORDS) return null;
  const before = words.map((_, at) =>
    readPreparation(words.slice(0, at), "front"),
  );
  const after = words.map((_, at) =>
    readPreparation(words.slice(at + 1), "back"),
  );
  let best: Match | null = null;

  for (let start = 0; start < words.length; start += 1) {
    const front = before[start];
    if (!front) continue;
    const furthest = Math.min(words.length, start + LONGEST_NAME);
    for (let end = furthest; end > start; end -= 1) {
      if (best && end - start <= best.words.length) break;
      const back = after[end - 1];
      if (!back) continue;
      const name = words.slice(start, end);
      const food = lookup(name);
      const preps = [...front, ...back];
      if (food && allows(preps, food)) best = { food, words: name, preps };
    }
  }
  return best;
}

/** Where the preparation after a food's name starts. */
function preparationStart(words: string[]) {
  let end = 1;
  while (end < words.length && !readPreparation(words.slice(end), "back")) {
    end += 1;
  }
  return end;
}

type Side = { name: string[]; food?: Food };

function toSide(words: string[]): Side {
  const match = matchPhrase(words);
  if (!match) return { name: words.slice(0, preparationStart(words)) };
  // "Beans in chili sauce" are beans, not a sauce another side can share.
  const name =
    match.food.id === "chili-beans" ? ["chili", "beans"] : match.words;
  return { name, food: match.food };
}

/** Whether the name already says what kind of thing it is. */
const isComplete = (words: string[]) =>
  words.length > 1 && COMPLETE.has(words.at(-1)!);

/** "egg" beside "rice noodles" is egg noodles. */
function borrow(part: string[], name: string[]): Match | null {
  const own = matchPhrase(part)?.words;
  if (own && isComplete(own)) return null;
  // "garlic and kosher salt" is garlic and salt, not garlic salt.
  if (own && SALTS.has(lookup(name)?.id ?? "")) return null;
  const from = Math.max(1, name.length - LONGEST_NAME);
  for (let at = from; at < name.length; at += 1) {
    const ending = name.slice(at);
    const words = [...part, ...ending];
    if (words.join(" ") === name.join(" ")) continue;
    const match = matchPhrase(words);
    // The match has to use the ending, not set it aside as preparation, and
    // keep all of a food the part already names, such as "shredded coconut".
    if (
      match &&
      !NEVER_BORROWED.has(match.words.join(" ")) &&
      !NEVER_BORROWED_FOODS.has(match.food.id) &&
      match.words.at(-1) === ending.at(-1) &&
      (!own || match.words.join(" ").includes(own.join(" "))) &&
      (match.words.length > ending.length || readPreparation(part, "front"))
    ) {
      return match;
    }
  }
  return null;
}

/** Whether this food can't be short for one with the other side's ending. */
function standsBeside({ food, words }: Match, other: Side) {
  const ending = other.name.at(-1)!;
  if (isComplete(words) || (words.length > 1 && words.at(-1) === ending)) {
    return true;
  }

  const listed = ALONE_BEFORE.get(ending);
  if (listed) return listed.has(food.id);
  if (!other.food) return false;
  const group = GROUP_OF.get(other.food.id)!;
  // "salt and black pepper"
  if (SALTS.has(food.id) && group === "spices") return true;
  return PLAIN_GROUPS.has(group) && !PRODUCTS.has(other.food.id);
}

/** A match, with the words the line itself has for it. */
type Reading = Match & { text: string[] };

/** One side of a choice, read beside all the others. */
function readSide(part: string[], others: Side[]): Reading | null {
  const longer = others.filter((other) => other.name.length > 1);
  for (const other of [...longer].reverse()) {
    const borrowed = borrow(part, other.name);
    if (!borrowed) continue;
    return DOUBTFUL.has(borrowed.food.id) ? null : { ...borrowed, text: part };
  }
  const own = matchPhrase(part);
  return own && longer.every((other) => standsBeside(own, other))
    ? { ...own, text: own.words }
    : null;
}

const isPepper = (words: string[]) =>
  words.at(-1) === "pepper" &&
  readPreparation(words.slice(0, -1), "front") !== null;

/** Splits "a and b" or "a or b". Null if the words aren't such a list. */
function splitChoices(words: string[]) {
  const or = words.includes("or");
  if (or === words.includes("and")) return null;
  const join: ParsedLine["join"] = or ? "or" : "and";

  const parts: string[][] = [[]];
  for (const word of words) {
    if (word === join) parts.push([]);
    else parts.at(-1)!.push(word);
  }
  const usable =
    parts.length <= MOST_CHOICES && parts.every((part) => part.length);
  return usable ? { join, parts } : null;
}

/** Everything found so far on a line. */
type Found = {
  foods: FoodRef[];
  matched: Food[];
  join: ParsedLine["join"];
  quantity: Quantity | null;
  extra: Quantity[];
  size: Quantity | null;
  preps: Prep[];
  unread: string[];
  /** The words naming each food on offer, read once the whole line is in. */
  sides: string[][];
  /** Where in `preps` those foods' own preparation goes. */
  prepsAt: number;
  /** The first food's name, as matched. */
  name: string[];
  /** A count above one, such as "four" or "4". */
  count: string | null;
};

/** "plus 2 tbsp" and nothing else. */
function readExtra(words: string[]): Quantity | null {
  if (words[0] !== "plus") return null;
  const amount = readAmount(words, 1);
  const unit = amount && readUnit(words, amount.next);
  return unit && unit.next === words.length
    ? { amount: amount.amount, unit: unit.unit }
    : null;
}

/** "15 oz" before "can". `next` is where the container is. */
function readSizedContainer(words: string[], at: number, amount?: Amount) {
  const read = amount ? { amount, next: at + 1 } : readAmount(words, at);
  const measure = read && readUnit(words, read.next);
  if (!measure || !MEASURES.has(measure.unit)) return null;
  const container = readUnit(words, measure.next);
  return container && CONTAINERS.has(container.unit)
    ? { size: { amount: read.amount, unit: measure.unit }, next: measure.next }
    : null;
}

const PIECES = new Set(["piece", "pieces", "knob", "knobs"]);

/** "1 inch piece of" says how much ginger, and isn't a count of it. */
function readPiece(words: string[], at: number) {
  const amount = readAmount(words, at);
  if (!amount || words[amount.next] !== "inch") return null;
  const end = amount.next + 2;
  if (!PIECES.has(words[end - 1])) return null;
  const text = words.slice(at, end).join(" ").replace(" - ", " ");
  const prep: Prep = { text, only: ["produce"] };
  return { prep, next: words[end] === "of" ? end + 1 : end };
}

// Nobody can add these up, so they're read as no amount at all.
const LOOSE = new Set(["handful", "handfuls", "glug", "glugs"]);

/** "a good glug of": how much, loosely. */
function readLoose(words: string[], at: number) {
  const from = readAmount(words, at)?.next ?? at;
  for (let end = from; end <= from + 2; end += 1) {
    if (!LOOSE.has(words[end])) continue;
    if (!readPreparation(words.slice(from, end), "front")) return null;
    const prep: Prep = { text: words.slice(at, end + 1).join(" ") };
    return { prep, next: words[end + 1] === "of" ? end + 2 : end + 1 };
  }
  return null;
}

/** Reads the amounts at the front of a line and returns the words left. */
function readQuantities(words: string[], found: Found) {
  let at = 0;
  if (words[0] === "optional" || words[0] === "optional:") {
    found.preps.push({ text: "optional" });
    at = 1;
  }
  const leadIn = LEAD_INS.find((phrase) =>
    phrase.split(" ").every((word, index) => words[at + index] === word),
  );
  if (leadIn) {
    found.preps.push({ text: leadIn });
    at += leadIn.split(" ").length;
  }
  if (words[at] === "about" || words[at] === "approximately") {
    found.preps.push({ text: words[at] });
    at += 1;
  }

  const loose = readLoose(words, at);
  if (loose) {
    found.preps.push(loose.prep);
    return words.slice(loose.next);
  }

  let piece = readPiece(words, at);
  if (piece) {
    found.preps.push(piece.prep);
    at = piece.next;
  }

  // "five spice powder" starts with a number word but is a food.
  const named = !/^[\d.]/.test(words[at] ?? "") && lookup(words.slice(at));
  // "2-15 oz cans" is two cans of that size, not a range.
  const dashed =
    /^[1-6]$/.test(words[at] ?? "") &&
    words[at + 1] === "-" &&
    !words[at + 2]?.includes("/") &&
    readSizedContainer(words, at + 2);
  const first = piece || named || dashed ? null : readAmount(words, at);
  let count = first?.amount ?? null;
  if (dashed) {
    found.size = dashed.size;
    count = { min: Number(words[at]), max: Number(words[at]) };
    at = dashed.next;
  } else if (first) {
    if (first.amount.max > 1 && !/^an?$/.test(words[at])) {
      found.count = words[at];
    }
    at = first.next;
    // "14.5 oz can" is one can of that size.
    const sized = readSizedContainer(words, first.next - 1, first.amount);
    // "2 1 inch pieces"
    piece = readPiece(words, at);
    if (piece) {
      found.preps.push(piece.prep);
      at = piece.next;
    } else if (sized) {
      found.size = sized.size;
      count = { min: 1, max: 1 };
      at = sized.next;
    } else {
      // "1 14.5 oz can", "2 5 lb chickens"
      const inner = readAmount(words, at);
      const unit = inner && readUnit(words, inner.next);
      if (unit && MEASURES.has(unit.unit)) {
        found.size = { amount: inner.amount, unit: unit.unit };
        at = unit.next;
      }
    }
  }

  // Size words may come before the unit: "2 heaping cups".
  let unit = null;
  let skipped: Prep[] = [];
  for (let next = at; next <= at + 3 && !unit; next += 1) {
    const preps = readPreparation(words.slice(at, next), "front");
    const read = preps && readUnit(words, next);
    if (read) {
      unit = read;
      skipped = preps;
    }
  }
  if (unit && (count || unit.unit === "pinch" || unit.unit === "dash")) {
    found.quantity = {
      amount: count ?? { min: 1, max: 1 },
      unit: unit.unit,
    };
    found.preps.push(...skipped);
    at = unit.next;
  } else if (count) {
    found.quantity = { amount: count, unit: null };
  }
  if (found.quantity && words[at] === "of") at += 1;

  while (words[at] === "plus") {
    const amount = readAmount(words, at + 1);
    const more = amount && readUnit(words, amount.next);
    if (!more) break;
    found.extra.push({ amount: amount.amount, unit: more.unit });
    at = words[more.next] === "of" ? more.next + 1 : more.next;
  }
  return words.slice(at);
}

/** "butter, or margarine" and "butter (or margarine)" offer a choice too. */
function addAlternative(words: string[], found: Found) {
  const { sides } = found;
  const part = words.slice(1);
  if (words[0] !== "or" || found.join === "and") return false;
  if (!sides.length || sides.length >= MOST_CHOICES) return false;
  if (readPreparation(part, "front")) return false;
  // It has to name a food: "or so" stays unread.
  const named =
    matchPhrase(part) || sides.some((side) => borrow(part, toSide(side).name));
  if (!named) return false;
  sides.push(part);
  found.join = "or";
  return true;
}

/**
 * The word after a comma or in brackets that makes it another food: "paprika,
 * smoked" is smoked paprika. Only when the two together are a name in the
 * catalog, with every word accounted for.
 */
function addToName(words: string[], found: Found, bracketed: boolean) {
  const [side] = found.sides;
  if (found.sides.length !== 1 || !words.length) return false;
  // After a comma, a food of its own is a second thing: "salt, garlic".
  const alone = matchPhrase(words);
  if (alone && (!bracketed || alone.preps.length)) return false;
  const own = matchPhrase(side);
  // Preparation that fits the food stays preparation: "tomatoes, diced".
  const preps = readPreparation(words, "back");
  const fits = own
    ? allows(preps ?? [], own.food)
    : !preps?.some((p) => p.only);
  if (preps && fits) return false;
  const at = own ? side.indexOf(own.words[0]) : 0;
  const named = [...side.slice(0, at), ...words, ...side.slice(at)];
  const match = matchPhrase(named);
  if (!match || match.words.length <= (own?.words ?? side).length) return false;
  // Fresh tomatoes left whole aren't the ones in a can.
  const isFresh = own && GROUP_OF.get(own.food.id) === "produce";
  if (isFresh && GROUP_OF.get(match.food.id) === "other") return false;
  found.sides = [named];
  return true;
}

/** Reads the part of a line that names its food. */
function readFoods(words: string[], found: Found) {
  let rest = words;
  const plus = rest.indexOf("plus");
  if (plus >= 0) {
    const tail = rest.slice(plus);
    if (!readPreparation(tail, "back")) {
      const extra = readExtra(tail);
      if (extra) found.extra.push(extra);
      else found.unread.push(tail.join(" "));
      rest = rest.slice(0, plus);
    }
  }
  if (!rest.length) return;

  // A whole name, such as "half and half", comes before splitting.
  if (matchPhrase(rest)) {
    found.sides = [rest];
    found.prepsAt = found.preps.length;
    return;
  }

  const end = preparationStart(rest);
  const core = rest.slice(0, end);
  found.preps.push(...readPreparation(rest.slice(end), "back")!);
  const choices = splitChoices(core);
  if (choices) found.join = choices.join;
  found.sides = choices?.parts ?? [core];
  found.prepsAt = found.preps.length;
}

/** Names the food on each side, reading every side beside all the others. */
function readSides(found: Found) {
  const { sides, join } = found;
  if (!sides.length) return;
  const described = sides.map(toSide);
  const readings = sides.map((part, index) =>
    readSide(
      part,
      described.filter((_, other) => other !== index),
    ),
  );

  // "cooked and shredded moon" is one unknown food, not two.
  if (
    sides.some(
      (part, index) => !readings[index] && readPreparation(part, "front"),
    )
  ) {
    const text = sides.map((part) => part.join(" ")).join(` ${join} `);
    found.foods.push({ text, foodId: null });
    found.join = "single";
    return;
  }

  const salted = readings.some((reading) => SALTS.has(reading?.food.id ?? ""));
  const preps: Prep[] = [];
  sides.forEach((part, index) => {
    let reading = readings[index];
    // "pepper" alone could be a vegetable, but not next to salt, or by the
    // teaspoon or pinch.
    const unit = found.quantity?.unit;
    const ground =
      (join === "and" && salted) ||
      (part.length === 1 && sides.length === 1 && !!unit && PINCHES.has(unit));
    if (!reading && ground && isPepper(part)) {
      reading = {
        food: lookup(["black", "pepper"])!,
        words: ["pepper"],
        text: ["pepper"],
        preps: readPreparation(part.slice(0, -1), "front")!,
      };
    }
    if (!reading) {
      found.foods.push({ text: part.join(" "), foodId: null });
      return;
    }
    const { food, text } = reading;
    found.foods.push({ text: text.join(" "), foodId: food.id });
    found.matched.push(food);
    // Already checked against this food, not against the line's other foods.
    preps.push(...reading.preps.map((prep) => ({ text: prep.text })));
    if (index === 0) found.name = reading.words;
  });
  found.preps.splice(found.prepsAt, 0, ...preps);

  const unit = SUFFIX_UNITS.get(found.name.join(" "));
  if (sides.length === 1 && unit && found.quantity && !found.quantity.unit) {
    found.quantity = { ...found.quantity, unit };
  }
}

/** Takes the outermost bracketed groups out of a line. */
function splitBrackets(text: string) {
  const groups: string[] = [];
  let outside = "";
  let depth = 0;
  let open = 0;
  let copied = 0;

  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === "(" || text[at] === "[") {
      if (depth === 0) open = at;
      depth += 1;
    } else if (depth && (text[at] === ")" || text[at] === "]")) {
      depth -= 1;
      if (depth === 0) {
        groups.push(text.slice(open + 1, at));
        outside += `${text.slice(copied, open)} `;
        copied = at + 1;
      }
    }
  }
  // A bracket that never closes takes the rest of the line with it.
  const broken = depth ? text.slice(open) : null;
  outside += text.slice(copied, depth ? open : text.length);
  return { outside, groups, broken };
}

const toWords = (text: string) => text.split(" ").filter(Boolean);
// A comma between digits, as in "1,000", doesn't separate anything.
const toSegments = (text: string) =>
  text
    .split(/(?<!\d),|,(?!\d)|;/)
    .map(toWords)
    .filter((words) => words.length);

/** A bracket holding a size, preparation or an extra amount. */
function readBracket(content: string, found: Found) {
  const words = toWords(content);
  const about = words[0] === "about" || words[0] === "approximately" ? 1 : 0;
  const amount = readAmount(words, about);
  const unit = amount && readUnit(words, amount.next);
  if (unit && (MEASURES.has(unit.unit) || unit.unit === "stick")) {
    const end = ["each", "total"].includes(words[unit.next])
      ? unit.next + 1
      : unit.next;
    if (end === words.length && !found.size) {
      found.size = { amount: amount.amount, unit: unit.unit };
      if (about) found.preps.push({ text: words[0] });
      if (end > unit.next) found.preps.push({ text: words[unit.next] });
      return;
    }
  }

  const extra = readExtra(words);
  if (extra) {
    found.extra.push(extra);
    return;
  }
  if (addAlternative(words, found)) return;
  const segments = toSegments(content);
  if (segments.length === 1 && addToName(segments[0], found, true)) return;
  const preps = segments.map((segment) => readPreparation(segment, "back"));
  if (preps.length && preps.every((prep) => prep !== null)) {
    found.preps.push(...preps.flat());
  } else {
    found.unread.push(`(${content})`);
  }
}

// A capital T is a tablespoon and a small t a teaspoon, so they are told apart
// before the line is lowercased.
const spellSpoons = (line: string) =>
  line.replace(/(?<=[\d¼-¾⅐-⅞] ?)[Tt](?=\.?\s)/g, (letter) =>
    letter === "T" ? " tbsp" : " tsp",
  );

/** "500g / 1 lb" as "500g (1 lb)", and "400g / 14oz can" as "400g can". */
function oneAmount(line: string) {
  const two = twoAmounts(line);
  if (!two) return line;
  const { before, first, second, rest, container } = two;
  return `${before}${first}${container ? "" : ` (${second})`}${rest}`;
}

function readLine(line: string, found: Found) {
  let text = normalise(spellSpoons(oneAmount(line))).replace(
    /^(?:[*•▢□☐·] ?|- )+/,
    "",
  );
  while (/[.,; ]$/.test(text)) text = text.slice(0, -1);
  // "For the sauce:" is a heading, not a food.
  if (text.endsWith(":")) {
    found.unread.push(text);
    return;
  }
  text = text
    // "1,000 g"
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, "")
    .replace(/(\d) ?- ?(?=\d)/g, "$1 - ")
    // A spaced dash separates like a comma, except in a range.
    .replace(/(?<!\d) - | - (?!\d)/g, ", ");

  const { outside, groups, broken } = splitBrackets(text);
  const [head = [], ...segments] = toSegments(outside);
  let words = readQuantities(head, found);

  // "boneless, skinless chicken thighs": the food is past the first comma.
  for (;;) {
    const preps = words.length ? readPreparation(words, "front") : null;
    if (!preps) break;
    found.preps.push(...preps);
    words = segments.shift() ?? [];
  }
  const onlyPreparation = words.length && readPreparation(words, "back");
  if (onlyPreparation) found.preps.push(...onlyPreparation);
  else readFoods(words, found);

  for (const segment of segments) {
    if (addToName(segment, found, false)) continue;
    const preps = readPreparation(segment, "back");
    const extra = readExtra(segment);
    if (preps) found.preps.push(...preps);
    else if (extra) found.extra.push(extra);
    else if (!addAlternative(segment, found)) {
      found.unread.push(segment.join(" "));
    }
  }
  for (const group of groups) readBracket(group, found);
  if (broken) found.unread.push(broken);
  readSides(found);
}

export function parseIngredient(raw: string): ParsedLine {
  const found: Found = {
    foods: [],
    matched: [],
    join: "single",
    quantity: null,
    extra: [],
    size: null,
    preps: [],
    unread: [],
    sides: [],
    prepsAt: 0,
    name: [],
    count: null,
  };

  // Cut at a space, so a word is never read in half.
  const cut =
    raw.length > LIMIT ? Math.max(0, raw.lastIndexOf(" ", LIMIT)) : raw.length;
  readLine(raw.slice(0, cut), found);
  const tail = raw.slice(cut).trim();
  if (tail) found.unread.push(tail);

  const preparation: string[] = [];
  for (const prep of found.preps) {
    const fits =
      !prep.only ||
      (found.matched.length > 0 &&
        found.matched.every((food) => allows([prep], food)));
    (fits ? preparation : found.unread).push(prep.text);
  }

  const { foods, join, extra, size, unread, count, matched } = found;
  let { quantity } = found;
  // "four cheese" and "4 cheese" are blends, not a number of cheeses. A number
  // word needs a plural to count; digits also count "2 chicken breast".
  const name = found.name.at(-1);
  const blend = /^[\d.]/.test(count ?? "")
    ? name === "cheese"
    : !name?.endsWith("s");
  if (count && name && !quantity?.unit && blend) {
    unread.push(count);
    quantity = null;
  }
  // "head cheese" is a meat, so only produce comes in heads.
  const produce = (food: Food) => GROUP_OF.get(food.id) === "produce";
  if (quantity?.unit === "head" && !matched.every(produce)) {
    unread.push("head");
  }
  return {
    raw,
    foods,
    join,
    quantity,
    extra,
    size,
    preparation,
    unread,
    recognised:
      foods.length > 0 &&
      foods.every((food) => food.foodId !== null) &&
      unread.length === 0,
  };
}
