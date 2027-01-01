import { describe, expect, it } from "vitest";
import {
  cardDay,
  isPlanDay,
  longDay,
  mondayOf,
  rangeLabel,
  readWeek,
  weekDays,
  weekdayName,
  weeksBeside,
  weekTitle,
} from "@/lib/week";

const TODAY = "2027-01-06";

describe("the week holding a day", () => {
  it.each([
    ["a Monday", "2027-01-04", "2027-01-04"],
    ["a Sunday", "2027-01-10", "2027-01-04"],
    ["the Monday after", "2027-01-11", "2027-01-11"],
    ["New Year's Day", "2027-01-01", "2026-12-28"],
  ])("starts on Monday for %s", (_, day, monday) => {
    expect(mondayOf(day)).toBe(monday);
  });

  it.each([
    [
      "over New Year",
      "2026-12-28",
      "12-28 12-29 12-30 12-31 01-01 01-02 01-03",
    ],
    [
      "with a leap day",
      "2028-02-28",
      "02-28 02-29 03-01 03-02 03-03 03-04 03-05",
    ],
    [
      "when clocks go forward",
      "2027-03-08",
      "03-08 03-09 03-10 03-11 03-12 03-13 03-14",
    ],
    [
      "after clocks go forward",
      "2027-03-15",
      "03-15 03-16 03-17 03-18 03-19 03-20 03-21",
    ],
    [
      "when clocks go back",
      "2027-11-01",
      "11-01 11-02 11-03 11-04 11-05 11-06 11-07",
    ],
    [
      "after clocks go back",
      "2027-11-08",
      "11-08 11-09 11-10 11-11 11-12 11-13 11-14",
    ],
  ])("has seven days %s", (_, monday, days) => {
    expect(
      weekDays(monday)
        .map((day) => day.slice(5))
        .join(" "),
    ).toBe(days);
  });

  it("moves to the next year partway through", () => {
    expect(weekDays("2026-12-28").slice(3, 5)).toEqual([
      "2026-12-31",
      "2027-01-01",
    ]);
  });
});

describe("?week=", () => {
  it("shows the week holding the day", () => {
    expect(readWeek("2027-02-11", TODAY)).toBe("2027-02-08");
    expect(readWeek(["2027-02-11", "2027-03-11"], TODAY)).toBe("2027-02-08");
    expect(readWeek("2000-01-01", TODAY)).toBe("1999-12-27");
    expect(readWeek("2100-12-31", TODAY)).toBe("2100-12-27");
  });

  it.each([
    undefined,
    "",
    "soon",
    "2027-02-30",
    "2027-02-29",
    "2027-2-1",
    "2027-02-11T10:00",
    " 2027-02-11",
    "1999-12-31",
    "2101-01-01",
    "+010000-01-01",
  ])("falls back to this week for %j", (value) => {
    expect(readWeek(value, TODAY)).toBe("2027-01-04");
  });

  it("takes only days from 2000 to 2100", () => {
    expect(isPlanDay("2000-01-01")).toBe(true);
    expect(isPlanDay("2100-12-31")).toBe(true);
    expect(isPlanDay("1999-12-31")).toBe(false);
    expect(isPlanDay("2101-01-01")).toBe(false);
  });
});

describe("the words for a week", () => {
  it.each([
    ["2027-01-04", "This week"],
    ["2027-01-11", "Next week"],
    ["2026-12-28", "Last week"],
    ["2027-01-18", "Week"],
    ["2026-12-21", "Week"],
  ])("calls the week of %s %s", (monday, title) => {
    expect(weekTitle(monday, TODAY)).toBe(title);
  });

  it.each([
    ["2027-01-04", TODAY, "Jan 4 to 10"],
    ["2027-03-29", TODAY, "Mar 29 to Apr 4"],
    // Partly in this year, from either side.
    ["2026-12-28", TODAY, "Dec 28 to Jan 3"],
    ["2026-12-28", "2026-12-30", "Dec 28 to Jan 3"],
    ["2028-01-03", TODAY, "Jan 3 to 9, 2028"],
    ["2026-03-30", TODAY, "Mar 30 to Apr 5, 2026"],
    ["2025-12-29", TODAY, "Dec 29, 2025 to Jan 4, 2026"],
  ])("labels the week of %s, seen on %s", (monday, today, label) => {
    expect(rangeLabel(monday, today)).toBe(label);
  });

  it("names days", () => {
    expect(cardDay("2027-01-04")).toBe("Mon 4");
    expect(weekdayName("2027-01-07")).toBe("Thursday");
    expect(longDay("2027-01-07", TODAY)).toBe("Thursday, January 7");
    expect(longDay("2028-01-07", TODAY)).toBe("Friday, January 7, 2028");
  });

  it("stops the week links at 2000 and 2100", () => {
    expect(weeksBeside("2027-01-04")).toEqual({
      before: "2026-12-28",
      after: "2027-01-11",
    });
    // The first week starts in 1999, and the one after has nothing before 2000.
    expect(weeksBeside("1999-12-27")).toEqual({ after: "2000-01-03" });
    expect(weeksBeside("2000-01-03").before).toBe("2000-01-01");
    expect(weeksBeside("2100-12-27")).toEqual({ before: "2100-12-20" });
  });
});
