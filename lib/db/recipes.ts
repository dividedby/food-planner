import { and, asc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import type { RecipeRow } from "../recipes/browse";
import { applyChanges, ourVersion } from "../recipes/our-version";
import type { Db } from "./client";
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
> & { source?: Source; original: RecipeDraft };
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

/** Adds a new recipe. It never updates one that's already saved. */
export function saveRecipe(db: Db, recipe: NewRecipe, now: Date): number {
  const { source, original, ...values } = recipe;
  return db.transaction((tx) => {
    let sourceId: number | null = null;
    if (source) {
      tx.insert(sources).values(source).onConflictDoNothing().run();
      sourceId = tx
        .select()
        .from(sources)
        .where(
          and(eq(sources.kind, source.kind), eq(sources.name, source.name)),
        )
        .get()!.id;
    }
    const { body, lastLineId } = numberLines(original, null, 0);
    return tx
      .insert(recipes)
      .values({
        ...values,
        sourceId,
        original: body,
        lastLineId,
        createdAt: now,
      })
      .returning()
      .get().id;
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

export function getOurVersion(db: Db, id: number) {
  const { title, original } = requireRecipe(db, id);
  return ourVersion({ title, body: original }, getChanges(db, id));
}

/** Every recipe as our version has it, A to Z. */
export function listRecipes(db: Db): RecipeRow[] {
  const changed = Map.groupBy(
    db.select().from(changes).where(isNotNull(changes.recipeId)).all(),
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
  return db
    .select()
    .from(recipes)
    .leftJoin(sources, eq(sources.id, recipes.sourceId))
    .all()
    .map(({ recipes: recipe, sources: source }) => {
      const { title, body } = ourVersion(
        { title: recipe.title, body: recipe.original },
        changed.get(recipe.id) ?? [],
      );
      return {
        id: recipe.id,
        title,
        category: body.category,
        sticker: recipe.sticker,
        source,
        rating: ratings.get(recipe.id) ?? null,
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

export function findRecipeByUrl(db: Db, url: string): number | undefined {
  return db
    .select({ id: recipes.id })
    .from(recipes)
    .where(eq(recipes.url, url))
    .get()?.id;
}

/**
 * Fixes an import mistake, so the Original matches its source. This is the only
 * code that updates a saved title or Original (ADR 0009). Nights still to be
 * recorded take the new title; recorded nights stay as they were.
 */
export function correctOriginal(
  db: Db,
  recipeId: number,
  correction: { title: string; original: RecipeDraft },
) {
  db.transaction((tx) => {
    const recipe = requireRecipe(tx, recipeId);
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
  });
}

// Folding skips an edit that names a missing line. For a night's own meal that
// would lose what we changed, so it's refused.
function requireLine(
  meal: RecipeBody,
  edit: ChangeEdit | undefined,
  date: string,
) {
  if (!edit) return;
  const [lines, id] =
    "line" in edit
      ? [meal.ingredients, edit.line]
      : "step" in edit
        ? [meal.steps, edit.step]
        : [];
  if (lines && !lines.some((line) => line.id === id)) {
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
    tx.update(nights)
      .set({
        plannedKind: null,
        plannedRecipeId: null,
        plannedTitle: null,
        locked: false,
        listCleared: false,
      })
      .where(opened)
      .run();
    tx.delete(changes)
      .where(and(eq(changes.recipeId, recipeId), isNull(changes.nightDate)))
      .run();
    tx.delete(recipes).where(eq(recipes.id, recipeId)).run();
  });
}
