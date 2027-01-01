import type { Amount, Unit } from "./types";

const SPELLINGS: Record<Unit, string> = {
  tsp: "tsp tsps teaspoon teaspoons",
  tbsp: "tbsp tbsps tbs tbl tablespoon tablespoons",
  cup: "cup cups c",
  "fl-oz": "",
  pint: "pint pints pt",
  quart: "quart quarts qt qts",
  gallon: "gallon gallons gal",
  ml: "ml milliliter milliliters",
  l: "l liter liters litre litres",
  oz: "oz ounce ounces",
  lb: "lb lbs pound pounds",
  g: "g gram grams",
  kg: "kg kilogram kilograms",
  can: "can cans",
  jar: "jar jars",
  packet: "packet packets pkt pkts",
  package: "package packages pkg pkgs",
  bag: "bag bags",
  box: "box boxes",
  bottle: "bottle bottles",
  stick: "stick sticks",
  clove: "clove cloves",
  slice: "slice slices",
  head: "head heads",
  bunch: "bunch bunches",
  sprig: "sprig sprigs",
  stalk: "stalk stalks",
  pinch: "pinch pinches",
  dash: "dash dashes",
};

const UNITS = new Map(
  Object.entries(SPELLINGS).flatMap(([unit, spellings]) =>
    // "fl-oz" has none of its own: "fl oz" is read as two words.
    spellings
      .split(" ")
      .filter(Boolean)
      .map((spelling) => [spelling, unit as Unit]),
  ),
);

export const MEASURES = new Set<Unit>(
  "tsp tbsp cup fl-oz pint quart gallon ml l oz lb g kg".split(" ") as Unit[],
);
export const CONTAINERS = new Set<Unit>(
  "can jar packet package bag box bottle".split(" ") as Unit[],
);

const withoutDot = (word = "") =>
  word.endsWith(".") ? word.slice(0, -1) : word;

export function readUnit(words: string[], at: number) {
  const word = withoutDot(words[at]);
  if (word === "fl" || word === "fluid") {
    return UNITS.get(withoutDot(words[at + 1])) === "oz"
      ? { unit: "fl-oz" as const, next: at + 2 }
      : null;
  }
  const unit = UNITS.get(word);
  return unit ? { unit, next: at + 1 } : null;
}

const NUMBER_WORDS = new Map(
  "one two three four five six seven eight nine ten eleven twelve"
    .split(" ")
    .map((word, index) => [word, index + 1]),
);
const DECIMAL = /^(?:\d{1,6}(?:\.\d{1,6})?|\.\d{1,6})$/;
const FRACTION = /^(\d{1,3})\/(\d{1,3})$/;

/** A proper fraction only, so "80/20" isn't a number. */
function fraction(word = "") {
  const match = FRACTION.exec(word);
  if (!match || Number(match[1]) >= Number(match[2])) return null;
  return Number(match[1]) / Number(match[2]);
}

function readNumber(words: string[], at: number) {
  const word = words[at] ?? "";
  const article = word === "a" || word === "an";
  let value: number | null = null;
  let next = at + 1;

  if (word === "half") {
    if (words[next] === "a" || words[next] === "an") {
      value = 0.5;
      next += 1;
    }
  } else if (article) {
    if (!["few", "couple", "little", "bit", "half"].includes(words[next])) {
      value = 1;
    }
  } else if (DECIMAL.test(word)) {
    value = Number(word);
    const joined = words[next] === "and" || words[next] === "-" ? 1 : 0;
    const part = fraction(words[next + joined]);
    if (Number.isInteger(value) && part !== null) {
      value += part;
      next += joined + 1;
    }
  } else {
    value = NUMBER_WORDS.get(word) ?? fraction(word);
  }

  if (!value) return null;
  if (words[next] === "dozen") {
    value *= 12;
    next += 1;
  }
  return { value, next };
}

export function readAmount(
  words: string[],
  at: number,
): { amount: Amount; next: number } | null {
  const first = readNumber(words, at);
  if (!first) return null;

  const joiner = words[first.next];
  if (joiner === "-" || joiner === "to" || joiner === "or") {
    const second = readNumber(words, first.next + 1);
    if (second && second.value > first.value) {
      return {
        amount: { min: first.value, max: second.value },
        next: second.next,
      };
    }
    // "3-2" isn't a range, so it isn't an amount either.
    if (joiner === "-") return null;
  }
  return { amount: { min: first.value, max: first.value }, next: first.next };
}
