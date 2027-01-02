// Checking food off the List: into the basket and into the kitchen as Have.
// Also Undo and Put back, which take the lines off again and put the kitchen row
// back as it was, unless it changed since. Only what the List asks for at that
// moment is checked off, so a double tap, an old page or a made-up id does
// nothing.

import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { getFood } from "../ingredients";
import type { FoodId } from "../ingredients/foods";
import { identity, PLACES } from "../kitchen/items";
import { lineKey, sumAmounts, writeAmounts } from "../kitchen/list";
import { placeFor, worthFreezing } from "../kitchen/put-away";
import { startName } from "../kitchen/start";
import { foodName } from "../kitchen/stock";
import { today } from "../today";
import type { Db } from "./client";
import { getItem, listItems, stockItem, type ShelfItem } from "./kitchen";
import {
  checkOff,
  checkOffExtra,
  getLines,
  getList,
  remember,
  undoStore,
} from "./list";
import { kitchenItems, listLines } from "./schema";

/** A dinner's line that was written, with what it was before, if it was there. */
type Line = {
  id: number;
  night: string;
  name: string;
  before?: { amount: string | null; checkedAt: Date };
};
/** The kitchen row as the check-off left it, and as it was if it was there. */
type Row = { after: ShelfItem; before?: ShelfItem };
export type CheckedItem = {
  /** The food's id, or the words of something Picnic doesn't know */
  key: string;
  /** As it's said: "limes" */
  name: string;
  lines: Line[];
  extras: { id: number; made: number }[];
  row?: Row;
  /** The dinners that needed a food worth freezing, and how much in all */
  freeze?: { dates: string[]; amount: string };
  /** Some has been frozen since, so it isn't offered again */
  froze?: boolean;
  /** Set once taken back: whether the kitchen row was left as it is */
  back?: { kept: boolean };
};
export type Checked = {
  kind: "check";
  /** The time everything it wrote was checked off at, in ms */
  at: number;
  items: CheckedItem[];
};
/** What a Put back came to, to say again if it's sent twice. */
export type PutBack = {
  kind: "back";
  at: number;
  key: string;
  name: string;
  kept: boolean;
  /** No longer remembered, so the kitchen still has it */
  stays: boolean;
};

export function getCheckOff(db: Db, token: string) {
  const one = undoStore(db).get(token);
  return one && one.kind !== "drop" ? one : undefined;
}

/** "Freeze the extra" was done for this food. */
export function noteFroze(db: Db, token: string, name: string) {
  const record = getCheckOff(db, token);
  if (record?.kind !== "check") return;
  for (const item of record.items) {
    if (item.key === lineKey(name)) item.froze = true;
  }
}

const checks = (db: Db) =>
  [...undoStore(db)].flatMap(([token, one]) =>
    one.kind === "check" ? [{ token, record: one }] : [],
  );

const nameOf = (key: string) => (getFood(key) ? foodName(key as FoodId) : key);

/** Restocks the food's own row, or adds it where it belongs. */
function restock(db: Db, food: FoodId, day: string): Row {
  const rows = PLACES.flatMap((place) => listItems(db, place)).filter(
    (row) => identity(row.name) === food,
  );
  const usual = placeFor(food);
  const own = rows.find((row) => row.place === usual) ?? rows[0];
  const place = own?.place ?? usual;
  const { id } = stockItem(db, { place, name: startName(food) }, day);
  return {
    before: rows.find((row) => row.id === id),
    after: getItem(db, id)!,
  };
}

/** Checks off one food or line, if the List asks for it. */
function takeIn(
  db: Db,
  list: ReturnType<typeof getList>,
  key: string,
  day: string,
  now: Date,
): CheckedItem[] {
  const food = getFood(key) ? (key as FoodId) : undefined;
  const wants = list.dinners.flatMap(({ date, foods }) => {
    const one = foods.find(
      (wanted) => key === ("check" in wanted ? wanted.check : wanted.food),
    );
    if (!one) return [];
    return { date, amounts: "check" in one ? undefined : one.amounts };
  });
  // Only a food Picnic knows is surely the one an Extra means.
  const extras = food
    ? list.extras.filter((extra) => lineKey(extra.name) === key)
    : [];
  if (!wants.length && !extras.length) return [];

  const name = nameOf(key);
  const own = getLines(db);
  const lines = wants.map(({ date, amounts }): Line => {
    const before = own.find(
      (line) => line.nightDate === date && lineKey(line.name) === key,
    );
    const line = { nightDate: date, name: before?.name ?? name };
    const amount = amounts && writeAmounts(amounts);
    checkOff(db, { ...line, ...(amount && { amount }) }, now);
    const { id } = db
      .select()
      .from(listLines)
      .where(and(eq(listLines.nightDate, date), eq(listLines.name, line.name)))
      .get()!;
    return {
      id,
      night: date,
      name: line.name,
      before: before && {
        amount: before.amount,
        checkedAt: before.checkedAt!,
      },
    };
  });
  for (const extra of extras) checkOffExtra(db, extra.id, now);

  const amounts = wants.flatMap((want) => want.amounts ?? []);
  return [
    {
      key,
      name,
      lines,
      extras: extras.map(({ id, createdAt }) => ({
        id,
        made: createdAt.getTime(),
      })),
      row: food && restock(db, food, day),
      freeze:
        food && worthFreezing(food)
          ? {
              dates: wants.map((want) => want.date),
              amount: writeAmounts(sumAmounts(amounts)),
            }
          : undefined,
    },
  ];
}

/** What was tapped: food ids and lines' words, or one Extra. */
export type Tapped = {
  keys: readonly string[];
  extra?: { id: number; made: number };
};

/**
 * Checks off what the List needs of these now, for every dinner and the Extras.
 * The token undoes it. Nothing when there was nothing to do and nothing to say.
 */
export function checkOffList(
  db: Db,
  tapped: Tapped,
  now: Date,
): string | undefined {
  const day = today(now);
  const isTapped = ({ id, createdAt }: { id: number; createdAt: Date }) =>
    id === tapped.extra?.id && createdAt.getTime() === tapped.extra.made;

  const { items, basket } = db.transaction((tx) => {
    const list = getList(tx, day);
    const keys = new Set(tapped.keys);
    const extra = list.extras.find(isTapped);
    // An Extra of a food we know stands for the food, kitchen or no kitchen.
    const known = extra && getFood(lineKey(extra.name));
    if (known) keys.add(known.id);

    const items = [...keys].flatMap((key) => takeIn(tx, list, key, day, now));
    if (extra && !known) {
      checkOffExtra(tx, extra.id, now);
      const made = extra.createdAt.getTime();
      items.push({
        key: lineKey(extra.name),
        name: extra.name,
        lines: [],
        extras: [{ id: extra.id, made }],
      });
    }
    return { items, basket: list.basket };
  });
  if (items.length) {
    return remember(db, { kind: "check", at: now.getTime(), items });
  }

  // A double tap, or someone else got there first: the one that did it.
  const done = checks(db).findLast(({ record }) =>
    record.items.some(
      (item) =>
        !item.back &&
        basket.some((one) => one.key === item.key) &&
        (tapped.keys.includes(item.key) ||
          item.extras.some(
            ({ id, made }) =>
              id === tapped.extra?.id && made === tapped.extra.made,
          )),
    ),
  );
  return done?.token;
}

const sameRow = (a: ShelfItem, b: ShelfItem) =>
  a.place === b.place &&
  a.name === b.name &&
  a.level === b.level &&
  a.useBy === b.useBy &&
  a.useBySetByHand === b.useBySetByHand;

/**
 * Puts a kitchen row back, if it's just as the check-off left it. False when
 * it's left as it is and that has to be said. `superseded` is when the food has
 * been checked off again since.
 */
function restore(
  db: Db,
  key: string,
  { before, after }: Row,
  superseded: boolean,
) {
  let row = getItem(db, after.id);
  // The id of a removed row can go to another food.
  if (row && identity(row.name) !== key) row = undefined;
  // Already as it was.
  if (!before && !row) return true;
  if (before && row && sameRow(row, before)) return true;
  if (!row || superseded || !sameRow(row, after)) return false;

  const own = eq(kitchenItems.id, row.id);
  if (!before) db.delete(kitchenItems).where(own).run();
  else {
    const { level, useBy, useBySetByHand } = before;
    db.update(kitchenItems)
      .set({ level, useBy, useBySetByHand })
      .where(own)
      .run();
  }
  return true;
}

/** Takes one item off the List and out of the kitchen. True when left. */
function takeBack(db: Db, at: number, item: CheckedItem, superseded: boolean) {
  const checkedAt = new Date(at);
  for (const line of item.lines) {
    const ours = db
      .select()
      .from(listLines)
      .where(
        and(
          isNotNull(listLines.nightDate),
          eq(listLines.name, line.name),
          eq(listLines.checkedAt, checkedAt),
        ),
      )
      .all();
    // By id, which a move keeps, or by night, which an undone Drop keeps.
    const found =
      ours.find((one) => one.id === line.id) ??
      ours.find((one) => one.nightDate === line.night);
    if (!found) continue;
    const same = eq(listLines.id, found.id);
    if (line.before) db.update(listLines).set(line.before).where(same).run();
    else db.delete(listLines).where(same).run();
  }
  for (const { id, made } of item.extras) {
    db.update(listLines)
      .set({ checkedAt: null })
      .where(
        and(
          isNull(listLines.nightDate),
          eq(listLines.id, id),
          eq(listLines.createdAt, new Date(made)),
          eq(listLines.checkedAt, checkedAt),
        ),
      )
      .run();
  }
  return !!item.row && !restore(db, item.key, item.row, superseded);
}

/** Takes these back, the newest first. Says of each whether its row was left. */
function takeAllBack(
  db: Db,
  all: readonly Checked[],
  newest: readonly { record: Checked; item: CheckedItem }[],
) {
  const done = new Map<CheckedItem, boolean>();
  for (const { record, item } of newest) {
    const superseded = all
      .slice(all.indexOf(record) + 1)
      .some((later) =>
        later.items.some(
          (one) => one.key === item.key && !one.back && !done.has(one),
        ),
      );
    done.set(item, takeBack(db, record.at, item, superseded));
  }
  return done;
}

const markBack = (done: Map<CheckedItem, boolean>) => {
  for (const [item, kept] of done) item.back = { kept };
};

/** "Undo". Twice is safe. "late" is when it's no longer remembered. */
export function undoCheckOff(db: Db, token: string): "saved" | "late" {
  const record = getCheckOff(db, token);
  if (record?.kind !== "check") return "late";
  const all = checks(db).map((one) => one.record);
  const left = record.items
    .filter((item) => !item.back)
    .map((item) => ({ record, item }))
    .reverse();
  markBack(db.transaction((tx) => takeAllBack(tx, all, left)));
  return "saved";
}

/**
 * "Put back": one food, everything of it checked off today. The token says what
 * came of it.
 */
export function putBack(db: Db, key: string, now: Date): string | undefined {
  const day = today(now);
  const all = checks(db).map((one) => one.record);
  const remembered = all
    .filter((record) => today(new Date(record.at)) === day)
    .flatMap((record) =>
      record.items
        .filter((item) => item.key === key && !item.back)
        .map((item) => ({ record, item })),
    )
    .reverse();

  const { done, rest } = db.transaction((tx) => {
    const done = takeAllBack(tx, all, remembered);
    // What's no longer remembered only comes off the List.
    const rest = getLines(tx).filter(
      (line) =>
        line.checkedAt &&
        today(line.checkedAt) === day &&
        lineKey(line.name) === key,
    );
    for (const line of rest) {
      const same = eq(listLines.id, line.id);
      if (line.nightDate) tx.delete(listLines).where(same).run();
      else {
        tx.update(listLines).set({ checkedAt: null }).where(same).run();
      }
    }
    return { done, rest };
  });
  markBack(done);

  if (!done.size && !rest.length) {
    // Sent twice.
    return [...undoStore(db)].findLast(
      ([, one]) =>
        one.kind === "back" &&
        one.key === key &&
        today(new Date(one.at)) === day,
    )?.[0];
  }
  return remember(db, {
    kind: "back",
    at: now.getTime(),
    key,
    name: nameOf(key),
    kept: [...done.values()].some(Boolean),
    stays: rest.length > 0 && Boolean(getFood(key)),
  });
}
