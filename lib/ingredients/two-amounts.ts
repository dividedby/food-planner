// "500g / 1 lb beef mince" gives one amount in two units, so it says the same as
// "500g (1 lb) beef mince". The reader and the scaler both go by this. It never
// guesses: when the two can't be taken as one amount, the line isn't touched.

import { normalise } from "./match";
import type { Amount, Unit } from "./types";
import { CONTAINERS, MEASURES, readAmount, readUnit } from "./units";

export type TwoAmounts = {
  /** A bullet or "about". */
  before: string;
  first: string;
  /** As written, spaces and all. */
  separator: string;
  second: string;
  rest: string;
  /** "400g / 14oz can": the size of a can, not an amount of food. */
  container: boolean;
};

// Everything up to the first unit. Which numbers these are is checked after.
const AMOUNT = String.raw`[.\d¼-¾⅐-⅞](?:[\d.,/¼-¾⅐-⅞⁄\s\p{Pd}−&]|(?:to|or|and)(?!\p{L}))*?(?:(?:fl|fluid)\.?\s*)?\p{L}+\.?`;
const ABOUT = String.raw`(?:(?:about|approximately)\s+)?`;
const LINE = new RegExp(
  String.raw`^(?<before>\s*(?:(?:[*•▢□☐·]|\p{Pd}\s)\s*)*${ABOUT})` +
    String.raw`(?<first>${AMOUNT})(?<separator>\s*[/|]\s*)` +
    // A scaled line may come out as "500g / about 1 lb".
    String.raw`(?<second>${ABOUT}${AMOUNT})(?![\p{L}\p{N}])(?<rest>.*)$`,
  "isu",
);

// In grams, and in millilitres. A stick of butter is half a cup.
const WEIGHTS: Partial<Record<Unit, number>> = {
  g: 1,
  kg: 1000,
  oz: 28.35,
  lb: 453.6,
};
const VOLUMES: Partial<Record<Unit, number>> = {
  ml: 1,
  l: 1000,
  tsp: 4.93,
  tbsp: 14.79,
  "fl-oz": 29.57,
  stick: 118.3,
  cup: 236.6,
  pint: 473.2,
  quart: 946.4,
  gallon: 3785,
};
// How far apart two of one kind may be, as cooks round them.
const MOST_APART = 1.25;

type Side = { amount: Amount; unit: Unit };

/** A number or a range with a weight, a volume or "stick", and nothing else. */
function readSide(text: string): Side | null {
  const words = normalise(text)
    .replace(/^(?:about|approximately) /, "")
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, "")
    .replace(/(\d) ?- ?(?=\d)/g, "$1 - ")
    .split(" ");
  const read = readAmount(words, 0);
  const unit = read && readUnit(words, read.next);
  return unit &&
    unit.next === words.length &&
    (MEASURES.has(unit.unit) || unit.unit === "stick")
    ? { amount: read.amount, unit: unit.unit }
    : null;
}

/** Whether the two could be one amount. A weight and a volume can't be told. */
function agree(first: Side, second: Side) {
  const isRange = ({ amount }: Side) => amount.min !== amount.max;
  if (first.unit === second.unit || isRange(first) !== isRange(second)) {
    return false;
  }
  return [WEIGHTS, VOLUMES].every((sizes) => {
    const [one, other] = [sizes[first.unit], sizes[second.unit]];
    if (!one || !other) return true;
    return (["min", "max"] as const).every((end) => {
      const [a, b] = [first.amount[end] * one, second.amount[end] * other];
      return Math.max(a, b) <= Math.min(a, b) * MOST_APART;
    });
  });
}

/** The parts of a line that starts "A / B", or null. */
export function twoAmounts(line: string): TwoAmounts | null {
  const parts = LINE.exec(line)?.groups as
    Omit<TwoAmounts, "container"> | undefined;
  // Something has to follow, and not a third amount.
  if (!parts || !/\p{L}/u.test(parts.rest) || /^\s*[/|\\]/.test(parts.rest)) {
    return null;
  }
  const first = readSide(parts.first);
  const second = readSide(parts.second);
  if (!first || !second || !agree(first, second)) return null;

  const next = normalise(parts.rest)
    .replace(/^-(?=\p{L})|^[([] ?/u, "")
    .split(" ");
  // "250ml / 1 cup plus 2 tbsp": the extra may only be part of the second.
  const about = next[1] === "about" ? 2 : 1;
  if (next[0] === "plus" && readAmount(next, about)) return null;
  const unit = readUnit(next, 0);
  return { ...parts, container: !!unit && CONTAINERS.has(unit.unit) };
}
