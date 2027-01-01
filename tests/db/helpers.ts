import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach } from "vitest";
import { openDb } from "@/lib/db/client";
import { getRecipe, saveRecipe } from "@/lib/db/recipes";
import { categories, recipes } from "@/lib/db/schema";

export const NOW = new Date("2026-12-31T18:00:00Z");
export const TODAY = "2026-12-31";
const migrationsFolder = fileURLToPath(
  new URL("../../drizzle", import.meta.url),
);

/** A freshly migrated database in a temp folder for each test. */
export function testDb() {
  let folder: string;
  let db: ReturnType<typeof openDb>;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "picnic-"));
    db = openDb(join(folder, "test.db"));
    migrate(db, { migrationsFolder });
  });
  afterEach(() => {
    db.$client.close();
    rmSync(folder, { recursive: true, force: true });
  });

  return () => db;
}

/** A made-up recipe: ingredient lines i1 and i2, step s3. */
export function saveToast(db: ReturnType<typeof openDb>, url?: string) {
  return saveRecipe(
    db,
    {
      title: "Moon Toast",
      url,
      sticker: "bread",
      original: {
        servings: 2,
        ingredients: [{ text: "2 slices bread" }, { text: "1 moon pear" }],
        steps: [{ text: "Toast the bread." }],
      },
    },
    NOW,
  );
}

/**
 * Main one first. own-1 is an added category, own-2 has since been removed and
 * own-9 is unknown, so one-pot is the first that shows.
 */
export const SEVERAL = ["own-2", "one-pot", "slow-cooker", "own-1", "own-9"];

/**
 * The toast with several categories, written straight to the database as a
 * later release will.
 */
export function saveSeveral(db: ReturnType<typeof openDb>) {
  db.insert(categories)
    .values([
      { label: "Campfire", key: "campfire", sticker: "kettle", createdAt: NOW },
      {
        label: "Moon oven",
        key: "moonoven",
        sticker: "toaster",
        removedAt: NOW,
        createdAt: NOW,
      },
    ])
    .run();
  const id = saveToast(db);
  const original = {
    ...getRecipe(db, id)!.original,
    category: SEVERAL[0],
    categories: SEVERAL,
  };
  db.update(recipes).set({ original }).where(eq(recipes.id, id)).run();
  return id;
}
