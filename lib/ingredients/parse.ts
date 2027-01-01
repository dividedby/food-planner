// Reads one ingredient line. Allergy checks trust `recognised`, so this never
// guesses: a food is a whole name from the catalog, and a word that isn't
// understood ends up in `unread` or in an unknown food's text.

import { GROUP_OF, type Group } from "./foods";
import { LIMIT, LONGEST_NAME, lookup, normalise } from "./match";
import type { Food, FoodRef, ParsedLine, Quantity, Unit } from "./types";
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
  ..."shaved flaked cooked uncooked optional organic".split(" "),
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
  "room temperature",
  "at room temperature",
  "juice only",
  "zest only",
  "zest and juice",
  "juice and zest",
]);
// Set aside only for these groups: "fresh" pasta and "seeded" bread are
// different foods.
const LIMITED = new Map<string, Group[]>([
  ["fresh", ["produce", "herbs", "meat", "seafood"]],
  ["ripe", ["produce"]],
  ["seeded", ["produce"]],
  ["deseeded", ["produce"]],
  ["boneless", ["meat", "seafood"]],
  ["skinless", ["meat", "seafood"]],
  ["bone in", ["meat", "seafood"]],
  ["skin on", ["meat", "seafood"]],
  ["thick cut", ["meat"]],
]);
const LONGEST_PHRASE = 6;
const CUT_VERBS = new Set(["cut", "sliced", "chopped", "diced", "torn"]);
const CUT =
  /^(?:cut|sliced|chopped|diced|torn) (?:into|in) (?:(?:\d+ \d+\/\d+|\d+\/\d+|\d+) inch |thin |thick |small |large |bite sized )*(?:pieces|cubes|chunks|strips|slices|rounds|wedges|florets|half|halves|quarters)$/;

const LEAD_INS = [
  "juice and zest of",
  "zest and juice of",
  "juice from",
  "juice of",
  "zest of",
];

// "chicken or vegetable broth" borrows "broth" only when it ends in one of
// these. Others, such as "beans", would turn "butter or green beans" into
// butter beans and lose the butter.
const SHARED_ENDINGS = new Set(
  [
    "broth stock oil vinegar sugar milk flour tortillas noodles sauce juice zest",
    "onion onions pepper peppers cheese butter cream chocolate chips mushrooms",
    "wine yogurt sausage extract paste powder seeds syrup",
    "basil oregano parsley dill rosemary sage thyme tomato tomatoes lettuce",
  ]
    .join(" ")
    .split(" "),
);
// "garlic or pita bread" may mean garlic bread, which isn't garlic. So a single
// word beside a longer food is taken on its own only where that can't happen:
// beside an oil or a cream, if it is one of these,
const ALONE_BEFORE = new Map([
  [
    "oil",
    new Set(
      "butter ghee margarine lard shortening water salt kosher-salt sea-salt".split(
        " ",
      ),
    ),
  ],
  ["cream", new Set(["milk", "yogurt"])],
]);
// or beside a food from these groups,
const PLAIN_GROUPS = new Set<Group>(["produce", "herbs", "meat", "seafood"]);
// other than these: "turkey or italian sausage" is turkey sausage, and
// "pineapple or lime juice" pineapple juice.
const PRODUCTS = new Set(
  [
    "bacon turkey-bacon pancetta prosciutto ham deli-ham deli-turkey salami",
    "pepperoni chorizo kielbasa sausage italian-sausage breakfast-sausage",
    "hot-dog imitation-crab lemon-juice lime-juice lemon-zest lime-zest",
  ]
    .join(" ")
    .split(" "),
);
const MOST_CHOICES = 4;
const MOST_WORDS = 100;

const SALTS = new Set(["salt", "kosher-salt", "sea-salt"]);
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

type Prep = { text: string; only?: Group[] };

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
        found = { text: [...adverbs, phrase].join(" "), only };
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

const allows = (preps: Prep[], food: Food) =>
  preps.every(
    (prep) => !prep.only || prep.only.includes(GROUP_OF.get(food.id)!),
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

/** Whether a one-word food can't be short for one ending like the other side. */
function standsAlone(food: Food, last: string[]) {
  const beside = ALONE_BEFORE.get(last[last.length - 1]);
  if (beside) return beside.has(food.id);
  const other = matchPhrase(last)?.food;
  if (!other) return false;
  const group = GROUP_OF.get(other.id)!;
  // "salt and black pepper"
  if (SALTS.has(food.id) && group === "spices") return true;
  return PLAIN_GROUPS.has(group) && !PRODUCTS.has(other.id);
}

type Choice = { words: string[]; match: Match | null };

/** One side of "a or b", which may share the last words of the other side. */
function readChoice(part: string[], last: string[]): Match | null {
  if (SHARED_ENDINGS.has(last[last.length - 1])) {
    const from = Math.max(1, last.length - LONGEST_NAME);
    for (let at = from; at < last.length; at += 1) {
      const borrowed = [...part, ...last.slice(at)];
      if (borrowed.join(" ") === last.join(" ")) continue;
      const match = matchPhrase(borrowed);
      if (match) return { ...match, words: part };
    }
  }
  const own = matchPhrase(part);
  if (!own || last.length === 1 || own.words.length > 1) return own;
  return standsAlone(own.food, last) ? own : null;
}

const isPepper = (words: string[]) =>
  words[words.length - 1] === "pepper" &&
  readPreparation(words.slice(0, -1), "front") !== null;

/** Splits "a and b" or "a or b". Null if the words aren't such a list. */
function readChoices(words: string[]) {
  const or = words.includes("or");
  if (or === words.includes("and")) return null;
  const join: ParsedLine["join"] = or ? "or" : "and";

  const parts: string[][] = [[]];
  for (const word of words) {
    if (word === join) parts.push([]);
    else parts[parts.length - 1].push(word);
  }
  if (parts.length > MOST_CHOICES || parts.some((part) => !part.length)) {
    return null;
  }

  const last = parts[parts.length - 1];
  const choices: Choice[] = parts.map((part) => ({
    words: part,
    match: part === last ? matchPhrase(part) : readChoice(part, last),
  }));
  // "cooked and shredded moon" is one unknown food, not two.
  const allPreparation = ({ words, match }: Choice) =>
    !match && readPreparation(words, "front");
  if (choices.some(allPreparation)) return null;

  const salted = choices.some(({ match }) => SALTS.has(match?.food.id ?? ""));
  for (const choice of choices) {
    // "pepper" alone could be a vegetable, but not next to salt.
    if (join === "and" && salted && !choice.match && isPepper(choice.words)) {
      choice.match = {
        food: lookup(["black", "pepper"])!,
        words: ["pepper"],
        preps: readPreparation(choice.words.slice(0, -1), "front")!,
      };
    }
  }
  return { join, choices };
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
  /** A count above one written as a word, such as "four". */
  countWord: string | null;
};

const addMatch = (found: Found, match: Match, text = match.words) => {
  found.foods.push({ text: text.join(" "), foodId: match.food.id });
  found.matched.push(match.food);
  // Already checked against this food, not against the line's other foods.
  found.preps.push(...match.preps.map((prep) => ({ text: prep.text })));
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

  // "five spice powder" starts with a number word but is a food.
  const named = !/^[\d.]/.test(words[at] ?? "") && lookup(words.slice(at));
  const first = named ? null : readAmount(words, at);
  let count = first?.amount ?? null;
  if (first) {
    if (first.amount.max > 1 && !/^(?:[\d.]|an?$)/.test(words[at])) {
      found.countWord = words[at];
    }
    at = first.next;
    const measure = readUnit(words, at);
    const container = measure && readUnit(words, measure.next);
    if (
      measure &&
      MEASURES.has(measure.unit) &&
      container &&
      CONTAINERS.has(container.unit)
    ) {
      // "14.5 oz can" is one can of that size.
      found.size = { amount: first.amount, unit: measure.unit };
      count = { min: 1, max: 1 };
      at = measure.next;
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
  const [main] = found.foods;
  const part = words.slice(1);
  if (words[0] !== "or" || !main || found.join === "and") return false;
  if (readPreparation(part, "front")) return false;
  const match = readChoice(part, main.text.split(" "));
  if (!match) return false;
  // "nut, or soy milk" is no surer than "nut or soy milk".
  if (
    main.foodId &&
    !main.text.includes(" ") &&
    part.length > 1 &&
    !standsAlone(found.matched[0], part)
  ) {
    main.foodId = null;
  }
  addMatch(found, match);
  found.join = "or";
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

  const whole = matchPhrase(rest);
  if (whole) {
    addMatch(found, whole);
    const suffix = SUFFIX_UNITS.get(whole.words.join(" "));
    if (suffix && found.quantity && !found.quantity.unit) {
      found.quantity = { ...found.quantity, unit: suffix };
    }
    return;
  }

  let end = 1;
  while (end < rest.length && !readPreparation(rest.slice(end), "back")) {
    end += 1;
  }
  const core = rest.slice(0, end);
  found.preps.push(...readPreparation(rest.slice(end), "back")!);

  const choices = readChoices(core);
  if (!choices) {
    found.foods.push({ text: core.join(" "), foodId: null });
    return;
  }
  found.join = choices.join;
  for (const { words, match } of choices.choices) {
    if (match) addMatch(found, match, words);
    else found.foods.push({ text: words.join(" "), foodId: null });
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
      return;
    }
  }

  const extra = readExtra(words);
  if (extra) {
    found.extra.push(extra);
    return;
  }
  if (addAlternative(words, found)) return;
  const preps = toSegments(content).map((segment) =>
    readPreparation(segment, "back"),
  );
  if (preps.length && preps.every((prep) => prep !== null)) {
    found.preps.push(...preps.flat());
  } else {
    found.unread.push(`(${content})`);
  }
}

function readLine(line: string, found: Found) {
  let text = normalise(line).replace(/^(?:[*•▢□☐·] ?|- )+/, "");
  while (/[.,; ]$/.test(text)) text = text.slice(0, -1);
  // "For the sauce:" is a heading, not a food.
  if (text.endsWith(":")) {
    found.unread.push(text);
    return;
  }
  text = text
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
    countWord: null,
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

  const { foods, join, extra, size, unread, countWord, matched } = found;
  let { quantity } = found;
  // "four cheese" is a blend: a number word needs a plural to count.
  const named = countWord && !quantity?.unit ? foods[0] : undefined;
  if (named && !named.text.endsWith("s")) {
    unread.push(countWord!);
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
