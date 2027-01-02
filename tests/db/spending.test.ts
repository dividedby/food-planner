import { afterEach, describe, expect, it, vi } from "vitest";
import {
  monthSpendMicros,
  reserveClaudeCall,
  settleClaudeCall,
  spendThisMonth,
} from "@/lib/db/spending";
import { testDb } from "./helpers";

const db = testDb();
afterEach(() => vi.unstubAllEnvs());

const DECEMBER = new Date("2026-12-15T12:00:00Z");
const reserve = (costMicros: number, at: Date | string = DECEMBER) =>
  reserveClaudeCall(
    db(),
    { job: "look", model: "made-up", costMicros },
    new Date(at),
  );

describe("Claude spending", () => {
  it.each(["America/Chicago", "Pacific/Kiritimati"])(
    "sums the UTC month in %s",
    (zone) => {
      vi.stubEnv("TZ", zone);
      reserve(1000, "2026-11-30T23:59:59.999Z");
      reserve(1, "2026-12-01T00:00:00.000Z");
      reserve(20, "2026-12-31T23:59:59.999Z");
      reserve(4000, "2027-01-01T00:00:00.000Z");

      expect(monthSpendMicros(db(), DECEMBER)).toBe(21);
    },
  );

  it("rounds part of a micro-dollar up, but not float noise", () => {
    reserve(2.1);
    reserve(0.000003 * 1_000_000);

    expect(monthSpendMicros(db(), DECEMBER)).toBe(6);
  });

  it("keeps the most a call could cost until it's settled", () => {
    const id = reserve(5000)!;
    expect(monthSpendMicros(db(), DECEMBER)).toBe(5000);

    settleClaudeCall(db(), id, {
      inputTokens: 10,
      outputTokens: 5,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      costMicros: 3.5,
    });

    expect(monthSpendMicros(db(), DECEMBER)).toBe(4);
  });

  it.each([
    [0, "ok"],
    [59_999_999, "ok"],
    [60_000_000, "warn"],
    [79_999_999, "warn"],
    [80_000_000, "paused"],
  ])("at %i micro-dollars is %s", (micros, state) => {
    reserve(micros);

    expect(spendThisMonth(db(), DECEMBER)).toEqual({ micros, state });
  });

  it("refuses a call that could pass $80, and writes nothing", () => {
    reserve(79_000_000);

    expect(reserve(1_000_001)).toBeNull();
    expect(reserve(1_000_000)).not.toBeNull();
    expect(monthSpendMicros(db(), DECEMBER)).toBe(80_000_000);
  });
});
