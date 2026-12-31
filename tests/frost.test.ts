import { afterEach, describe, expect, it, vi } from "vitest";
import { frostLevel } from "@/lib/frost";

afterEach(() => vi.unstubAllEnvs());

describe("frostLevel", () => {
  it.each([
    ["2026-12-31", 0],
    ["2026-12-18", 0], // 13 days
    ["2026-12-17", 1], // 14 days
    ["2026-12-02", 1], // 29 days
    ["2026-12-01", 2], // 30 days
    ["2025-12-31", 2],
  ])("food frozen %s has frost %i on 2026-12-31", (frozenOn, level) => {
    expect(frostLevel(frozenOn, "2026-12-31")).toBe(level);
  });

  // Clock changes make some local days 23 or 25 hours long.
  it.each(["America/Chicago", "Australia/Lord_Howe", "Pacific/Kiritimati"])(
    "counts whole calendar days in %s",
    (zone) => {
      vi.stubEnv("TZ", zone);

      expect(frostLevel("2027-03-01", "2027-03-15")).toBe(1);
      expect(frostLevel("2027-10-25", "2027-11-08")).toBe(1);
      expect(frostLevel("2027-10-26", "2027-11-08")).toBe(0);
    },
  );
});
