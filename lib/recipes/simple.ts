// A simple meal: a dinner that needs no recipe. Its lines are for one person,
// one to a food, and some are extras, taken only when wanted. An extra is marked
// by its line's id, never by words on the line.

import { isHeading, isOptional } from "../allergy/check";
import type { NightPicks, Picks, RecipeBody } from "../db/schema";
import { parseIngredient } from "../ingredients";
import type { StickerId } from "../stickers";
import { MAX, SAME_STICKER } from "./categories";
import {
  checkSticker,
  chooseSticker,
  formValues,
  linesOf,
  short,
  type FormState,
} from "./form";
import type { Asked } from "./look";
import { MOST } from "./size";

export const SIMPLE_FIELDS = ["title", "need", "extras", "sticker"] as const;

/** What the simple meal forms answer */
export type SimpleState = FormState & {
  /** The meal the edit was typed over */
  was?: string;
  /** What "Pick for me" would draw */
  suggested?: StickerId;
  /** As in AddState */
  words?: Asked[];
  looked?: string[];
  unsaved?: boolean;
  note?: string;
};

export type SimpleMeal = {
  title: string;
  need: string[];
  extras: string[];
  /** Left out to keep the sticker it has */
  look?: { sticker: StickerId; stickerMissing: boolean };
};

type Line = RecipeBody["ingredients"][number];

/** What one night takes: the must-haves, and the extras picked, by line id. */
export function nightBody(
  body: RecipeBody,
  extraLines: readonly string[] | null,
  picks: readonly string[] = [],
): RecipeBody {
  const extras = new Set(extraLines);
  const picked = new Set(picks);
  const ingredients = body.ingredients.filter(
    ({ id }) => !extras.has(id) || picked.has(id),
  );
  return { ...body, ingredients };
}

/** A number of people that can be eating. */
export const isEating = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= MOST;

/**
 * Picks as they stand for a meal with these extras: a tick only ever points at
 * one of them, each once and in the meal's order.
 */
export function cleanPicks(
  picks: Picks | null | undefined,
  extraLines: readonly string[] | null,
): Picks {
  const ticked = new Set(picks?.extras);
  return {
    eating: isEating(picks?.eating) ? picks.eating : null,
    extras: (extraLines ?? []).filter((id) => ticked.has(id)),
  };
}

type Meal = { id: number; createdAt: Date; extraLines: string[] | null };

/** Whether a night's picks were made for this meal. */
export const picksFor = (
  stored: NightPicks | null | undefined,
  recipe: Meal,
): stored is NightPicks =>
  stored?.recipe === recipe.id && stored.made === recipe.createdAt.getTime();

/** A night's number and ticks for this meal, none when it has none for it. */
export const nightPicks = (
  stored: NightPicks | null | undefined,
  recipe: Meal,
) =>
  cleanPicks(picksFor(stored, recipe) ? stored : undefined, recipe.extraLines);

/**
 * The night's own copy of a simple meal, once cooked: what was chosen, with each
 * amount typed for one, so it reads at the number eating.
 */
export function eatenMeal(
  body: RecipeBody,
  extraLines: readonly string[] | null,
  { eating, extras }: Picks,
): RecipeBody {
  const chosen = nightBody(body, extraLines, extras);
  return {
    ...chosen,
    simple: true,
    ...(eating ? { servings: eating } : { servings: 1, each: true }),
    ingredients: chosen.ingredients.map(({ id, text }) => ({
      id,
      text,
      ...(eating && { at: 1 }),
    })),
  };
}

/** A saved meal's two boxes. */
export function simpleLines({
  original,
  extraLines,
}: {
  original: RecipeBody;
  extraLines: readonly string[] | null;
}) {
  const extras = new Set(extraLines);
  const box = (extra: boolean) =>
    original.ingredients
      .filter(({ id }) => extras.has(id) === extra)
      .map(({ text }) => text);
  return { need: box(false), extras: box(true) };
}

const OPTIONAL_END = ", optional";

/** An extra as a recipe writes it. */
export const asOptional = (text: string) =>
  isOptional(text) ? text : `${text.replace(/[\s.,;:]+$/, "")}${OPTIONAL_END}`;

/** The foods a line names, when Picnic knows every one. */
function foodsIn(text: string) {
  const { foods } = parseIngredient(text);
  return foods.length && foods.every((food) => food.foodId)
    ? foods
        .map((food) => food.foodId)
        .sort()
        .join()
    : undefined;
}

const sameWords = (line: string, typed: string) => line === typed;
const sameFoods = (line: string, typed: string) => {
  const foods = foodsIn(typed);
  return foods !== undefined && foodsIn(line) === foods;
};

/**
 * Which saved line each typed one is, must-haves first and then extras, as they
 * are typed. A line is looked for in its own box, then in the other: by the same
 * words first, then the same foods. Any other is new. No line is given twice.
 */
export function matchLines(
  { need, extras }: { need: readonly string[]; extras: readonly string[] },
  old: readonly Line[],
  extraLines: readonly string[] | null = [],
) {
  const wasExtra = new Set(extraLines);
  const typed = [
    ...need.map((text) => ({ text, extra: false })),
    ...extras.map((text) => ({ text, extra: true })),
  ];
  const unused = new Set(old);
  const ids: (string | undefined)[] = typed.map(() => undefined);
  for (const own of [true, false]) {
    for (const same of [sameWords, sameFoods]) {
      typed.forEach(({ text, extra }, i) => {
        if (ids[i]) return;
        const found = [...unused].find(
          (line) =>
            (wasExtra.has(line.id) === extra) === own && same(line.text, text),
        );
        if (!found) return;
        unused.delete(found);
        ids[i] = found.id;
      });
    }
  }
  return typed.map(({ text }, i) => ({ ...(ids[i] && { id: ids[i] }), text }));
}

// Anywhere a line says it may be left out, the code would not buy it.
const saysOptional = (line: string) =>
  isOptional(line) || /\boptional\b/i.test(line);

/** What's wrong with one box's lines, if anything is. */
function problem(lines: string[], extra: boolean) {
  // Room for what "Add steps" writes on an extra.
  const length = MAX.ingredients.length - (extra ? OPTIONAL_END.length : 0);
  if (lines.some((line) => line.length > length)) {
    return `Keep each line to ${length} characters.`;
  }
  const heading = lines.find(isHeading);
  if (heading) {
    return `“${heading}” is a heading. Put one food on each line.`;
  }
  const optional = lines.find(saysOptional);
  if (optional) {
    return extra
      ? `“${optional}” says it’s optional. Take that part out: everything under Extras already is.`
      : `“${optional}” says it’s optional. Take that part out, and put it under Extras if you might leave it out.`;
  }
}

/**
 * Reads the form for a new meal or an edit of one. Anything can be posted, so
 * every field is checked and capped here.
 */
export function parseSimpleForm(
  data: FormData,
): { ok: true; meal: SimpleMeal } | { ok: false; errors: FormState["errors"] } {
  const values = formValues(data, SIMPLE_FIELDS);
  const errors: Record<string, string> = {};

  const title = short(errors, "title", values.title, MAX.title);
  if (!title) errors.title = "Give it a name.";

  const need = linesOf(values.need);
  const extras = linesOf(values.extras);
  const most = MAX.ingredients.lines;
  const over = (field: string) =>
    (errors[field] = `Keep it to ${most} lines, extras counted.`);
  const needWrong = problem(need, false);
  const extrasWrong = problem(extras, true);
  if (needWrong) errors.need = needWrong;
  if (extrasWrong) errors.extras = extrasWrong;
  if (!need.length) errors.need = "Add at least one food you need.";
  else if (need.length > most) over("need");
  else if (need.length + extras.length > most) over("extras");
  checkSticker(errors, values.sticker, SAME_STICKER);

  if (Object.keys(errors).length) return { ok: false, errors };

  const look =
    values.sticker === SAME_STICKER
      ? undefined
      : chooseSticker(values.sticker, title, need);
  return { ok: true, meal: { title, need, extras, ...(look && { look }) } };
}
