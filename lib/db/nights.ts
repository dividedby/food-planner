import { isDeepStrictEqual } from "node:util";
import { asc, between, eq, inArray } from "drizzle-orm";
import { applyChanges, staleChanges } from "../recipes/our-version";
import { cleanPicks, eatenMeal, nightPicks, picksFor } from "../recipes/simple";
import { STICKERS, type StickerId } from "../stickers";
import { addDays, isPlanDay } from "../week";
import type { Db } from "./client";
import {
  getChanges,
  getOurVersion,
  getRecipe,
  OPENED,
  requireRecipe,
} from "./recipes";
import { listLines, nights, recipes, type Picks } from "./schema";

type Night = typeof nights.$inferSelect;
type Plan =
  | { kind: "dinner"; recipeId: number; picks?: Picks }
  | { kind: "leftovers" | "eating-out" };

export function getNight(db: Db, date: string) {
  return db.select().from(nights).where(eq(nights.date, date)).get();
}

export function listNights(db: Db, from: string, to: string) {
  return db
    .select()
    .from(nights)
    .where(between(nights.date, from, to))
    .orderBy(asc(nights.date))
    .all();
}

// Callers are in a transaction, so a refusal also removes a row added here.
function ensureNight(db: Db, date: string): Night {
  db.insert(nights).values({ date }).onConflictDoNothing().run();
  return getNight(db, date)!;
}

function update(db: Db, date: string, values: Partial<Night>) {
  db.update(nights).set(values).where(eq(nights.date, date)).run();
}

function refuseRecorded(night: Night) {
  if (night.actualKind) throw new Error(`${night.date} is already recorded`);
}

// For anything that would replace or move a night's plan.
function refuseFixed(night: Night) {
  if (night.locked) throw new Error(`${night.date} is locked`);
  refuseRecorded(night);
}

type Recipe = ReturnType<typeof getRecipe>;

/** Whether the recipe a button named is still there for a night to take. */
const canHold = (recipe: Recipe, made: number) =>
  recipe?.createdAt.getTime() === made;

/** Whether picks from a page still fit: a simple meal with those extras. */
export const picksFit = (recipe: Recipe, picks: Picks) =>
  recipe?.kind === "simple" &&
  picks.extras.every((id) => recipe.extraLines?.includes(id));

// A night's plan as another night takes it on, under the recipe's title now.
function planOf(db: Db, night: Night) {
  const { plannedKind, plannedRecipeId } = night;
  let plannedTitle: string | null = null;
  if (plannedKind === "dinner") {
    if (plannedRecipeId === null) {
      throw new Error(`The recipe planned for ${night.date} was deleted`);
    }
    plannedTitle = getOurVersion(db, plannedRecipeId).title;
  }
  const plannedPicks = plannedKind === "dinner" ? night.plannedPicks : null;
  return {
    plannedKind,
    plannedRecipeId,
    plannedTitle,
    plannedPicks,
    listCleared: false,
  };
}

const NO_PLAN = {
  plannedKind: null,
  plannedRecipeId: null,
  plannedTitle: null,
  plannedPicks: null,
  listCleared: false,
};

function lineIds(db: Db, date: string) {
  return db
    .select({ id: listLines.id })
    .from(listLines)
    .where(eq(listLines.nightDate, date))
    .all()
    .map((line) => line.id);
}

function deleteLines(db: Db, date: string) {
  db.delete(listLines).where(eq(listLines.nightDate, date)).run();
}

function moveLines(db: Db, ids: number[], date: string | null) {
  db.update(listLines)
    .set({ nightDate: date })
    .where(inArray(listLines.id, ids))
    .run();
}

// The picks a plan writes on its night. A simple meal's new ones are also kept
// for the next time. The same meal again without any keeps the night's.
function picksPlanned(db: Db, night: Night, plan: Plan) {
  if (plan.kind !== "dinner") return null;
  const recipe = getRecipe(db, plan.recipeId);
  if (recipe?.kind !== "simple") return null;
  if (!plan.picks) {
    return picksFor(night.plannedPicks, recipe) &&
      night.plannedRecipeId === recipe.id
      ? night.plannedPicks
      : null;
  }
  const picks = keepPicks(db, recipe, plan.picks);
  return { recipe: recipe.id, made: recipe.createdAt.getTime(), ...picks };
}

/** Keeps a meal's picks for the next time, and returns them as kept. */
function keepPicks(db: Db, recipe: NonNullable<Recipe>, picks: Picks) {
  const lastPicks = cleanPicks(picks, recipe.extraLines);
  db.update(recipes).set({ lastPicks }).where(eq(recipes.id, recipe.id)).run();
  return lastPicks;
}

/**
 * A dinner replaced by a different plan takes its List lines with it: that food
 * is already in the kitchen.
 */
export function planNight(db: Db, date: string, plan: Plan) {
  db.transaction((tx) => {
    const night = ensureNight(tx, date);
    refuseFixed(night);
    const plannedPicks = picksPlanned(tx, night, plan);
    const sameDinner =
      plan.kind === "dinner" && plan.recipeId === night.plannedRecipeId;
    if (night.plannedKind === "dinner" && !sameDinner) deleteLines(tx, date);

    update(tx, date, {
      plannedKind: plan.kind,
      plannedRecipeId: plan.kind === "dinner" ? plan.recipeId : null,
      plannedTitle:
        plan.kind === "dinner" ? getOurVersion(tx, plan.recipeId).title : null,
      plannedPicks,
      // The same dinner again stays cleared.
      ...(!sameDinner && { listCleared: false }),
    });
  });
}

export function setLocked(db: Db, date: string, locked: boolean) {
  db.transaction((tx) => {
    ensureNight(tx, date);
    update(tx, date, { locked });
  });
}

export function setBadge(db: Db, date: string, badge: string | null) {
  if (badge !== null && !Object.hasOwn(STICKERS, badge)) {
    throw new Error(`No sticker ${badge}`);
  }
  db.transaction((tx) => {
    ensureNight(tx, date);
    update(tx, date, { badge: badge as StickerId | null });
  });
}

/** Exchanges two nights' dinners and their List lines. Also how one moves. */
export function swapNights(db: Db, first: string, second: string) {
  if (first === second) return;
  db.transaction((tx) => {
    const a = ensureNight(tx, first);
    const b = ensureNight(tx, second);
    refuseFixed(a);
    refuseFixed(b);
    update(tx, first, planOf(tx, b));
    update(tx, second, planOf(tx, a));

    // Set the first night's lines aside, so both can't hold one food at once.
    const fromFirst = lineIds(tx, first);
    moveLines(tx, fromFirst, null);
    moveLines(tx, lineIds(tx, second), first);
    moveLines(tx, fromFirst, second);
  });
}

/** Takes a dinner off its night, and its food off the List. */
export function dropDinner(db: Db, date: string) {
  db.transaction((tx) => {
    refuseFixed(ensureNight(tx, date));
    update(tx, date, NO_PLAN);
    deleteLines(tx, date);
  });
}

/**
 * A night's plan as a form on its page showed it. A recipe's createdAt goes
 * with its id, since a deleted recipe's id can be given out again, and a simple
 * meal's number and ticks, so one meal on two nights isn't the same plan.
 */
export function planWas(db: Db, date: string) {
  const night = getNight(db, date);
  const id = night?.plannedRecipeId;
  if (!id) return night?.plannedKind ?? "open";
  const recipe = requireRecipe(db, id);
  const was = `dinner ${id} ${recipe.createdAt.getTime()}`;
  if (recipe.kind !== "simple") return was;
  const { eating, extras } = nightPicks(night.plannedPicks, recipe);
  return [was, eating ?? "each", extras.join()].filter(Boolean).join(" ");
}

const DINNER = String.raw`dinner \d{1,9} \d{1,15}(?: (?:\d{1,2}|each)(?: i\d{1,9}(?:,i\d{1,9}){0,199})?)?`;
/** What a form can send back of `planWas` for a planned recipe */
export const DINNER_WAS = new RegExp(`^${DINNER}$`);
/** The same for any night. A dinner whose recipe is gone is just "dinner". */
export const PLAN_WAS = new RegExp(
  `^(?:open|leftovers|eating-out|dinner|${DINNER})$`,
);

/** What a night's page asks for. `made` is the recipe's createdAt, in ms. */
export type PlanChoice =
  | { kind: "dinner"; recipeId: number; made: number; picks?: Picks }
  | { kind: "leftovers" | "eating-out" }
  | { kind: null };

/**
 * Plans or clears a night for a form that showed `was`, or says why not. A
 * night that already is what's asked counts as saved, so a double tap is fine.
 */
export function changePlan(
  db: Db,
  date: string,
  was: string,
  choice: PlanChoice,
  today: string,
): "saved" | "stale" | "gone" | "fixed" {
  return db.transaction((tx) => {
    const night = getNight(tx, date);
    const recipe =
      choice.kind === "dinner" ? getRecipe(tx, choice.recipeId) : undefined;
    const there = choice.kind !== "dinner" || canHold(recipe, choice.made);
    const picks = choice.kind === "dinner" ? choice.picks : undefined;
    // The meal was edited, or has steps now.
    if (there && picks && !picksFit(recipe, picks)) return "stale";
    const already =
      (night?.plannedKind ?? null) === choice.kind &&
      (choice.kind !== "dinner" ||
        (there && night?.plannedRecipeId === choice.recipeId)) &&
      // The same meal with other picks is a change.
      (!picks ||
        isDeepStrictEqual(
          nightPicks(night!.plannedPicks, recipe!),
          cleanPicks(picks, recipe!.extraLines),
        ));
    if (already) return "saved";
    if (was !== planWas(tx, date)) return "stale";
    if (!there) return "gone";
    if (date < today || night?.locked || night?.actualKind) return "fixed";
    if (choice.kind === null) dropDinner(tx, date);
    else planNight(tx, date, choice);
    return "saved";
  });
}

/**
 * Moves a night's plan to another night, or swaps the two, for a page that
 * showed both. Nights already left that way count as saved, so a double tap
 * never swaps back.
 */
export function moveNight(
  db: Db,
  from: { date: string; was: string },
  to: { date: string; was: string },
  today: string,
): "saved" | "stale" | "fixed" {
  return db.transaction((tx) => {
    const fromNow = planWas(tx, from.date);
    const toNow = planWas(tx, to.date);
    const movable = from.date !== to.date && from.was !== "open";
    if (movable && fromNow === to.was && toNow === from.was) return "saved";
    if (fromNow !== from.was || toNow !== to.was) return "stale";

    const fixed = (date: string) => {
      const night = getNight(tx, date);
      return date < today || night?.locked || night?.actualKind;
    };
    if (!movable || fixed(from.date) || fixed(to.date)) return "fixed";
    swapNights(tx, from.date, to.date);
    return "saved";
  });
}

// What goes into a night's meal: our kept changes and the ones noted that night.
const eatenChanges = (db: Db, recipeId: number, date: string) =>
  getChanges(db, recipeId).filter(
    (change) => change.verdict === "keep" || change.nightDate === date,
  );

/**
 * The changes noted for a night that its meal had to leave out, because the
 * recipe's line has gone since.
 */
export function leftOut(db: Db, date: string): number[] {
  const recipeId = getNight(db, date)?.actualRecipeId;
  if (!recipeId) return [];
  const { title, original } = requireRecipe(db, recipeId);
  const eaten = eatenChanges(db, recipeId, date);
  const skipped = staleChanges(
    { title, body: original },
    eaten.map((change) => ({ ...change, verdict: "keep" as const })),
  );
  return eaten
    .filter((one) => one.nightDate === date && skipped.includes(one.id))
    .map((one) => one.id);
}

/**
 * "Cooked it": keeps this night's own copy of the meal. The plan stays. A simple
 * meal goes by `picks`, else by the night's own when it's the one planned.
 */
export function cookedIt(
  db: Db,
  date: string,
  recipeId: number,
  picks?: Picks,
) {
  db.transaction((tx) => {
    const night = ensureNight(tx, date);
    refuseRecorded(night);
    const recipe = requireRecipe(tx, recipeId);
    let eaten;
    if (recipe.kind === "simple") {
      const chosen = picks
        ? keepPicks(tx, recipe, picks)
        : nightPicks(
            night.plannedRecipeId === recipeId ? night.plannedPicks : null,
            recipe,
          );
      const { title, original, extraLines } = recipe;
      eaten = { title, body: eatenMeal(original, extraLines, chosen) };
    } else {
      eaten = applyChanges(
        { title: recipe.title, body: recipe.original },
        eatenChanges(tx, recipeId, date),
      );
    }
    const asPlanned =
      night.plannedKind === null || night.plannedRecipeId === recipeId;
    update(tx, date, {
      actualKind: asPlanned ? "made-it" : "something-else",
      actualRecipeId: recipeId,
      actualTitle: eaten.title,
      actualSticker: recipe.sticker,
      actualMeal: eaten.body,
    });
  });
}

/** The night's own meal, when it's recorded with this recipe. */
export function cookedOn(db: Db, date: unknown, recipeId: number) {
  if (typeof date !== "string" || !isPlanDay(date)) return;
  const night = getNight(db, date);
  if (night?.actualRecipeId !== recipeId || !night.actualMeal) return;
  return { date, title: night.actualTitle!, body: night.actualMeal };
}

/** What happened on a night when it wasn't one of our recipes. */
export function recordActual(
  db: Db,
  date: string,
  actual: {
    kind: "something-else" | "ate-out" | "leftovers";
    title?: string;
  },
) {
  db.transaction((tx) => {
    refuseRecorded(ensureNight(tx, date));
    update(tx, date, {
      actualKind: actual.kind,
      actualTitle: actual.title ?? null,
    });
  });
}

function requireDisplaced(db: Db, date: string) {
  const night = getNight(db, date);
  if (
    night?.plannedKind !== "dinner" ||
    !night.actualKind ||
    night.actualKind === "made-it" ||
    night.displaced
  ) {
    throw new Error(`${date} has no displaced dinner`);
  }
  return night;
}

/** Plans a displaced dinner on an open night. `from` keeps what was planned. */
export function moveDisplaced(db: Db, from: string, to: string) {
  db.transaction((tx) => {
    const source = requireDisplaced(tx, from);
    const target = ensureNight(tx, to);
    refuseFixed(target);
    if (target.plannedKind) throw new Error(`${to} isn't open`);
    update(tx, to, planOf(tx, source));
    moveLines(tx, lineIds(tx, from), to);
    update(tx, from, { displaced: "moved" });
  });
}

export function dropDisplaced(db: Db, date: string) {
  db.transaction((tx) => {
    requireDisplaced(tx, date);
    update(tx, date, { displaced: "dropped" });
    deleteLines(tx, date);
  });
}

/** What a night's page can say happened. `made` is as for `PlanChoice`. */
export type RecordChoice =
  | { kind: "recipe"; recipeId: number; made: number; picks?: Picks }
  | { kind: "something-else"; title?: string }
  | { kind: "ate-out" | "leftovers" };

/**
 * Records a night for a page that showed `was` planned, or says why not. A
 * night already recorded as this counts as saved, so a double tap is fine.
 */
export function recordNight(
  db: Db,
  date: string,
  was: string,
  choice: RecordChoice,
  today: string,
): "saved" | "stale" | "gone" | "fixed" {
  return db.transaction((tx) => {
    const night = getNight(tx, date);
    const recipe =
      choice.kind === "recipe" ? getRecipe(tx, choice.recipeId) : undefined;
    const there = choice.kind !== "recipe" || canHold(recipe, choice.made);
    const picks = choice.kind === "recipe" ? choice.picks : undefined;
    if (there && picks && !picksFit(recipe, picks)) return "stale";
    // Whether the meal kept is the one these picks make.
    const asPicked = () =>
      isDeepStrictEqual(
        night!.actualMeal,
        eatenMeal(
          recipe!.original,
          recipe!.extraLines,
          cleanPicks(picks, recipe!.extraLines),
        ),
      );
    if (night?.actualKind) {
      const same =
        choice.kind === "recipe"
          ? there &&
            night.actualRecipeId === choice.recipeId &&
            (!picks || asPicked())
          : night.actualKind === choice.kind &&
            // A cooked recipe isn't the same as its name typed in.
            night.actualMeal === null &&
            night.actualTitle === (("title" in choice && choice.title) || null);
      return same ? "saved" : "stale";
    }
    if (was !== planWas(tx, date)) return "stale";
    if (!there) return "gone";
    if (date > today) return "fixed";
    if (choice.kind === "recipe") cookedIt(tx, date, choice.recipeId, picks);
    else recordActual(tx, date, choice);
    return "saved";
  });
}

type Recorded = Pick<Night, "actualKind" | "actualRecipeId" | "actualTitle">;

/** What was recorded, as a form on its page showed it. */
export function recordedWas(night: Recorded | undefined) {
  return JSON.stringify([
    night?.actualKind,
    night?.actualRecipeId,
    night?.actualTitle,
  ]);
}

/**
 * The same with the answers, which undoing takes too, and the planned recipe and
 * what became of its dinner, which the page speaks of.
 */
export function undoWas(
  night:
    | (Recorded &
        Pick<
          Night,
          | "plannedRecipeId"
          | "displaced"
          | "rating"
          | "ease"
          | "tookMinutes"
          | "notes"
        >)
    | undefined,
) {
  return JSON.stringify([
    recordedWas(night),
    night?.plannedRecipeId,
    night?.displaced,
    night?.rating,
    night?.ease,
    night?.tookMinutes,
    night?.notes,
  ]);
}

/**
 * Whether undoing would leave a night planned with a recipe that's gone, which
 * nothing can move. `deleteRecipe` passed it over because it was recorded.
 */
export const opensOnUndo = (night: Night, today: string) =>
  night.date >= today &&
  night.plannedKind === "dinner" &&
  night.plannedRecipeId === null;

/**
 * Takes back what was recorded, with its answers. The plan, the lock, the badge
 * and a dinner already moved stay, except where `opensOnUndo`: then the night is
 * left as deleting the recipe leaves one. A night that isn't recorded counts as
 * done.
 */
export function undoRecord(
  db: Db,
  date: string,
  was: string,
  today: string,
): "saved" | "stale" {
  return db.transaction((tx) => {
    const night = getNight(tx, date);
    if (!night?.actualKind) return "saved";
    if (was !== undoWas(night)) return "stale";
    update(tx, date, {
      actualKind: null,
      actualRecipeId: null,
      actualTitle: null,
      actualSticker: null,
      actualMeal: null,
      displaced: null,
      rating: null,
      ease: null,
      tookMinutes: null,
      notes: null,
    });
    if (opensOnUndo(night, today)) {
      update(tx, date, OPENED);
      deleteLines(tx, date);
    }
    return "saved";
  });
}

// How far ahead of today a displaced dinner is offered a night.
const REACH = 14;

/** Whether a night can take the dinner displaced from `from`. */
function canTake(db: Db, from: string, to: string, today: string) {
  if (!isPlanDay(to) || to <= from || to < today) return false;
  if (to > addDays(today, REACH)) return false;
  const night = getNight(db, to);
  return !night?.plannedKind && !night?.locked && !night?.actualKind;
}

/** The first night after `from`, from today on, that a dinner could move to. */
export function nextOpenNight(db: Db, from: string, today: string) {
  for (let days = 0; days <= REACH; days++) {
    const day = addDays(today, days);
    if (canTake(db, from, day, today)) return day;
  }
}

/**
 * Moves a displaced dinner `to` a night, or drops it when that's null, for a
 * page that showed `was` planned. The same answer twice counts as saved.
 */
export function answerDisplaced(
  db: Db,
  date: string,
  was: string,
  to: string | null,
  today: string,
): "saved" | "stale" | "taken" {
  return db.transaction((tx) => {
    const night = getNight(tx, date);
    if (
      !night?.plannedRecipeId ||
      !night.actualKind ||
      night.actualKind === "made-it" ||
      was !== planWas(tx, date)
    ) {
      return "stale";
    }
    if (night.displaced) {
      const same =
        to === null
          ? night.displaced === "dropped"
          : night.displaced === "moved" && planWas(tx, to) === was;
      return same ? "saved" : "stale";
    }
    if (to === null) dropDisplaced(tx, date);
    else {
      if (!canTake(tx, date, to, today)) return "taken";
      moveDisplaced(tx, date, to);
    }
    return "saved";
  });
}

/**
 * Saves the answers changed on a page that showed `was` recorded. A null takes
 * one back.
 */
export function saveAnswers(
  db: Db,
  date: string,
  was: string,
  answers: Parameters<typeof rateNight>[2],
): "saved" | "stale" {
  return db.transaction((tx) => {
    const night = getNight(tx, date);
    if (!night?.actualKind || was !== recordedWas(night)) return "stale";
    rateNight(tx, date, answers);
    return "saved";
  });
}

/** Rate a meal. Every answer can be skipped. */
export function rateNight(
  db: Db,
  date: string,
  answers: Partial<Pick<Night, "rating" | "ease" | "tookMinutes" | "notes">>,
) {
  if (!getNight(db, date)?.actualKind) {
    throw new Error(`Nothing is recorded for ${date}`);
  }
  if (Object.values(answers).every((value) => value === undefined)) return;
  update(db, date, answers);
}
