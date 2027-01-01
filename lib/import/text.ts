// Turns a page's strings into plain text, minutes and servings. Lengths are
// capped before any pattern runs, and no pattern here can backtrack badly.

import { decodeHTML } from "entities";
import { MAX } from "../recipes/categories";

/** The longest string worth reading. More than this is too long, not cut. */
export const LONGEST = 500_000;

const BLOCK = /<\/?(?:br|p|li|ul|ol|div|tr|h[1-6])(?=[\s/>])[^<>]*>/gi;
const ITEM_BREAK = /<\/?(?:br|p|li|ul|ol)(?=[\s/>])[^<>]*>/gi;
// Only real HTML is markup. Anything else in angle brackets, such as
// "<almond>", is text.
const TAG =
  /<!--(?:(?!<!--|-->)[\s\S])*-->|<!doctype[^<>]*>|<\/?(?:a|abbr|article|aside|b|big|br|button|caption|cite|code|dd|del|div|dl|dt|em|figcaption|figure|font|footer|h[1-6]|header|hr|i|img|input|ins|label|li|link|main|mark|meta|nav|nobr|noscript|ol|p|picture|q|s|script|section|small|source|span|strike|strong|style|sub|sup|svg|table|tbody|td|tfoot|th|thead|time|tr|tt|u|ul|var|wbr)(?=[\s/>])[^<>]*>/gi;
const UNSEEN = /[\p{Cc}\p{Bidi_Control}\u00ad\u200b\u2060]/gu;

const strip = (value: string) =>
  value
    // Spans side by side are separate words, as a page's styling shows them.
    .replace(/<\/span><span(?=[\s/>])/gi, "</span> <span")
    .replace(BLOCK, " ")
    .replace(TAG, "");

// Tags go first, so that decoding can never make one that would then be lost.
// Twice, since some pages encode their text twice.
const tidy = (value: string) =>
  decodeHTML(decodeHTML(strip(value)))
    .replace(/\s+/g, " ")
    .replace(UNSEEN, "")
    .replace(/ {2,}/g, " ")
    .trim();

/** All the text, as one line. */
export const plain = (value: string) => tidy(value.slice(0, LONGEST));

/** Without any of `chars` at its end; unlike a pattern ending in $, linear. */
export function dropEnd(value: string, chars: string) {
  let end = value.length;
  while (end && chars.includes(value[end - 1])) end--;
  return value.slice(0, end);
}

/**
 * Splits a string into lines of plain text, at newlines and block tags. In one
 * item of a list, only tags that clearly start another line count.
 */
export function lines(value: string, whole = true) {
  let text = value.replace(ITEM_BREAK, "\0");
  if (whole) text = text.replace(BLOCK, "\0");
  return strip(text)
    .split(/[\0\r\n]+/)
    .map(tidy)
    .filter(Boolean);
}

const HAS_LIST = /<[uo]l(?=[\s/>])/i;
// List tags, to know whether we're inside an item; and headings.
const GROUPING =
  /<(\/?)(li|ul|ol)(?=[\s/>])[^<>]*>|<h([1-6])(?=[\s/>])[^<>]*>([^<>]*(?:<\/?(?:a|b|em|i|span|strong|u)(?=[\s/>])[^<>]*>[^<>]*)*)<\/h\3\s*>/gi;
const LIST_NEXT = /(?:\s|<\/?div(?=[\s/>])[^<>]*>)*<[uo]l(?=[\s/>])/iy;

/** Ends in ":" each heading that's outside the items and sits over a list. */
function markGroups(value: string) {
  let inItem = false;
  return value.replace(
    GROUPING,
    (tag, slash, list, _level, inner: string, at: number) => {
      if (list) {
        inItem = !slash && list.toLowerCase() === "li";
        return tag;
      }
      LIST_NEXT.lastIndex = at + tag.length;
      const heading = inner.replace(TAG, "").trim();
      if (inItem || !heading || !LIST_NEXT.test(value)) return tag;
      return `<p>${heading.endsWith(":") ? heading : `${heading}:`}</p>`;
    },
  );
}

/**
 * How ingredients were given: all as one string, as the only item of a list
 * (which may be all of them too), or as one item among several.
 */
export type GivenAs = "string" | "only" | "item";

/**
 * The lines of ingredients. A line ending ":" is read as a heading, and the
 * allergy check passes over headings, so inside one item such a line joins the
 * next.
 */
export function ingredientLines(value: string, as: GivenAs) {
  const list = HAS_LIST.test(value);
  const whole =
    list || as === "string" || (as === "only" && !value.startsWith("<li>"));
  const read = lines(markGroups(value), whole).map((line) =>
    line.replace(/^(?:[▢□☐▪•◻◽✔✓]\s*)+/u, ""),
  );
  if (list || as === "string") return read;
  const joined: string[] = [];
  let open = "";
  for (const line of read) {
    if (line.endsWith(":")) open += `${line} `;
    else {
      joined.push(open + line);
      open = "";
    }
  }
  if (open) {
    const last = joined.pop();
    joined.push(last ? `${last} ${open.trim()}` : open.trim());
  }
  return joined;
}

/**
 * Whether `kept` has every word of `markup`, so nothing is lost by using it.
 * With `counted`, as many times over.
 */
export function covers(kept: string[], markup: string, counted = false) {
  const words = (value: string) =>
    plain(value)
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const have = new Map<string, number>();
  for (const value of kept) {
    for (const word of words(value)) {
      have.set(word, (have.get(word) ?? 0) + 1);
    }
  }
  return words(markup).every((word) => {
    const left = have.get(word) ?? 0;
    if (counted) have.set(word, left - 1);
    return left > 0;
  });
}

export const unnumbered = (step: string) =>
  // Two digits at most: "350. Bake" starts with a temperature.
  step.replace(/^(?:step\s*\d{1,3}\s*[:.)-]|\d{1,2}[.)])\s+/i, "");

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
    .map((v) => plain(String(v).slice(0, 1000)).slice(0, 100))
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
