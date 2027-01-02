// "What’s left?": the kitchen rows a recorded meal used, and saving what we say
// of them.

import { whatsLeft, type LeftRow, type Used } from "../kitchen/left";
import { PLACES, type Level } from "../kitchen/items";
import { ourSize } from "../recipes/our-version";
import { readSize, shownSize, sizedLine, sizeQuery } from "../recipes/size";
import { addDays } from "../week";
import type { Db } from "./client";
import {
  changeFrozen,
  changeItem,
  getFrozen,
  getItem,
  listFrozen,
  listItems,
  // Not a hook, whatever its name says.
  useAllFrozen as takeOut,
  type Was,
  type WasFrozen,
} from "./kitchen";
import { getNight } from "./nights";
import { getChanges } from "./recipes";

type Night = NonNullable<ReturnType<typeof getNight>>;

/**
 * What to ask after a night cooked today or yesterday with one of our recipes,
 * going by its own copy of the meal at the size it was cooked: the one `query`
 * asks for, else ours, else as written. Later the kitchen has moved on.
 */
export function getLeft(
  db: Db,
  date: string,
  query: Record<string, string | string[] | undefined>,
  today: string,
) {
  if (date !== today && date !== addDays(today, -1)) return;
  const night = getNight(db, date);
  const meal = night?.actualMeal;
  if (!night || !meal) return;
  const id = night.actualRecipeId;
  // A simple meal was cooked for the number picked then, whatever the recipe
  // has become since.
  const ours =
    id && !meal.simple ? ourSize(getChanges(db, id))?.servings : undefined;
  const asked = meal.simple ? undefined : readSize(query, meal);
  const size = shownSize(asked, ours, meal);
  const lines: Used[] = meal.ingredients.map((line) => {
    const { text, status } = sizedLine(line, meal.servings, size);
    // With the number skipped, how much was used isn't known.
    return { text, exact: !meal.each && status !== "not-changed" };
  });
  const rows = whatsLeft(
    lines,
    PLACES.flatMap((place) => listItems(db, place)),
    listFrozen(db),
    today,
  );
  return { night, rows, picked: sizeQuery(asked) };
}

// For a night and the recipe cooked: the amounts left that a page has shown, and
// the rows saved since. Once anything is saved no more is suggested, also when
// the night is undone and recorded again. Memory is enough, as there is only
// ever one app container (ADR 0004). A restart forgets both: an amount shown
// before it is refused, and a night recorded after it is suggested afresh. On
// globalThis so a page and an action are sure to share it.
type Offer = { shown: Set<string>; saved: Set<string> };
const cache = globalThis as typeof globalThis & {
  picnicSaved?: WeakMap<Db, Map<string, Offer>>;
};

function savedFor(db: Db) {
  const all = (cache.picnicSaved ??= new WeakMap());
  const mine = all.get(db) ?? new Map<string, Offer>();
  all.set(db, mine);
  return mine;
}

// Undone and recorded again with the same recipe, it's still the same food.
const nightKey = (night: Night) => `${night.date} ${night.actualRecipeId}`;

function offerFor(db: Db, night: Night) {
  const offers = savedFor(db);
  const key = nightKey(night);
  const offer = offers.get(key) ?? { shown: new Set(), saved: new Set() };
  offers.set(key, offer);
  return offer;
}

/** Call when a night has just been recorded. */
export function offerLeft(db: Db, night: Night) {
  offerFor(db, night);
}

/** Whether the guesses are still to be made: nothing's been saved. */
export const offering = (db: Db, night: Night) =>
  savedFor(db).get(nightKey(night))?.saved.size === 0;

// An amount left, with the freezing as it was when shown.
const amountLeft = (
  id: number,
  { name, quantity, unit, frozenOn }: WasFrozen,
  left: number,
) => JSON.stringify([id, name, quantity, unit, frozenOn, left]);

/** Call with the guesses a page shows, so that saving can check them. */
export function showGuesses(db: Db, night: Night, rows: LeftRow[]) {
  const { shown } = offerFor(db, night);
  for (const row of rows) {
    if (row.place === "freezer" && typeof row.guess === "number") {
      shown.add(amountLeft(row.item.id, row.item, row.guess));
    }
  }
}

/** One row's answer. A number is how much of a freezing is left. */
export type LeftAnswer = { id: number } & (
  | { was: Was; level: Level }
  | { frozen: WasFrozen; left: "used" | "leave" | number }
);
type Frozen = Extract<LeftAnswer, { frozen: WasFrozen }>;

const isFrozen = (answer: LeftAnswer): answer is Frozen => "frozen" in answer;

/** Whether the row is already as asked. */
function already(db: Db, answer: LeftAnswer) {
  if (!isFrozen(answer)) {
    const { id, was, level } = answer;
    const now = getItem(db, id);
    return (
      now?.place === was.place && now.name === was.name && now.level === level
    );
  }
  const { id, frozen, left } = answer;
  const now = getFrozen(db, id);
  if (left === "used") return !now;
  return (
    now?.name === frozen.name &&
    now.unit === frozen.unit &&
    now.frozenOn === frozen.frozenOn &&
    now.quantity === left
  );
}

function write(db: Db, answer: LeftAnswer, today: string) {
  if (!isFrozen(answer)) {
    const { id, was, level } = answer;
    return changeItem(db, id, was, { level }, today);
  }
  const { id, frozen, left } = answer;
  if (typeof left !== "number") return takeOut(db, id, frozen);
  const { unit, frozenOn } = frozen;
  const next = { quantity: left, unit, frozenOn };
  return changeFrozen(db, id, frozen, next, today);
}

/**
 * Saves the rows that changed, and names the ones left alone: `kept` changed or
 * were removed since, and `unchecked` have an amount left we've no record of
 * showing. With `guessed`, the form showed our guesses, which is the only way to
 * send an amount, and a row saved from this night before is never taken from
 * again.
 */
export function saveLeft(
  db: Db,
  night: Night,
  answers: LeftAnswer[],
  { guessed }: { guessed: boolean },
  today: string,
) {
  const offer = savedFor(db).get(nightKey(night));
  const before = offer?.saved;

  const wrote: string[] = [];
  const kept: string[] = [];
  const unchecked: string[] = [];
  db.transaction((tx) => {
    for (const answer of answers) {
      const unchanged = isFrozen(answer)
        ? answer.left === "leave"
        : answer.level === answer.was.level;
      if (unchanged) continue;
      const { name } = isFrozen(answer) ? answer.frozen : answer.was;
      const row = `${answer.id} ${name}`;
      const again = before?.has(row);
      if (
        isFrozen(answer) &&
        typeof answer.left === "number" &&
        !(
          guessed &&
          offer?.shown.has(amountLeft(answer.id, answer.frozen, answer.left))
        )
      ) {
        unchecked.push(name);
        continue;
      }

      let saved = true;
      if (!(again && already(tx, answer))) {
        saved = !(again && guessed) && write(tx, answer, today) === "saved";
      }
      if (saved) wrote.push(row);
      else kept.push(name);
    }
  });

  if (wrote.length) {
    const { saved } = offerFor(db, night);
    for (const row of wrote) saved.add(row);
  }
  return { saved: wrote.length, kept, unchecked };
}
