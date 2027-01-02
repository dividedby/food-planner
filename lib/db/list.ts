// The List: what's been checked off and added by hand, and what its page is made
// of, and what the Week says to thaw. Also Drop and its Undo, and what every
// Undo on the List remembers. Checking off itself is in check-off.ts.

import { randomUUID } from "node:crypto";
import {
  and,
  eq,
  getTableColumns,
  isNotNull,
  isNull,
  not,
  or,
} from "drizzle-orm";
import { getFood } from "../ingredients";
import type { FoodId } from "../ingredients/foods";
import {
  addWritten,
  lineKey,
  shoppingList,
  type Wanted,
} from "../kitchen/list";
import { PLACES } from "../kitchen/items";
import { ourSize } from "../recipes/our-version";
import { cleanPicks, nightBody, nightPicks } from "../recipes/simple";
import { shownSize, sizedLine } from "../recipes/size";
import { foodName } from "../kitchen/stock";
import { today as dayOf } from "../today";
import { addDays, moveDays } from "../week";
import type { Checked, PutBack } from "./check-off";
import type { Db } from "./client";
import { listFrozen, listItems } from "./kitchen";
import { changePlan, getNight, listNights, planNight, planWas } from "./nights";
import {
  getChanges,
  getOurVersion,
  getRecipe,
  plannedRows,
  requireRecipe,
} from "./recipes";
import { listLines, nights, type NightPicks } from "./schema";

type Food = { name: string; amount?: string };

/**
 * Checks off a dinner's food. Again, for food that came back, it's the same
 * line, moved to now.
 */
export function checkOff(
  db: Db,
  line: Food & { nightDate: string },
  now: Date,
) {
  db.insert(listLines)
    .values({ ...line, checkedAt: now, createdAt: now })
    .onConflictDoUpdate({
      target: [listLines.nightDate, listLines.name],
      targetWhere: isNotNull(listLines.nightDate),
      set: { checkedAt: now, amount: line.amount ?? null },
    })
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

type Night = typeof nights.$inferSelect;

/**
 * A night's lines. A recipe's are our version's at our own size, as its page
 * opens. A simple meal's are the must-haves and the extras ticked that night, at
 * the number eating, or for each person when that was skipped.
 */
function dinnerLines(db: Db, recipeId: number, night: Night) {
  const recipe = requireRecipe(db, recipeId);
  if (recipe.kind === "simple") {
    const { eating, extras } = nightPicks(night.plannedPicks, recipe);
    const size = eating ? { for: eating } : undefined;
    const taken = nightBody(recipe.original, recipe.extraLines, extras);
    return taken.ingredients.map((line) => {
      const { text, status } = sizedLine(line, 1, size);
      const exact = status !== "not-changed";
      return { text, exact, ...(!eating && { each: true }) };
    });
  }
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

/** What was checked off on `day` (US Central), each food once. */
function basketOf(lines: ReturnType<typeof getLines>, day: string) {
  const bought = lines
    .filter((line) => line.checkedAt && dayOf(line.checkedAt) === day)
    .sort((a, b) => a.checkedAt!.getTime() - b.checkedAt!.getTime());
  return [...Map.groupBy(bought, (line) => lineKey(line.name))].map(
    ([key, own]) => ({
      key,
      name: getFood(key) ? foodName(key as FoodId) : own[0].name,
      amount: addWritten(own.map((line) => line.amount)),
    }),
  );
}

/**
 * The nights with a dinner planned, and by date the rows of those whose recipe
 * is still saved.
 */
function plannedDinners(db: Db, from: string, to: string) {
  const planned = listNights(db, from, to).filter(
    (night) => night.plannedKind === "dinner",
  );
  return { planned, rows: plannedRows(db, planned) };
}

/** A night's dinner still to be cooked, as `shoppingList` takes it. */
function toCook(
  db: Db,
  night: Night,
  recipe: { id: number; title: string },
  lines: ReturnType<typeof getLines>,
) {
  return {
    date: night.date,
    title: recipe.title,
    lines: dinnerLines(db, recipe.id, night),
    checked: lines
      .filter((line) => line.nightDate === night.date)
      .map(({ name, amount }) => ({ name, amount })),
  };
}

const shelfRows = (db: Db) => PLACES.flatMap((place) => listItems(db, place));

/**
 * What tomorrow's planned dinner takes from the freezer, once today's has had
 * its share, as the List works it out. Nothing when that's nothing.
 */
export function getThaw(db: Db, today: string) {
  const tomorrow = addDays(today, 1);
  // The later ones too, as food may have been bought for them.
  const last = moveDays(today).at(-1) ?? tomorrow;
  const { planned, rows } = plannedDinners(db, today, last);
  const lines = getLines(db);
  const dinners = planned.flatMap((night) => {
    const recipe = rows.get(night.date);
    if (night.actualKind || !recipe) return [];
    return toCook(db, night, recipe, lines);
  });
  const next = shoppingList(
    shelfRows(db),
    listFrozen(db),
    dinners,
    [],
  ).dinners.find((dinner) => dinner.date === tomorrow);
  if (!next?.thaw.length) return;
  return { date: tomorrow, title: next.title, thaw: next.thaw };
}

/**
 * Everything on the List: each planned dinner to the end of next week with what
 * it needs, the totals, the Extras, the dinners that have passed, and what's in
 * the basket.
 */
export function getList(db: Db, today: string) {
  const ahead = moveDays(today).filter((date) => date >= today);
  const { planned: week, rows } = plannedDinners(
    db,
    addDays(today, -PASSED_DAYS),
    ahead.at(-1) ?? today,
  );
  const shelves = shelfRows(db);
  const freezer = listFrozen(db);
  const extras = listExtras(db);
  const lines = getLines(db);

  const planned = week.flatMap((night) => {
    const recipe = rows.get(night.date);
    if (night.date < today || night.actualKind || !recipe) return [];
    const { sticker, warning } = recipe;
    return {
      ...toCook(db, night, recipe, lines),
      sticker,
      warning,
      locked: night.locked,
      was: planWas(db, night.date),
    };
  });

  const passed = week.flatMap((night) => {
    // One moved or dropped after something else was made isn't waiting here.
    const waiting =
      night.date < today &&
      night.actualKind !== "made-it" &&
      !night.displaced &&
      !night.listCleared;
    if (!waiting) return [];
    const recipe = rows.get(night.date);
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
              lines: dinnerLines(db, recipe.id, night),
            },
          ],
          [],
        ).dinners[0].foods
      : [];
    if (!needs.length && !own.length) return [];
    const bought = new Set(own.map((line) => lineKey(line.name)));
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
    basket: basketOf(lines, today),
  };
}

/** What's needed to undo a Drop. */
type Dropped = {
  kind: "drop";
  date: string;
  /** The night's plan as it was, as `planWas` gives it */
  was: string;
  recipeId: number;
  made: number;
  title: string;
  /** A simple meal's number and ticks */
  picks: NightPicks | null;
  lines: (typeof listLines.$inferSelect)[];
  /** Set once it's been put back */
  undone: boolean;
};
/** What the List keeps to undo a Drop or a check-off, or to say it again. */
export type Remembered = Dropped | Checked | PutBack;

// How many of each. One shop is a lot of taps.
const MOST_KEPT = { drop: 50, check: 200, back: 50 };

// Memory is enough, as there is only ever one app container (ADR 0004). A
// restart forgets it. On globalThis so a page and an action are sure to share it.
const cache = globalThis as typeof globalThis & {
  picnicUndo?: WeakMap<Db, Map<string, Remembered>>;
  /** The last id given to a line a Drop holds */
  picnicHeld?: number;
};

/** By token, the oldest first. */
export function undoStore(db: Db) {
  const all = (cache.picnicUndo ??= new WeakMap());
  const mine = all.get(db) ?? new Map<string, Remembered>();
  all.set(db, mine);
  return mine;
}

/** Whether something from the browser could be a token. */
export const isToken = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f-]{36}$/.test(value);

/** The token that finds it again. The oldest of its kind goes when full. */
export function remember(db: Db, one: Remembered) {
  const store = undoStore(db);
  const token = randomUUID();
  store.set(token, one);
  const same = [...store].filter(([, other]) => other.kind === one.kind);
  if (same.length > MOST_KEPT[one.kind]) store.delete(same[0][0]);
  return token;
}

export function getDropped(db: Db, token: string) {
  const one = undoStore(db).get(token);
  return one?.kind === "drop" ? one : undefined;
}

/** Tells every remembered check-off that a line goes by another id now. */
function renumber(db: Db, from: number, to: number) {
  for (const one of undoStore(db).values()) {
    if (one.kind !== "check") continue;
    for (const line of one.items.flatMap((item) => item.lines)) {
      if (line.id === from) line.id = to;
    }
  }
}

/**
 * Every dinner line that's checked off, on the List or held by a Drop that
 * hasn't been undone. `takeOff` removes it, or puts it back to how it was
 * `before`. The Drops are passed in, as a transaction has no store of its own.
 */
export function boughtLines(db: Db, store: Map<string, Remembered>) {
  type Before = { amount: string | null; checkedAt: Date };
  const onList = db
    .select()
    .from(listLines)
    .where(and(isNotNull(listLines.nightDate), isNotNull(listLines.checkedAt)))
    .all()
    .map((line) => ({
      line,
      takeOff(before?: Before) {
        const same = eq(listLines.id, line.id);
        if (before) db.update(listLines).set(before).where(same).run();
        else db.delete(listLines).where(same).run();
      },
    }));
  const held = [...store.values()].flatMap((one) =>
    one.kind === "drop" && !one.undone
      ? one.lines.map((line) => ({
          line,
          takeOff(before?: Before) {
            if (before) Object.assign(line, before);
            else one.lines.splice(one.lines.indexOf(line), 1);
          },
        }))
      : [],
  );
  return [...onList, ...held];
}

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
    const night = getNight(tx, date);
    const id = night?.plannedRecipeId;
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
            kind: "drop",
            date,
            was,
            recipeId: recipe.id,
            made: recipe.createdAt.getTime(),
            title: title!,
            picks: night!.plannedPicks,
            lines,
            undone: false,
          }
        : undefined;
    return { result, dropped };
  });
  if (result !== "saved") return { result };

  if (!dropped) {
    // Sent twice: the first one kept what's needed.
    const first = [...undoStore(db)].findLast(
      ([, one]) =>
        one.kind === "drop" &&
        one.date === date &&
        one.was === was &&
        !one.undone,
    );
    return { result, token: first?.[0] };
  }
  // Held under ids no List line has, as the old ones can be given out again.
  for (const line of dropped.lines) {
    const held = (cache.picnicHeld = (cache.picnicHeld ?? 0) - 1);
    renumber(db, line.id, held);
    line.id = held;
  }
  return { result, token: remember(db, dropped) };
}

// A night's picks with only the ticks that still point at an extra.
const stillTicked = (picks: NightPicks, extraLines: string[] | null) => ({
  ...picks,
  ...cleanPicks(picks, extraLines),
});

/**
 * After a simple meal is edited, drops from what Undo holds any tick that no
 * longer points at an extra, as the edit does on the nights themselves.
 */
export function keepDroppedTicks(db: Db, recipeId: number) {
  const recipe = requireRecipe(db, recipeId);
  for (const one of undoStore(db).values()) {
    if (one.kind !== "drop" || !one.picks) continue;
    if (one.picks.recipe !== recipeId) continue;
    one.picks = stillTicked(one.picks, recipe.extraLines);
  }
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
    const recipe = getRecipe(tx, recipeId);
    if (recipe?.createdAt.getTime() !== made) return "gone";
    if (dropped.undone || night?.plannedKind || night?.actualKind) {
      return "taken";
    }
    if (date < today || night?.locked) return "fixed";
    planNight(tx, date, { kind: "dinner", recipeId });
    // As it was, and not what's kept for the next time.
    const { picks } = dropped;
    tx.update(nights)
      .set({ plannedPicks: picks && stillTicked(picks, recipe.extraLines) })
      .where(eq(nights.date, date))
      .run();
    for (const line of lines) {
      // As a new row: its old id may be another line's by now.
      const added = tx
        .insert(listLines)
        .values({ ...line, id: undefined })
        .onConflictDoNothing()
        .returning()
        .get();
      if (added) renumber(db, line.id, added.id);
    }
    return "saved";
  });
  if (result === "saved") dropped.undone = true;
  return result;
}
