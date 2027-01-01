// Rewrites one ingredient line for another number of servings. It never guesses:
// every number on the line is either scaled or known to stay, and the amounts
// read here have to agree with the ingredient reader. Anything else leaves the
// line as it was, marked "not-changed".

import {
  FOODS,
  matchFood,
  parseIngredient,
  type ParsedLine,
  type Quantity,
  type Unit,
} from "@/lib/ingredients";
import { LIMIT, normalise } from "@/lib/ingredients/match";
import { twoAmounts, type TwoAmounts } from "@/lib/ingredients/two-amounts";
import { CONTAINERS, MEASURES, readUnit } from "@/lib/ingredients/units";
import {
  add,
  inTeaspoons,
  isMetric,
  measure,
  num,
  rat,
  same,
  times,
  writeFraction,
  type Measured,
  type Rat,
  type Term,
} from "./amounts";

export type Scaled = {
  text: string;
  status: "scaled" | "same" | "not-changed";
  /** The line now asks for half an egg. */
  halfEgg: boolean;
};

type Token = { at: number; end: number; word: string };
/**
 * A number or a range. `next` is the token after it, and `joiner` is the "-" or
 * "to" of a range.
 */
type Read = {
  from: number;
  next: number;
  min: Rat;
  max: Rat;
  joiner?: number;
};
type UnitRead = { unit: Unit; from: number; next: number };
/**
 * A number with its unit. `numberNext` is the token after the number, and equals
 * `from` for "pinch of salt", which has none.
 */
type Amount = Read & { numberNext: number; unit: UnitRead | null };
type Primary = Amount & {
  /** "1 cup plus 2 tbsp" */
  plus: Amount[];
  /** "heaping": the unit can't change. */
  modified: boolean;
  /** A size with no brackets, as in "2 15-ounce cans". */
  loose: { from: number; next: number } | null;
};

const words = (list: string) => new Set(list.split(" "));
const ONE_TO_TWELVE =
  "one two three four five six seven eight nine ten eleven twelve".split(" ");
// Any of these left over means an amount that wasn't read.
const COUNTING = words(
  `${ONE_TO_TWELVE.join(" ")} zero thirteen fourteen fifteen sixteen seventeen
  eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety
  hundred thousand dozen dozens half quarter third thirds fourth fourths eighth
  eighths pair twice`.replace(/\s+/g, " "),
);
const VAGUE = words(
  "handful handfuls few couple several splash splashes another spoonful spoonfuls cupful cupfuls",
);
const PIECES = words("piece knob knobs x ×");
// What "plus" may say without an amount.
const UNMEASURED = words("more extra additional some a");
// One of these after a weight or volume makes it the size of each one.
const PACKS = words("tin tins carton cartons tub tubs container containers");
// "2-8 oz steaks" may be two steaks of 8 oz, not a range. These are the words
// that say so. Pounds are only a size before a pack, or something sold whole.
const plurals = (list: string) =>
  list.split(" ").flatMap((word) => [word, `${word}s`]);
const PACKED = new Set([
  ...plurals("block tin tub carton container envelope tube log loaf pack rack"),
  ...plurals("pouch tray brick bar sleeve sheet slab roll"),
  // Only when there are several: "4-5 lb whole chicken" is a weight.
  ..."loaves chickens hens ducks turkeys geese lobsters crabs".split(" "),
  ..."roasts tenderloins loins shoulders butts briskets".split(" "),
]);
const PIECE_OF_MEAT = new Set([
  ...plurals("steak chop fillet filet breast thigh drumstick link tail strip"),
  ...plurals("cutlet portion piece medallion wedge leg wing ball bun square"),
  ...plurals("round tenderloin loin patty"),
  // Singular, these are more often weighed: "chicken stock", "cake flour".
  ..."patties halves quarters chickens hens lobsters".split(" "),
  ..."sausages burgers roasts cakes".split(" "),
]);
const SIZE_UNITS = new Set<Unit>(["oz", "g", "ml", "lb"]);
// What "a" can name that is never an ingredient: a tool, or after "to", "into"
// or "on", a shape.
const TOOLS = words(
  "bowl fork whisk knife grater microplane zester mandoline mandolin peeler blender processor mixer masher mallet press sieve strainer colander spoon spatula board pan pot saucepan skillet wok griddle dish plate tray oven cooker boiler paddle towel cheesecloth",
);
const SHAPES = words(
  "paste powder puree dice diagonal bias consistency boil simmer",
);
// With "of" after one, it is an amount: "drizzle of honey".
const DABS = words(
  "squeeze squeezes drizzle drizzles dollop dollops glug glugs sprinkle sprinkling",
);
// What may stand before "a" where it starts a clause, as in "parsley, a bunch".
const CLAUSE_STARTS = new Set(["", ",", "(", "and", "or", "plus"]);
// What may follow "eggs" where they are the thing counted, not "egg noodles".
const AFTER_EGGS = new Set([
  "",
  ..."for at and or plus beaten lightly whisked separated".split(" "),
  ...", ; ( ) . +".split(" "),
]);
const MODIFIERS = words(
  "heaping heaped scant level rounded generous large small medium jumbo big extra good full packed lightly firmly",
);
const LENGTHS = words("inch inches cm mm centimeter centimeters");
// A length beside one of these is a cut or a pan, and stays as written.
const CUT_OR_PAN = words("into thick deep pan pans dish skillet sheet");
const DEGREES = words("° º ˚ degree degrees");
const BULLETS = words("* • ▢ □ ☐ · -");
const LEAD_INS = [
  "juice and zest of",
  "zest and juice of",
  "juice from",
  "juice of",
  "zest of",
].map((phrase) => phrase.split(" "));
// Catalog names that have a number word in them.
const NUMBERED_NAMES = [
  ["half", "and", "half"],
  ["five", "spice"],
];

const DIGITS = /[0-9¼-¾⅐-⅞]/;
const VULGAR = new Map<string, [number, number]>(
  Object.entries({
    "¼": [1, 4],
    "½": [1, 2],
    "¾": [3, 4],
    "⅓": [1, 3],
    "⅔": [2, 3],
    "⅕": [1, 5],
    "⅖": [2, 5],
    "⅗": [3, 5],
    "⅘": [4, 5],
    "⅙": [1, 6],
    "⅚": [5, 6],
    "⅛": [1, 8],
    "⅜": [3, 8],
    "⅝": [5, 8],
    "⅞": [7, 8],
  }),
);
const TOKEN =
  /\d+(?:,\d{3})*(?:\.\d+)?|\.\d+|[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*|\S/gu;
// Numerals that aren't read here, and characters nobody can see.
const UNREADABLE = /(?![0-9¼½¾⅐-⅞])\p{N}|\p{Cf}/u;

function tokenise(text: string): Token[] {
  return Array.from(text.matchAll(TOKEN), (match) => {
    const [raw] = match;
    const word = VULGAR.has(raw)
      ? raw
      : raw
          .normalize("NFKD")
          .replace(/\p{M}/gu, "")
          .replace(/^[\p{Pd}−]$/u, "-")
          .replace(/^⁄$/, "/")
          .toLowerCase();
    return { at: match.index, end: match.index + raw.length, word };
  });
}

// Catalog names by their singular and their plural, where the two differ.
const PLURAL = new Map<string, string>();
const SINGULAR = new Map<string, string>();
const NEVER_PLURAL = words(
  "shrimp breadcrumbs italian-breadcrumbs red-pepper-flakes oats",
);
for (const food of FOODS) {
  if (NEVER_PLURAL.has(food.id)) continue;
  const names = new Set(
    [food.name, food.plural ?? food.name, ...food.aliases].map(normalise),
  );
  for (const name of names) {
    const parts = name.split(" ");
    parts.forEach((word, index) => {
      for (const plural of [
        `${word}s`,
        `${word}es`,
        word.replace(/y$/, "ies"),
        word.replace(/f$/, "ves"),
      ]) {
        const other = parts.with(index, plural).join(" ");
        if (plural === word || !names.has(other)) continue;
        if (!PLURAL.has(name)) PLURAL.set(name, other);
        SINGULAR.set(other, name);
      }
    });
  }
}

// Words that count things without being units, as [one, more]. These are the
// only words that change on a food the catalog doesn't know.
const COUNT_WORDS = new Map<string, [string, string]>();
for (const one of [
  ..."envelope sleeve block sheet loaf ear rib wedge strip fillet".split(" "),
  ..."filet breast thigh drumstick link ball log tube recipe".split(" "),
  ..."container carton tub tin pack".split(" "),
]) {
  const more = one === "loaf" ? "loaves" : `${one}s`;
  COUNT_WORDS.set(one, [one, more]).set(more, [one, more]);
}
// With one of these after it, the word is part of a name: "strip steak".
const NAMED_BY = words(
  "steak steaks roast noodle noodles cake cakes pan pans roll rolls",
);
// Things that are counted this way and aren't in the catalog.
const PASTRY = words("puff phyllo filo nori");

class Line {
  readonly tokens: Token[];
  /** Tokens whose number or unit has been accounted for. */
  readonly claimed = new Set<number>();
  /** Whether some number on the line is a length. */
  lengths = false;

  constructor(readonly text: string) {
    this.tokens = tokenise(text);
  }

  word(at: number) {
    return this.tokens[at]?.word ?? "";
  }

  /** Nothing between this token and the next. */
  glued(at: number) {
    return this.tokens[at]?.end === this.tokens[at + 1]?.at;
  }

  claim(from: number, next: number) {
    for (let at = from; at < next; at += 1) this.claimed.add(at);
  }

  private fraction(at: number) {
    const vulgar = VULGAR.get(this.word(at));
    if (vulgar) return { value: rat(...vulgar), next: at + 1 };
    const [top, bottom] = [this.word(at), this.word(at + 2)];
    return this.word(at + 1) === "/" &&
      this.glued(at) &&
      this.glued(at + 1) &&
      /^\d{1,3}$/.test(top) &&
      /^\d{1,3}$/.test(bottom) &&
      Number(top) < Number(bottom)
      ? { value: rat(Number(top), Number(bottom)), next: at + 3 }
      : null;
  }

  private number(at: number): { value: Rat; next: number } | null {
    const word = this.word(at);
    let read = this.fraction(at);
    const digits = /^(\d{0,6})(?:\.(\d{1,6}))?$/.exec(word.replaceAll(",", ""));
    if (!read && digits && (digits[1] || digits[2])) {
      const [, whole, part = ""] = digits;
      // "1/0" and "80/20" aren't numbers.
      if (this.word(at + 1) === "/" && this.glued(at)) return null;
      read = {
        value: rat(Number(whole + part), 10 ** part.length),
        next: at + 1,
      };
      // "1 1/2", "1-1/2" and "1 and 1/2"
      const join = ["-", "and", "&"].includes(this.word(at + 1)) ? 1 : 0;
      const rest = part ? null : this.fraction(at + 1 + join);
      if (rest) read = { value: add(read.value, rest.value), next: rest.next };
    }
    const named = ONE_TO_TWELVE.indexOf(word) + 1;
    if (!read && named) read = { value: rat(named), next: at + 1 };
    if (!read && word === "half" && /^an?$/.test(this.word(at + 1))) {
      read = { value: rat(1, 2), next: at + 2 };
    }
    if (!read || !read.value.n) return null;
    return this.word(read.next) === "dozen"
      ? { value: times(read.value, rat(12)), next: read.next + 1 }
      : read;
  }

  range(at: number): Read | null {
    const first = this.number(at);
    if (!first) return null;
    const joiner = this.word(first.next);
    if (joiner === "-" || joiner === "to" || joiner === "or") {
      const second = this.number(first.next + 1);
      if (second && num(second.value) > num(first.value)) {
        const { value: max, next } = second;
        return { from: at, next, min: first.value, max, joiner: first.next };
      }
      if (joiner === "-" && second) return null;
    }
    return { from: at, next: first.next, min: first.value, max: first.value };
  }

  unit(at: number): UnitRead | null {
    const token = this.tokens[at];
    if (!token) return null;
    // A capital T is a tablespoon and a small t a teaspoon.
    const raw = this.text.slice(token.at, token.end);
    if (
      (raw === "T" || raw === "t") &&
      /[\d¼-¾⅐-⅞] ?$/.test(this.text.slice(0, token.at)) &&
      /^\.?\s/.test(this.text.slice(token.end))
    ) {
      const unit = raw === "T" ? "tbsp" : "tsp";
      const next = this.word(at + 1) === "." ? at + 2 : at + 1;
      return { unit, from: at, next };
    }
    const dot = this.word(at + 1) === "." ? 1 : 0;
    const read = readUnit([token.word, this.word(at + 1 + dot)], 0);
    if (!read) return null;
    let next = read.next === 2 ? at + 2 + dot : at + 1;
    if (this.word(next) === "." && this.glued(next - 1)) next += 1;
    return { unit: read.unit, from: at, next };
  }

  /** "plus 2 tbsp" at this token. */
  plus(at: number): Amount | null {
    if (this.word(at) !== "plus" && this.word(at) !== "+") return null;
    const about = this.word(at + 1) === "about" ? 1 : 0;
    const read = this.range(at + 1 + about);
    const unit = read && this.unit(read.next);
    return unit
      ? { ...read, numberNext: read.next, next: unit.next, unit }
      : null;
  }

  chain(at: number) {
    const amounts: Amount[] = [];
    for (let more = this.plus(at); more; more = this.plus(more.next)) {
      amounts.push(more);
    }
    return { amounts, next: amounts.at(-1)?.next ?? at };
  }

  closing(open: number) {
    let depth = 0;
    for (let at = open; at < this.tokens.length; at += 1) {
      if (this.word(at) === "(" || this.word(at) === "[") depth += 1;
      else if (this.word(at) === ")" || this.word(at) === "]") depth -= 1;
      if (!depth) return at;
    }
    return null;
  }

  /** Marks the numbers that never change: "2%", "80/20", "1-inch", "350°F". */
  claimFixed() {
    for (let at = 0; at < this.tokens.length; at += 1) {
      if (this.claimed.has(at)) continue;
      for (const name of NUMBERED_NAMES) {
        let next = at;
        const found = name.every((word) => {
          if (this.word(next) === "-") next += 1;
          const here = this.word(next) === "&" ? "and" : this.word(next);
          next += 1;
          return here === word;
        });
        if (found) this.claim(at, next);
      }
      const word = this.word(at);
      if (
        (word === "note" || word === "notes") &&
        /^\d+$/.test(this.word(at + 1))
      ) {
        this.claim(at + 1, at + 2);
      }
      if (
        this.word(at + 1) === "/" &&
        this.glued(at) &&
        this.glued(at + 1) &&
        Number(word) + Number(this.word(at + 2)) === 100
      ) {
        this.claim(at, at + 3);
      }
      const read = this.range(at);
      if (!read) continue;
      let next = read.next;
      const hyphen = this.word(next) === "-";
      if (hyphen) next += 1;
      const after = this.word(next);
      if (
        after === "%" ||
        after === "percent" ||
        after === '"' ||
        LENGTHS.has(after) ||
        (after === "in" && (hyphen || this.word(next + 1) === "."))
      ) {
        this.claim(at, next + 1);
        this.lengths ||= !["%", "percent"].includes(after);
      } else if (DEGREES.has(after)) {
        const scale = ["f", "c"].includes(this.word(next + 1)) ? 1 : 0;
        this.claim(at, next + 1 + scale);
      }
    }
  }

  /** The amount the line starts with. */
  primary(): Primary | null {
    let at = 0;
    while (BULLETS.has(this.word(at)) && !this.glued(at)) at += 1;
    if (this.word(at) === "optional") at += this.word(at + 1) === ":" ? 2 : 1;
    const leadIn = LEAD_INS.find((phrase) =>
      phrase.every((word, index) => this.word(at + index) === word),
    );
    at += leadIn?.length ?? 0;
    if (this.word(at) === "about" || this.word(at) === "approximately") at += 1;
    if (this.claimed.has(at)) return null;

    // "-" belongs to a size word only after one, as in "extra-large".
    const skipModifiers = (from: number) => {
      let next = from;
      while (
        MODIFIERS.has(this.word(next)) ||
        (next > from && this.word(next) === "-")
      ) {
        next += 1;
      }
      return next;
    };
    let read = this.range(at);
    if (!read && /^an?$/.test(this.word(at))) {
      const next = skipModifiers(at + 1);
      const dozen = this.word(next) === "dozen";
      if (dozen || this.unit(next) || this.noun(next)) {
        const value = rat(dozen ? 12 : 1);
        const end = dozen ? next + 1 : at + 1;
        read = { from: at, next: end, min: value, max: value };
      }
    }
    if (!read) {
      const unit = this.unit(skipModifiers(at));
      if (unit?.unit !== "pinch" && unit?.unit !== "dash") return null;
      const one = rat(1);
      this.claim(at, unit.next);
      return {
        from: unit.from,
        numberNext: unit.from,
        next: unit.next,
        min: one,
        max: one,
        unit,
        plus: [],
        modified: false,
        loose: null,
      };
    }

    let next = read.next;
    let loose: Primary["loose"] = null;
    if (this.word(next) === "(" || this.word(next) === "[") {
      next = (this.closing(next) ?? next - 1) + 1;
    } else {
      // "2 15-ounce cans"
      const size = this.range(next);
      const hyphen = size && this.word(size.next) === "-" ? 1 : 0;
      const measured = size && this.unit(size.next + hyphen);
      if (measured && MEASURES.has(measured.unit)) {
        loose = { from: next, next: measured.next };
        this.claim(next, measured.next);
        next = measured.next;
      }
    }
    const afterSize = next;
    next = skipModifiers(next);
    const unit = this.unit(next);
    const dashed = this.word(read.joiner ?? -1) === "-";
    // A count is whole, but a size may not be: "1-14.5 oz diced tomatoes".
    const count = read.min.d === 1;
    if (unit && dashed && count && SIZE_UNITS.has(unit.unit)) {
      // "1-8 oz cream cheese" is one 8 oz pack, whatever follows.
      const far = num(read.max) >= 3 * num(read.min);
      if (far || this.sizeFollows(unit.next, unit.unit !== "lb")) return null;
    }
    const modified = !!unit && next > afterSize;
    if (unit) next = unit.next;
    const { amounts, next: end } = this.chain(next);
    this.claim(next, end);
    this.claim(read.from, read.next);
    if (unit) this.claim(unit.from, unit.next);
    return {
      ...read,
      numberNext: read.next,
      next: end,
      unit,
      plus: amounts,
      modified,
      loose,
    };
  }

  /** The words from here to the next punctuation, six at most. */
  phrase(at: number) {
    const found: number[] = [];
    for (let next = at; next < at + 6 && this.tokens[next]; next += 1) {
      if ([",", ";", "(", ")", "."].includes(this.word(next))) break;
      found.push(next);
    }
    return found;
  }

  /** Whether what follows a dashed amount makes it a count and a size. */
  private sizeFollows(from: number, small: boolean) {
    for (let at = from; at < this.tokens.length; at += 1) {
      const word = this.word(at);
      if (word === "(" || word === "[") at = this.closing(at) ?? at;
      // "cut into strips" says what is done, not what is bought.
      if (/^(?:;|cut|sliced|chopped|diced|torn|into|for)$/.test(word)) break;
      const unit = this.unit(at)?.unit;
      if (PACKED.has(word) || (unit && CONTAINERS.has(unit))) return true;
      if (!small) continue;
      if (PIECE_OF_MEAT.has(word) || (unit && !MEASURES.has(unit))) return true;
    }
    return false;
  }

  /** "Hunk of cheese" and "small bag rocket" start with an amount. */
  startsWithAmount() {
    let at = 0;
    while (BULLETS.has(this.word(at)) || MODIFIERS.has(this.word(at))) at += 1;
    const unit = this.unit(at);
    if (/^\p{L}/u.test(this.word(at)) && this.word(at + 1) === "of") {
      // "Hearts of palm", "bread of your choice"
      const named = ["cream", "heart", "hearts"].includes(this.word(at));
      const chosen = ["choice", "your", "any"].includes(this.word(at + 2));
      return !named && !chosen;
    }
    const packed = unit
      ? CONTAINERS.has(unit.unit)
      : ["loaf", "loaves"].includes(this.word(at));
    return packed && /^\p{L}/u.test(this.word(unit?.next ?? at + 1));
  }

  /** "bunch of parsley" and "can black beans" count a food. */
  countsFood(at: number) {
    if (this.word(at) === "of") return true;
    const found = this.phrase(at);
    if (!found.length) return false;
    const { end } = this.tokens[found.at(-1)!];
    const rest = this.text.slice(this.tokens[at].at, end);
    return parseIngredient(rest).foods.some((food) => food.foodId);
  }

  /** Whether a catalog name that can be counted starts here. */
  noun(at: number) {
    const name: string[] = [];
    for (let next = at; next < at + 6 && this.tokens[next]; next += 1) {
      if (this.word(next) === "-") continue;
      name.push(this.word(next));
      const joined = name.join(" ");
      if (PLURAL.has(joined) || SINGULAR.has(joined)) return true;
    }
    return false;
  }
}

const VOLUME: Partial<Record<Unit, number>> = {
  tsp: 1,
  tbsp: 3,
  "fl-oz": 6,
  cup: 48,
  stick: 24,
  pint: 96,
  quart: 192,
  gallon: 768,
  ml: 0.2029,
  l: 202.9,
};
const WEIGHT: Partial<Record<Unit, number>> = {
  oz: 1,
  lb: 16,
  stick: 4,
  g: 0.035274,
  kg: 35.274,
};

/** False if two measures of one amount don't come to about the same. */
function equivalent(main: Amount[], other: Amount) {
  // A range needs a range beside it.
  if (same(main[0].min, main[0].max) !== same(other.min, other.max)) {
    return false;
  }
  const size = (list: Amount[], table: Partial<Record<Unit, number>>) =>
    list.every((a) => a.unit && a.unit.unit in table)
      ? list.reduce(
          (sum, a) => sum + (num(a.min) + num(a.max)) * table[a.unit!.unit]!,
          0,
        )
      : null;
  for (const table of [VOLUME, WEIGHT]) {
    const [first, second] = [size(main, table), size([other], table)];
    if (first !== null && second !== null) {
      return second > first * 0.85 && second < first * 1.18;
    }
  }
  // A cup of food weighs somewhere from half an ounce to a pound. "2 tbsp
  // tomato paste (6 oz)" is the size of the can.
  const teaspoons = size(main, VOLUME) ?? size([other], VOLUME);
  const ounces = size(main, WEIGHT) ?? size([other], WEIGHT);
  if (teaspoons === null || ounces === null) return true;
  const perCup = (ounces * 48) / teaspoons;
  return perCup >= 0.5 && perCup <= 16;
}

/** The other amounts on a line, and how the reader should see them. */
type Rest = {
  scaled: Amount[];
  /** A second measure of the first amount, which the reader calls its size. */
  equivalents: Amount[];
  sizes: Amount[];
};

/** "(14 oz)" stays, "(450 g)" beside a pound scales, and others are unclear. */
function readBracket(
  line: Line,
  open: number,
  close: number,
  primary: Primary | null,
  rest: Rest,
) {
  let at = open + 1;
  const about = ["about", "approximately"].includes(line.word(at));
  if (about) at += 1;
  const read = line.range(at);
  if (!read) return;
  const unit = line.unit(read.next + (line.word(read.next) === "-" ? 1 : 0));
  if (!unit || !(MEASURES.has(unit.unit) || unit.unit === "stick")) return;
  const amount = { ...read, numberNext: read.next, unit };
  let end = unit.next;
  const total = line.word(end) === "total";
  const each = line.word(end) === "each";
  if (total || each) end += 1;
  if (line.word(end) === ".") end += 1;
  if (end !== close) return;

  const accept = (scale: boolean) => {
    line.claim(open + 1, close);
    rest.sizes.push(amount);
    if (scale) rest.scaled.push(amount);
  };
  if (each) return accept(false);
  if (total) return accept(true);
  if (!primary) return;

  const main = primary.unit?.unit ?? null;
  if (main && (MEASURES.has(main) || main === "stick")) {
    if (equivalent([primary, ...primary.plus], amount)) {
      rest.equivalents.push(amount);
      accept(true);
    }
    return;
  }
  // A count: the bracket has to say how big each one is, as in "2 (16 oz)
  // packages". "2 packages (16 oz)" may be the total.
  const many = num(primary.max) > 1;
  const one = num(primary.min) === 1 && !many;
  const container = main && CONTAINERS.has(main);
  if (container && one && open === primary.unit!.next) return accept(false);
  if (open !== primary.numberNext) return;
  // So may "4 (about 2 lb) thighs".
  const follows = line.unit(close + 1)?.unit;
  if (many && about && !(follows && CONTAINERS.has(follows))) return;
  accept(false);
}

/** Everything after the first amount. */
function readRest(line: Line, primary: Primary | null): Rest {
  const rest: Rest = { scaled: [], equivalents: [], sizes: [] };
  let at = 0;
  while (at < line.tokens.length) {
    const word = line.word(at);
    if (word === "(" || word === "[") {
      const close = line.closing(at);
      if (close !== null && !line.plus(at + 1)) {
        readBracket(line, at, close, primary, rest);
        at = close + 1;
        continue;
      }
    }
    if (line.claimed.has(at)) {
      at += 1;
      continue;
    }
    const more = line.plus(at);
    if (more) {
      const { amounts, next } = line.chain(more.next);
      const all = [more, ...amounts];
      rest.scaled.push(...all);
      line.claim(at, next);
      at = next;
      continue;
    }
    const read = line.range(at);
    const unit =
      read && line.unit(read.next + (line.word(read.next) === "-" ? 1 : 0));
    if (unit) {
      const amount = { ...read, numberNext: read.next, unit };
      if (line.word(unit.next) === "total") {
        line.claim(at, unit.next + 1);
        rest.scaled.push(amount);
        rest.sizes.push(amount);
      } else if (
        // ", about 6 oz each"
        line.word(unit.next) === "each" &&
        (unit.unit in WEIGHT || unit.unit === "ml") &&
        [",", "about"].includes(line.word(at - 1))
      ) {
        line.claim(at, unit.next + 1);
        rest.sizes.push(amount);
      }
    }
    at += 1;
  }
  return rest;
}

/** "with a fork" and "into a small dice" name no ingredient. */
function namesTool(line: Line, a: number, from: number) {
  const name: string[] = [];
  const shaped = ["to", "into", "on"].includes(line.word(a - 1));
  for (let at = from; at < from + 6; at += 1) {
    const word = line.word(at);
    if (word === "-") continue;
    if (/^(?:|[,;().]|of|in|on|with|and|or|into|to|for|from)$/.test(word))
      break;
    // "a box grater"
    if (word !== "box" && line.unit(at)) break;
    name.push(word);
    const found = TOOLS.has(word) || (shaped && SHAPES.has(word));
    // "a bowl of rice" and "a tomato paste" are food.
    if (found && line.word(at + 1) !== "of") {
      return !name.some((_, i) => matchFood(name.slice(i).join(" ")));
    }
  }
  return false;
}

/**
 * Whether nothing is left that could be an amount. `counted` is the word the
 * first amount counts.
 */
function accountedFor(line: Line, scales: boolean, counted: number) {
  return line.tokens.every((_, at) => {
    if (line.claimed.has(at)) return true;
    const word = line.word(at);
    const before = line.word(at - 1);
    if (DIGITS.test(word) || VAGUE.has(word) || PIECES.has(word)) return false;
    if (/^an?$/.test(word)) {
      let next = at + 1;
      while (MODIFIERS.has(line.word(next)) || line.word(next) === "extra") {
        next += 1;
      }
      if (["little", "bit"].includes(line.word(next))) return true;
      if (namesTool(line, at, next)) return true;
      // Beside a scaled amount, "a" is one more that wouldn't be. Elsewhere
      // it counts in "parsley, a bunch" or "a squeeze of lemon".
      return !(
        scales ||
        CLAUSE_STARTS.has(before) ||
        line.unit(next) ||
        line.word(next + 1) === "of"
      );
    }
    // "plus yolk" is one more that wouldn't be scaled.
    if (scales && (word === "plus" || word === "+")) {
      return UNMEASURED.has(line.word(at + 1));
    }
    if (COUNTING.has(word)) {
      // "cut in half", "sliced into half moons"
      const shape = /^(?:half|quarters?|thirds)$/.test(word);
      const cut = before === "in" || before === "into";
      return shape && (cut || line.word(at + 1) === "moons");
    }
    // "1 cup minus 2 tbsp", "less a little"
    if (scales && word === "minus") return false;
    if (scales && word === "less" && /^an?$/.test(line.word(at + 1))) {
      return false;
    }
    // A rate: "1 tbsp for each sandwich".
    if (scales && (word === "per" || word === "every")) return false;
    if (scales && word === "each" && before === "for") return false;
    const read = line.unit(at);
    if (read) {
      const { unit, next } = read;
      if (MEASURES.has(unit) || unit === "pinch" || unit === "dash") {
        return false;
      }
      // Not "cinnamon sticks", or "can reserved".
      return !line.countsFood(next);
    }
    if (DABS.has(word)) return line.word(at + 1) !== "of";
    // "sleeve of saltines" and "block feta", but not "New York strip steak".
    if (COUNT_WORDS.has(word) && at !== counted) {
      return NAMED_BY.has(line.word(at + 1)) || !line.countsFood(at + 1);
    }
    return true;
  });
}

const agrees = (read: Amount, parsed: Quantity) =>
  Math.abs(num(read.min) - parsed.amount.min) < 1e-9 &&
  Math.abs(num(read.max) - parsed.amount.max) < 1e-9 &&
  (read.unit?.unit ?? null) === parsed.unit;

/** "2 garlic cloves" counts cloves, though the word comes with the food. */
function suffixUnit(primary: Primary, parsed: ParsedLine): Unit | null {
  const unit = parsed.quantity?.unit;
  return !primary.unit &&
    (unit === "clove" || unit === "stalk" || unit === "slice")
    ? unit
    : null;
}

function agreesWithReader(
  parsed: ParsedLine,
  primary: Primary | null,
  rest: Rest,
) {
  if (!primary !== !parsed.quantity) return false;
  if (primary) {
    const suffix = suffixUnit(primary, parsed);
    const unit = suffix ? { unit: suffix, from: 0, next: 0 } : primary.unit;
    if (!agrees({ ...primary, unit }, parsed.quantity!)) return false;
  }
  const extras = [...(primary?.plus ?? []), ...rest.scaled];
  for (const extra of parsed.extra) {
    const at = extras.findIndex((amount) => agrees(amount, extra));
    if (at < 0) return false;
    extras.splice(at, 1);
  }
  // Every "plus" that is added to the first amount has to be one of them.
  if (primary?.plus.some((amount) => extras.includes(amount))) return false;
  const { size } = parsed;
  if (size && !rest.sizes.some((amount) => agrees(amount, size))) {
    // A loose size, such as "15-ounce", is read with the count.
    if (!primary?.loose) return false;
  }
  return rest.equivalents.every((amount) => size && agrees(amount, size));
}

// Full words as [one, more]. Anything else the author wrote is an abbreviation.
const FULL: Partial<Record<Unit, [string, string]>> = {
  tsp: ["teaspoon", "teaspoons"],
  tbsp: ["tablespoon", "tablespoons"],
  cup: ["cup", "cups"],
  pint: ["pint", "pints"],
  quart: ["quart", "quarts"],
  gallon: ["gallon", "gallons"],
  ml: ["milliliter", "milliliters"],
  l: ["liter", "liters"],
  oz: ["ounce", "ounces"],
  lb: ["pound", "pounds"],
  g: ["gram", "grams"],
  kg: ["kilogram", "kilograms"],
  can: ["can", "cans"],
  jar: ["jar", "jars"],
  packet: ["packet", "packets"],
  package: ["package", "packages"],
  bag: ["bag", "bags"],
  box: ["box", "boxes"],
  bottle: ["bottle", "bottles"],
  stick: ["stick", "sticks"],
  clove: ["clove", "cloves"],
  slice: ["slice", "slices"],
  head: ["head", "heads"],
  bunch: ["bunch", "bunches"],
  sprig: ["sprig", "sprigs"],
  stalk: ["stalk", "stalks"],
  pinch: ["pinch", "pinches"],
  dash: ["dash", "dashes"],
};
const SHORT: Partial<Record<Unit, string>> = {
  "fl-oz": "fl oz",
  pint: "pt",
  quart: "qt",
  gallon: "gal",
  packet: "pkt",
  package: "pkg",
};
const SPELLED_OUT = new Set(
  Object.entries(FULL).flatMap(([unit, forms]) => [
    ...forms,
    ...(unit === "l" ? ["litre", "litres"] : []),
  ]),
);

function unitWord(unit: Unit, plural: boolean, author: string) {
  // "cup" is never abbreviated, and an author's cups don't make "tablespoons".
  const full =
    unit === "cup" || (SPELLED_OUT.has(author) && !/^cups?$/.test(author));
  if (!full) return SHORT[unit] ?? unit;
  const word = FULL[unit]![plural ? 1 : 0];
  return author.startsWith("litre") ? word.replace("liter", "litre") : word;
}

type Edit = { at: number; end: number; text: string };

/** "ONION" becomes "ONIONS". */
const inCapitalsOf = (author: string, word: string) =>
  /^(?:\P{Ll}*\p{Lu}){2}\P{Ll}*$/u.test(author) ? word.toUpperCase() : word;

/** The edit that turns `word`, at this token, into `other`. */
function respell(line: Line, at: number, other: string): Edit[] {
  const word = line.word(at);
  if (word === other) return [];
  let shared = 0;
  while (word[shared] && word[shared] === other[shared]) shared += 1;
  const { at: start, end } = line.tokens[at];
  const text = inCapitalsOf(line.text.slice(start, end), other.slice(shared));
  return [{ at: end - (word.length - shared), end, text }];
}

/** The edits that turn one amount into its new size. Null if it can't be. */
function rewrite(
  line: Line,
  amount: Amount,
  factor: Rat,
  {
    plus = [],
    modified = false,
    suffix = null,
  }: { plus?: Amount[]; modified?: boolean; suffix?: Unit | null } = {},
): { edits: Edit[]; measured: Measured } | null {
  const { unit, min, max } = amount;
  const scale = (value: Rat) => times(value, factor);
  let measured: Measured | null;
  if (plus.length) {
    const parts = [amount, ...plus];
    if (parts.some((p) => !p.unit || !same(p.min, p.max))) return null;
    const tsp = inTeaspoons(
      parts.map((p) => ({ value: scale(p.min), unit: p.unit!.unit })),
    );
    measured = tsp && measure(tsp, tsp, "tsp");
  } else {
    measured = measure(scale(min), scale(max), unit?.unit ?? suffix, modified);
  }
  if (!measured) return null;

  const { terms, approx, pinch } = measured;
  const [first] = terms;
  const here = unit?.unit ?? suffix;
  const unchanged =
    !approx &&
    !plus.length &&
    !pinch &&
    terms.length === 1 &&
    first.unit === here &&
    same(first.min, min) &&
    same(first.max, max);
  if (unchanged) return { edits: [], measured };

  const { tokens, text } = line;
  const { numberNext } = amount;
  const numbered = numberNext > amount.from;
  const start = tokens[amount.from].at;
  const end = numbered ? tokens[numberNext - 1].end : start;

  const write = (value: Rat, inUnit: Unit | null) =>
    isMetric(inUnit) ? String(num(value)) : writeFraction(value);
  const count = (term: (typeof terms)[number]) => {
    const low = write(term.min, term.unit);
    const high = write(term.max, term.unit);
    if (low === high) return low;
    // Keep the author's "-" or "to", and its spaces.
    const { joiner } = amount;
    if (joiner === undefined) return `${low}-${high}`;
    const between = text.slice(tokens[joiner - 1].end, tokens[joiner + 1].at);
    return `${low}${between}${high}`;
  };
  const named = (term: (typeof terms)[number]) => {
    const plural = num(term.max) > 1;
    const word = line.word(unit!.from);
    const keep =
      term.unit === unit!.unit &&
      plural === num(max) > 1 &&
      (term.unit !== "cup" || word.startsWith("cup"));
    const written = text.slice(
      tokens[unit!.from].at,
      tokens[unit!.next - 1].end,
    );
    return keep
      ? written
      : inCapitalsOf(written, unitWord(term.unit!, plural, word));
  };
  const about =
    approx && !["about", "approximately"].includes(line.word(amount.from - 1))
      ? "about "
      : "";
  // "Half a lemon" becomes "About ...", with its capital.
  const opening = (words: string) =>
    /^\p{Lu}/u.test(text.slice(start)) && /^\p{L}/u.test(words)
      ? words[0].toUpperCase() + words.slice(1)
      : words;
  const replace = (to: number, words: string) => [
    { at: start, end: to, text: opening(words) },
  ];

  const lastUnit = (plus.at(-1) ?? amount).unit;
  const unitEnd = lastUnit ? tokens[lastUnit.next - 1].end : end;
  // The unit has moved if anything but a space is between it and its number.
  const apart =
    !!unit && numbered && /\S/.test(text.slice(end, tokens[unit.from].at));

  if (pinch) {
    if (apart) return null;
    const next = line.word(lastUnit?.next ?? numberNext);
    const of = /^\p{L}/u.test(next) && next !== "of" ? " of" : "";
    return { edits: replace(unitEnd, `a pinch${of}`), measured };
  }
  if (!unit) {
    return { edits: replace(end, about + count(first)), measured };
  }
  if (plus.length || terms.length > 1 || first.unit !== unit.unit) {
    if (apart) return null;
    const written = terms.map((term) => `${count(term)} ${named(term)}`);
    return {
      edits: replace(unitEnd, about + written.join(" plus ")),
      measured,
    };
  }
  const word = named(first);
  if (!numbered) {
    const one = num(first.max) === num(max);
    return {
      edits: one ? [] : replace(unitEnd, `${about}${count(first)} ${word}`),
      measured,
    };
  }
  const edits = replace(end, about + count(first));
  const unitStart = tokens[unit.from].at;
  // "8oz" stays together, but "1/2oz" needs its space.
  if (end === unitStart && /\//.test(edits[0].text)) edits[0].text += " ";
  edits.push({ at: unitStart, end: tokens[unit.next - 1].end, text: word });
  return { edits, measured };
}

/** "1 large onion" becomes "2 large onions". Only catalog names change. */
function renameFoods(
  line: Line,
  primary: Primary,
  parsed: ParsedLine,
  plural: boolean,
): Edit[] {
  // The words after the amount, leaving out brackets.
  const head: number[] = [];
  for (let at = primary.next; at < line.tokens.length; at += 1) {
    const word = line.word(at);
    if (word === ";" || word === "plus") break;
    if (word === "(" || word === "[") {
      at = line.closing(at) ?? line.tokens.length;
    } else if (word !== "-") head.push(at);
  }

  const edits: Edit[] = [];
  for (const food of parsed.foods) {
    if (!food.foodId) continue;
    const name = food.text.split(" ");
    const start = head.findIndex((_, from) =>
      name.every((word, i) => line.word(head[from + i] ?? -1) === word),
    );
    const other = (plural ? PLURAL : SINGULAR).get(food.text)?.split(" ");
    if (start < 0 || !other) continue;
    other.forEach((word, i) => {
      edits.push(...respell(line, head[start + i], word));
    });
  }
  return edits;
}

/** Whether the word here counts what follows, as in "2 sleeves crackers". */
function countsThings(line: Line, at: number) {
  const ahead: string[] = [];
  for (let next = at + 1; next < at + 4; next += 1) {
    if (["", ",", ";", "(", "for"].includes(line.word(next))) break;
    ahead.push(line.word(next));
  }
  if (!ahead.length || ahead[0] === "of") return true;
  if (NAMED_BY.has(ahead[0])) return false;
  return ahead.some(
    (first, from) =>
      PASTRY.has(first) ||
      ahead.slice(from).some((_, to) => {
        return matchFood(ahead.slice(from, from + to + 1).join(" "));
      }),
  );
}

/** Makes the count word right after the amount agree with it. */
function countWord(line: Line, at: number, plural: boolean): Edit[] {
  const forms = COUNT_WORDS.get(line.word(at));
  return forms && countsThings(line, at)
    ? respell(line, at, forms[plural ? 1 : 0])
    : [];
}

/** Where the eggs are, whatever describes them: "3 free-range eggs". */
function findEggs(line: Line, from: number) {
  for (let at = from; at < from + 6; at += 1) {
    const word = line.word(at);
    if (["", ",", ";", "(", "of", "with", "plus"].includes(word)) break;
    if (word === "eggs") return at;
    if (word === "egg" && AFTER_EGGS.has(line.word(at + 1))) return at;
  }
  return null;
}

function apply(text: string, edits: Edit[]) {
  return edits
    .toSorted((a, b) => b.at - a.at || b.end - a.end)
    .reduce(
      (out, edit) => out.slice(0, edit.at) + edit.text + out.slice(edit.end),
      text,
    );
}

const isFactor = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= 100;

/**
 * "500g / 1 lb" is scaled as "500g (1 lb)", which changes both or neither, and
 * written back with its own separator.
 */
function scaleTwoAmounts(
  two: TwoAmounts,
  to: number,
  from: number,
): Scaled | null {
  const { before, first, separator, second, rest } = two;
  const result = scaleLine(`${before}${first} (${second})${rest}`, to, from);
  if (result.status !== "scaled") return null;
  // Neither amount has a bracket in it, so these are the ones put there.
  const open = result.text.indexOf(" (");
  const close = result.text.indexOf(")", open);
  const amounts = [
    result.text.slice(0, open),
    result.text.slice(open + 2, close),
  ];
  // "250g/1/2 lb" is hard to read.
  const apart = amounts.some((amount) => amount.includes("/"));
  const text =
    amounts.join(apart ? ` ${separator.trim()} ` : separator) +
    result.text.slice(close + 1);
  // "2 tbsp plus 2 tsp / 40 ml" wouldn't read as one amount again.
  return twoAmounts(text) ? { ...result, text } : null;
}

/** The line for `to` servings of a recipe written for `from`. */
export function scaleLine(text: string, to: number, from: number): Scaled {
  const unchanged = (status: Scaled["status"]): Scaled => ({
    text,
    status,
    halfEgg: false,
  });
  if (!isFactor(to) || !isFactor(from)) {
    return unchanged("not-changed");
  }
  if (to === from) return unchanged("same");
  if (text.length > LIMIT || UNREADABLE.test(text)) {
    return unchanged("not-changed");
  }

  const two = twoAmounts(text);
  if (two) {
    // "400g / 14oz can" says the size of the can, which doesn't change.
    const scaled = two.container ? null : scaleTwoAmounts(two, to, from);
    return scaled ?? unchanged("not-changed");
  }

  // "2 9-inch pie crust" is read, and written, as "2 (9-inch) pie crust".
  const bracketed = text.replace(/^(\d+ )(\d+-inch)(?= )/, "$1($2)");
  if (bracketed !== text) {
    const result = scaleLine(bracketed, to, from);
    return result.status === "scaled" ? result : unchanged(result.status);
  }

  const line = new Line(text);
  // "For the sauce:" is a heading.
  const heading =
    text.trimEnd().endsWith(":") &&
    !line.tokens.some(({ word }) => DIGITS.test(word) || COUNTING.has(word));
  if (heading) return unchanged("same");

  line.claimFixed();
  const primary = line.primary();
  const rest = readRest(line, primary);
  const scales = !!primary || rest.scaled.length > 0;
  // "8 oz (225g) block cream cheese": the word after any bracket.
  let counted = primary?.next ?? -1;
  while (line.word(counted) === "(") {
    counted = (line.closing(counted) ?? line.tokens.length) + 1;
  }
  const parsed = parseIngredient(text);
  if (
    !accountedFor(line, scales, counted) ||
    !agreesWithReader(parsed, primary, rest)
  ) {
    return unchanged("not-changed");
  }
  if (!scales) {
    if (line.startsWithAmount()) return unchanged("not-changed");
    // "Fresh ginger (1-inch)" and "Salmon (6 oz each)" want more, and there is
    // nothing here to give it to.
    const cut = line.tokens.some(({ word }) => CUT_OR_PAN.has(word));
    const wanting = rest.sizes.length > 0 || (line.lengths && !cut);
    return unchanged(wanting ? "not-changed" : "same");
  }

  const factor = rat(to, from);
  const edits: Edit[] = [];
  let halfEgg = false;
  /** The first amount, when it comes out as one measure. */
  let main: Term | null = null;

  if (primary) {
    // "2nd" and "4x" aren't amounts.
    const last = primary.numberNext - 1;
    if (
      line.glued(last) &&
      /^\p{L}/u.test(line.word(last + 1)) &&
      !line.unit(last + 1)
    ) {
      return unchanged("not-changed");
    }
    // "1/2 of an onion" would become "1 of an onion".
    const follows = line.word(primary.numberNext);
    if (!primary.unit && ["of", "a", "an", "the"].includes(follows)) {
      return unchanged("not-changed");
    }
    // "400 g tin" is how big the tin is.
    const measured = primary.unit && MEASURES.has(primary.unit.unit);
    if (measured && line.tokens.some(({ word }) => PACKS.has(word))) {
      return unchanged("not-changed");
    }
    const suffix = suffixUnit(primary, parsed);
    const done = rewrite(line, primary, factor, { ...primary, suffix });
    if (!done) return unchanged("not-changed");
    edits.push(...done.edits);

    const [term, second] = done.measured.terms;
    if (!second) main = term;
    const plural = num(term.max) > 1;
    const eggs = primary.unit ? null : findEggs(line, primary.next);
    if (done.edits.length) {
      if (!primary.unit) {
        const renamed = renameFoods(line, primary, parsed, plural);
        edits.push(...renamed);
        // "2 sleeves crackers", "2 egg for egg wash"
        const more = countWord(line, primary.next, plural);
        if (eggs !== null) {
          more.push(...respell(line, eggs, plural ? "eggs" : "egg"));
        }
        const done = new Set(renamed.map((edit) => edit.end));
        edits.push(...more.filter((edit) => !done.has(edit.end)));
      }
      if (primary.loose) {
        const { from: first, next } = primary.loose;
        const { at } = line.tokens[first];
        const { end } = line.tokens[next - 1];
        edits.push({ at, end: at, text: "(" }, { at: end, end, text: ")" });
      }
    }
    const egg =
      eggs !== null ||
      (!primary.unit && parsed.foods.some((food) => food.foodId === "egg"));
    halfEgg = egg && (term.min.d === 2 || term.max.d === 2);
  }

  for (const amount of rest.scaled) {
    const done = rewrite(line, amount, factor);
    if (!done) return unchanged("not-changed");
    // "2 cups (2 cups) broth" helps nobody.
    const [term, second] = done.measured.terms;
    const repeated =
      main &&
      !second &&
      rest.equivalents.includes(amount) &&
      term.unit === main.unit &&
      same(term.min, main.min);
    if (repeated) return unchanged("not-changed");
    edits.push(...done.edits);
  }

  const out = apply(text, edits);
  // The food must read as it did, and the amount must still be one: "1 1/4
  // american cheese" isn't.
  const after = parseIngredient(out);
  const ids = (line: ParsedLine) => line.foods.map((f) => f.foodId).join();
  if (ids(after) !== ids(parsed) || !after.quantity !== !parsed.quantity) {
    return unchanged("not-changed");
  }
  return { text: out, status: "scaled", halfEgg };
}
