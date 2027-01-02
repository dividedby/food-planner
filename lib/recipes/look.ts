// Claude looks over a recipe's ingredient lines and suggests clearer words. Code
// throws away anything it can't stand behind, and words every question. Nothing
// here writes a recipe. Server only.

import { setImmediate } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { isBroad, isKind } from "../allergy/broad";
import {
  checkRecipe,
  isHeading,
  isOptional,
  shortNamesOn,
  type Hit,
  type Rules,
} from "../allergy/check";
import { ruleName } from "../allergy/choices";
import { screen } from "../allergy/screen";
import { ALLERGENS, GROUPS } from "../allergy/tags";
import { lineNotes } from "../allergy/words";
import { askClaude, type Why } from "../claude";
import { LOOK_SCHEMA, LOOK_SYSTEM } from "../claude/look-prompt";
import type { Db } from "../db/client";
import { getAllergies, getFoodsToAvoid } from "../db/household";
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
// A person won't answer more, and each line costs work to check.
const MOST_QUESTIONS = 20;
const TOO_MANY = `only ${MOST_QUESTIONS} lines to a look`;
const MOST_STEPS = 6000;

// Where a recipe says it's from, in the forms and on a saved one. The title
// isn't: "delish" there is only a word.
const ADDRESS_FIELDS = ["url", "link", "tried"];
const NAME_FIELDS = ["sourceName", "bookName", "personName", "sourceDetail"];
// Anywhere in an address, as in an archive's copy of a page.
// Google Translate's copy of a page puts "-" for "." in the host.
const DELISH_ADDRESS =
  /(?<![a-z0-9-])delish\.com(?![a-z0-9-]|\.[a-z0-9])|(?<![a-z0-9])delish-com\.translate\.goog/i;
const DELISH_NAME = /\bdelish\b/i;

/**
 * An address may carry another one, spelled with %2F and the like. One at a
 * time, so a broken "%" elsewhere doesn't keep the rest from being read.
 */
const spelledOut = (address: string) =>
  address.replace(/%([0-9a-f]{2})/gi, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16)),
  );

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
/** One line, with names standing where steps would. */
const recipeOf = (line?: string, names: Iterable<string> = []): Recipe => ({
  title: "",
  body: {
    ingredients: line === undefined ? [] : [{ id: "i1", text: line }],
    steps: [...names].map((name) => ({ id: name, text: name })),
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

const ruleOf = ({ kind, rule }: Hit) => `${kind} ${rule}`;
const placed = (hit: Hit) => `${ruleOf(hit)} ${hit.where.id}`;

// A "maybe" for one food, such as red onion on "onion", is what a clarification
// settles, so it's never compared. A made product gives one for every food.
const settles = (hit: Hit) =>
  hit.rule.startsWith("food:") && hit.level === "maybe";

/** The rules these hits are about, so no others are looked for. */
function rulesIn(hits: Hit[]) {
  const of = (kind: Hit["kind"]) => [
    ...new Set(hits.filter((hit) => hit.kind === kind).map((hit) => hit.rule)),
  ];
  return { allergies: of("allergy"), avoid: of("avoid") };
}

/** Whether the new warning says at least as much as the old one did. */
function asStrong(now: Hit, was: Hit) {
  const soft = softening(now);
  return (
    RANK[now.level] >= RANK[was.level] &&
    (!Object.keys(soft).length || isDeepStrictEqual(soft, softening(was)))
  );
}

/**
 * What an ingredient line leaves of the warnings from the title and steps. It
 * can only change one by having the food itself, or a longer name for it, so
 * only those names are checked again. Also how surely the line has each.
 */
function beside(line: string, said: Hit[]) {
  const short = shortNamesOn(line);
  const again = new Set(
    said.map((hit) => hit.where.id!).filter((name) => short.has(name)),
  );
  const { hits } = checkRecipe(recipeOf(line, again), rulesIn(said));

  const surest = new Map<string, number>();
  const rechecked = new Map<string, Hit>();
  for (const hit of hits) {
    if (hit.where.type === "step") rechecked.set(placed(hit), hit);
    else if (!Object.keys(softening(hit)).length) {
      surest.set(ruleOf(hit), RANK[hit.level]);
    }
  }
  const left = said.flatMap((hit) => {
    if (again.has(hit.where.id!)) return rechecked.get(placed(hit)) ?? [];
    return RANK[hit.level] > (surest.get(ruleOf(hit)) ?? 0) ? hit : [];
  });
  return { left: left.filter((hit) => !settles(hit)), surest };
}

/**
 * Whether `after`, in a line's place, would quiet the title or a step. `gone`
 * is the warnings it takes off the line.
 */
function quiets(after: string, said: Hit[], gone: ReadonlySet<string>) {
  const { left, surest } = beside(after, said);
  const now = new Map(left.map((hit) => [placed(hit), RANK[hit.level]]));
  const short = shortNamesOn(after);
  return said.some((was) => {
    const may = was.level === "maybe";
    return (
      (now.get(placed(was)) ?? 0) < RANK[was.level] &&
      // A step needn't say what the line now says as surely: its "has" or "may".
      (surest.get(ruleOf(was)) ?? 0) < (may ? RANK.maybe : RANK.has) &&
      // Nor keep the "may" of the broad name the wording has just settled.
      !(may && gone.has(ruleOf(was)) && short.has(was.where.id!))
    );
  });
}

/** The rest of a recipe, for what its title and steps say about a line. */
export type Context = { title: string; steps: string[] };

// How much is done between one chance for other work to run and the next.
const TEXTS_AT_ONCE = 10;
const NAMES_AT_ONCE = 200;
const LINES_AT_ONCE = 5;

/**
 * The warnings from the title, steps and headings that the recipe's lines
 * leave standing, each placed at the name that gave it. The long text is read
 * once, and the names stand for it from then on.
 */
function* proseOf(
  lines: string[],
  { title, steps }: Context,
): Generator<void, Hit[]> {
  const found = new Set<string>();
  const texts = [title, ...steps, ...lines.filter(isHeading)];
  for (const [i, text] of texts.entries()) {
    for (const { name } of screen(text)) found.add(name);
    if (i % TEXTS_AT_ONCE === TEXTS_AT_ONCE - 1) yield;
  }
  const names = [...found];
  let said: Hit[] = [];
  for (let at = 0; at < names.length; at += NAMES_AT_ONCE) {
    yield;
    const some = hitsOn(
      recipeOf(undefined, names.slice(at, at + NAMES_AT_ONCE)),
    );
    said = said.concat(some.filter((hit) => !settles(hit)));
  }
  for (const [i, line] of lines.entries()) {
    if (said.length && !isHeading(line)) said = beside(line, said).left;
    if (i % LINES_AT_ONCE === 0) yield;
  }
  return said;
}

/**
 * The warnings that writing `wording` over the words takes off a line, or
 * undefined when it may not be written. A "has" is never lost or said more
 * weakly. A "may have" goes only when the words are a broad name and the wording
 * is one of its kinds, without making the food optional.
 */
function judgeFrom(line: string, words: string, said?: Hit[]) {
  const alone = hitsOn(recipeOf(line));
  return (after: string, wording: string): Hit[] | undefined => {
    // Only what was there can get weaker.
    const { hits } = checkRecipe(recipeOf(after), rulesIn(alone));
    const settled =
      isKind(words, wording) && (isOptional(line) || !isOptional(after));
    const gone: Hit[] = [];
    for (const was of alone) {
      const now = hits.filter((hit) => ruleOf(hit) === ruleOf(was));
      if (now.some((hit) => asStrong(hit, was))) continue;
      const may = was.level === "maybe" && !now.length;
      if (may && (settles(was) || settled)) gone.push(was);
      else if (!settles(was)) return;
    }
    // A longer name can change what "milk" in a step is taken to mean.
    if (said?.length && quiets(after, said, new Set(gone.map(ruleOf)))) return;
    return gone;
  };
}

const NO_RULES: Rules = { allergies: null, avoid: [] };
const OR = new Intl.ListFormat("en", { type: "disjunction" });

/**
 * "Clears “may have peanuts or soy”", the household's own first. Beef, pork and
 * the like, and a single food, are only named when they're on their list.
 */
function clearsText(gone: Hit[], { allergies, avoid }: Rules) {
  const theirs = new Set([...(allergies ?? []), ...avoid]);
  const named = gone
    .map((hit) => hit.rule)
    .filter((rule) =>
      rule.startsWith("food:")
        ? allergies?.includes(rule)
        : rule.startsWith("allergen:") || theirs.has(rule),
    )
    .sort((a, b) => Number(theirs.has(b)) - Number(theirs.has(a)));
  if (!named.length) return;
  return `Clears “may have ${OR.format(new Set(named.map(ruleName)))}”`;
}

/** What of the household's a line would warn of, in the app's own words. */
function warnsOf(line: string, rules: Rules) {
  const body = { ingredients: [{ id: "i1", text: line }], steps: [] };
  const result = checkRecipe({ title: "", body }, rules);
  // Only what it has or may have. An unread line isn't either.
  return lineNotes({ ...result, unknownLines: [] }, rules, body).get("i1");
}

/**
 * Each choice says what of the household's it warns of, and those go after the
 * ones that don't. None is hidden: it may be what the recipe really uses.
 */
function forHousehold(
  line: string,
  question: Question,
  rules: Rules,
): Question {
  if (!rules.allergies?.length && !rules.avoid.length) return question;
  const choices = question.choices.map((choice) => {
    const warns = warnsOf(worded(line, question, choice.words), rules);
    return warns ? { ...choice, warns } : choice;
  });
  return {
    ...question,
    choices: [
      ...choices.filter((choice) => !choice.warns),
      ...choices.filter((choice) => choice.warns),
    ],
  };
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
function refusal(line: string, at: number, word: string, wording: string) {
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
}

/** The question these wordings make about a line, and what was thrown away. */
function wordingQuestion(
  line: string,
  word: unknown,
  better: unknown,
  said?: Hit[],
  rules = NO_RULES,
) {
  const dropped: Dropped[] = [];
  // `checked` is whether it came to the costly part.
  const drop = (why: string) => {
    dropped.push({ line, words: String(word), why });
    return { question: undefined, dropped, checked: false };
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
  // Each once, and no more than could be shown, before any is checked.
  const offered = [
    ...new Set(
      (Array.isArray(better) ? better : []).filter(
        (one): one is string => typeof one === "string",
      ),
    ),
  ].slice(0, MOST_WORDINGS);
  if (!offered.length) return drop("no wording was offered");
  const judge = judgeFrom(line, words, said);
  const kept = offered.flatMap((one) => {
    const wrong = refusal(line, at, words, one);
    const gone = wrong
      ? undefined
      : judge(worded(line, { word: words, at }, one), one);
    if (gone) return [{ words: one, clears: clearsText(gone, rules) }];
    const why = wrong ?? "weakens an allergy warning";
    dropped.push({ line, words, wording: one, why });
    return [];
  });
  if (!kept.length) return { question: undefined, dropped, checked: true };
  const question = forHousehold(
    line,
    {
      ask:
        kept.length === 1
          ? `Did you mean “${kept[0].words}”?`
          : `Which ${words}?`,
      word: words,
      at,
      choices: kept.map(({ words: one, clears }) => ({
        id: one,
        label: one[0].toUpperCase() + one.slice(1),
        words: one,
        ...(clears && { clears }),
      })),
    },
    rules,
  );
  return { question, dropped, checked: true };
}

// `sift`, stopping between lines so a caller can let other work run.
function* sifting(
  lines: string[],
  answer: unknown,
  context?: Context,
  rules?: Rules,
) {
  const unclear = (answer as { unclear?: unknown } | null)?.unclear;
  if (!Array.isArray(unclear)) return;
  const said =
    context && unclear.length ? yield* proseOf(lines, context) : undefined;
  const questions = new Map<string, Question>();
  const dropped: Dropped[] = [];
  const checked = new Set<string>();
  for (const one of unclear.slice(0, MOST_ASKED)) {
    const {
      line: number,
      words,
      better,
    } = (one ?? {}) as Record<string, unknown>;
    const line = Number.isInteger(number)
      ? lines[(number as number) - 1]
      : undefined;
    const drop = (why: string) =>
      dropped.push({ line, words: String(words), why });
    if (line === undefined) drop("there's no such line");
    else if (checked.has(line)) drop("one question a line");
    else if (checked.size >= MOST_QUESTIONS) drop(TOO_MANY);
    else {
      const made = wordingQuestion(line, words, better, said, rules);
      dropped.push(...made.dropped);
      if (made.question) questions.set(line, made.question);
      if (made.checked) {
        checked.add(line);
        yield;
      }
    }
  }
  return { questions, dropped };
}

/**
 * Claude's answer, checked against the numbered lines it was sent. Undefined
 * when it isn't an answer at all. `rules` are the household's.
 */
export function sift(
  lines: string[],
  answer: unknown,
  context?: Context,
  rules?: Rules,
) {
  const work = sifting(lines, answer, context, rules);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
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

export const householdRules = (db: Db): Rules => ({
  allergies: getAllergies(db),
  avoid: getFoodsToAvoid(db),
});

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
    broad: sent.flatMap((line, i) => (isBroad(line) ? [i + 1] : [])),
  });
  const result = await askClaude(db, {
    job: "look",
    system: LOOK_SYSTEM,
    content,
    schema: LOOK_SCHEMA,
  });
  if (!result.ok) return result;
  // Used here only. Nothing about the household is sent.
  const rules = householdRules(db);
  const work = sifting(sent, result.answer, { title, steps }, rules);
  let step = work.next();
  while (!step.done) {
    // Other requests run in between, as checking takes a while.
    await setImmediate();
    step = work.next();
  }
  const sifted = step.value;
  if (!sifted) return { ok: false, why: "failed" };

  const asked = [
    ...new Map(
      sent.flatMap((line) => {
        const own = questionFor(line);
        const question = own
          ? forHousehold(line, own, rules)
          : sifted.questions.get(line);
        return question ? [[line, question] as const] : [];
      }),
    ),
  ];
  return {
    ok: true,
    questions: new Map(asked.slice(0, MOST_QUESTIONS)),
    dropped: [
      ...sifted.dropped,
      ...asked.slice(MOST_QUESTIONS).map(([line]) => ({ line, why: TOO_MANY })),
    ],
    answer: result.answer,
  };
}

/**
 * The questions a form carries, checked again: a browser can post anything. What
 * each choice clears and warns of is worked out here, never read from it.
 */
export function readAsked(data: FormData, rules = NO_RULES): Asked[] {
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
    const own = questionFor(line);
    const question = own
      ? forHousehold(line, own, rules)
      : wordingQuestion(line, text("word"), options, undefined, rules).question;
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
