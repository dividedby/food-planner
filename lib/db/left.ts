// "What’s left?": the kitchen rows a recorded meal used, and saving what we say
// of them.

import { whatsLeft, type Used } from "../kitchen/left";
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
  const ours = id ? ourSize(getChanges(db, id))?.servings : undefined;
  const asked = readSize(query, meal);
  const size = shownSize(asked, ours, meal);
  const lines: Used[] = meal.ingredients.map((line) => {
    const { text, status } = sizedLine(line, meal.servings, size);
    return { text, exact: status !== "not-changed" };
  });
  const rows = whatsLeft(
    lines,
    PLACES.flatMap((place) => listItems(db, place)),
    listFrozen(db),
    today,
  );
  return { night, lines, rows, picked: sizeQuery(asked) };
}

// Suggestions are made once for a night and the recipe cooked, and this is what
// has been saved since. Memory is enough, as there is only ever one app
// container (ADR 0004): after a restart nothing more is suggested. On
// globalThis so a page and an action are sure to share it.
const cache = globalThis as typeof globalThis & {
  picnicSaved?: WeakMap<Db, Map<string, Set<string>>>;
};

function savedFor(db: Db) {
  const all = (cache.picnicSaved ??= new WeakMap());
  const mine = all.get(db) ?? new Map<string, Set<string>>();
  all.set(db, mine);
  return mine;
}

// Undone and recorded again with the same recipe, it's still the same food.
const nightKey = (night: Night) => `${night.date} ${night.actualRecipeId}`;

/** Call when a night has just been recorded. */
export function offerLeft(db: Db, night: Night) {
  const saved = savedFor(db);
  const key = nightKey(night);
  if (!saved.has(key)) saved.set(key, new Set());
}

/** Whether the guesses are still to be made: nothing's been saved. */
export const offering = (db: Db, night: Night) =>
  savedFor(db).get(nightKey(night))?.size === 0;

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
 * Saves the rows that changed, and names the ones changed or removed since,
 * which are left alone. With `guessed`, the form showed our guesses: an amount
 * left has to be the one worked out again from what it showed, and a row saved
 * from this night before is never taken from again.
 */
export function saveLeft(
  db: Db,
  night: Night,
  answers: LeftAnswer[],
  { lines, guessed }: { lines: Used[]; guessed: boolean },
  today: string,
) {
  const key = nightKey(night);
  const before = savedFor(db).get(key);
  // What's left of each freezing, going by what the form showed.
  const guesses = new Map(
    whatsLeft(
      guessed ? lines : [],
      answers.flatMap((one) =>
        isFrozen(one) ? [] : [{ ...one.was, id: one.id }],
      ),
      answers.filter(isFrozen).map((one) => ({ ...one.frozen, id: one.id })),
      today,
    ).map((row) => [row.item.id, row.guess]),
  );

  const wrote: string[] = [];
  const kept: string[] = [];
  db.transaction((tx) => {
    for (const answer of answers) {
      const unchanged = isFrozen(answer)
        ? answer.left === "leave"
        : answer.level === answer.was.level;
      if (unchanged) continue;
      const { name } = isFrozen(answer) ? answer.frozen : answer.was;
      const row = `${answer.id} ${name}`;
      const again = before?.has(row);
      const wrong =
        isFrozen(answer) &&
        typeof answer.left === "number" &&
        guesses.get(answer.id) !== answer.left;

      let saved = !wrong;
      if (saved && !(again && already(tx, answer))) {
        saved = !(again && guessed) && write(tx, answer, today) === "saved";
      }
      if (saved) wrote.push(row);
      else kept.push(name);
    }
  });

  if (wrote.length) {
    savedFor(db).set(key, new Set([...(before ?? []), ...wrote]));
  }
  return { saved: wrote.length, kept };
}
