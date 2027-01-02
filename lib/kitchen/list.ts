// What the List asks for: what each dinner still needs and what comes out of the
// freezer for it (ADR 0002, 0003), which is also what the Week says to thaw.
// Pure: pass it the rows, the dinners with what was checked off for each, and the
// Extras. Which food a line is had as is lineStock's answer. None of this is
// about allergies.

import type { FrozenItem } from "../db/kitchen";
import { matchFood } from "../ingredients";
import type { FoodId } from "../ingredients/foods";
import { normalise } from "../ingredients/match";
import type { ParsedLine } from "../ingredients/types";
import { readAmount, readUnit } from "../ingredients/units";
import { measure, num, rat, TSP } from "../scale/amounts";
import { standsIn } from "./counts-as";
import { LEAST, showAmount } from "./freezer";
import type { Level } from "./items";
import { oldest, takeOldest, tidy, type Used } from "./left";
import {
  addUp,
  ALWAYS,
  foodName,
  foodsHeld,
  inUnit,
  isShort,
  lineStock,
  readLine,
  type Kitchen,
} from "./stock";

export type Amount = { quantity: number; unit: string | null };
/** An amount that was read, or one only as it was typed. */
export type Part = Amount | { typed: string };
/** What doesn't add up stays side by side, and `some` is more with no amount. */
export type Amounts = { parts: Part[]; some: boolean };

/**
 * A planned dinner, with its lines at the size we make it. `checked` is what has
 * been checked off for its night, with the amount bought.
 */
export type Dinner = {
  date: string;
  lines: readonly Used[];
  title: string;
  checked?: readonly { name: string; amount?: string | null }[];
};
export type Extra = { name: string; amount: string | null };

/** A food to buy, or a line Picnic can't fully read. */
export type Wanted = { food: FoodId; amounts: Amounts } | { check: string };
/** What's frozen of one unit, and whether any of it has gone to a dinner. */
export type Held = Amount & { drawn: boolean };
/** A need that can't be counted off what's frozen, so both are said. */
export type Unsure = {
  food: FoodId;
  /** What's left just before the first line in doubt, by the food it is */
  held: { food: FoodId; amounts: Held[] }[];
  /** What that line and the dinner's later ones for the food ask for */
  need: Amounts;
};
/** A frozen food a dinner uses. No parts when it can't be said how much. */
export type Thaw = { food: FoodId; amounts: Amounts };
export type Needs = {
  /** To buy or check, in the order met */
  foods: Wanted[];
  freezer: Unsure[];
  /** By the food that's frozen, which can be a stand-in, in the order met */
  thaw: Thaw[];
  /** Names of the optional foods we don't have */
  optional: string[];
  have: FoodId[];
  /** False when the recipe lists no ingredients, headings aside */
  listed: boolean;
};
/** A food that's on more than one plate. */
export type Total = { amounts: Amounts; dinners: string[]; extras: boolean };

const FAMILIES: Record<string, [family: string, size: number]> = {
  oz: ["us weight", 1],
  lb: ["us weight", 16],
  g: ["metric weight", 1],
  kg: ["metric weight", 1000],
  ml: ["metric volume", 1],
  l: ["metric volume", 1000],
  ...Object.fromEntries(
    Object.entries({ ...TSP, "fl-oz": 6 }).map(([unit, size]) => [
      unit,
      ["us volume", size],
    ]),
  ),
};

/** The two as one, in the larger unit, when they add up. */
function sumOf(a: Amount, b: Amount): Amount | undefined {
  if (a.unit === b.unit) {
    return { unit: a.unit, quantity: a.quantity + b.quantity };
  }
  const x = a.unit ? FAMILIES[a.unit] : undefined;
  const y = b.unit ? FAMILIES[b.unit] : undefined;
  if (!x || !y || x[0] !== y[0]) return;
  const quantity =
    (a.quantity * x[1] + b.quantity * y[1]) / Math.max(x[1], y[1]);
  return { unit: x[1] >= y[1] ? a.unit : b.unit, quantity };
}

/** What's left of `a` with `b` taken off, in a's unit, when the two compare. */
function lessOf(a: Amount, b: Amount): Amount | undefined {
  let quantity = b.quantity;
  if (a.unit !== b.unit) {
    const x = a.unit ? FAMILIES[a.unit] : undefined;
    const y = b.unit ? FAMILIES[b.unit] : undefined;
    if (!x || !y || x[0] !== y[0]) return;
    quantity = (quantity * y[1]) / x[1];
  }
  return { unit: a.unit, quantity: a.quantity - quantity };
}

function addPart(parts: Part[], next: Part) {
  if (!("typed" in next)) {
    for (const [i, part] of parts.entries()) {
      const sum = "typed" in part ? undefined : sumOf(part, next);
      if (sum) {
        parts[i] = sum;
        return;
      }
    }
  }
  parts.push(next);
}

const noAmounts = (): Amounts => ({ parts: [], some: false });

/** An empty `parts` adds a need with no amount. */
function addTo(amounts: Amounts, parts: readonly Part[], some = !parts.length) {
  for (const part of parts) addPart(amounts.parts, part);
  amounts.some ||= some;
}

/** Adds to the food's amounts, which start empty. */
function addAt(
  all: Map<FoodId, Amounts>,
  food: FoodId,
  parts: readonly Part[],
) {
  const amounts = all.get(food) ?? noAmounts();
  all.set(food, amounts);
  addTo(amounts, parts);
}

/** The amount, when it's just the one and nothing more. */
function onlyAmount({ parts, some }: Amounts = noAmounts()) {
  const [first] = parts;
  if (some || parts.length !== 1 || "typed" in first) return;
  return first;
}

const PLURALS: Record<string, string> = {
  pint: "pints",
  quart: "quarts",
  gallon: "gallons",
  can: "cans",
  jar: "jars",
  packet: "packets",
  package: "packages",
  box: "boxes",
  bottle: "bottles",
  stick: "sticks",
  clove: "cloves",
  slice: "slices",
  head: "heads",
  bunch: "bunches",
  sprig: "sprigs",
  stalk: "stalks",
  pinch: "pinches",
  dash: "dashes",
};

/**
 * A US volume that no one cup or spoon measures, as the two that do. When two
 * can't say it and it isn't a short fraction either, it's the next they can, so
 * it's never less than what's needed.
 */
function inMeasures(amount: Amount): Amount[] {
  const { quantity, unit } = amount;
  const [family, size] = FAMILIES[unit ?? ""] ?? [];
  if (family !== "us volume") return [amount];
  const tsp = quantity * size;
  const parts = (n: number, slack = 1e-6) =>
    Math.abs(n - Math.round(n)) < slack;
  // Every cup and spoon fraction is a whole number of these.
  const exact = parts(tsp * 24) ? Math.round(tsp * 24) : undefined;
  // Without the float noise, which writing it could round down.
  const clean = exact ? [{ unit, quantity: exact / (24 * size) }] : [amount];

  if (unit === "fl-oz") {
    if (parts(quantity * 4)) return clean;
  } else if (exact) {
    const own = rat(exact, 24 * size);
    if (measure(own, own, unit as "cup", true)) return clean;
  }
  /** The one or two cups and spoons that are exactly this. */
  const spoons = (value: ReturnType<typeof rat>) => {
    const found = measure(value, value, "tsp");
    if (!found || found.approx || found.pinch) return;
    return found.terms.map((term) => ({
      quantity: num(term.min),
      unit: term.unit,
    }));
  };
  const two = exact ? spoons(rat(exact, 24)) : undefined;
  if (two) return two;
  // As strict as `tidy`, which rounds anything else to two places.
  if ([1, 2, 3, 4, 8].some((n) => parts(quantity * n, 1e-9))) return clean;
  // Up by eighths of a teaspoon.
  const from = Math.ceil(tsp * 8 - 1e-6);
  for (let eighths = from; eighths < from + 100; eighths += 1) {
    const next = spoons(rat(eighths, 8));
    if (next) return next;
  }
  return [amount];
}

function writeOne({ quantity, unit }: Amount) {
  // Never a long decimal, and never nothing.
  const number = Math.max(LEAST, tidy(quantity));
  const word =
    unit === "fl-oz" ? "fl oz" : (number > 1 && PLURALS[unit ?? ""]) || unit;
  return showAmount(number, word);
}

/** "4", "2 cans" or "1 cup + 1 tbsp". */
export function writeAmount(amount: Amount) {
  return inMeasures(amount).map(writeOne).join(" + ");
}

/**
 * What's frozen, never as other measures: untouched, just as the Freezer writes
 * it, and once drawn from to the nearest hundredth.
 */
export function writeHeld({ quantity, unit, drawn }: Held) {
  return showAmount(drawn ? Math.max(LEAST, tidy(quantity)) : quantity, unit);
}

/** "1 can + 2 cups" or "2 + some". Nothing when there's no amount at all. */
export function writeAmounts({ parts, some }: Amounts) {
  const written = parts.map((part) =>
    "typed" in part ? part.typed : writeAmount(part),
  );
  if (some && written.length) written.push("some");
  return written.join(" + ");
}

/** The amounts of several needs as one. */
export function sumAmounts(all: readonly Amounts[]) {
  const sum = noAmounts();
  for (const { parts, some } of all) addTo(sum, parts, some);
  return sum;
}

/** Amounts as List lines keep them, added up where they can be. */
export function addWritten(written: readonly (string | null)[]) {
  // One alone stays just as it was written.
  if (written.length === 1) return written[0] ?? "";
  return writeAmounts(sumAmounts(written.map(readWritten)));
}

/** An amount as a List line keeps it, read back. */
function readWritten(written: string | null): Amounts {
  const words = written?.split(" + ") ?? [];
  const parts = words.filter((word) => word !== "some");
  const amounts = noAmounts();
  addTo(
    amounts,
    parts.flatMap(typedAmounts),
    !written || words.length > parts.length,
  );
  return amounts;
}

/** The food a line or a name is for, to match one with the other. */
export const lineKey = (name: string): string => matchFood(name)?.id ?? name;

/** What a line asks for, a range at its low end. "plus" counts as well. */
function lineAmounts({ quantity, extra }: ParsedLine) {
  const amounts = noAmounts();
  for (const one of [quantity, ...extra]) {
    if (one) {
      addPart(amounts.parts, { quantity: one.amount.min, unit: one.unit });
    }
  }
  return amounts.parts as Amount[];
}

/** What a dinner's line asks of each of its foods, when that can be said. */
const asksOf = ({ text, exact = true, each }: Used, and: boolean) =>
  // A line with two foods doesn't say how much of each, and one for each person
  // doesn't say how much in all.
  exact && !and && !each ? lineAmounts(readLine(text)) : [];

/**
 * The same as it's listed: "2 oz each" when that's for each person, which is
 * only words, so it's never added to a number or taken from the freezer.
 */
const listedOf = (used: Used, and: boolean): Part[] =>
  used.each
    ? asksOf({ ...used, each: false }, and).map((amount) => ({
        // No " + ", which a List line's amount is split on when read back.
        typed: `${writeAmount(amount).replaceAll(" + ", " and ")} each`,
      }))
    : asksOf(used, and);

/** An Extra's amount, typed by hand. */
function typedAmounts(typed: string | null): Part[] {
  if (!typed) return [];
  const words = normalise(typed).split(" ");
  const read = readAmount(words, 0);
  const unit = read && readUnit(words, read.next);
  return read && (unit?.next ?? read.next) === words.length
    ? [{ quantity: read.amount.min, unit: unit?.unit ?? null }]
    : [{ typed }];
}

type Freezing = {
  food: FoodId | undefined;
  unit: string | null;
  left: number;
  /** What it held before any dinner */
  had: number;
  /** Some of it goes to a dinner that can't say how much */
  unsure: boolean;
  /**
   * Of what's left, what a dinner thaws though its shelf says Have. Only the
   * thaw amounts go by it, as the List takes nothing for a food we have.
   */
  spoken: number;
};

/** What's frozen of these, by the food it is. */
function byFood(freezings: readonly Freezing[]): Unsure["held"] {
  return [...new Set(freezings.map((one) => one.food!))].map((food) => ({
    food,
    amounts: heldOf(freezings.filter((one) => one.food === food)),
  }));
}

function heldOf(freezings: readonly Freezing[]): Held[] {
  return [...new Set(freezings.map((one) => one.unit))].map((unit) => {
    const rows = freezings.filter((one) => one.unit === unit);
    const amounts = rows.map(({ left }) => ({ quantity: left, unit }));
    return {
      unit,
      // One alone isn't added up, so it reads just as in the Freezer.
      quantity: rows.length === 1 ? rows[0].left : addUp(amounts)[0].quantity,
      drawn: rows.some((one) => one.left !== one.had),
    };
  });
}

/** The kitchen as it stands while dinners take from the freezer, one by one. */
function stores(
  shelves: readonly { name: string; level: Level }[],
  freezer: readonly FrozenItem[],
) {
  const rows = freezer.toSorted(oldest);
  const freezings: Freezing[] = rows.map(({ name, unit, quantity }) => ({
    food: matchFood(name)?.id as FoodId | undefined,
    unit,
    left: quantity,
    had: quantity,
    unsure: false,
    spoken: 0,
  }));
  const kitchen = foodsHeld(shelves, rows);
  const held = (food: FoodId) =>
    freezings.filter((one) => one.food === food && one.left >= LEAST);

  return {
    kitchen,
    /** The freezings a food can be had from, oldest first. */
    iced(food: FoodId) {
      const foods = [food, ...standsIn(food)];
      return freezings.filter(
        (one) => one.food && foods.includes(one.food) && one.left >= LEAST,
      );
    },
    /**
     * Tells the kitchen what's left. A food whose freezings are used up stays in
     * it, so a staple that had one isn't taken to be there.
     */
    refresh(taken: readonly Freezing[]) {
      for (const { food } of taken) {
        kitchen.get(food!)!.frozen = held(food!).map(({ left, unit }) => ({
          quantity: left,
          unit,
        }));
      }
    },
  };
}

/**
 * What's still to thaw of each food checked off and on its shelf since: what the
 * dinner asks, less what was bought for it. That's all of it when the food was
 * only bought for others, as the freezer had enough for this one, and has no
 * amount when that can't be said. A food is left out when what was bought for it
 * covers the dinner or doesn't compare.
 */
function restsOf(
  { lines, checked = [] }: Dinner,
  checkedOff: ReadonlySet<string>,
  kitchen: Kitchen,
) {
  const rests = new Map<FoodId, Amount | undefined>();
  if (!checkedOff.size) return rests;
  const asked = new Map<FoodId, Amounts>();
  for (const used of lines) {
    const line = lineStock(kitchen, used.text);
    if (!line || line.state === "check" || line.optional) continue;
    for (const { food } of line.foods) {
      addAt(asked, food, asksOf(used, line.and));
    }
  }
  const own = new Map(
    checked.map(({ name, amount = null }) => [lineKey(name), amount]),
  );
  for (const key of checkedOff) {
    const food = key as FoodId;
    const levels = kitchen.get(food)?.levels;
    if (!levels?.has("have") && !levels?.has("low")) continue;
    const need = onlyAmount(asked.get(food));
    const amount = own.get(key);
    if (amount === undefined) {
      if (asked.has(food)) rests.set(food, need && { ...need });
      continue;
    }
    const bought = onlyAmount(readWritten(amount));
    const rest = need && bought && lessOf(need, bought);
    if (rest && rest.quantity >= LEAST) rests.set(food, rest);
  }
  return rests;
}

/**
 * Notes what a line brings out of the freezer, by the food that's frozen, with
 * no amount when it can't be counted. `rest` is all that's left to thaw of a
 * food bought for the dinner, and is counted down. It takes nothing from what's
 * frozen itself, but sets it aside when asked.
 */
function thawFrom(
  thaws: Map<FoodId, Amounts>,
  iced: readonly Freezing[],
  {
    need,
    rest,
    setAside = false,
  }: { need?: Amount; rest?: Amount; setAside?: boolean },
) {
  const open = iced.filter((one) => one.left - one.spoken >= LEAST);
  if (!open.length) return;
  const free = open.map(({ unit, left, spoken }) => ({
    unit,
    left: left - spoken,
  }));
  if (
    !need ||
    open.some((one) => one.unsure) ||
    free.some(
      ({ left, unit }) =>
        inUnit({ quantity: left, unit }, need.unit) === undefined,
    )
  ) {
    addAt(thaws, open[0].food!, []);
    return;
  }

  const most = rest && inUnit(rest, need.unit);
  const quantity = Math.min(need.quantity, most ?? need.quantity);
  if (quantity < LEAST) return;
  takeOldest(free, { quantity, unit: need.unit });
  for (const [i, one] of open.entries()) {
    const taken = one.left - one.spoken - free[i].left;
    if (taken < 1e-9) continue;
    const own = { quantity: taken, unit: one.unit };
    const asked = { quantity: inUnit(own, need.unit)!, unit: need.unit };
    // A freezing taken whole reads as the Freezer has it.
    addAt(thaws, one.food!, [free[i].left < LEAST ? own : asked]);
    if (rest && most !== undefined) rest.quantity -= inUnit(asked, rest.unit)!;
    if (setAside) one.spoken += taken;
  }
}

/** `checkedOff` is every food bought for any of the dinners. */
function needs(
  dinner: Dinner,
  from: ReturnType<typeof stores>,
  checkedOff: ReadonlySet<string>,
): Needs {
  const buy = new Map<FoodId, Amounts>();
  // Foods and lines to check, as they were met.
  const order: ({ food: FoodId } | { check: string })[] = [];
  const checks = new Set<string>();
  // The freezer's sentences, by the food asked for.
  const unsure = new Map<FoodId, Unsure>();
  let listed = false;
  const optional = new Set<FoodId>();
  const optionalWords = new Set<string>();
  const had = new Set<FoodId>();
  const checked = new Set(dinner.checked?.map((one) => one.name));
  const bought = new Set([...checked].map(lineKey));
  // Bought for this dinner and only low since: not to buy again. Out, or gone
  // from the kitchen, it's needed as before.
  const paidFor = (food: FoodId) =>
    bought.has(food) && Boolean(from.kitchen.get(food)?.levels.has("low"));

  const rests = restsOf(dinner, checkedOff, from.kitchen);
  const thaws = new Map<FoodId, Amounts>();

  const wanted = (food: FoodId, parts: readonly Part[]) => {
    if (!buy.has(food)) {
      buy.set(food, noAmounts());
      order.push({ food });
    }
    addTo(buy.get(food)!, parts);
  };

  for (const used of dinner.lines) {
    const line = lineStock(from.kitchen, used.text);
    if (!line) continue;
    listed = true;
    if (line.state === "check") {
      if (line.optional) optionalWords.add(line.words);
      else if (!checks.has(line.words) && !checked.has(line.words)) {
        checks.add(line.words);
        order.push({ check: line.words });
      }
      continue;
    }
    const asks = asksOf(used, line.and);
    const named = listedOf(used, line.and);

    for (const { food, state, from: where, short } of line.foods) {
      const paid = paidFor(food);
      if (line.optional) {
        (state === "have" || paid ? had : optional).add(food);
        continue;
      }
      const frozen = where?.at === "freezer" || Boolean(short);
      const owed = rests.get(food);
      if (!frozen || !asks.length) {
        if (state === "have" || paid) had.add(food);
        else wanted(food, named);
        // Bought or had, the food's sentence still counts it.
        const said = unsure.get(food);
        if (said) addTo(said.need, named);
        // With no amount to count, what's frozen is only named.
        if (frozen) thawFrom(thaws, from.iced(food), {});
        // The shelf says Have once the rest is bought, and what was frozen
        // still has to come out.
        else if (rests.has(food)) {
          const how = { need: asks[0], rest: owed, setAside: true };
          thawFrom(thaws, from.iced(food), owed ? how : {});
        }
        continue;
      }
      // Paid for, it's still taken from the freezer below, as it may well use
      // what's there and no later dinner should count on that.

      const iced = from.iced(food);
      const rows = iced.map(({ left, unit }) => ({ quantity: left, unit }));
      const need = asks.length === 1 ? asks[0] : undefined;
      const compared =
        need && rows.every((row) => inUnit(row, need.unit) !== undefined);
      // As lineStock judges it, but also for the amounts it doesn't read.
      const isLess = compared && isShort(rows, need);

      if (!compared || iced.some((one) => one.unsure)) {
        // All that a sentence holds is in doubt, so a line that takes any of it
        // gets a sentence too.
        for (const one of iced) one.unsure = true;
        if (!paid) {
          const said = unsure.get(food) ?? {
            food,
            held: byFood(iced),
            need: noAmounts(),
          };
          unsure.set(food, said);
        }
      }
      const said = unsure.get(food);
      if (said) addTo(said.need, asks);
      thawFrom(thaws, iced, { need, rest: owed });
      // In doubt or not, what's counted here can't be counted again.
      if (compared) {
        const rest = takeOldest(iced, need);
        from.refresh(iced);
        if (isLess && !paid) {
          wanted(food, [{ quantity: rest, unit: need.unit }]);
        } else had.add(food);
      } else if (paid) had.add(food);
    }
  }

  return {
    foods: order.map((one) =>
      "check" in one ? one : { food: one.food, amounts: buy.get(one.food)! },
    ),
    freezer: [...unsure.values()],
    thaw: [...thaws].map(([food, { parts, some }]) => ({
      food,
      amounts: { parts: some ? [] : parts, some },
    })),
    optional: [
      ...new Set([
        ...[...optional]
          .filter((food) => !buy.has(food))
          .map((food) => foodName(food)),
        ...optionalWords,
      ]),
    ],
    have: [...had].filter(
      (food) => !ALWAYS.has(food) && !buy.has(food) && !unsure.has(food),
    ),
    listed,
  };
}

function totalsOf(
  dinners: readonly (Dinner & Needs)[],
  extras: readonly Extra[],
) {
  const totals = new Map<FoodId, Total & { plates: Set<string> }>();
  const totalOf = (food: FoodId, plate: string) => {
    const total = totals.get(food) ?? {
      amounts: noAmounts(),
      dinners: [],
      extras: false,
      plates: new Set(),
    };
    totals.set(food, total);
    total.plates.add(plate);
    return total;
  };

  for (const { date, title, foods } of dinners) {
    for (const one of foods) {
      if ("check" in one) continue;
      const total = totalOf(one.food, date);
      addTo(total.amounts, one.amounts.parts, one.amounts.some);
      if (!total.dinners.includes(title)) total.dinners.push(title);
    }
  }
  for (const { name, amount } of extras) {
    const food = matchFood(name)?.id as FoodId | undefined;
    if (!food) continue;
    const total = totalOf(food, "extras");
    addTo(total.amounts, typedAmounts(amount));
    total.extras = true;
  }

  return new Map<FoodId, Total>(
    [...totals]
      .filter(([, total]) => total.plates.size > 1)
      .map(([food, { amounts, dinners, extras }]) => [
        food,
        { amounts, dinners, extras },
      ]),
  );
}

/**
 * What each dinner needs, the next one first. They take from the freezer in that
 * order, oldest freezing first, so no two count the same food. The Extras take
 * nothing: they were asked for by hand.
 */
export function shoppingList<D extends Dinner>(
  shelves: readonly { name: string; level: Level }[],
  freezer: readonly FrozenItem[],
  dinners: readonly D[],
  extras: readonly Extra[],
) {
  const from = stores(shelves, freezer);
  const checkedOff = new Set(
    dinners.flatMap(({ checked = [] }) =>
      checked.map((one) => lineKey(one.name)),
    ),
  );
  const planned = dinners
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map((dinner) => ({ ...dinner, ...needs(dinner, from, checkedOff) }));
  return { dinners: planned, totals: totalsOf(planned, extras) };
}
