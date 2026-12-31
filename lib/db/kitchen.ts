import { and, eq } from "drizzle-orm";
import type { Db } from "./client";
import { kitchenItems } from "./schema";

/** The database refuses an item whose columns don't fit its place. */
export function addItem(
  db: Db,
  item: typeof kitchenItems.$inferInsert,
): number {
  return db.insert(kitchenItems).values(item).returning().get().id;
}

export function getItems(db: Db) {
  return db.select().from(kitchenItems).orderBy(kitchenItems.id).all();
}

/** A use-by day from shelf life. It never replaces one set by hand. */
export function guessUseBy(db: Db, id: number, useBy: string) {
  db.update(kitchenItems)
    .set({ useBy })
    .where(and(eq(kitchenItems.id, id), eq(kitchenItems.useBySetByHand, false)))
    .run();
}

export function setUseBy(db: Db, id: number, useBy: string | null) {
  db.update(kitchenItems)
    .set({ useBy, useBySetByHand: true })
    .where(eq(kitchenItems.id, id))
    .run();
}
