import { eq } from "drizzle-orm";
import { cleanName, identity, type Level, type Place } from "../kitchen/items";
import { guessFor } from "../kitchen/shelf-life";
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

/** A day on the calendar, written YYYY-MM-DD. */
export function isDay(text: string) {
  const time = Date.parse(text);
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text
  );
}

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
