import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import {
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from "drizzle-kit/api";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, openDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

const root = fileURLToPath(new URL("../..", import.meta.url));
let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "picnic-"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true, force: true });
});

function runMigrate(path: string) {
  execFileSync(process.execPath, ["scripts/migrate.mts"], {
    cwd: root,
    env: { ...process.env, DATABASE_PATH: path },
    stdio: "pipe",
  });
}

function query(path: string, sql: string) {
  const sqlite = new Database(path, { readonly: true });
  const rows = sqlite.prepare(sql).all();
  sqlite.close();
  return rows;
}

describe("database", () => {
  it("migrates from empty, and a second run changes nothing", () => {
    const path = join(folder, "new", "picnic.db");
    const state = () => [
      query(path, "SELECT sql FROM sqlite_master ORDER BY name"),
      query(path, "SELECT * FROM __drizzle_migrations"),
    ];

    runMigrate(path);
    const first = state();
    runMigrate(path);

    expect(state()).toEqual(first);
    expect(query(path, "SELECT * FROM recipes")).toEqual([]);
  });

  it("adds extra lines without touching what an older release wrote", () => {
    const path = join(folder, "picnic.db");
    // The migrations as they were before simple meals.
    const before = join(folder, "before");
    cpSync(join(root, "drizzle"), before, { recursive: true });
    const journal = join(before, "meta", "_journal.json");
    const { entries, ...rest } = JSON.parse(readFileSync(journal, "utf8"));
    writeFileSync(
      journal,
      JSON.stringify({ ...rest, entries: entries.slice(0, 4) }),
    );
    const old = openDb(path);
    migrate(old, { migrationsFolder: before });
    // As the previous release writes a recipe, naming no new column.
    const insert = `INSERT INTO recipes (title, original, last_line_id, created_at)
      VALUES ('Moon Toast', '{"ingredients":[],"steps":[]}', 0, 0)`;
    old.$client.exec(insert);
    old.$client.close();

    runMigrate(path);

    const sqlite = new Database(path);
    sqlite.exec(insert);
    expect(
      sqlite.prepare("SELECT title, kind, extra_lines FROM recipes").all(),
    ).toEqual(
      Array(2).fill({ title: "Moon Toast", kind: "full", extra_lines: null }),
    );
    sqlite.close();
  });

  it("opens with WAL and foreign keys on", () => {
    const db = openDb(join(folder, "picnic.db"));

    expect(db.$client.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.$client.pragma("foreign_keys", { simple: true })).toBe(1);
    db.$client.close();
  });

  it("getDb creates the folder for DATABASE_PATH and doesn't migrate", () => {
    const path = join(folder, "made", "picnic.db");
    vi.stubEnv("DATABASE_PATH", path);

    const db = getDb();

    expect(getDb()).toBe(db);
    expect(existsSync(path)).toBe(true);
    expect(query(path, "SELECT * FROM sqlite_master")).toEqual([]);
    db.$client.close();
    delete (globalThis as { picnicDb?: unknown }).picnicDb;
  });

  it("has a checked-in migration for every change to the schema", async () => {
    const meta = (name: string) =>
      JSON.parse(readFileSync(join(root, "drizzle/meta", name), "utf8"));
    const latest = meta("_journal.json").entries.at(-1).idx;
    const snapshot = meta(`${String(latest).padStart(4, "0")}_snapshot.json`);

    const missing = await generateSQLiteMigration(
      snapshot,
      await generateSQLiteDrizzleJson(schema, snapshot.id),
    );

    expect(missing).toEqual([]);
  });
});
