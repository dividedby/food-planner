import { afterEach, describe, expect, it, vi } from "vitest";
import { holidayOn } from "@/lib/holidays";

afterEach(() => vi.unstubAllEnvs());

describe("holidayOn", () => {
  it.each([
    // Easter 2027 is March 28, the 2038 one April 25 (the latest it can be).
    ["2027-03-21", null],
    ["2027-03-22", "easter"],
    ["2027-03-28", "easter"],
    ["2027-03-29", null],
    ["2038-04-25", "easter"],
    ["2035-03-25", "easter"],
    ["2027-06-27", null],
    ["2027-06-28", "fourth-of-july"],
    ["2027-07-04", "fourth-of-july"],
    ["2027-07-05", null],
    ["2027-10-24", null],
    ["2027-10-25", "halloween"],
    ["2027-10-31", "halloween"],
    ["2027-11-01", null],
    // November 1 is a Thursday in 2029 (the earliest Thanksgiving) and a
    // Friday in 2030 (the latest).
    ["2029-11-15", null],
    ["2029-11-16", "thanksgiving"],
    ["2029-11-22", "thanksgiving"],
    ["2029-11-23", null],
    ["2030-11-21", null],
    ["2030-11-22", "thanksgiving"],
    ["2030-11-28", "thanksgiving"],
    ["2030-11-29", null],
    ["2026-12-10", null],
    ["2026-12-11", "holidays"],
    ["2026-12-31", "holidays"],
    ["2027-01-01", null],
  ])("%s is %s", (date, holiday) => {
    expect(holidayOn(date)).toBe(holiday);
  });

  it.each(["America/Chicago", "Pacific/Kiritimati", "Pacific/Pago_Pago"])(
    "reads the date as written in %s",
    (zone) => {
      vi.stubEnv("TZ", zone);

      expect(holidayOn("2027-10-31")).toBe("halloween");
      expect(holidayOn("2027-11-01")).toBe(null);
    },
  );
});
