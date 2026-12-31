import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach } from "vitest";
import { openDb } from "@/lib/db/client";
import { saveRecipe } from "@/lib/db/recipes";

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
