import { isDeepStrictEqual } from "node:util";
import { and, asc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { checkRecipe } from "../allergy/check";
import { rowWarning } from "../allergy/words";
import { recipeStock } from "../kitchen/stock";
import type { RecipeRow } from "../recipes/browse";
import { categoryIds, withCategories } from "../recipes/categories";
import { describeChanges } from "../recipes/changes";
import {
  applyChanges,
  fits,
  keptNotes,
  ourSize,
  ourVersion,
  wordedBy,
} from "../recipes/our-version";
import {
  canMakeOriginal,
  madeOriginal,
  typedByHand,
} from "../recipes/make-original";
import { shownSize, sizedLine } from "../recipes/size";
import {
  asOptional,
  cleanPicks,
  matchLines,
  nightBody,
  nightPicks,
  simpleLines,
  type SimpleMeal,
} from "../recipes/simple";
import { clarified } from "../recipes/unclear";
import { addressKey } from "../recipes/url";
import { listCategories } from "./categories";
import type { Db } from "./client";
import { getAllergies, getFoodsToAvoid } from "./household";
import { getKitchen } from "./kitchen";
import {
  changes,
  listLines,
  nights,
  recipes,
  sources,
  type ChangeEdit,
  type Picks,
  type RecipeBody,
} from "./schema";

type LineDraft = { id?: string; text: string; at?: number };
export type RecipeDraft = Omit<RecipeBody, "ingredients" | "steps"> & {
  ingredients: LineDraft[];
  steps: LineDraft[];
};
type Source = Pick<typeof sources.$inferSelect, "kind" | "name">;
type NewRecipe = Pick<
  typeof recipes.$inferInsert,
  | "title"
  | "kind"
  | "sourceDetail"
  | "url"
  | "sticker"
  | "stickerMissing"
  | "photo"
  | "lookedAt"
> & {
  source?: Source;
  original: RecipeDraft;
  /** The size to make our version for, when it isn't as written */
  makeFor?: number;
};
type Verdict = (typeof changes.$inferSelect)["verdict"];

// Lines without an id are new and take the next number. A line with an id must
// be one the current Original has, and keeps the size its amount is for: a fix
// is to its words.
function numberLines(
  draft: RecipeDraft,
  current: RecipeBody | null,
  lastLineId: number,
) {
  const number = (lines: LineDraft[], old: Line[], prefix: string) => {
    const unused = new Map(old.map((line) => [line.id, line]));
    return lines.map(({ id, text, at }) => {
      if (id === undefined) return { id: `${prefix}${++lastLineId}`, text };
      const was = unused.get(id);
      if (!was) throw new Error(`No line ${id} to keep`);
      unused.delete(id);
      const size = at ?? was.at;
      return { id, text, ...(size && { at: size }) };
    });
  };
  const body: RecipeBody = {
    ...draft,
    ingredients: number(draft.ingredients, current?.ingredients ?? [], "i"),
    steps: number(draft.steps, current?.steps ?? [], "s"),
  };
  return { body, lastLineId };
}
type Line = RecipeBody["ingredients"][number];

// The id of this source, adding it the first time it's used.
function sourceIdFor(db: Db, source: Source | undefined) {
  if (!source) return null;
  db.insert(sources).values(source).onConflictDoNothing().run();
  return db
    .select()
    .from(sources)
    .where(and(eq(sources.kind, source.kind), eq(sources.name, source.name)))
    .get()!.id;
}

/** Adds a new recipe. It never updates one that's already saved. */
export function saveRecipe(db: Db, recipe: NewRecipe, now: Date): number {
  const { source, original, makeFor, ...values } = recipe;
  return db.transaction((tx) => {
    const sourceId = sourceIdFor(tx, source);
    const { body, lastLineId } = numberLines(original, null, 0);
    const { id } = tx
      .insert(recipes)
      .values({
        ...values,
        sourceId,
        original: body,
        lastLineId,
        createdAt: now,
      })
      .returning()
      .get();
    if (makeFor) {
      const edit = { op: "scale" as const, servings: makeFor };
      addChange(tx, { recipeId: id, edit, verdict: "keep" }, now);
    }
    return id;
  });
}

/**
 * Adds a simple meal: its must-haves, then its extras, each line for one
 * person.
 */
export function saveSimpleMeal(
  db: Db,
  { title, need, extras, look, lookedAt }: SimpleMeal & { lookedAt?: Date },
  now: Date,
): number {
  return db.transaction((tx) => {
    const ingredients = [...need, ...extras].map((text) => ({ text }));
    const id = saveRecipe(
      tx,
      {
        title,
        kind: "simple",
        ...look,
        lookedAt,
        original: { servings: 1, ingredients, steps: [] },
      },
      now,
    );
    const lines = requireRecipe(tx, id).original.ingredients;
    markExtras(tx, id, lines.slice(need.length));
    return id;
  });
}

function markExtras(db: Db, recipeId: number, lines: { id: string }[]) {
  db.update(recipes)
    .set({ extraLines: lines.map((line) => line.id) })
    .where(eq(recipes.id, recipeId))
    .run();
}

/** What "Edit this meal" and "Add steps" showed. */
export function simpleWas({
  title,
  original,
  extraLines,
  sticker,
  stickerMissing,
}: NonNullable<ReturnType<typeof getRecipe>>) {
  return JSON.stringify({
    title,
    original,
    extraLines,
    sticker,
    stickerMissing,
  });
}

/**
 * Changes a simple meal itself. `was` is `simpleWas` as the page had it: if
 * someone saved something else since, nothing is written and this says "stale".
 * "full" is one that has steps by now.
 */
export function editSimpleMeal(
  db: Db,
  recipeId: number,
  { title, need, extras, look }: SimpleMeal,
  was: string,
): "saved" | "stale" | "full" {
  return db.transaction((tx) => {
    const recipe = requireRecipe(tx, recipeId);
    if (recipe.kind !== "simple") return "full";
    const { sticker, stickerMissing } = recipe;
    const next = look ?? { sticker, stickerMissing };
    // Already so, such as the same form sent twice.
    const same = isDeepStrictEqual(
      [title, { need, extras }, next.sticker, next.stickerMissing],
      [recipe.title, simpleLines(recipe), sticker, stickerMissing],
    );
    if (same) return "saved";
    if (was !== simpleWas(recipe)) return "stale";

    const ingredients = matchLines(
      { need, extras },
      recipe.original.ingredients,
      recipe.extraLines,
    );
    const original = { ...recipe.original, ingredients };
    correctOriginal(tx, recipeId, { title, original });
    const lines = requireRecipe(tx, recipeId).original.ingredients;
    markExtras(tx, recipeId, lines.slice(need.length));
    keepTicks(tx, recipeId);
    tx.update(recipes).set(next).where(eq(recipes.id, recipeId)).run();
    return "saved";
  });
}

// After an edit, drops every tick that no longer points at an extra, so one
// can't come back if its line is made an extra again.
function keepTicks(db: Db, recipeId: number) {
  const { lastPicks, extraLines } = requireRecipe(db, recipeId);
  if (lastPicks) {
    db.update(recipes)
      .set({ lastPicks: cleanPicks(lastPicks, extraLines) })
      .where(eq(recipes.id, recipeId))
      .run();
  }
  const planned = db
    .select()
    .from(nights)
    .where(eq(nights.plannedRecipeId, recipeId))
    .all();
  for (const { date, plannedPicks } of planned) {
    if (!plannedPicks) continue;
    const { extras } = cleanPicks(plannedPicks, extraLines);
    db.update(nights)
      .set({ plannedPicks: { ...plannedPicks, extras } })
      .where(eq(nights.date, date))
      .run();
  }
}

/**
 * Turns a simple meal into a recipe, with its extras as optional lines and its
 * amounts as written, for one. Our version is for `size`, the number last
 * eating, when there is one. There's no way back. `was` is as for
 * `editSimpleMeal`, and "full" is one that already has other steps.
 */
export function addSteps(
  db: Db,
  recipeId: number,
  steps: string[],
  was: string,
  size?: number | null,
): "saved" | "stale" | "full" {
  return db.transaction((tx) => {
    const recipe = requireRecipe(tx, recipeId);
    const { title, original } = recipe;
    if (recipe.kind !== "simple") {
      const has = original.steps.map((step) => step.text);
      return isDeepStrictEqual(has, steps) ? "saved" : "full";
    }
    if (was !== simpleWas(recipe)) return "stale";

    const extras = new Set(recipe.extraLines);
    const ingredients = original.ingredients.map((line) =>
      extras.has(line.id) ? { ...line, text: asOptional(line.text) } : line,
    );
    correctOriginal(tx, recipeId, {
      title,
      original: {
        ...original,
        ingredients,
        steps: steps.map((text) => ({ text })),
      },
    });
    tx.update(recipes)
      .set({ kind: "full", extraLines: null })
      .where(eq(recipes.id, recipeId))
      .run();
    const ours = size === undefined ? recipe.lastPicks?.eating : size;
    // One is what's written.
    if (ours && ours > 1) {
      const edit = { op: "scale" as const, servings: ours };
      addChange(tx, { recipeId, edit, verdict: "keep" }, new Date());
    }
    return "saved";
  });
}

export function getRecipe(db: Db, id: number) {
  const row = db
    .select()
    .from(recipes)
    .leftJoin(sources, eq(sources.id, recipes.sourceId))
    .where(eq(recipes.id, id))
    .get();
  return row && { ...row.recipes, source: row.sources };
}

export function requireRecipe(db: Db, id: number) {
  const recipe = getRecipe(db, id);
  if (!recipe) throw new Error(`No recipe ${id}`);
  return recipe;
}

/**
 * The recipe's changes, without the ones since folded into its Original. A
 * simple meal has one version, so any an older release added to one are passed
 * over.
 */
export function getChanges(db: Db, recipeId: number) {
  if (getRecipe(db, recipeId)?.kind === "simple") return [];
  return db
    .select()
    .from(changes)
    .where(and(eq(changes.recipeId, recipeId), eq(changes.folded, false)))
    .all();
}

/** The changes noted for a night with the recipe cooked then, in words. */
export function nightChanges(
  db: Db,
  { date, actualRecipeId }: { date: string; actualRecipeId: number | null },
) {
  if (!actualRecipeId) return [];
  const { title, original } = requireRecipe(db, actualRecipeId);
  // This night's own, with the ones folded into the Original since.
  const noted = db
    .select()
    .from(changes)
    .where(
      and(eq(changes.recipeId, actualRecipeId), eq(changes.nightDate, date)),
    )
    .all();
  const rows = new Map(noted.map((one) => [one.id, one]));
  const others = getChanges(db, actualRecipeId).filter(
    (one) => !rows.has(one.id),
  );
  return describeChanges(
    { title, body: original },
    [...others, ...noted],
    listCategories(db),
  ).flatMap((one) => {
    const row = rows.get(one.id);
    if (!row) return [];
    // A folded one's note is the words it had.
    return row.folded
      ? [{ ...one, words: one.note, note: null, folded: true }]
      : [{ ...one, folded: false }];
  });
}

export function getOurVersion(db: Db, id: number) {
  const { title, original } = requireRecipe(db, id);
  return ourVersion({ title, body: original }, getChanges(db, id));
}

// The saved recipes, or those of `ids`, and what makes each one's row. With a
// night's `picks`, a simple meal is checked as that night has it: the must-haves
// and the extras ticked, at the number eating.
function recipeRows(db: Db, kitchen = getKitchen(db), ids?: number[]) {
  const changed = Map.groupBy(
    db
      .select()
      .from(changes)
      .where(
        and(
          eq(changes.folded, false),
          ids ? inArray(changes.recipeId, ids) : isNotNull(changes.recipeId),
        ),
      )
      .all(),
    (change) => change.recipeId,
  );
  // Oldest first, so the latest rating of each recipe is the one kept.
  const ratings = new Map(
    db
      .select({ id: nights.actualRecipeId, rating: nights.rating })
      .from(nights)
      .where(and(isNotNull(nights.actualRecipeId), isNotNull(nights.rating)))
      .orderBy(asc(nights.date))
      .all()
      .map((night) => [night.id, night.rating]),
  );
  const rules = { allergies: getAllergies(db), avoid: getFoodsToAvoid(db) };
  const anyRules = Boolean(rules.allergies?.length || rules.avoid.length);
  const saved = db
    .select()
    .from(recipes)
    .leftJoin(sources, eq(sources.id, recipes.sourceId))
    .where(ids && inArray(recipes.id, ids))
    .all();

  function row(
    { recipes: recipe, sources: source }: (typeof saved)[number],
    picks?: Picks,
  ): RecipeRow {
    const simple = recipe.kind === "simple";
    const own = simple ? [] : (changed.get(recipe.id) ?? []);
    const { title, body } = ourVersion(
      { title: recipe.title, body: recipe.original },
      own,
    );
    const night = simple ? picks : undefined;
    // Warnings read every line of a recipe, and what a night takes of a simple
    // meal. The kitchen is only asked for what's sure to be used, so not for a
    // simple meal's extras that no night has ticked.
    const used = simple
      ? nightBody(body, recipe.extraLines, picks?.extras)
      : body;
    const result =
      anyRules &&
      checkRecipe(
        { title, body: night ? used : body, notes: keptNotes(own) },
        rules,
      );
    // The lines as the recipe's page opens: at our own size.
    const size = night?.eating
      ? { for: night.eating }
      : shownSize(undefined, ourSize(own)?.servings, body);
    const stock =
      kitchen &&
      recipeStock(
        kitchen,
        used.ingredients.map(
          (line) => sizedLine(line, body.servings, size).text,
        ),
      );
    return {
      id: recipe.id,
      made: recipe.createdAt.getTime(),
      kind: recipe.kind,
      title,
      totalMinutes: body.totalMinutes,
      categories: categoryIds(body),
      sticker: recipe.sticker,
      source,
      rating: ratings.get(recipe.id) ?? null,
      warning: result ? rowWarning(result, rules) : undefined,
      stock,
    };
  }

  return { saved, row };
}

/**
 * Every recipe as our version has it, A to Z, each checked against our rules,
 * and against what's in the kitchen when there's anything in it. A simple meal
 * is warned of for every food. With `ids`, only those.
 */
export function listRecipes(
  db: Db,
  kitchen = getKitchen(db),
  ids?: number[],
): RecipeRow[] {
  const { saved, row } = recipeRows(db, kitchen, ids);
  return saved
    .map((one) => row(one))
    .sort((a, b) =>
      a.title.localeCompare(b.title, "en", { sensitivity: "base" }),
    );
}

/**
 * Each night's planned dinner as that night has it, by date, for the nights with
 * a recipe still saved. One meal on two nights can differ.
 */
export function plannedRows(
  db: Db,
  planned: readonly (typeof nights.$inferSelect | undefined)[],
  kitchen = getKitchen(db),
) {
  const ids = planned.flatMap((night) => night?.plannedRecipeId ?? []);
  const { saved, row } = recipeRows(db, kitchen, ids);
  const byId = new Map(saved.map((one) => [one.recipes.id, one]));
  return new Map(
    planned.flatMap((night) => {
      const one = byId.get(night?.plannedRecipeId ?? 0);
      if (!night || !one) return [];
      const picks = nightPicks(night.plannedPicks, one.recipes);
      return [[night.date, row(one, picks)]] as const;
    }),
  );
}

/** The sources used before. */
export function listSources(db: Db) {
  return db.select().from(sources).orderBy(asc(sources.name)).all();
}

/** The recipe saved with this address, or one that only looks different. */
export function findRecipeByUrl(
  db: Db,
  url: string,
  exceptId?: number,
): number | undefined {
  const key = addressKey(url);
  return db
    .select({ id: recipes.id, url: recipes.url })
    .from(recipes)
    .where(isNotNull(recipes.url))
    .all()
    .find((row) => row.id !== exceptId && addressKey(row.url!) === key)?.id;
}

/** What "Edit source and sticker" can change, as it's saved now. */
export function detailsOf(recipe: NonNullable<ReturnType<typeof getRecipe>>) {
  const { source, sourceDetail, url, sticker, stickerMissing } = recipe;
  return {
    source: source && { kind: source.kind, name: source.name },
    sourceDetail,
    url,
    sticker,
    stickerMissing,
  };
}

/**
 * Changes where a recipe is from and its sticker, never its title or Original.
 * `expected` is what the person was looking at: if someone saved something else
 * since, nothing is written and this returns false.
 */
export function updateRecipeDetails(
  db: Db,
  recipeId: number,
  details: {
    source?: Source;
    sourceDetail: string | null;
    url: string | null;
    sticker?: NewRecipe["sticker"];
    stickerMissing?: boolean;
  },
  expected: ReturnType<typeof detailsOf>,
): boolean {
  return db.transaction((tx) => {
    const current = detailsOf(requireRecipe(tx, recipeId));
    const next = { ...current, ...details, source: details.source ?? null };
    // Already so, such as the same form sent twice.
    if (isDeepStrictEqual(next, current)) return true;
    if (!isDeepStrictEqual(expected, current)) return false;
    const { source, ...values } = next;
    tx.update(recipes)
      .set({ ...values, sourceId: sourceIdFor(tx, source ?? undefined) })
      .where(eq(recipes.id, recipeId))
      .run();
    return true;
  });
}

// A recipe's content apart from line ids, without unset facts, and with its
// categories as we'd write them.
function content(title: string, body: RecipeDraft) {
  const texts = (lines: LineDraft[]) => lines.map((line) => line.text);
  return JSON.parse(
    JSON.stringify({
      ...withCategories(body, categoryIds(body)),
      title,
      ingredients: texts(body.ingredients),
      steps: texts(body.steps),
    }),
  );
}

// Nights still to be recorded take the title the recipe has now.
function retitlePlanned(db: Db, recipeId: number) {
  db.update(nights)
    .set({ plannedTitle: getOurVersion(db, recipeId).title })
    .where(and(eq(nights.plannedRecipeId, recipeId), isNull(nights.actualKind)))
    .run();
}

/**
 * Fixes an import mistake, so the Original matches its source. This and
 * `makeOriginal` are the only code that updates a saved title or Original
 * (ADR 0009), and a simple meal's edits go through it. Nights still to be
 * recorded take the new title; recorded nights stay as they were.
 *
 * `expected` is what the person was correcting: if someone saved something else
 * since, nothing is written and this returns false.
 */
export function correctOriginal(
  db: Db,
  recipeId: number,
  correction: { title: string; original: RecipeDraft },
  expected?: { title: string; original: RecipeBody },
): boolean {
  return db.transaction((tx) => {
    const recipe = requireRecipe(tx, recipeId);
    if (expected) {
      const { title, original } = recipe;
      // Already so, such as the same form sent twice.
      const same = isDeepStrictEqual(
        content(correction.title, correction.original),
        content(title, original),
      );
      if (same) return true;
      if (!isDeepStrictEqual(expected, { title, original })) return false;
    }
    const { body, lastLineId } = numberLines(
      correction.original,
      recipe.original,
      recipe.lastLineId,
    );
    tx.update(recipes)
      .set({ title: correction.title, original: body, lastLineId })
      .where(eq(recipes.id, recipeId))
      .run();
    retitlePlanned(tx, recipeId);
    return true;
  });
}

/** What "Make this the original" showed: the title, Original and changes. */
export function originalWas(
  { title, original }: { title: string; original: RecipeBody },
  saved: ReturnType<typeof getChanges>,
) {
  return JSON.stringify({
    title,
    original,
    changes: [...saved]
      .sort((a, b) => a.id - b.id)
      .map(({ id, nightDate, edit, note, verdict }) => ({
        id,
        nightDate,
        edit,
        note,
        verdict,
      })),
  });
}

// The size each line's amount is for, when that isn't what the recipe serves.
const sizesOf = ({ servings, ingredients }: RecipeBody) =>
  ingredients.map(({ at }) => (at === servings ? undefined : at));

// Whether the recipe already says what our version did on that page. `seen` is
// from the browser, so it may be anything.
function alreadyMade(seen: unknown, title: string, original: RecipeBody) {
  try {
    const was = seen as ReturnType<typeof JSON.parse>;
    const base = { title: was.title, body: was.original };
    const ours = ourVersion(base, was.changes);
    return (
      isDeepStrictEqual(
        content(ours.title, ours.body),
        content(title, original),
      ) && isDeepStrictEqual(sizesOf(ours.body), sizesOf(original))
    );
  } catch {
    return false;
  }
}

/**
 * Makes our version the Original, for a recipe typed in by hand, once someone
 * has confirmed it (ADR 0009). The old Original is gone. Recorded nights keep
 * their own copies, and only the ids of lines we added change in them, so a
 * change noted on one still finds its line.
 *
 * `seen` is `originalWas` as the page had it: if anything changed since,
 * nothing is written and this says "stale". A second confirm finds it saved.
 */
export function makeOriginal(
  db: Db,
  recipeId: number,
  seen: unknown,
): "saved" | "stale" | "refused" {
  return db.transaction((tx) => {
    const recipe = requireRecipe(tx, recipeId);
    if (!typedByHand(recipe)) return "refused";
    const all = getChanges(tx, recipeId);
    const { title, original } = recipe;
    if (!canMakeOriginal(recipe, all)) {
      return alreadyMade(seen, title, original) ? "saved" : "stale";
    }
    if (!isDeepStrictEqual(seen, JSON.parse(originalWas(recipe, all)))) {
      return "stale";
    }

    const next = madeOriginal(recipe, all, listCategories(tx));
    tx.update(recipes)
      .set({
        title: next.title,
        original: next.original,
        lastLineId: next.lastLineId,
      })
      .where(eq(recipes.id, recipeId))
      .run();
    for (const { id, set } of next.updates) {
      tx.update(changes).set(set).where(eq(changes.id, id)).run();
    }
    for (const note of next.notes) {
      tx.insert(changes)
        .values({ ...note, recipeId })
        .run();
    }
    const cooked = tx
      .select()
      .from(nights)
      .where(eq(nights.actualRecipeId, recipeId))
      .all();
    const moved = <T extends { id: string }>(lines: T[]) =>
      lines.map((line) => ({ ...line, id: next.ids.get(line.id) ?? line.id }));
    for (const { date, actualMeal: meal } of cooked) {
      if (!meal) continue;
      const ingredients = moved(meal.ingredients);
      const steps = moved(meal.steps);
      tx.update(nights)
        .set({ actualMeal: { ...meal, ingredients, steps } })
        .where(eq(nights.date, date))
        .run();
    }
    retitlePlanned(tx, recipeId);
    return "saved";
  });
}

/** Claude has just looked over the recipe's wording. */
export function setLookedAt(db: Db, recipeId: number, now: Date) {
  db.update(recipes)
    .set({ lookedAt: now })
    .where(eq(recipes.id, recipeId))
    .run();
}

/** An answer to a line's question: a choice of "Which pepper?", or `write`. */
export type Clarification = {
  line: string;
  /** The line as the page had it */
  shown: string;
  /** Whether it was the Original that showed the line */
  onOriginal: boolean;
} & ({ choice: string } | { write: (text: string) => string | undefined });

/**
 * Writes answers to lines' questions over their unclear words: in the recipe's
 * own line, and in our words for it where our version has them. It's a
 * correction, so no change is added.
 *
 * If a line says something else now, or there's nothing to answer, nothing is
 * written for any of them and this returns false.
 */
export function clarifyLine(
  db: Db,
  recipeId: number,
  ...answers: Clarification[]
): boolean {
  return db.transaction((tx) => {
    const find = (lines: Line[], id: string) =>
      lines.find((line) => line.id === id);

    // Every answer is checked before any is written.
    const before = requireRecipe(tx, recipeId);
    const shownNow = ourVersion(
      { title: before.title, body: before.original },
      getChanges(tx, recipeId),
    ).body;
    const toWrite = [];
    for (const answer of answers) {
      const { line, shown, onOriginal } = answer;
      const write =
        "write" in answer
          ? answer.write
          : (text: string) => clarified(text, answer.choice);
      const wanted = write(shown);
      if (wanted === undefined) return false;
      const body = onOriginal ? before.original : shownNow;
      const current = find(body.ingredients, line)?.text;
      // Already so, such as the same button tapped twice.
      if (current === wanted) continue;
      if (current !== shown) return false;
      toWrite.push({ line, write });
    }

    for (const { line, write } of toWrite) {
      const { title, original } = requireRecipe(tx, recipeId);
      const all = getChanges(tx, recipeId);
      const ours = ourVersion({ title, body: original }, all).body;

      const written = find(original.ingredients, line);
      const fixed = written && write(written.text);
      if (fixed !== undefined) {
        const ingredients = original.ingredients.map((one) =>
          one.id === line ? { ...one, text: fixed } : one,
        );
        correctOriginal(tx, recipeId, {
          title,
          original: { ...original, ingredients },
        });
      }

      const change = find(ours.ingredients, line) && wordedBy(all, line);
      const edit = change?.edit;
      if (change && edit && "text" in edit) {
        const text = write(edit.text);
        if (text !== undefined) {
          tx.update(changes)
            .set({ edit: { ...edit, text } })
            .where(eq(changes.id, change.id))
            .run();
        }
      }
    }
    return true;
  });
}

// Folding skips an edit that names a missing line. For a night's own meal that
// would lose what we changed, so it's refused.
function requireLine(
  meal: RecipeBody,
  edit: ChangeEdit | undefined,
  date: string,
) {
  if (edit && !fits(meal, edit)) {
    const id = "line" in edit ? edit.line : "step" in edit && edit.step;
    throw new Error(`Line ${id} isn't in the meal on ${date}`);
  }
}

export function addChange(
  db: Db,
  change: {
    recipeId: number;
    nightDate?: string;
    note?: string;
    edit?: ChangeEdit;
    verdict?: Verdict;
  },
  now: Date,
): number {
  return db.transaction((tx) => {
    const { recipeId, nightDate } = change;
    if (nightDate) {
      tx.insert(nights).values({ date: nightDate }).onConflictDoNothing().run();
    }
    const added = tx
      .insert(changes)
      .values({ ...change, createdAt: now })
      .returning()
      .get();

    // Changes are usually entered after "Cooked it", while rating the meal, so
    // one for that night also goes into the night's copy of what we ate.
    if (nightDate) {
      const night = tx
        .select()
        .from(nights)
        .where(eq(nights.date, nightDate))
        .get()!;
      if (night.actualRecipeId === recipeId && night.actualMeal) {
        requireLine(night.actualMeal, change.edit, nightDate);
        const eaten = applyChanges(
          { title: night.actualTitle!, body: night.actualMeal },
          [added],
        );
        tx.update(nights)
          .set({ actualTitle: eaten.title, actualMeal: eaten.body })
          .where(eq(nights.date, nightDate))
          .run();
      }
    }
    return added.id;
  });
}

export function setVerdict(db: Db, changeId: number, verdict: Verdict) {
  db.update(changes).set({ verdict }).where(eq(changes.id, changeId)).run();
}

/** A night a deleted recipe leaves open: no plan and no lock. */
export const OPENED = {
  plannedKind: null,
  plannedRecipeId: null,
  plannedTitle: null,
  plannedPicks: null,
  locked: false,
  listCleared: false,
};

/**
 * Deletes a recipe. Planned nights from `today` on that haven't happened are
 * left open and unlocked, and their List lines go. Past nights keep their copy, and the
 * changes noted on them.
 */
export function deleteRecipe(db: Db, recipeId: number, today: string) {
  db.transaction((tx) => {
    const opened = and(
      eq(nights.plannedRecipeId, recipeId),
      gte(nights.date, today),
      isNull(nights.actualKind),
    );
    tx.delete(listLines)
      .where(
        inArray(
          listLines.nightDate,
          tx.select({ date: nights.date }).from(nights).where(opened),
        ),
      )
      .run();
    tx.update(nights).set(OPENED).where(opened).run();
    tx.delete(changes)
      .where(and(eq(changes.recipeId, recipeId), isNull(changes.nightDate)))
      .run();
    tx.delete(recipes).where(eq(recipes.id, recipeId)).run();
  });
}
