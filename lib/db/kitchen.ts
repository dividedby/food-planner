import { eq } from "drizzle-orm";
import { frozenDayProblem, isQuantity, isUnit } from "../kitchen/freezer";
import {
  cleanName,
  identity,
  PLACES,
  type Level,
  type Place,
} from "../kitchen/items";
import { guessFor } from "../kitchen/shelf-life";
import { readKitchen } from "../kitchen/stock";
import { isDay } from "../kitchen/use-soon";
import type { Db } from "./client";
import { kitchenItems } from "./schema";

/** A Fridge or Pantry row. The database sees that it has a level. */
export type ShelfItem = typeof kitchenItems.$inferSelect & {
  place: Place;
  level: Level;
};
/** What a form showed when it was filled in. */
export type Was = Pick<
  ShelfItem,
  "place" | "name" | "level" | "useBy" | "useBySetByHand"
>;
export type Saved = "saved" | "stale" | "gone";

/** The database refuses an item whose columns don't fit its place. */
export function addItem(
  db: Db,
  item: typeof kitchenItems.$inferInsert,
): number {
  return db.insert(kitchenItems).values(item).returning().get().id;
}

/** A Fridge or Pantry item. A Freezer row is never given out here. */
export function getItem(db: Db, id: number) {
  const row = db
    .select()
    .from(kitchenItems)
    .where(eq(kitchenItems.id, id))
    .get();
  return row && row.place !== "freezer" ? (row as ShelfItem) : undefined;
}

export function listItems(db: Db, place: Place) {
  const rows = db
    .select()
    .from(kitchenItems)
    .where(eq(kitchenItems.place, place))
    .all() as ShelfItem[];
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

const freshGuess = (name: string, place: Place, today: string) => ({
  useBy: guessFor(name, place, today),
  useBySetByHand: false,
});

/** Adds a food as had, or restocks it if that place already has it. */
export function stockItem(
  db: Db,
  { place, name }: { place: Place; name: string },
  today: string,
) {
  const clean = cleanName(name);
  if (!clean) throw new Error("A food needs a name");
  const food = identity(clean);
  return db.transaction((tx) => {
    const existing = listItems(tx, place).find(
      (item) => identity(item.name) === food,
    );
    if (!existing) {
      const guess = freshGuess(clean, place, today);
      const id = addItem(tx, { place, name: clean, level: "have", ...guess });
      return { id, isNew: true };
    }
    tx.update(kitchenItems)
      .set({ level: "have", ...freshGuess(existing.name, place, today) })
      .where(eq(kitchenItems.id, existing.id))
      .run();
    return { id: existing.id, isNew: false };
  });
}

// SQLite can give a removed row's id to the next one, so the place and name
// have to match as well.
function shown(db: Db, id: number, was: Was) {
  const item = getItem(db, id);
  return item?.place === was.place && item.name === was.name ? item : undefined;
}

const outOfDate = (item: ShelfItem, was: Was) =>
  item.level !== was.level ||
  item.useBy !== was.useBy ||
  item.useBySetByHand !== was.useBySetByHand;

/** Saves a level, or a use-by day set by hand. Null clears the day. */
export function changeItem(
  db: Db,
  id: number,
  was: Was,
  next: { level: Level } | { useBy: string | null },
  today: string,
): Saved {
  if ("useBy" in next && next.useBy !== null && !isDay(next.useBy)) {
    throw new Error("A use-by day has to be a real day");
  }
  return db.transaction((tx) => {
    const item = shown(tx, id, was);
    if (!item) return "gone";
    // A form sent twice, or two people saying the same thing.
    const done =
      "level" in next
        ? item.level === next.level
        : item.useBySetByHand && item.useBy === next.useBy;
    if (done) return "saved";
    if (outOfDate(item, was)) return "stale";

    const values =
      "level" in next
        ? {
            level: next.level,
            // Back from out is a restock.
            ...(item.level === "out" &&
              freshGuess(item.name, item.place, today)),
          }
        : { useBy: next.useBy, useBySetByHand: true };
    tx.update(kitchenItems).set(values).where(eq(kitchenItems.id, id)).run();
    return "saved";
  });
}

export function removeItem(db: Db, id: number, was: Was): Saved {
  return db.transaction((tx) => {
    const item = shown(tx, id, was);
    if (!item) return "gone";
    if (outOfDate(item, was)) return "stale";
    tx.delete(kitchenItems).where(eq(kitchenItems.id, id)).run();
    return "saved";
  });
}

/** Something in the freezer: how much, and the day it went in. */
export type FrozenItem = {
  id: number;
  name: string;
  quantity: number;
  unit: string | null;
  frozenOn: string;
};
export type Frozen = Pick<FrozenItem, "quantity" | "unit" | "frozenOn">;
/** What a form for frozen food showed when it was filled in. */
export type WasFrozen = Frozen & Pick<FrozenItem, "name">;

// The database sees that a freezer row has an amount and a day.
const toFrozen = (row: typeof kitchenItems.$inferSelect): FrozenItem => ({
  id: row.id,
  name: row.name,
  quantity: row.frozenQuantity!,
  unit: row.frozenUnit,
  frozenOn: row.frozenOn!,
});

/** Frozen food. A Fridge or Pantry row is never given out here. */
export function getFrozen(db: Db, id: number) {
  const row = db
    .select()
    .from(kitchenItems)
    .where(eq(kitchenItems.id, id))
    .get();
  return row?.place === "freezer" ? toFrozen(row) : undefined;
}

/** Everything in the freezer, oldest first, then by name. */
export function listFrozen(db: Db) {
  return db
    .select()
    .from(kitchenItems)
    .where(eq(kitchenItems.place, "freezer"))
    .all()
    .map(toFrozen)
    .sort(
      (a, b) =>
        a.frozenOn.localeCompare(b.frozenOn) || a.name.localeCompare(b.name),
    );
}

/** All three places, for recipes. Nothing when every one is empty. */
export function getKitchen(db: Db) {
  const shelves = PLACES.flatMap((place) => listItems(db, place));
  return readKitchen(shelves, listFrozen(db));
}

function checkFrozen({ quantity, unit, frozenOn }: Frozen, today: string) {
  if (!isQuantity(quantity)) throw new Error("An amount has to be 0.01 to 999");
  if (unit !== null && !isUnit(unit)) throw new Error("That isn’t a unit");
  const problem = frozenDayProblem(frozenOn, today);
  if (problem) throw new Error(problem);
}

const frozenColumns = ({ quantity, unit, frozenOn }: Frozen) => ({
  frozenQuantity: quantity,
  frozenUnit: unit,
  frozenOn,
});

/** Every freezing is its own row, even of one food on one day. */
export function freezeNew(
  db: Db,
  { name, ...frozen }: WasFrozen,
  today: string,
) {
  const clean = cleanName(name);
  if (!clean) throw new Error("A food needs a name");
  checkFrozen(frozen, today);
  const row = { place: "freezer" as const, name: clean };
  return addItem(db, { ...row, ...frozenColumns(frozen) });
}

/**
 * Freezes some of a Fridge or Pantry item, and marks what's left of it. Its
 * use-by day stays. Food that's out has nothing to take, so it's "gone".
 */
export function freezeSome(
  db: Db,
  id: number,
  was: Was,
  { left, ...frozen }: Frozen & { left: Level },
  today: string,
): { saved: "saved"; id: number } | { saved: "stale" | "gone" } {
  checkFrozen(frozen, today);
  return db.transaction((tx) => {
    const item = shown(tx, id, was);
    if (!item || item.level === "out") return { saved: "gone" as const };
    if (outOfDate(item, was)) return { saved: "stale" as const };
    const added = freezeNew(tx, { name: item.name, ...frozen }, today);
    tx.update(kitchenItems)
      .set({ level: left })
      .where(eq(kitchenItems.id, id))
      .run();
    return { saved: "saved" as const, id: added };
  });
}

// As with `shown`, a removed row's id can go to another food.
function shownFrozen(db: Db, id: number, was: WasFrozen) {
  const item = getFrozen(db, id);
  return item?.name === was.name ? item : undefined;
}

const sameFrozen = (a: Frozen, b: Frozen) =>
  a.quantity === b.quantity && a.unit === b.unit && a.frozenOn === b.frozenOn;

export function changeFrozen(
  db: Db,
  id: number,
  was: WasFrozen,
  next: Frozen,
  today: string,
): Saved {
  checkFrozen(next, today);
  return db.transaction((tx) => {
    const item = shownFrozen(tx, id, was);
    if (!item) return "gone";
    // A form sent twice, or two people saying the same thing.
    if (sameFrozen(item, next)) return "saved";
    if (!sameFrozen(item, was)) return "stale";
    tx.update(kitchenItems)
      .set(frozenColumns(next))
      .where(eq(kitchenItems.id, id))
      .run();
    return "saved";
  });
}

/** Takes it out of the freezer. */
export function useAllFrozen(db: Db, id: number, was: WasFrozen): Saved {
  return db.transaction((tx) => {
    const item = shownFrozen(tx, id, was);
    if (!item) return "gone";
    if (!sameFrozen(item, was)) return "stale";
    tx.delete(kitchenItems).where(eq(kitchenItems.id, id)).run();
    return "saved";
  });
}
