import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { getDb } from "@/lib/db/client";

const cache = globalThis as { picnicDb?: ReturnType<typeof getDb> };
let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "picnic-health-"));
  vi.stubEnv("DATABASE_PATH", join(folder, "picnic.db"));
  vi.stubEnv("APP_REVISION", "abc123");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cache.picnicDb?.$client.close();
  delete cache.picnicDb;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(folder, { recursive: true, force: true });
});

async function health() {
  const response = GET();
  expect(response.headers.get("cache-control")).toBe("no-store");
  return [response.status, await response.json()];
}

it("is healthy with a migrated database, and says which build it is", async () => {
  migrate(getDb(), {
    migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
  });

  expect(await health()).toEqual([200, { ok: true, revision: "abc123" }]);
});

it.each([
  ["not migrated", () => {}],
  [
    "not a database",
    () => writeFileSync(join(folder, "picnic.db"), "nonsense".repeat(100)),
  ],
])("is unhealthy when the database is %s", async (_name, prepare) => {
  prepare();

  expect(await health()).toEqual([503, { ok: false, revision: "abc123" }]);
});
