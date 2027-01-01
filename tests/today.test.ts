import { describe, expect, it } from "vitest";
import { today } from "@/lib/today";

describe("today", () => {
  it.each([
    ["2027-01-01T05:59:00Z", "2026-12-31"],
    ["2027-01-01T06:00:00Z", "2027-01-01"],
    ["2026-07-01T04:59:00Z", "2026-06-30"],
    ["2026-07-01T05:00:00Z", "2026-07-01"],
  ])("at %s is %s in US Central", (now, date) => {
    expect(today(new Date(now))).toBe(date);
  });
});
