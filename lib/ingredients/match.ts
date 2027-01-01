import { FOODS } from "./foods";
import type { Food } from "./types";

/** The longest line, or name, that gets read. */
export const LIMIT = 500;

const FRACTIONS: Record<string, string> = {
  "¼": "1/4",
  "½": "1/2",
  "¾": "3/4",
  "⅐": "1/7",
  "⅑": "1/9",
  "⅒": "1/10",
  "⅓": "1/3",
  "⅔": "2/3",
  "⅕": "1/5",
  "⅖": "2/5",
  "⅗": "3/5",
  "⅘": "4/5",
  "⅙": "1/6",
  "⅚": "5/6",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};

/** One spelling for the text of a line and for the catalog's names. */
export function normalise(text: string) {
  return (
    text
      // Before NFKD, which would turn "1½" into "11/2".
      .replace(/[¼-¾⅐-⅞]/g, (char) => ` ${FRACTIONS[char]} `)
      .replace(/[®™©]/g, "")
      .normalize("NFKD")
      .replace(/[\p{M}\p{Cf}]/gu, "")
      .replace(/[\p{Pd}−]/gu, "-")
      .replace(/[‘’´`]/g, "'")
      .replace(/⁄/g, "/")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/\+/g, " plus ")
      // "8oz" and "14.5-ounce" become two words; so does "all-purpose".
      .replace(/(\d)-?(?=\p{L})/gu, "$1 ")
      .replace(/(?<=\p{L})-(?=\p{L})/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

const byName = new Map(
  FOODS.flatMap((food) =>
    [food.name, food.plural, ...food.aliases]
      .filter((name) => name !== undefined)
      .map((name) => [normalise(name), food] as const),
  ),
);
const byId = new Map(FOODS.map((food) => [food.id, food]));

export const LONGEST_NAME = Math.max(
  ...[...byName.keys()].map((name) => name.split(" ").length),
);

/** Looks up words that are already normalised. */
export const lookup = (words: string[]) => byName.get(words.join(" "));

/** The food with exactly this name, alias or plural. Never a near match. */
export function matchFood(name: string): Food | null {
  if (name.length > LIMIT) return null;
  return byName.get(normalise(name)) ?? null;
}

export function getFood(id: string): Food | undefined {
  return byId.get(id);
}
