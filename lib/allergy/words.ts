// Says a check result in words, on a recipe and in the list. It never calls a
// recipe safe: finding nothing only means nothing was spotted in these words.

import type { RecipeBody } from "../db/schema";
import { ruleName } from "./choices";
import {
  isHeading,
  type CheckResult,
  type Hit,
  type Level,
  type Rules,
} from "./check";

export type Note = { text: string; allergy: boolean };

/**
 * What a sentence is about: "Step 3", or nothing for the ingredient itself.
 * `place` is the line whose choices it's about: "here", or the line quoted.
 */
type Said = Hit & {
  subject: string;
  place?: string;
  order: number;
  prose: boolean;
};

const RANK: Record<Level, number> = { has: 0, mention: 1, maybe: 2 };
const AND = new Intl.ListFormat("en");
const quoted = (texts: string[]) => AND.format(texts.map((t) => `“${t}”`));

/** Only some choices on a line have it, and the others may too. */
function choiceSentence(
  { kind, level, choices }: Said,
  place: string,
  name: string,
): string {
  const { sure, may, of } = choices!;
  const count = level === "has" ? Math.max(sure, 1) : may;
  const lead = count > 1 ? "Some choices" : "One choice";
  const verb = level === "has" ? (count > 1 ? "have" : "has") : "may have";
  const skip = kind === "avoid" ? ", which you’d rather skip" : "";
  const check = kind === "avoid" ? "" : " Check the label.";
  const said = `${lead} ${place} ${verb} ${name}${skip}.`;
  if (level !== "has") return said + check;
  if (!may) return said;
  const rest =
    of === 2 && count === 1 ? "The other" : may === 1 ? "Another" : "Others";
  return `${said} ${rest} may have it too.${check}`;
}

function sentence(hit: Said, names: string[]): string {
  const { kind, level, subject, place, prose } = hit;
  if (place) return choiceSentence(hit, place, names[0]);
  const list = AND.format(names);
  const verb =
    level === "has"
      ? "has"
      : level === "mention"
        ? "mentions"
        : prose
          ? "mentions something that may have"
          : "may have";
  const start = subject
    ? `${subject} ${verb}`
    : verb[0].toUpperCase() + verb.slice(1);
  const said = `${start} ${list}`;
  if (kind === "avoid") return `${said}, which you’d rather skip.`;
  if (level === "maybe") return `${said}. Check the label.`;
  // A step or the name only says what's there.
  if (level === "mention" || prose) return `${said}.`;
  const those = names.length > 1 ? "Those are" : "That’s";
  return `${said}. ${those} on your allergy list.`;
}

/** One sentence per way of having it, allergies first, naming each rule once. */
function sentences(said: Said[]): Note[] {
  // A food to avoid that an allergy already says here adds nothing.
  const kept = said.filter(
    (hit) =>
      hit.kind === "allergy" ||
      !said.some(
        (other) =>
          other.kind === "allergy" &&
          other.where.type === hit.where.type &&
          other.where.id === hit.where.id &&
          ruleName(other.rule) === ruleName(hit.rule) &&
          RANK[other.level] <= RANK[hit.level],
      ),
  );
  kept.sort(
    (a, b) =>
      Number(a.kind === "avoid") - Number(b.kind === "avoid") ||
      RANK[a.level] - RANK[b.level] ||
      a.order - b.order,
  );
  const groups = Map.groupBy(kept, (hit) =>
    [
      hit.kind,
      hit.level,
      hit.subject,
      hit.place,
      hit.prose,
      // Choices aren't joined: two foods may be in different ones.
      hit.place && [hit.rule, hit.where.id],
    ].join("|"),
  );
  const notes = [...groups.values()].map((group) => ({
    text: sentence(group[0], [...new Set(group.map((h) => ruleName(h.rule)))]),
    allergy: group[0].kind === "allergy",
  }));
  // Two lines written the same say the same, once.
  return [...new Map(notes.map((note) => [note.text, note])).values()];
}

/** The ids of the lines that are headings, which only ever mention. */
const headings = (body: RecipeBody) =>
  new Set(
    body.ingredients.flatMap(({ id, text }) => (isHeading(text) ? [id] : [])),
  );

/** What each ingredient line gets under it, by line id. */
export function lineNotes(
  result: CheckResult,
  { allergies }: Rules,
  body: RecipeBody,
): Map<string, Note[]> {
  const notes = new Map(
    body.ingredients.map(({ id }) => {
      const said = result.hits
        .filter((hit) => hit.where.type === "ingredient" && hit.where.id === id)
        .map((hit) => ({
          ...hit,
          subject: "",
          place: hit.choiceOnly ? "here" : undefined,
          order: hit.choiceOnly ? 1 : 0,
          prose: false,
        }));
      const own = sentences(said);
      if (result.unknownLines.includes(id)) {
        own.push(
          allergies?.length
            ? {
                text: "Check the label. Picnic doesn’t know this one.",
                allergy: true,
              }
            : { text: "Picnic doesn’t know this one yet", allergy: false },
        );
      }
      return [id, own] as const;
    }),
  );
  return new Map([...notes].filter(([, own]) => own.length > 0));
}

/** Goes above the ingredients. */
export function summarise(
  result: CheckResult,
  { allergies, avoid }: Rules,
  body: RecipeBody,
): Note[] {
  const heads = headings(body);
  const step = (id?: string) => body.steps.findIndex((s) => s.id === id) + 1;

  // With two such lines, each is named, so their foods aren't run together.
  const several = (only: (hit: Hit) => boolean | undefined) =>
    new Set(result.hits.filter(only).map((hit) => hit.where.id)).size > 1;
  const manyChoices = several((hit) => hit.choiceOnly);
  const manyOptional = several((hit) => hit.optional && !hit.choiceOnly);
  const line = (id?: string) =>
    quoted([body.ingredients.find((l) => l.id === id)!.text]);

  const said = result.hits.map((hit): Said => {
    const { type, id } = hit.where;
    const prose = type !== "ingredient" || heads.has(id!);
    if (!prose) {
      if (hit.choiceOnly) {
        const place = manyChoices ? `in ${line(id)}` : "here";
        return { ...hit, subject: "", place, order: 1, prose };
      }
      if (!hit.optional) return { ...hit, subject: "", order: 0, prose };
      const subject = manyOptional ? line(id) : "An optional ingredient";
      return { ...hit, subject, order: 2, prose };
    }
    const [subject, order] =
      type === "ingredient"
        ? ["A heading", 3]
        : type === "title"
          ? ["The name", 4]
          : type === "step"
            ? [`Step ${step(id)}`, 4 + step(id)]
            : ["A note", Number.MAX_SAFE_INTEGER];
    return { ...hit, subject, order, prose };
  });
  // Once a line surely has it, another line that only might adds nothing.
  const plain = (hit: Said) => !hit.choiceOnly && !hit.optional;
  const sure = new Set(
    said
      .filter((hit) => !hit.prose && plain(hit) && hit.level === "has")
      .map((hit) => `${hit.kind} ${hit.rule}`),
  );
  const notes = sentences(
    said.filter(
      (hit) =>
        hit.prose ||
        (plain(hit) && hit.level === "has") ||
        !sure.has(`${hit.kind} ${hit.rule}`),
    ),
  );

  const anyRules = Boolean(allergies?.length || avoid.length);
  if (result.noIngredients && anyRules) {
    notes.push({
      text: "No ingredients listed, so Picnic can’t check this one.",
      allergy: Boolean(allergies?.length),
    });
  }
  const unread = body.ingredients
    .filter((line) => result.unknownLines.includes(line.id))
    .map((line) => line.text);
  if (allergies?.length && unread.length) {
    notes.push({
      text: `Check the label. Picnic couldn’t read ${quoted(unread)}.`,
      allergy: true,
    });
  }
  const unchecked = new Set(result.unknownRules);
  const clear =
    Boolean(allergies?.length) &&
    !result.noIngredients &&
    !unread.length &&
    !allergies!.some((key) => unchecked.has(key)) &&
    !result.hits.some((hit) => hit.kind === "allergy");
  if (clear) {
    // Allergies first, so this goes above any food to avoid.
    notes.unshift({
      text: "Picnic didn’t spot your allergies in these words. Read the labels anyway.",
      allergy: true,
    });
  }
  for (const key of unchecked) {
    notes.push({
      text: notChecked(key),
      allergy: Boolean(allergies?.includes(key)),
    });
  }
  return notes;
}

/** For a stored rule that means nothing here. */
export const notChecked = (key: string) =>
  `Picnic isn’t checking for “${key}”: it doesn’t know what that is.`;

/** The worst of a result, for a row of the list. */
export function rowWarning(
  { hits, unknownLines, unknownRules, noIngredients }: CheckResult,
  { allergies, avoid }: Rules,
): Note | undefined {
  const named = (kind: Hit["kind"], level: Level, verb: string) => {
    const names = hits
      .filter((hit) => hit.kind === kind && hit.level === level)
      .map((hit) => ruleName(hit.rule));
    return names.length
      ? {
          text: `${verb} ${AND.format(new Set(names))}`,
          allergy: kind === "allergy",
        }
      : undefined;
  };
  const sure = (kind: Hit["kind"]) =>
    named(kind, "has", "Has") ?? named(kind, "mention", "Mentions");
  const may = (kind: Hit["kind"]) => named(kind, "maybe", "May have");

  const allergic = Boolean(allergies?.length);
  const unread =
    allergic &&
    (unknownLines.length > 0 ||
      unknownRules.some((key) => allergies!.includes(key)));
  const cant = { text: "Can’t check", allergy: allergic };

  // With no ingredients, naming one "may" would suggest the rest was checked.
  return (
    sure("allergy") ??
    (noIngredients && allergic ? cant : undefined) ??
    may("allergy") ??
    (unread ? { text: "Check the label", allergy: true } : undefined) ??
    sure("avoid") ??
    may("avoid") ??
    (noIngredients && avoid.length ? cant : undefined)
  );
}
