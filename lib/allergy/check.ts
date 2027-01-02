// Checks a recipe against allergies and foods to avoid (ADR 0003). Pass the
// version being shown, plus the notes on its kept changes.

import type { RecipeBody } from "../db/schema";
import { FOODS, getFood, parseIngredient } from "../ingredients";
import type { FoodId } from "../ingredients/foods";
import { ALLERGEN_FOODS, covers, isForm, MADE_OF, mayHold } from "./families";
import { screen, wordsOf, type Find } from "./screen";
import {
  ALLERGENS,
  GROUPS,
  tagsOf,
  type Allergen,
  type Group,
  type Tag,
} from "./tags";

export type RuleKey =
  `allergen:${Allergen}` | `group:${Group}` | `food:${FoodId}`;
/** As stored: `getAllergies` and `getFoodsToAvoid`. */
export type Rules = {
  allergies: readonly string[] | null;
  avoid: readonly string[];
};
export type Kind = "allergy" | "avoid";
export type Level = "has" | "maybe" | "mention";
export type Where = {
  type: "ingredient" | "step" | "title" | "note";
  id?: string;
};
export type Hit = {
  rule: RuleKey;
  kind: Kind;
  level: Level;
  where: Where;
  /** Only some choices on the line have it. */
  choiceOnly?: boolean;
  /** Then how many surely have it, how many may, and how many there are. */
  choices?: { sure: number; may: number; of: number };
  optional?: boolean;
};
export type CheckResult = {
  hits: Hit[];
  /** Ids of the ingredient lines the reader doesn't fully know. */
  unknownLines: string[];
  /** Stored rules that mean nothing here, so nothing was checked for them. */
  unknownRules: string[];
  noIngredients: boolean;
};
export type Recipe = {
  title: string;
  body: RecipeBody;
  notes?: readonly { id?: string; text: string }[];
};

/** An allergy to some foods is both: the food's family and its allergen. */
type Rule = {
  key: RuleKey;
  kind: Kind;
  tag?: Tag;
  food?: FoodId;
  /** Found wherever a food is normally made with this. */
  madeOf?: Tag;
};

function readRule(key: string, kind: Kind): Rule | undefined {
  const [type, name, ...rest] = key.split(":");
  const tags: readonly string[] =
    type === "allergen" ? ALLERGENS : type === "group" ? GROUPS : [];
  const rule = { key: key as RuleKey, kind };
  if (rest.length) return;
  if (tags.includes(name)) return { ...rule, tag: name as Tag };
  if (type !== "food" || !getFood(name)) return;
  const food = name as FoodId;
  const tag = kind === "allergy" ? ALLERGEN_FOODS[food] : undefined;
  return { ...rule, food, tag, madeOf: MADE_OF[food] };
}

type Strength = "has" | "may" | undefined;

function contains(rule: Rule, { food, tags }: Find): Strength {
  if (rule.tag && tags.has.has(rule.tag)) return "has";
  if (food && rule.food && covers(rule.food, food)) return "has";
  // Also for a dish the catalog doesn't have.
  if (rule.madeOf && tags.has.has(rule.madeOf)) return "has";
  if (rule.tag && tags.may.has(rule.tag)) return "may";
  if (!rule.food || rule.kind !== "allergy") return;
  // A made food could hold anything, "onion" may be the red one, and "oil" may
  // be olive oil.
  const could =
    tags.made ||
    (food && (isForm(food, rule.food) || mayHold(rule.food, food)));
  return could ? "may" : undefined;
}

function strongest(rule: Rule, finds: Find[]): Strength {
  const found = finds.map((find) => contains(rule, find));
  if (found.includes("has")) return "has";
  return found.includes("may") ? "may" : undefined;
}

// Only when the whole line is: "butter, plus more if desired" isn't.
const OPTIONAL = [
  /^\s*optional\b/i,
  /^[^,(]*\boptional\s*$/i,
  /[,(]\s*(optional|if desired|if you like)\s*(\)\s*)?$/i,
];
export const isOptional = (text: string) =>
  !/\bplus\b/i.test(text) && OPTIONAL.some((pattern) => pattern.test(text));

function readLine({ id, text }: { id: string; text: string }) {
  const { foods, join, recognised } = parseIngredient(text);
  const known: Find[] = foods.flatMap(({ text: name, foodId }) =>
    foodId
      ? [{ name, food: foodId as FoodId, tags: tagsOf(foodId as FoodId) }]
      : [],
  );
  return {
    where: { type: "ingredient", id } as Where,
    known,
    // Searched whole as well: "coconut and milk" reads as coconut milk.
    finds: [...known, ...screen(text)],
    recognised,
    choice: recognised && join === "or",
    optional: isOptional(text),
  };
}

type Line = ReturnType<typeof readLine>;

function lineHit(rule: Rule, line: Line): Hit[] {
  const found = strongest(rule, line.finds);
  if (!found) return [];
  const each = line.choice
    ? line.known.map((find) => contains(rule, find))
    : [];
  const some = each.some((strength) => strength !== found);
  const count = (strength: Strength) =>
    each.filter((other) => other === strength).length;
  return [
    {
      rule: rule.key,
      kind: rule.kind,
      level: found === "has" ? "has" : "maybe",
      where: line.where,
      ...(some && {
        choiceOnly: true,
        choices: { sure: count("has"), may: count("may"), of: each.length },
      }),
      ...(line.optional && { optional: true }),
    },
  ];
}

/** The endings of the listed names: "milk" for coconut milk. */
function shortNames(lines: Line[]) {
  const names = lines
    .flatMap((line) => line.finds)
    .flatMap(({ name, food }) => {
      const listed = food && getFood(food);
      return listed
        ? [name, listed.name, listed.plural ?? "", ...listed.aliases]
        : [name];
    });
  const short = new Set(
    names.flatMap((name) => {
      const words = wordsOf(name);
      return words.slice(1).flatMap((_, at) => {
        const ending = words.slice(at + 1).join(" ");
        return [ending, `${ending}s`];
      });
    }),
  );
  // Recipes use these two for each other.
  if (short.has("broth") || short.has("stock")) short.add("broth").add("stock");
  return short;
}

/** The names an ingredient line makes read as its longer food's. */
export const shortNamesOn = (text: string) =>
  shortNames([readLine({ id: "i1", text })]);

/**
 * How a name in a title, step or note counts. A short name for a listed food,
 * such as "milk" beside coconut milk, is likely that food: its "may" is dropped
 * and its "has" only asks for a check.
 */
function mention(rule: Rule, find: Find, short: Set<string>): Level[] {
  const found = contains(rule, find);
  if (!found) return [];
  if (short.has(find.name)) return found === "has" ? ["maybe"] : [];
  return [found === "has" ? "mention" : "maybe"];
}

const RANK: Record<Level, number> = { maybe: 1, mention: 2, has: 3 };

/** "For the sauce:" names no food to buy. "2 eggs:" does. */
export function isHeading(text: string) {
  const label = text.trim();
  return (
    label.endsWith(":") &&
    !/\p{N}/u.test(label) &&
    parseIngredient(label.slice(0, -1)).quantity === null
  );
}

export function checkRecipe(
  { title, body, notes = [] }: Recipe,
  { allergies, avoid }: Rules,
): CheckResult {
  const stored = [
    ...(allergies ?? []).map((key) => ({ key, kind: "allergy" as const })),
    ...avoid.map((key) => ({ key, kind: "avoid" as const })),
  ];
  const rules = stored.flatMap(({ key, kind }) => readRule(key, kind) ?? []);
  const unknownRules = stored
    .filter(({ key, kind }) => !readRule(key, kind))
    .map(({ key }) => key);

  const written = body.ingredients.filter(({ text }) => text.trim());
  const lines = written.filter(({ text }) => !isHeading(text)).map(readLine);
  const short = shortNames(lines);

  const prose = [
    ...written
      .filter(({ text }) => isHeading(text))
      .map(({ id, text }) => ({ where: { type: "ingredient", id }, text })),
    { where: { type: "title" }, text: title },
    ...body.steps.map(({ id, text }) => ({
      where: { type: "step", id },
      text,
    })),
    ...notes.map(({ id, text }) => ({ where: { type: "note", id }, text })),
  ].map(({ where, text }) => ({
    where: where as Where,
    finds: screen(text),
  }));

  const hits = rules.flatMap((rule) => {
    const listed = lines.flatMap((line) => lineHit(rule, line));
    // A mention adds nothing unless it is surer than the ingredient lines that
    // are sure to be used.
    const used = listed.filter((hit) => !hit.optional && !hit.choiceOnly);
    const surest = Math.max(0, ...used.map((hit) => RANK[hit.level]));
    const mentioned = prose.flatMap(({ where, finds }): Hit[] => {
      const [level] = finds
        .flatMap((find) => mention(rule, find, short))
        .sort((a, b) => RANK[b] - RANK[a]);
      return level && RANK[level] > surest
        ? [{ rule: rule.key, kind: rule.kind, level, where }]
        : [];
    });
    return [...listed, ...mentioned];
  });

  return {
    hits,
    unknownLines: lines
      .filter((line) => !line.recognised)
      .map((line) => line.where.id!),
    unknownRules,
    noIngredients: lines.length === 0,
  };
}

/** Whether a draft may use the recipe, may only offer it beside, or can't. */
export function draftStatus(
  { hits, unknownLines, unknownRules, noIngredients }: CheckResult,
  hasAllergies: boolean,
): "ok" | "check" | "blocked" {
  const blocked = hits.some(
    ({ level, kind }) =>
      level === "has" || (level === "mention" && kind === "allergy"),
  );
  if (blocked) return "blocked";
  const unsure =
    hits.length > 0 ||
    unknownRules.length > 0 ||
    (hasAllergies && (unknownLines.length > 0 || noIngredients));
  return unsure ? "check" : "ok";
}

const EVERY_FOOD = FOODS.map(({ id, name }) => ({ id, text: name }));

/**
 * The foods to avoid that the allergies already cover, with everything a rule for
 * each one finds.
 */
export function coveredByAllergies(rules: Rules): string[] {
  const body = { ingredients: EVERY_FOOD, steps: [] };
  const { hits } = checkRecipe({ title: "", body }, rules);
  const found = hits.filter((hit) => hit.level === "has");
  const allergic = new Set(
    found.filter((hit) => hit.kind === "allergy").map((hit) => hit.where.id),
  );
  return rules.avoid.filter((key) => {
    const avoided = found.filter(
      (hit) => hit.kind === "avoid" && hit.rule === key,
    );
    return (
      key.startsWith("food:") &&
      avoided.length > 0 &&
      avoided.every((hit) => allergic.has(hit.where.id))
    );
  });
}
