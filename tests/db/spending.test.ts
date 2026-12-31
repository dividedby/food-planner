import { afterEach, describe, expect, it, vi } from "vitest";
import { monthSpendMicros, recordClaudeCall } from "@/lib/db/spending";
import { testDb } from "./helpers";

const db = testDb();
afterEach(() => vi.unstubAllEnvs());

const record = (at: string, costMicros: number) =>
  recordClaudeCall(
    db(),
    {
      job: "import",
      model: "made-up",
      inputTokens: 10,
      outputTokens: 5,
      costMicros,
    },
    new Date(at),
  );

describe("Claude spending", () => {
  it.each(["America/Chicago", "Pacific/Kiritimati"])(
    "sums the UTC month in %s",
    (zone) => {
      vi.stubEnv("TZ", zone);
      record("2026-11-30T23:59:59.999Z", 1000);
      record("2026-12-01T00:00:00.000Z", 1);
      record("2026-12-31T23:59:59.999Z", 20);
      record("2027-01-01T00:00:00.000Z", 4000);

      expect(monthSpendMicros(db(), new Date("2026-12-15T12:00:00Z"))).toBe(21);
    },
  );

  it("rounds part of a micro-dollar up, but not float noise", () => {
    record("2026-12-02T00:00:00Z", 2.1);
    record("2026-12-02T00:00:00Z", 0.000003 * 1_000_000);

    expect(monthSpendMicros(db(), new Date("2026-12-15T12:00:00Z"))).toBe(6);
  });

  it("is zero with no calls", () => {
    expect(monthSpendMicros(db(), new Date("2026-12-15T12:00:00Z"))).toBe(0);
  });
});
