// Turns a page's strings into plain text, minutes and servings. Lengths are
// capped before any pattern runs, and no pattern here can backtrack badly.

import { decodeHTML } from "entities";
import { MAX } from "../recipes/categories";

/** The longest string worth reading. More than this is too long, not cut. */
export const LONGEST = 500_000;

const BLOCK = /<\/?(?:br|p|li|ul|ol|div|tr|h[1-6])\b[^<>]*>/gi;
const ITEM_BREAK = /<\/?(?:br|p|li|ul|ol)\b[^<>]*>/gi;
const HEADING = /<h[1-6]\b[^<>]*>([^<>]*)<\/h[1-6]\s*>/gi;
const TAG = /<(?:\/?[a-z]|!)[^<>]*>/gi;
const UNSEEN = /[\p{Cc}\p{Bidi_Control}\u00ad\u200b\u2060]/gu;

// Twice, since some pages encode their text twice.
const decode = (value: string) => decodeHTML(decodeHTML(value));

const tidy = (value: string) =>
  value
    .replace(BLOCK, " ")
    .replace(TAG, "")
    .replace(/\s+/g, " ")
    .replace(UNSEEN, "")
    .replace(/ {2,}/g, " ")
    .trim();

/** One line of plain text. Cut to `max`, for titles and labels. */
export function plain(value: string, max: number) {
  return tidy(decode(value.slice(0, LONGEST)))
    .slice(0, max)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim();
}

/**
 * Splits a string into lines of plain text.
 * - "text": at block tags and newlines
 * - "list": at block tags, for a whole list given as one item
 * - "item": only where one item clearly holds several
 */
export function lines(value: string, as: "text" | "list" | "item") {
  let text = decode(value).replace(ITEM_BREAK, "\0");
  if (as !== "item") text = text.replace(BLOCK, "\0");
  if (as === "text") text = text.replace(/[\r\n]+/g, "\0");
  return text.split("\0").map(tidy).filter(Boolean);
}

/** Like `lines`, but a heading tag also ends in ":" to stay a heading. */
export function ingredientLines(value: string, as: "text" | "list" | "item") {
  const marked = decode(value).replace(HEADING, (tag, inner: string) => {
    const heading = tidy(inner);
    if (!heading || /\d/.test(heading)) return tag;
    return `<p>${heading.endsWith(":") ? heading : `${heading}:`}</p>`;
  });
  return lines(marked, as).map((line) =>
    line.replace(/^(?:[▢□☐▪•◻◽✔✓]\s*)+/u, ""),
  );
}

export const unnumbered = (step: string) =>
  step.replace(/^(?:step\s*\d{1,3}\s*[:.)-]|\d{1,3}[.)])\s+/i, "");

const ISO =
  /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+)S)?)?$/i;

/** An ISO 8601 duration in minutes; nothing when zero, odd or too long. */
export function minutes(value: unknown): number | undefined {
  const text = [value].flat()[0];
  if (typeof text !== "string" || text.length > 40) return;
  const match = ISO.exec(text.trim());
  if (!match) return;
  const [years, months, weeks, days, hours, mins, seconds] = match
    .slice(1)
    .map((part) => Number(part ?? 0));
  if (years || months) return;
  const total = Math.round(
    weeks * 10_080 + days * 1440 + hours * 60 + mins + seconds / 60,
  );
  return total >= 1 && total <= MAX.minutes ? total : undefined;
}

// "4", "4 servings", "4-6 servings", "Serves 4". "24 cookies" isn't servings,
// and neither is "Makes 24".
const SERVINGS =
  /^(?:(?:serves|servings|yields?)\s*:?\s*|makes\s*:?\s*(?=.*(?:servings|portions|people)))?(?:(?:about|approximately) )?(\d{1,3})(?:\s*(?:-|–|—|to)\s*\d{1,3})?(?:\s*(?:servings?|portions?|people|persons?))?\.?$/i;

/** The number of servings, and what the page said. */
export function readYield(value: unknown) {
  const said = [value]
    .flat()
    .slice(0, 10)
    .filter((v) => typeof v === "string" || typeof v === "number")
    .map((v) => plain(String(v), 100))
    .filter(Boolean);
  // In ["24", "24 cookies"] the words say what the number counts.
  const worded = said.filter((v) => /\p{L}/u.test(v));
  const yieldText =
    worded.sort((a, b) => b.length - a.length)[0] ??
    (said[0] as string | undefined);

  const match = SERVINGS.exec(
    yieldText?.replace(/\s*\([^()]*\)/g, "").trim() ?? "",
  );
  const number = Number(match?.[1]);
  return {
    servings: number >= 1 && number <= MAX.servings ? number : undefined,
    yieldText,
  };
}
