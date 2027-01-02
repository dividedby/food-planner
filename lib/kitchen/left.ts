// What to ask about after cooking: the kitchen rows a meal used, with a guess at
// what's left of each. Pure: pass it the rows. Which food a line is had as, and
// which amounts add up, are lineStock's rules. None of this is about allergies.

import type { FrozenItem, ShelfItem } from "../db/kitchen";
import { matchFood } from "../ingredients";
import type { FoodId } from "../ingredients/foods";
import { STAPLES } from "./counts-as";
import { LEAST } from "./freezer";
import type { Level } from "./items";
import { guessFor } from "./shelf-life";
import { inUnit, lineStock, readKitchen } from "./stock";

/** An ingredient line as it was cooked */
export type Used = {
  text: string;
  /** False when its amount couldn't be worked out at that size */
  exact?: boolean;
  /** The amount is for one person, and how many are eating isn't known */
  each?: boolean;
};

/** A Fridge or Pantry row, as much of it as a page shows. */
export type Shelved = Pick<
  ShelfItem,
  "id" | "place" | "name" | "level" | "useBy" | "useBySetByHand"
>;
type FrozenGuess = "used" | "leave" | number;

/** `guess` is a level, "used", "leave" or how much of the freezing is left. */
export type LeftRow =
  | { place: Shelved["place"]; item: Shelved; guess: Level }
  | { place: "freezer"; item: FrozenItem; guess: FrozenGuess };

/** Whether the guess is that something changed. */
export const changes = (row: LeftRow) =>
  row.place === "freezer"
    ? row.guess !== "leave"
    : row.guess !== row.item.level;

const ofFoods = <Row extends { name: string }>(
  rows: readonly Row[],
  foods: FoodId[],
) => rows.filter((row) => foods.includes(matchFood(row.name)?.id as FoodId));

// The one to use first, which is the one a guess is made about.
const soonest = (a: Shelved, b: Shelved) =>
  (a.useBy ?? "9999").localeCompare(b.useBy ?? "9999") ||
  a.place.localeCompare(b.place);

export const oldest = (a: FrozenItem, b: FrozenItem) =>
  a.frozenOn.localeCompare(b.frozenOn) || a.id - b.id;

// Fractions a cook writes are kept, and anything else goes to two places.
export function tidy(amount: number) {
  const exact = Number(amount.toFixed(10));
  const neat = [1, 2, 3, 4, 8].some(
    (parts) => Math.abs(exact * parts - Math.round(exact * parts)) < 1e-9,
  );
  return neat ? exact : Math.round(exact * 100) / 100;
}

/**
 * Takes an amount off these freezings in the order given, so pass them oldest
 * first, each one comparable with it. Returns what they didn't cover.
 */
export function takeOldest(
  freezings: readonly { unit: string | null; left: number }[],
  need: { quantity: number; unit: string | null },
) {
  let wanted = need.quantity;
  for (const one of freezings) {
    const has = inUnit({ quantity: one.left, unit: one.unit }, need.unit)!;
    if (wanted <= 0 || has <= 0) continue;
    const taken = Math.min(has, wanted);
    one.left *= 1 - taken / has;
    wanted -= taken;
  }
  return wanted;
}

function frozenGuess(had: number, left: number): FrozenGuess {
  if (left < LEAST) return "used";
  return tidy(left) < had ? tidy(left) : "leave";
}

/** Each kitchen row the lines used, once, in the order first used. */
export function whatsLeft(
  lines: readonly Used[],
  shelves: readonly Shelved[],
  freezer: readonly FrozenItem[],
  today: string,
): LeftRow[] {
  const kitchen = readKitchen(shelves, freezer);
  if (!kitchen) return [];
  const levels = new Map<Shelved, Level>();
  /** What's left of each freezing, and whether that can be worked out */
  const iced = new Map<
    FrozenItem,
    { unit: string | null; left: number; unsure: boolean }
  >();
  const cube = (item: FrozenItem) => {
    const known = iced.get(item) ?? {
      unit: item.unit,
      left: item.quantity,
      unsure: false,
    };
    iced.set(item, known);
    return known;
  };

  for (const { text, exact = true } of lines) {
    const line = lineStock(kitchen, text);
    if (!line || line.state === "check") continue;
    const need = exact ? line.need : undefined;
    for (const { food, from } of line.foods) {
      if (!from || STAPLES.has(food)) continue;

      if (from.at !== "freezer") {
        const rows = ofFoods(shelves, from.foods)
          .filter((row) => row.level === from.at)
          .sort(soonest);
        for (const row of rows) {
          if (!levels.has(row)) levels.set(row, row.level);
        }
        const spoils = rows.find((row) => guessFor(row.name, row.place, today));
        if (spoils && !line.optional) {
          levels.set(spoils, spoils.level === "have" ? "low" : "out");
        }
        continue;
      }

      const rows = ofFoods(freezer, from.foods).sort(oldest);
      const cubes = rows.map(cube);
      if (line.optional) continue;
      if (!need || rows.some((row) => inUnit(row, need.unit) === undefined)) {
        for (const one of cubes) one.unsure = true;
        continue;
      }
      takeOldest(cubes, need);
    }
  }

  return [
    ...[...levels].map(([item, guess]) => ({
      place: item.place,
      item,
      guess,
    })),
    ...[...iced].map(([item, { left, unsure }]) => ({
      place: "freezer" as const,
      item,
      guess: unsure ? "leave" : frozenGuess(item.quantity, left),
    })),
  ];
}
