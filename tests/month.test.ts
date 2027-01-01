import { describe, expect, it } from "vitest";
import {
  monthGrid,
  monthLabel,
  monthName,
  monthOfWeek,
  monthsBeside,
  readMonth,
} from "@/lib/month";

const TODAY = "2027-01-06";

/** Each row of the grid as its day numbers, with a dot for a gap. */
const rows = (month: string) =>
  monthGrid(month).map((week) =>
    week.map((day) => (day ? Number(day.slice(8)) : ".")).join(" "),
  );

describe("a month's grid", () => {
  it("starts in the first column for a Monday", () => {
    expect(rows("2027-03")).toEqual([
      "1 2 3 4 5 6 7",
      "8 9 10 11 12 13 14",
      "15 16 17 18 19 20 21",
      "22 23 24 25 26 27 28",
      "29 30 31 . . . .",
    ]);
  });

  it("leaves six gaps before a Sunday", () => {
    expect(rows("2027-08")).toEqual([
      ". . . . . . 1",
      "2 3 4 5 6 7 8",
      "9 10 11 12 13 14 15",
      "16 17 18 19 20 21 22",
      "23 24 25 26 27 28 29",
      "30 31 . . . . .",
    ]);
  });

  it("has the leap day", () => {
    expect(rows("2028-02")).toEqual([
      ". 1 2 3 4 5 6",
      "7 8 9 10 11 12 13",
      "14 15 16 17 18 19 20",
      "21 22 23 24 25 26 27",
      "28 29 . . . . .",
    ]);
  });

  it("fits a February into four rows", () => {
    expect(rows("2027-02")).toEqual([
      "1 2 3 4 5 6 7",
      "8 9 10 11 12 13 14",
      "15 16 17 18 19 20 21",
      "22 23 24 25 26 27 28",
    ]);
  });

  it("holds the month's own dates", () => {
    const days = monthGrid("2026-12").flat().filter(Boolean);

    expect([days[0], days.at(-1), days.length]).toEqual([
      "2026-12-01",
      "2026-12-31",
      31,
    ]);
  });

  it("covers the first and last months", () => {
    expect(rows("2000-01")[0]).toBe(". . . . . 1 2");
    expect(rows("2100-12").at(-1)).toBe("27 28 29 30 31 . .");
  });
});

describe("?month=", () => {
  it("shows the month asked for", () => {
    expect(readMonth("2028-02", TODAY)).toBe("2028-02");
    expect(readMonth(["2028-02", "2028-03"], TODAY)).toBe("2028-02");
    expect(readMonth("2000-01", TODAY)).toBe("2000-01");
    expect(readMonth("2100-12", TODAY)).toBe("2100-12");
  });

  it.each([
    undefined,
    "",
    "soon",
    "2027",
    "2027-13",
    "2027-00",
    "2027-2",
    "2027-02-11",
    " 2027-02",
    "1999-12",
    "2101-01",
    "+010000-01",
  ])("falls back to today's month for %j", (value) => {
    expect(readMonth(value, TODAY)).toBe("2027-01");
  });
});

describe("the months beside one", () => {
  it("crosses the new year both ways", () => {
    expect(monthsBeside("2026-12")).toEqual({
      before: "2026-11",
      after: "2027-01",
    });
    expect(monthsBeside("2027-01")).toEqual({
      before: "2026-12",
      after: "2027-02",
    });
  });

  it("stops at 2000 and 2100", () => {
    expect(monthsBeside("2000-01")).toEqual({ after: "2000-02" });
    expect(monthsBeside("2100-12")).toEqual({ before: "2100-11" });
  });
});

it("names a month, with and without its year", () => {
  expect(monthName("2027-01")).toBe("January");
  expect(monthLabel("2027-01")).toBe("January 2027");
});

describe("the month a week goes with", () => {
  it.each([
    ["holds today", "2027-03-29", "2027-03-31", "2027-03"],
    ["holds today, in the later month", "2027-03-29", "2027-04-02", "2027-04"],
    ["spans two months", "2027-03-29", TODAY, "2027-04"],
    ["spans two years", "2026-12-28", TODAY, "2026-12"],
    ["is the first there is", "1999-12-27", TODAY, "2000-01"],
    ["is the last there is", "2100-12-27", TODAY, "2100-12"],
  ])("when it %s", (_, monday, today, month) => {
    expect(monthOfWeek(monday, today)).toBe(month);
  });
});
