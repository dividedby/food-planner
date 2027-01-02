// Claude looks over a recipe's ingredient lines and suggests clearer words. Code
// throws away anything it can't stand behind, and words every question. Nothing
// here writes a recipe. Server only.

import { isDeepStrictEqual } from "node:util";
import { checkRecipe, isHeading, type Hit } from "../allergy/check";
import { ALLERGENS, GROUPS } from "../allergy/tags";
import { askClaude, type Why } from "../claude";
import { LOOK_SCHEMA, LOOK_SYSTEM } from "../claude/look-prompt";
import type { Db } from "../db/client";
import { findLink, isDelish } from "../import";
import { FOODS, matchFood, parseIngredient } from "../ingredients";
import { normalise } from "../ingredients/match";
import { readUnit } from "../ingredients/units";
import { MAX } from "./categories";
import { visible } from "./form";
import { questionFor, worded, type Question } from "./unclear";

/** A question about one line, and what's picked for it: "" leaves it. */
export type Asked = {
  /** The line's id, on a saved recipe */
  id?: string;
  /** The line as it was asked about */
  line: string;
  question: Question;
  picked: string;
};

export type Dropped = {
  line?: string;
  words?: string;
  wording?: string;
  why: string;
};

const MOST_WORDINGS = 5;
const LONGEST_WORDING = 60;
const MOST_ASKED = MAX.ingredients.lines;
const MOST_STEPS = 6000;

// Where a recipe says it's from, in the forms and on a saved one. The title
// isn't: "delish" there is only a word.
const ADDRESS_FIELDS = ["url", "link", "tried"];
const NAME_FIELDS = ["sourceName", "bookName", "personName", "sourceDetail"];
// Anywhere in an address, as in an archive's copy of a page.
const DELISH_ADDRESS = /(?<![a-z0-9-])delish\.com(?![a-z0-9-]|\.[a-z0-9])/i;
const DELISH_NAME = /\bdelish\b/i;

/** An address may carry another one, spelled with %2F and the like. */
function spelledOut(address: string) {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

function delishAddress(address: string) {
  const link = findLink(address);
  return (
    DELISH_ADDRESS.test(spelledOut(spelledOut(address))) ||
    (link !== undefined && isDelish(new URL(link).hostname))
  );
}

/**
 * Delish's recipes aren't sent to Claude, whoever typed them in (ADR 0007).
 * Takes whole forms and recipes, and picks the fields itself: every one that
 * says where it's from, whatever the form's answer was.
 */
export function mayBeSent(...from: (FormData | object)[]) {
  return !from.some((one) => {
    const { source } = one as { source?: { name?: string } | null };
    const texts = (fields: string[]) =>
      fields
        .flatMap((field): unknown[] =>
          one instanceof FormData
            ? one.getAll(field)
            : [(one as Record<string, unknown>)[field]],
        )
        .filter((value) => typeof value === "string");
    return (
      texts(ADDRESS_FIELDS).some(delishAddress) ||
      [...texts(NAME_FIELDS), source?.name ?? ""].some((name) =>
        DELISH_NAME.test(name),
      )
    );
  });
}

// Every rule there is, so no household's list is needed, or sent. A single food
// is checked as avoided too, which covers less than an allergy to it does.
const EVERY_FOOD = FOODS.map(({ id }) => `food:${id}`);
const EVERY_RULE = {
  allergies: [
    ...ALLERGENS.map((name) => `allergen:${name}`),
    ...GROUPS.map((name) => `group:${name}`),
    ...EVERY_FOOD,
  ],
  avoid: EVERY_FOOD,
};

type Recipe = Parameters<typeof checkRecipe>[0];
const recipeOf = (lines: string[], title = "", steps: string[] = []) => ({
  title,
  body: {
    ingredients: lines.map((text, i) => ({ id: `i${i + 1}`, text })),
    steps: steps.map((text, i) => ({ id: `s${i + 1}`, text })),
  },
});
const hitsOn = (recipe: Recipe) => checkRecipe(recipe, EVERY_RULE).hits;

const RANK: Record<Hit["level"], number> = { maybe: 1, mention: 2, has: 3 };
const PLACE = ["rule", "kind", "level", "where"];
/** All else a hit carries, such as "optional", says it less strongly. */
const softening = (hit: Hit) =>
  Object.fromEntries(
    Object.entries(hit).filter(([name]) => !PLACE.includes(name)),
  );

/** Whether the new warning says at least as much as the old one did. */
function asStrong(now: Hit, was: Hit) {
  const soft = softening(now);
  return (
    RANK[now.level] >= RANK[was.level] &&
    (!Object.keys(soft).length || isDeepStrictEqual(soft, softening(was)))
  );
}

/** Whether any of these warnings is weaker, or gone, on `after`. */
function weakens(before: Hit[], after: Recipe) {
  // Only what was there can get weaker, so only that is looked for.
  const rules = (kind: Hit["kind"]) => [
    ...new Set(
      before.filter((hit) => hit.kind === kind).map((hit) => hit.rule),
    ),
  ];
  const { hits } = checkRecipe(after, {
    allergies: rules("allergy"),
    avoid: rules("avoid"),
  });
  return before.some((was) => {
    // A "maybe" for one food, such as red onion on "onion", is what a
    // clarification settles.
    if (was.rule.startsWith("food:") && was.level === "maybe") return false;
    return !hits.some(
      (now) =>
        now.rule === was.rule &&
        now.kind === was.kind &&
        asStrong(now, was) &&
        (isDeepStrictEqual(now.where, was.where) ||
          // A step needn't say what a line now plainly has.
          (was.where.type !== "ingredient" &&
            now.where.type === "ingredient" &&
            now.level === "has")),
    );
  });
}

/** The rest of a recipe, for what its title and steps say about a line. */
export type Context = { title: string; steps: string[] };

/** Whether writing `after` over a line would weaken a warning. */
type Loses = (after: string) => boolean;

function losesFrom(line: string, whole?: Context & { lines: string[] }): Loses {
  const alone = hitsOn(recipeOf([line]));
  const around =
    whole && hitsOn(recipeOf(whole.lines, whole.title, whole.steps));
  return (after) =>
    weakens(alone, recipeOf([after])) ||
    // A longer name can change what "milk" in a step is taken to mean.
    (around !== undefined &&
      weakens(
        around,
        recipeOf(
          whole!.lines.map((one) => (one === line ? after : one)),
          whole!.title,
          whole!.steps,
        ),
      ));
}

// Words that say how much, besides the units.
const AMOUNT_WORDS = new Set(
  [
    "zero one two three four five six seven eight nine ten eleven twelve",
    "thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty",
    "thirty forty fifty sixty seventy eighty ninety hundred thousand dozen",
    "dozens half halves halved quarter quarters third thirds fourth fourths",
    "eighth eighths single double doubled doubles triple tripled triples",
    "quadruple quadrupled twice thrice times pair pairs couple few several",
    "another handful handfuls splash splashes spoonful spoonfuls cupful",
    "cupfuls glug glugs tin tins carton cartons tub tubs container containers",
    "piece pieces",
  ]
    .join(" ")
    .split(" "),
);

const amountsIn = (text: string) =>
  normalise(text)
    .split(/[^\p{L}]+/u)
    .flatMap((word) => {
      const unit = readUnit([word], 0)?.unit;
      return unit ?? (AMOUNT_WORDS.has(word) ? word : []);
    });

/** A food's own name, such as "five spice", brings no amount with it. */
function addsAmount(line: string, after: string, wording: string) {
  if (matchFood(wording)) return false;
  const had = amountsIn(line);
  return amountsIn(after).some((amount) => {
    const at = had.indexOf(amount);
    if (at < 0) return true;
    had.splice(at, 1);
    return false;
  });
}

/** Amounts, units, how many foods and every number. */
function shape(line: string) {
  const { quantity, extra, size, foods, join } = parseIngredient(line);
  const numbers = line.match(/\d+|[¼-¾⅐-⅞]/g);
  return [quantity, extra, size, foods.length, join, numbers];
}

// A letter, digit, hyphen or apostrophe beside the words means they're part of
// a longer one.
const WORD = String.raw`[\p{L}\p{M}\p{N}'’-]`;

/** Where the words are, when the line has exactly them exactly once. */
function findOnce(line: string, words: string) {
  const spelled = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = [
    ...line.matchAll(new RegExp(`(?<!${WORD})${spelled}(?!${WORD})`, "giu")),
  ];
  return found.length === 1 && found[0][0] === words
    ? found[0].index
    : undefined;
}

const HIDDEN =
  /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u;

/** Why this wording can't take the words' place, if it can't. */
function refusal(
  line: string,
  at: number,
  word: string,
  wording: string,
  loses: Loses,
) {
  if (HIDDEN.test(wording)) return "hidden characters or more than one line";
  if (!wording || visible(wording) !== wording) return "blank or padded";
  if (wording.length > LONGEST_WORDING) return "too long";
  if (normalise(wording) === normalise(word)) return "the same as what's there";
  const after = worded(line, { word, at }, wording);
  if (after.length > MAX.ingredients.length) return "too long";
  if (isHeading(after)) return "makes the line a heading";
  if (!isDeepStrictEqual(shape(line), shape(after))) {
    return "changes the amounts, units or number of foods";
  }
  if (addsAmount(line, after, wording)) return "brings in an amount";
  if (!parseIngredient(after).recognised) {
    return "Picnic wouldn't know the line";
  }
  if (loses(after)) return "weakens an allergy warning";
}

/** The question these wordings make about a line, and what was thrown away. */
function wordingQuestion(
  line: string,
  word: unknown,
  better: unknown,
  whole?: Context & { lines: string[] },
) {
  const dropped: Dropped[] = [];
  const drop = (why: string, wording?: string) => {
    dropped.push({ line, words: String(word), wording, why });
    return { question: undefined, dropped };
  };
  if (isHeading(line)) return drop("the line is a heading");
  // The code's own question wins, and there's one to a line.
  if (questionFor(line)) return drop("Picnic already asks about this line");
  const at =
    typeof word === "string" && visible(word) === word && word
      ? findOnce(line, word)
      : undefined;
  if (at === undefined) return drop("those words aren't there exactly once");
  const words = word as string;
  const loses = losesFrom(line, whole);

  const wordings = (Array.isArray(better) ? better : []).filter(
    (one): one is string => {
      if (typeof one !== "string") return false;
      const why = refusal(line, at, words, one, loses);
      if (why) dropped.push({ line, words, wording: one, why });
      return !why;
    },
  );
  const kept = [...new Set(wordings)].slice(0, MOST_WORDINGS);
  if (!kept.length) return { question: undefined, dropped };
  const question: Question = {
    ask: kept.length === 1 ? `Did you mean “${kept[0]}”?` : `Which ${words}?`,
    word: words,
    at,
    choices: kept.map((one) => ({
      id: one,
      label: one[0].toUpperCase() + one.slice(1),
      words: one,
    })),
  };
  return { question, dropped };
}

/**
 * Claude's answer, checked against the numbered lines it was sent. Undefined
 * when it isn't an answer at all.
 */
export function sift(lines: string[], answer: unknown, context?: Context) {
  const unclear = (answer as { unclear?: unknown } | null)?.unclear;
  if (!Array.isArray(unclear)) return;
  const questions = new Map<string, Question>();
  const dropped: Dropped[] = [];
  for (const one of unclear.slice(0, MOST_ASKED)) {
    const {
      line: number,
      words,
      better,
    } = (one ?? {}) as Record<string, unknown>;
    const line = Number.isInteger(number)
      ? lines[(number as number) - 1]
      : undefined;
    if (line === undefined) {
      dropped.push({ words: String(words), why: "there's no such line" });
    } else if (questions.has(line)) {
      dropped.push({ line, words: String(words), why: "one question a line" });
    } else {
      const whole = context && { ...context, lines };
      const made = wordingQuestion(line, words, better, whole);
      dropped.push(...made.dropped);
      if (made.question) questions.set(line, made.question);
    }
  }
  return { questions, dropped };
}

export type Looked =
  | {
      ok: true;
      questions: Map<string, Question>;
      dropped: Dropped[];
      answer: unknown;
    }
  | { ok: false; why: Why };

export type ToLookAt = { title: string; lines: string[]; steps: string[] };

/**
 * One look. Only the title, the numbered lines and the steps are sent. The
 * questions are by line, the code's own "Which pepper?" among them.
 */
export async function lookOver(
  db: Db,
  { title, lines, steps }: ToLookAt,
): Promise<Looked> {
  const sent = lines
    .slice(0, MOST_ASKED)
    .map((line) => line.slice(0, MAX.ingredients.length));
  const content = JSON.stringify({
    title: title.slice(0, MAX.title),
    ingredients: sent.map((text, i) => ({ line: i + 1, text })),
    steps: steps.join("\n").slice(0, MOST_STEPS),
    unknown: sent.flatMap((line, i) =>
      isHeading(line) || parseIngredient(line).recognised ? [] : [i + 1],
    ),
  });
  const result = await askClaude(db, {
    job: "look",
    system: LOOK_SYSTEM,
    content,
    schema: LOOK_SCHEMA,
  });
  if (!result.ok) return result;
  const sifted = sift(sent, result.answer, { title, steps });
  if (!sifted) return { ok: false, why: "failed" };

  const questions = new Map(
    sent.flatMap((line) => {
      const question = questionFor(line) ?? sifted.questions.get(line);
      return question ? [[line, question] as const] : [];
    }),
  );
  return {
    ok: true,
    questions,
    dropped: sifted.dropped,
    answer: result.answer,
  };
}

/** The questions a form carries, checked again: a browser can post anything. */
export function readAsked(data: FormData): Asked[] {
  const asked: Asked[] = [];
  for (let i = 0; i < MOST_ASKED; i += 1) {
    const text = (name: string) => {
      const value = data.get(`ask${i}${name}`);
      return typeof value === "string" ? value : undefined;
    };
    const line = text("line");
    if (line === undefined) break;
    if (line.length > MAX.ingredients.length) continue;
    const options = data.getAll(`ask${i}option`).slice(0, MOST_WORDINGS);
    const question =
      questionFor(line) ??
      wordingQuestion(line, text("word"), options).question;
    if (!question) continue;
    const pick = text("pick");
    const picked = question.choices.find(({ words }) => words === pick)?.words;
    asked.push({ id: text("id"), line, question, picked: picked ?? "" });
  }
  return asked;
}

const foodsOf = (line: string) =>
  parseIngredient(line).foods.map((food) => food.text);

/**
 * The picked answer as it applies to a line: the recipe's own, or our words for
 * it. Undefined where it doesn't apply, so that line is left alone.
 */
export function writeFor({ line, question, picked }: Omit<Asked, "id">) {
  const pepper = Boolean(questionFor(line));
  return (text: string): string | undefined => {
    // Ours has to name the same food, so "sour cream" isn't taken for "cream".
    if (text !== line && !isDeepStrictEqual(foodsOf(text), foodsOf(line))) {
      // The code's own question reads each line for itself.
      if (!pepper) return;
    }
    const here = pepper
      ? questionFor(text)
      : wordingQuestion(text, question.word, [picked]).question;
    return here?.choices.some(({ words }) => words === picked)
      ? worded(text, here, picked)
      : undefined;
  };
}
