// `pnpm db:migrate`. Imports nothing from lib, so plain `node` can run it.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const path = process.env.DATABASE_PATH || "data/picnic.db";
mkdirSync(dirname(path), { recursive: true });
const sqlite = new Database(path);
sqlite.pragma("busy_timeout = 5000");
sqlite.pragma("journal_mode = WAL");
// Rebuilding a table drops the old one. With foreign keys on, that would delete
// or blank the rows pointing at it, and migrations can't turn them off
// themselves because they run in a transaction.
sqlite.pragma("foreign_keys = OFF");

migrate(drizzle(sqlite), {
  migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
});

const broken = sqlite.pragma("foreign_key_check") as unknown[];
sqlite.close();
if (broken.length > 0) {
  throw new Error(`Foreign key check failed: ${JSON.stringify(broken[0])}`);
}
console.log(`Migrated ${path}`);
