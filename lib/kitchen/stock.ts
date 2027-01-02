// What the kitchen has for a recipe's ingredient lines (ADR 0002, 0003). Pure:
// pass it the rows. The Fridge and Pantry never say how much, so "have" may
// still be too little. None of this is about allergies.

import { isHeading, isOptional } from "../allergy/check";
import { getFood, matchFood, parseIngredient } from "../ingredients";
import type { FoodId } from "../ingredients/foods";
import type { ParsedLine } from "../ingredients/types";
import { CONTAINERS } from "../ingredients/units";
import { groupOf, standsIn, STAPLES } from "./counts-as";
import { showAmount } from "./freezer";
import type { Level } from "./items";

export type State = "have" | "low" | "buy";
export type Group = "everything" | "few" | "rest";

type Amount = { quantity: number; unit: string | null };
/** What's held of one food: the levels on the shelves, and each freezing. */
type Held = { levels: Set<Level>; frozen: Amount[] };
export type Kitchen = ReadonlyMap<FoodId, Held>;

/** Where a food is had: the shelf rows of `foods` at a level, or their freezings. */
export type From = { at: "have" | "low" | "freezer"; foods: FoodId[] };

/** One food a line asks for, and how the kitchen has it. */
export type Food = {
  food: FoodId;
  state: State;
  /** What we have in its place, when we don't have the food itself. */
  stoodIn: FoodId[];
  /** The frozen amounts it's had as. */
  frozen?: Amount[];
  /** What's frozen, when that isn't as much as the line needs. */
  short?: Amount[];
  /** Left out when no row of the kitchen is what it's had as. */
  from?: From;
};
export type Line =
  /** A line Picnic can't fully read, with a short form of it. */
  | { state: "check"; optional: boolean; words: string }
  /**
   * `foods` is the one taken of a choice, or all of a pair. `need` is what the
   * line asks for, when it's one amount.
   */
  | {
      state: State;
      optional: boolean;
      and: boolean;
      foods: Food[];
      need?: Need;
    };

export type RecipeStock = { group: Group; get: FoodId[]; check: string[] };

/**
 * The rows of all three places by food, or nothing when every place is empty. A
 * name Picnic doesn't know counts for no food.
 */
export function readKitchen(
  shelves: readonly { name: string; level: Level }[],
  freezer: readonly ({ name: string } & Amount)[],
): Kitchen | undefined {
  if (!freezer.length && shelves.every((row) => row.level === "out")) return;
  return foodsHeld(shelves, freezer);
}

/** The same rows by food, also when every one of them is out. */
export function foodsHeld(
  shelves: readonly { name: string; level: Level }[],
  freezer: readonly ({ name: string } & Amount)[],
): Kitchen {
  const kitchen = new Map<FoodId, Held>();
  const held = (name: string) => {
    const food = matchFood(name)?.id as FoodId | undefined;
    if (!food) return;
    const entry = kitchen.get(food) ?? { levels: new Set(), frozen: [] };
    kitchen.set(food, entry);
    return entry;
  };
  for (const { name, level } of shelves) held(name)?.levels.add(level);
  for (const { name, quantity, unit } of freezer) {
    held(name)?.frozen.push({ quantity, unit });
  }
  return kitchen;
}

export const ALWAYS = new Set<FoodId>(["water", "ice"]);
const OUNCES: Record<string, number> = {
  oz: 1,
  lb: 16,
  g: 1 / 28.35,
  kg: 1000 / 28.35,
};
// Recipes call 500 g a pound, so a metric line can come up a tenth short.
const METRIC_SLACK = 0.9;

/** What a line asks for, when it's one amount. A range needs its low end. */
type Need = { quantity: number; unit: string | null };

/** An amount in another unit, when the two add up. */
export function inUnit({ quantity, unit }: Amount, to: string | null) {
  if (unit === to) return quantity;
  if (unit && to && OUNCES[unit] && OUNCES[to]) {
    return (quantity * OUNCES[unit]) / OUNCES[to];
  }
}

/** False when any freezing can't be compared with what's needed. */
export function isShort(frozen: Amount[], need: Need) {
  let total = 0;
  for (const row of frozen) {
    const quantity = inUnit(row, need.unit);
    if (quantity === undefined) return false;
    total += quantity;
  }
  const slack = need.unit === "g" || need.unit === "kg" ? METRIC_SLACK : 1;
  return total < need.quantity * slack - 1e-9;
}

/** One amount for each unit, in the order first seen. */
export function addUp(frozen: Amount[]): Amount[] {
  const totals = new Map<string | null, number>();
  for (const { quantity, unit } of frozen) {
    totals.set(unit, (totals.get(unit) ?? 0) + quantity);
  }
  // Rounded past the noise of adding, so thirds still read as thirds.
  return [...totals].map(([unit, total]) => ({
    unit,
    quantity: Number(total.toFixed(10)),
  }));
}

function stockOfFood(kitchen: Kitchen, food: FoodId, need?: Need): Food {
  const had = (state: State, rest: Partial<Food> = {}): Food => ({
    food,
    state,
    stoodIn: [],
    ...rest,
  });
  if (ALWAYS.has(food)) return had("have");
  const others = standsIn(food);
  const all = [food, ...others];
  const at = (id: FoodId, level: Level) => kitchen.get(id)?.levels.has(level);

  if (at(food, "have")) {
    return had("have", { from: { at: "have", foods: [food] } });
  }
  const stoodIn = others.filter((id) => at(id, "have"));
  if (stoodIn.length) {
    return had("have", { stoodIn, from: { at: "have", foods: stoodIn } });
  }

  const iced = all.filter((id) => kitchen.get(id)?.frozen.length);
  let short: Amount[] | undefined;
  if (iced.length) {
    const rows = iced.flatMap((id) => kitchen.get(id)!.frozen);
    if (!need || !isShort(rows, need)) {
      return had("have", {
        stoodIn: iced.includes(food) ? [] : iced,
        frozen: addUp(rows),
        from: { at: "freezer", foods: iced },
      });
    }
    short = addUp(rows);
  }

  const low = all.filter((id) => at(id, "low"));
  if (low.length) {
    const foods = low.includes(food) ? [food] : low;
    return had("low", { short, from: { at: "low", foods } });
  }
  // A staple with a row of its own, or its group's, goes by that.
  if (STAPLES.has(food) && !groupOf(food).some((id) => kitchen.has(id))) {
    return had("have");
  }
  return had("buy", {
    short,
    from: short && { at: "freezer", foods: iced },
  });
}

// Reading a line is most of the cost of the Recipes list, which reads every
// recipe's on every visit. A line's text always reads the same.
const MOST_READ = 10_000;
const read = new Map<string, ParsedLine>();

export function readLine(text: string) {
  let parsed = read.get(text);
  if (!parsed) {
    parsed = parseIngredient(text);
    // The oldest goes first.
    if (read.size >= MOST_READ) read.delete(read.keys().next().value!);
    read.set(text, parsed);
  }
  return parsed;
}

const LONGEST_WORDS = 40;

/** The foods Picnic doesn't know, or the line itself, cut to a few words. */
function shortForm({ foods }: ParsedLine, text: string) {
  const unknown = foods.flatMap((food) => (food.foodId ? [] : [food.text]));
  const words = unknown.join(", ") || text.trim();
  if (words.length <= LONGEST_WORDS) return words;
  const cut = words.slice(0, LONGEST_WORDS + 1);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > 0 ? space : LONGEST_WORDS)}…`;
}

const RANK: Record<State, number> = { have: 0, low: 1, buy: 2 };
// Among what we have, the one with nothing to say about it comes first.
const choiceRank = (one: Food) =>
  RANK[one.state] * 2 + Number(one.stoodIn.length > 0 || !!one.frozen);

/**
 * How the kitchen stands for one line, as shown: its amounts are compared with
 * the freezer's. Nothing for a heading.
 */
export function lineStock(kitchen: Kitchen, text: string): Line | undefined {
  if (!text.trim() || isHeading(text)) return;
  const parsed = readLine(text);
  const { foods, join, quantity, extra, size, recognised } = parsed;
  const optional = isOptional(text);
  if (!recognised) {
    return { state: "check", optional, words: shortForm(parsed, text) };
  }

  // "2 lb beef and pork" doesn't say how much of each, and "2 (14 oz) cans" can
  // be frozen any way. The size in "2 lb (900 g)" only says it again.
  const sized = size && quantity?.unit && CONTAINERS.has(quantity.unit);
  const need =
    join !== "and" && quantity && !extra.length && !sized
      ? { quantity: quantity.amount.min, unit: quantity.unit }
      : undefined;
  const found = foods.map(({ foodId }) =>
    stockOfFood(kitchen, foodId as FoodId, need),
  );
  const taken =
    join === "or"
      ? [found.toSorted((a, b) => choiceRank(a) - choiceRank(b))[0]]
      : found;
  const state = taken.reduce<State>(
    (worst, one) => (RANK[one.state] > RANK[worst] ? one.state : worst),
    "have",
  );
  return { state, optional, and: join === "and", foods: taken, need };
}

/** "limes", "milk" */
export function foodName(id: FoodId) {
  const { name, plural = name } = getFood(id)!;
  return plural;
}

const AND = new Intl.ListFormat("en");
const amounts = (rows: Amount[]) =>
  AND.format(rows.map(({ quantity, unit }) => showAmount(quantity, unit)));
const names = (foods: readonly FoodId[]) =>
  AND.format([...new Set(foods)].map(foodName));
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** What's said under a line, if the state alone doesn't say it. */
export function stockNotes(line: Extract<Line, { state: State }>) {
  const { and, state, foods } = line;
  const notes: string[] = [];
  if (and && state !== "have") {
    for (const [wanted, word] of [
      ["buy", "Buy"],
      ["low", "Low"],
    ] as const) {
      const ids = foods.filter((one) => one.state === wanted);
      if (ids.length) {
        notes.push(`${word}: ${names(ids.map((one) => one.food))}.`);
      }
    }
  }
  for (const { food, stoodIn, frozen, short } of foods) {
    if (STAPLES.has(food) || ALWAYS.has(food)) continue;
    // With two foods on the line, an amount has to say which is meant.
    const say = (words: string) =>
      notes.push(and ? `${capital(foodName(food))}: ${words}` : capital(words));
    if (stoodIn.length) notes.push(`We have ${names(stoodIn)}.`);
    if (frozen) say(`${amounts(frozen)} in the freezer.`);
    if (short) say(`only ${amounts(short)} in the freezer.`);
  }
  // One food can stand in for both of a pair.
  return [...new Set(notes)];
}

/**
 * What a recipe, as its lines are shown, still needs: foods to get, each once,
 * and lines to check. Optional lines count for neither.
 */
export function recipeStock(
  kitchen: Kitchen,
  texts: readonly string[],
): RecipeStock {
  const lines = texts.flatMap((text) => lineStock(kitchen, text) ?? []);
  const needed = lines.filter((line) => !line.optional);
  const get = new Set(
    needed.flatMap((line) =>
      line.state === "check"
        ? []
        : line.foods
            .filter((one) => one.state !== "have")
            .map((one) => one.food),
    ),
  );
  const check = needed.flatMap((line) =>
    line.state === "check" ? [line.words] : [],
  );
  const count = get.size + check.length;
  const group =
    !lines.length || count > 2 ? "rest" : count ? "few" : "everything";
  return { group, get: [...get], check };
}

/** "Buy: limes, milk" and "Check: moon sauce", for a row of the Recipes list. */
export function toGetNotes({ get, check }: RecipeStock) {
  return [
    ...(get.length ? [`Buy: ${get.map(foodName).join(", ")}`] : []),
    ...(check.length ? [`Check: ${[...new Set(check)].join(", ")}`] : []),
  ];
}
