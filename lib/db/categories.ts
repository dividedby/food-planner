import { asc } from "drizzle-orm";
import { BUILT_IN, type Category } from "../recipes/categories";
import type { Db } from "./client";
import { categories } from "./schema";

/** The built-in categories, then the added ones, removed ones too. */
export function listCategories(db: Db): Category[] {
  const added = db
    .select()
    .from(categories)
    .orderBy(asc(categories.id))
    .all()
    .map(({ id, label, sticker, removedAt }) => ({
      id: `own-${id}`,
      label,
      sticker,
      removed: removedAt !== null,
    }));
  return [...BUILT_IN, ...added];
}
