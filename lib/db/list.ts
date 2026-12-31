import { and, eq, getTableColumns, isNull, not, or } from "drizzle-orm";
import type { Db } from "./client";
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
