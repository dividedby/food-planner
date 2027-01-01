// Turns a page's strings into plain text, minutes and servings. Lengths are
// capped before any pattern runs, and no pattern here can backtrack badly.

import { decodeHTMLStrict } from "entities";
import { MAX } from "../recipes/categories";

/** The longest string worth reading. More than this is too long, not cut. */
export const LONGEST = 500_000;

// Only real HTML is a tag; "<almond>" is text. No part of the pattern can run
// past the next "<", which keeps it linear.
const TAG =
  /<!--(?:(?!<!--|-->)[\s\S])*-->|<!doctype[^<>]*>|<(\/?)(a|abbr|article|aside|b|big|br|button|caption|cite|code|dd|del|div|dl|dt|em|figcaption|figure|font|footer|h[1-6]|header|hr|i|img|input|ins|label|li|link|main|mark|meta|nav|nobr|noscript|ol|p|picture|q|s|script|section|small|source|span|strike|strong|style|sub|sup|svg|table|tbody|td|tfoot|th|thead|time|tr|tt|u|ul|var|wbr)(?=[\s/>])[^<>"']*(?:(?:"[^"<]*"|'[^'<]*')[^<>"']*)*>/gi;
// A string that starts with an encoded block tag is encoded HTML all through.
const ENCODED = /^\s*&lt;(?:div|li|ol|p|ul)&gt;/i;
const UNSEEN = /[\p{Cc}\p{Bidi_Control}\u00ad\u200b\u2060]/gu;

/**
 * Where a tag was: a space, unless punctuation, a bracket or a fraction's
 * slash is against it.
 */
const gap = (run: string, at: number, all: string) =>
  ",.;:)]/⁄".includes(all.charAt(at + run.length)) ||
  "([/⁄".includes(all.charAt(at - 1))
    ? ""
    : " ";

// Tags are gone before this decodes, so decoding can't make one that would be
// lost. Twice, since some pages encode their text twice. Only an entity that
// ends in ";" is one: "butter &divided" is not.
const clean = (line: string) =>
  decodeHTMLStrict(decodeHTMLStrict(line))
    .replace(/\u0001+/g, gap)
    .replace(/\s+/g, " ")
    .replace(UNSEEN, "")
    .replace(/ {2,}/g, " ")
    .trim();

/** Rows, items and the like start a new line; any other tag is a space. */
const mark = (_tag: string, slash?: string, name = "") =>
  /^(?:br|li|p|tr)$/i.test(name) || (!slash && /^dt$/i.test(name))
    ? "\n"
    : "\u0001";

/** A string, which may be HTML, as lines of plain text. */
export function lines(value: string) {
  const html = ENCODED.test(value) ? decodeHTMLStrict(value) : value;
  return html
    .replace(TAG, mark)
    .split(/[\n\v\f\r\u0085\u2028\u2029]+/)
    .map(clean)
    .filter(Boolean);
}

/** All the text, as one line. */
export const plain = (value: string) =>
  lines(value.slice(0, LONGEST)).join(" ");

/** Without any of `chars` at its end; unlike a pattern ending in $, linear. */
export function dropEnd(value: string, chars: string) {
  let end = value.length;
  while (end && chars.includes(value[end - 1])) end--;
  return value.slice(0, end);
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
