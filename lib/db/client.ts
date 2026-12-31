import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema";

// Both an open database and a transaction on it.
export type Db = BaseSQLiteDatabase<"sync", Database.RunResult, typeof schema>;

/** Opens the database at `path`. Migrating is a separate step (ADR 0004). */
export function openDb(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  return drizzle(sqlite, { schema });
}

// On globalThis so dev reloads reuse the one connection.
const cache = globalThis as typeof globalThis & {
  picnicDb?: ReturnType<typeof openDb>;
};

export function getDb() {
  return (cache.picnicDb ??= openDb(
    process.env.DATABASE_PATH || "data/picnic.db",
  ));
}
