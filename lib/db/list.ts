// The List: what's been checked off and added by hand, and what its page is made
// of. Also Drop and its Undo.

import { randomUUID } from "node:crypto";
import { and, eq, getTableColumns, isNull, not, or } from "drizzle-orm";
import { matchFood } from "../ingredients";
import { shoppingList, type Wanted } from "../kitchen/list";
import { PLACES } from "../kitchen/items";
import { ourSize } from "../recipes/our-version";
import { shownSize, sizedLine } from "../recipes/size";
import { addDays, moveDays } from "../week";
import type { Db } from "./client";
import { listFrozen, listItems } from "./kitchen";
import { changePlan, getNight, listNights, planNight, planWas } from "./nights";
import { getChanges, getOurVersion, getRecipe, listRecipes } from "./recipes";
import { listLines, nights } from "./schema";

type Food = { name: string; amount?: string };

/** Checks off a dinner's food. A second time changes nothing. */
export function checkOff(
  db: Db,
  line: Food & { nightDate: string },
  now: Date,
) {
  db.insert(listLines)
    .values({ ...line, checkedAt: now, createdAt: now })
    .onConflictDoNothing()
    .run();
}

/** Something added to the List by hand, not for a dinner. */
export function addExtra(db: Db, food: Food, now: Date): number {
  return db
    .insert(listLines)
    .values({ ...food, createdAt: now })
    .returning()
    .get().id;
}

export function checkOffExtra(db: Db, id: number, now: Date) {
  db.update(listLines)
    .set({ checkedAt: now })
    .where(and(eq(listLines.id, id), isNull(listLines.checkedAt)))
    .run();
}

/** Every line except those of dinners that have been cleared. */
export function getLines(db: Db) {
  return db
    .select(getTableColumns(listLines))
    .from(listLines)
    .leftJoin(nights, eq(nights.date, listLines.nightDate))
    .where(or(isNull(listLines.nightDate), not(nights.listCleared)))
    .orderBy(listLines.id)
    .all();
}

/** Clear, on a passed dinner. Its lines are hidden, not deleted. */
export function clearDinner(db: Db, date: string) {
  db.update(nights)
    .set({ listCleared: true })
    .where(eq(nights.date, date))
    .run();
}

/** Extras not bought yet, in the order added. */
export const listExtras = (db: Db) =>
  getLines(db).filter((line) => line.nightDate === null && !line.checkedAt);

/** `made` is its createdAt in ms, since a removed Extra's id is given again. */
export function removeExtra(db: Db, id: number, made: number) {
  db.transaction((tx) => {
    const extra = listExtras(tx).find((line) => line.id === id);
    if (extra?.createdAt.getTime() !== made) return;
    tx.delete(listLines).where(eq(listLines.id, id)).run();
  });
}

/** Our version's lines at our own size, as a recipe's page opens. */
function dinnerLines(db: Db, recipeId: number) {
  const { body } = getOurVersion(db, recipeId);
  const ours = ourSize(getChanges(db, recipeId))?.servings;
  const size = shownSize(undefined, ours, body);
  return body.ingredients.map((line) => {
    const { text, status } = sizedLine(line, body.servings, size);
    return { text, exact: status !== "not-changed" };
  });
}

// How long a passed dinner stays on the List.
const PASSED_DAYS = 7;

/** The food a line or a name is for, to match one with the other. */
const sameFood = (name: string) => matchFood(name)?.id ?? name;

/**
 * Everything on the List: each planned dinner to the end of next week with what
 * it needs, the totals, the Extras, and the dinners that have passed.
 */
export function getList(db: Db, today: string) {
  const ahead = moveDays(today).filter((date) => date >= today);
  const week = listNights(
    db,
    addDays(today, -PASSED_DAYS),
    ahead.at(-1) ?? today,
  ).filter((night) => night.plannedKind === "dinner");
  const recipes = new Map(
    listRecipes(
      db,
      undefined,
      week.flatMap((night) => night.plannedRecipeId ?? []),
    ).map((recipe) => [recipe.id, recipe]),
  );
  const shelves = PLACES.flatMap((place) => listItems(db, place));
  const freezer = listFrozen(db);
  const extras = listExtras(db);

  const planned = week.flatMap((night) => {
    const recipe = recipes.get(night.plannedRecipeId ?? 0);
    if (night.date < today || night.actualKind || !recipe) return [];
    const { title, sticker, warning } = recipe;
    return {
      date: night.date,
      title,
      sticker,
      warning,
      locked: night.locked,
      was: planWas(db, night.date),
      lines: dinnerLines(db, recipe.id),
    };
  });

  const lines = getLines(db);
  const passed = week.flatMap((night) => {
    // One moved or dropped after something else was made isn't waiting here.
    const waiting =
      night.date < today &&
      night.actualKind !== "made-it" &&
      !night.displaced &&
      !night.listCleared;
    if (!waiting) return [];
    const recipe = recipes.get(night.plannedRecipeId ?? 0);
    const own = lines.filter((line) => line.nightDate === night.date);
    // Alone, so it takes nothing from the freezer for the dinners to come.
    const needs: Wanted[] = recipe
      ? shoppingList(
          shelves,
          freezer,
          [
            {
              date: night.date,
              title: recipe.title,
              lines: dinnerLines(db, recipe.id),
            },
          ],
          [],
        ).dinners[0].foods
      : [];
    if (!needs.length && !own.length) return [];
    const bought = new Set(own.map((line) => sameFood(line.name)));
    return {
      date: night.date,
      title: recipe?.title ?? night.plannedTitle!,
      missing: needs.filter(
        (one) => !bought.has("check" in one ? one.check : one.food),
      ),
    };
  });

  return {
    ...shoppingList(shelves, freezer, planned, extras),
    extras,
    passed,
  };
}

/** What's needed to undo a Drop. */
type Dropped = {
  date: string;
  /** The night's plan as it was, as `planWas` gives it */
  was: string;
  recipeId: number;
  made: number;
  title: string;
  lines: (typeof listLines.$inferSelect)[];
  /** Set once it's been put back */
  undone: boolean;
};

const REMEMBERED = 50;

// Memory is enough, as there is only ever one app container (ADR 0004). A
// restart forgets it. On globalThis so a page and an action are sure to share it.
const cache = globalThis as typeof globalThis & {
  picnicDropped?: WeakMap<Db, Map<string, Dropped>>;
};

function droppedFor(db: Db) {
  const all = (cache.picnicDropped ??= new WeakMap());
  const mine = all.get(db) ?? new Map<string, Dropped>();
  all.set(db, mine);
  return mine;
}

export const getDropped = (db: Db, token: string) => droppedFor(db).get(token);

/**
 * Drops a dinner for a List that showed `was` planned, as `changePlan` does.
 * `token` is what undoes it.
 */
export function dropFromList(
  db: Db,
  date: string,
  was: string,
  today: string,
): { result: "saved" | "stale" | "gone" | "fixed"; token?: string } {
  const { result, dropped } = db.transaction((tx) => {
    const id = getNight(tx, date)?.plannedRecipeId;
    const recipe = id ? getRecipe(tx, id) : undefined;
    const lines = tx
      .select()
      .from(listLines)
      .where(eq(listLines.nightDate, date))
      .all();
    const title = recipe && getOurVersion(tx, recipe.id).title;
    const result = changePlan(tx, date, was, { kind: null }, today);
    const dropped: Dropped | undefined =
      result === "saved" && recipe
        ? {
            date,
            was,
            recipeId: recipe.id,
            made: recipe.createdAt.getTime(),
            title: title!,
            lines,
            undone: false,
          }
        : undefined;
    return { result, dropped };
  });
  if (result !== "saved") return { result };

  const store = droppedFor(db);
  if (!dropped) {
    // Sent twice: the first one kept what's needed.
    const first = [...store].findLast(
      ([, one]) => one.date === date && one.was === was && !one.undone,
    );
    return { result, token: first?.[0] };
  }
  const token = randomUUID();
  store.set(token, dropped);
  if (store.size > REMEMBERED) store.delete(store.keys().next().value!);
  return { result, token };
}

/**
 * Plans a dropped dinner again and puts its List lines back, unless something
 * has happened to the night since. `late` is when it's no longer remembered.
 */
export function undoDrop(
  db: Db,
  token: string,
  today: string,
): "saved" | "late" | "gone" | "taken" | "fixed" {
  const dropped = getDropped(db, token);
  if (!dropped) return "late";
  const { date, recipeId, made, lines } = dropped;
  const result = db.transaction((tx) => {
    const night = getNight(tx, date);
    // Undo sent twice.
    if (
      dropped.undone &&
      night?.plannedRecipeId === recipeId &&
      !night.actualKind
    ) {
      return "saved";
    }
    if (getRecipe(tx, recipeId)?.createdAt.getTime() !== made) return "gone";
    if (dropped.undone || night?.plannedKind || night?.actualKind) {
      return "taken";
    }
    if (date < today || night?.locked) return "fixed";
    planNight(tx, date, { kind: "dinner", recipeId });
    for (const line of lines) {
      // As a new row: its old id may be another line's by now.
      tx.insert(listLines)
        .values({ ...line, id: undefined })
        .onConflictDoNothing()
        .run();
    }
    return "saved";
  });
  if (result === "saved") dropped.undone = true;
  return result;
}
