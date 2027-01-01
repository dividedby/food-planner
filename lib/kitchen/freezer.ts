// What's in the freezer: how much of it, how old it is and how it's drawn.

import { frostLevel } from "../frost";
import { matchFood } from "../ingredients";
import { normalise } from "../ingredients/match";
import { readAmount } from "../ingredients/units";
import { rat, writeFraction } from "../scale/amounts";
import type { StickerId } from "../stickers";
import { isDay } from "./use-soon";

const PLURALS = {
  lb: "lb",
  oz: "oz",
  cup: "cups",
  bag: "bags",
  bowl: "bowls",
  loaf: "loaves",
};
export type Unit = keyof typeof PLURALS;
export const UNITS = Object.keys(PLURALS) as Unit[];
export const isUnit = (value: unknown): value is Unit =>
  UNITS.some((unit) => unit === value);

export const MOST = 999;
export const isQuantity = (value: number) => value > 0 && value <= MOST;

const TOO_BIG = `Keep it to ${MOST} or less.`;
// Never broken across two lines
const ONE_AND_A_HALF = "1\u00a01/2";

/** A typed amount, such as "4", "1.5", "1 1/2" or "½", or what's wrong. */
export function readQuantity(
  typed: string,
): { quantity: number } | { problem: string } {
  const text = typed.trim();
  if (!text) {
    return { problem: `Type how much, such as 2 or ${ONE_AND_A_HALF}.` };
  }
  // The ingredient reader takes neither, so they're told apart from a word here.
  if (Number(text) <= 0 || /^0+\/0*[1-9]\d*$/.test(text)) {
    return { problem: "Type more than zero." };
  }
  if (Number(text) > MOST) return { problem: TOO_BIG };
  const words = normalise(text).split(" ");
  const read = readAmount(words, 0);
  // All of it, and one number: not "2 lb" or "2 or 3".
  if (read?.next !== words.length || read.amount.min !== read.amount.max) {
    return {
      problem: `Type a number, such as 2, 1/2 or ${ONE_AND_A_HALF}.`,
    };
  }
  const quantity = read.amount.min;
  return quantity > MOST ? { problem: TOO_BIG } : { quantity };
}

const isWhole = (value: number) =>
  Math.abs(value - Math.round(value)) < 0.000000001;
const asFraction = (value: number, parts: number) =>
  writeFraction(rat(Math.round(value * parts), parts));

/** "4", "1 1/2" or "1.35". What it writes reads back as the same amount. */
export function showQuantity(quantity: number) {
  const usual = [1, 2, 3, 4, 8].find((parts) => isWhole(quantity * parts));
  if (usual) return asFraction(quantity, usual);
  // A short decimal was typed as one.
  if (Number(quantity.toFixed(6)) === quantity) return String(quantity);
  for (let parts = 5; parts <= 999; parts += 1) {
    if (isWhole(quantity * parts)) return asFraction(quantity, parts);
  }
  return String(quantity);
}

/** "4", "2 lb", "1 bag" or "1 1/2 cups". */
export function showAmount(quantity: number, unit: string | null) {
  const number = showQuantity(quantity);
  if (!unit) return number;
  const word = quantity > 1 && isUnit(unit) ? PLURALS[unit] : unit;
  return `${number} ${word}`;
}

/** What's wrong with a day something was frozen, if anything. */
export function frozenDayProblem(day: string, today: string) {
  if (!day) return "Pick the day it was frozen.";
  if (!isDay(day) || day < "2000") return "That isn’t a day. Pick one.";
  if (day > today) {
    return "That day hasn’t come yet. Pick today or earlier.";
  }
}

// By how much frost its IceCube has, so the two can't disagree.
const HEADINGS = ["Use these first", "A few weeks", "Just frozen"] as const;

/** The food under each heading, oldest first, with empty ones left out. */
export function frozenGroups<T extends { frozenOn: string }>(
  foods: readonly T[],
  today: string,
) {
  const oldest = [...foods].sort((a, b) =>
    a.frozenOn.localeCompare(b.frozenOn),
  );
  return HEADINGS.map((heading, i) => ({
    heading,
    foods: oldest.filter((one) => 2 - frostLevel(one.frozenOn, today) === i),
  })).filter((group) => group.foods.length > 0);
}

/** The food's own sticker, or the wooden spoon. */
export const cubeSticker = (name: string): StickerId =>
  matchFood(name)?.sticker ?? "something-else";
