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
import { shownSize, sizedLine } from "../recipes/size";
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
  type RecipeBody,
} from "./schema";

type LineDraft = { id?: string; text: string };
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
> & {
  source?: Source;
  original: RecipeDraft;
  /** The size to make our version for, when it isn't as written */
  makeFor?: number;
};
type Verdict = (typeof changes.$inferSelect)["verdict"];

// Lines without an id are new and take the next number. A line with an id must
// be one the current Original has.
function numberLines(
  draft: RecipeDraft,
  current: RecipeBody | null,
  lastLineId: number,
) {
  const number = (lines: LineDraft[], old: Line[], prefix: string) => {
    const unused = new Set(old.map((line) => line.id));
    return lines.map(({ id, text }) => {
      if (id === undefined) return { id: `${prefix}${++lastLineId}`, text };
      if (!unused.delete(id)) throw new Error(`No line ${id} to keep`);
      return { id, text };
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

export function getChanges(db: Db, recipeId: number) {
  return db.select().from(changes).where(eq(changes.recipeId, recipeId)).all();
}

/** The changes noted for a night with the recipe cooked then, in words. */
export function nightChanges(
  db: Db,
  { date, actualRecipeId }: { date: string; actualRecipeId: number | null },
) {
  if (!actualRecipeId) return [];
  const { title, original } = requireRecipe(db, actualRecipeId);
  const all = getChanges(db, actualRecipeId);
  const noted = new Set(
    all.filter((one) => one.nightDate === date).map((one) => one.id),
  );
  return describeChanges(
    { title, body: original },
    all,
    listCategories(db),
  ).filter((one) => noted.has(one.id));
}

export function getOurVersion(db: Db, id: number) {
  const { title, original } = requireRecipe(db, id);
  return ourVersion({ title, body: original }, getChanges(db, id));
}

/**
 * Every recipe as our version has it, A to Z, each checked against our rules,
 * and against what's in the kitchen when there's anything in it. With `ids`,
 * only those.
 */
export function listRecipes(
  db: Db,
  kitchen = getKitchen(db),
  ids?: number[],
): RecipeRow[] {
  const changed = Map.groupBy(
    db
      .select()
      .from(changes)
      .where(ids ? inArray(changes.recipeId, ids) : isNotNull(changes.recipeId))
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
  return db
    .select()
    .from(recipes)
    .leftJoin(sources, eq(sources.id, recipes.sourceId))
    .where(ids && inArray(recipes.id, ids))
    .all()
    .map(({ recipes: recipe, sources: source }) => {
      const own = changed.get(recipe.id) ?? [];
      const { title, body } = ourVersion(
        { title: recipe.title, body: recipe.original },
        own,
      );
      const result =
        anyRules && checkRecipe({ title, body, notes: keptNotes(own) }, rules);
      // The lines as the recipe's page opens: at our own size.
      const size = shownSize(undefined, ourSize(own)?.servings, body);
      const stock =
        kitchen &&
        recipeStock(
          kitchen,
          body.ingredients.map(
            (line) => sizedLine(line, body.servings, size).text,
          ),
        );
      return {
        id: recipe.id,
        made: recipe.createdAt.getTime(),
        title,
        totalMinutes: body.totalMinutes,
        categories: categoryIds(body),
        sticker: recipe.sticker,
        source,
        rating: ratings.get(recipe.id) ?? null,
        warning: result ? rowWarning(result, rules) : undefined,
        stock,
      };
    })
    .sort((a, b) =>
      a.title.localeCompare(b.title, "en", { sensitivity: "base" }),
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

/** What Edit details can change, as it's saved now. */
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

/**
 * Fixes an import mistake, so the Original matches its source. This is the only
 * code that updates a saved title or Original (ADR 0009). Nights still to be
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
    tx.update(nights)
      .set({ plannedTitle: getOurVersion(tx, recipeId).title })
      .where(
        and(eq(nights.plannedRecipeId, recipeId), isNull(nights.actualKind)),
      )
      .run();
    return true;
  });
}

/**
 * Writes the answer to a line's question, such as "Which pepper?", over the
 * unclear word: in the recipe's own line, and in our words for it where our
 * version has them. It's a correction, so no change is added.
 *
 * `shown` is the line as the page had it. If it says something else now, or
 * there's nothing to answer, nothing is written and this returns false.
 */
export function clarifyLine(
  db: Db,
  recipeId: number,
  answer: {
    line: string;
    shown: string;
    choice: string;
    /** Whether it was the Original that showed the line */
    onOriginal: boolean;
  },
): boolean {
  const { line, shown, choice, onOriginal } = answer;
  const wanted = clarified(shown, choice);
  if (wanted === undefined) return false;
  return db.transaction((tx) => {
    const { title, original } = requireRecipe(tx, recipeId);
    const all = getChanges(tx, recipeId);
    const ours = ourVersion({ title, body: original }, all).body;
    const find = (lines: Line[]) => lines.find(({ id }) => id === line);
    const current = find((onOriginal ? original : ours).ingredients)?.text;
    // Already so, such as the same button tapped twice.
    if (current === wanted) return true;
    if (current !== shown) return false;

    const written = find(original.ingredients);
    const fixed = written && clarified(written.text, choice);
    if (fixed !== undefined) {
      const ingredients = original.ingredients.map((one) =>
        one.id === line ? { ...one, text: fixed } : one,
      );
      correctOriginal(tx, recipeId, {
        title,
        original: { ...original, ingredients },
      });
    }

    const change = find(ours.ingredients) && wordedBy(all, line);
    const edit = change?.edit;
    if (change && edit && "text" in edit) {
      const text = clarified(edit.text, choice);
      if (text !== undefined) {
        tx.update(changes)
          .set({ edit: { ...edit, text } })
          .where(eq(changes.id, change.id))
          .run();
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
