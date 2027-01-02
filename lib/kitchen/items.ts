// What a Fridge or Pantry item is called, and which names mean the same food.

import { matchFood } from "../ingredients";
import { normalise } from "../ingredients/match";
import { linesOf } from "../recipes/form";

export type Place = "fridge" | "pantry";
export type Level = "have" | "low" | "out";

export const PLACES = ["fridge", "pantry"] as const satisfies Place[];
export const LEVELS = ["have", "low", "out"] as const satisfies Level[];
export const LEVEL_WORDS = { have: "Have it", low: "Low", out: "Out" };
export const isPlace = (value: unknown): value is Place =>
  PLACES.some((place) => place === value);

export const LONGEST_NAME = 80;

/** A typed name, tidied, or null when it can't be kept. */
export function cleanName(text: string) {
  // linesOf also drops text with nothing in it to see.
  const [name] = linesOf(text.replace(/\s+/g, " "));
  return name && name.length <= LONGEST_NAME ? name : null;
}

/** The food typed in a "What food?" box, or what's wrong with it. */
export function readFood(typed: string) {
  const text = typed.replace(/\s+/g, " ").trim();
  const name = cleanName(text);
  if (name) return { name };
  const long = linesOf(text).length && text.length > LONGEST_NAME;
  return {
    problem: long
      ? `Keep it to ${LONGEST_NAME} characters.`
      : "Type a food first.",
  };
}

/** The same for every way of writing one food. */
export function identity(name: string): string {
  // The prefix keeps a name Picnic doesn't know apart from every food id.
  return matchFood(name)?.id ?? `name:${normalise(name) || name}`;
}
