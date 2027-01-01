// The size a recipe is shown at. A pick for the day lives in the address, and
// our version can keep one of its own. Either only changes the amounts shown in
// our version's ingredients: checks and stickers read the lines as written.

import type { RecipeBody } from "../db/schema";
import { normalise } from "../ingredients/match";
import { MEASURES, readUnit } from "../ingredients/units";
import { scaleLine, type Scaled } from "../scale/line";

/** The most that can be picked */
export const MOST = 24;

/** The choices for a recipe that doesn't say how many it serves */
export const TIMES = {
  half: { label: "Half", said: "shown halved", to: 1, from: 2 },
  "1.5": { label: "1 1/2", said: "shown at 1 1/2 times", to: 3, from: 2 },
  double: { label: "Double", said: "shown doubled", to: 2, from: 1 },
};

/** A number of people, or a multiple of a recipe that doesn't give one */
export type Size = { for: number } | { x: keyof typeof TIMES };

const isTimes = (value: string): value is keyof typeof TIMES =>
  Object.hasOwn(TIMES, value);

/** The size the address asks for. Anything odd or repeated asks for none. */
export function readSize(
  { for: people, x }: Record<string, string | string[] | undefined>,
  { servings, ingredients }: RecipeBody,
): Size | undefined {
  if (!ingredients.length) return undefined;
  if (!servings) {
    return typeof x === "string" && isTimes(x) ? { x } : undefined;
  }
  const number =
    typeof people === "string" && /^\d{1,3}$/.test(people) ? Number(people) : 0;
  // What the recipe makes is "As written", however many that is.
  return (number >= 1 && number <= MOST) || number === servings
    ? { for: number }
    : undefined;
}

/**
 * The size shown: the one in the address, else the one kept for our version.
 * A kept size means nothing without a servings number, or amounts to change.
 */
export function shownSize(
  asked: Size | undefined,
  ours: number | undefined,
  { servings, ingredients }: RecipeBody,
): Size | undefined {
  const fits = servings && ingredients.length > 0;
  return asked ?? (fits && ours ? { for: ours } : undefined);
}

/** The size as it goes in an address, or "" for none. */
export function sizeQuery(size?: Size) {
  if (!size) return "";
  return "for" in size ? `for=${size.for}` : `x=${size.x}`;
}

/** A line at this size, worked out once from what's written. */
export function sizedLine(
  { text, at }: RecipeBody["ingredients"][number],
  servings: number | undefined,
  size?: Size,
): Scaled {
  if (servings) {
    const to = size && "for" in size ? size.for : servings;
    return scaleLine(text, to, at ?? servings);
  }
  const asWritten = { text, status: "same", halfEgg: false } as const;
  if (!size || !("x" in size)) return asWritten;
  const { to, from } = TIMES[size.x];
  const scaled = scaleLine(text, to, from);
  // Typed for a number of people, and nothing says what "double" is beside that.
  return at && scaled.status !== "same"
    ? { ...asWritten, status: "not-changed" }
    : scaled;
}

const NUMBER =
  /^(?:\d+(?:[./]\d+)*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|half|third|quarter)$/;
const BEFORE_UNIT = new Set(
  "- heaping heaped scant level rounded generous good more large full".split(
    " ",
  ),
);

/** Whether a step says how much of something, as in "add 2 tbsp". */
export function holdsAmount(step: string) {
  const text = step
    // "200 C" is an oven, and "2 T" a tablespoon.
    .replace(/(\d ?)C\b/g, "$1 degrees")
    .replace(/(\d ?)T\b/g, "$1 tbsp");
  const words = normalise(text).match(/\d+(?:[./]\d+)*|\p{L}+|\S/gu) ?? [];
  return words.some((word, at) => {
    const article = word === "a" || word === "an";
    if (!article && !NUMBER.test(word)) return false;
    let next = at + 1;
    while (BEFORE_UNIT.has(words[next])) next += 1;
    const unit = readUnit(words, next)?.unit;
    // "a pinch" and "a cup" are amounts, and "in a bag" isn't.
    const measured =
      unit && (MEASURES.has(unit) || /^(pinch|dash)$/.test(unit));
    return Boolean(article ? measured : unit);
  });
}
