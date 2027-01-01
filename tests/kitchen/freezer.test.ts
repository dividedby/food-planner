import { describe, expect, it } from "vitest";
import {
  cubeSticker,
  frozenDayProblem,
  frozenGroups,
  readQuantity,
  showAmount,
  showQuantity,
} from "@/lib/kitchen/freezer";
import { shortDay } from "@/lib/kitchen/use-soon";
import { TODAY } from "../db/helpers";

describe("a typed amount", () => {
  it.each([
    ["4", 4],
    [" 2 ", 2],
    ["1.5", 1.5],
    [".5", 0.5],
    ["1/2", 0.5],
    ["1 1/2", 1.5],
    ["½", 0.5],
    ["1½", 1.5],
    ["2 ¾", 2.75],
    ["999", 999],
    ["7/4", 1.75],
    ["5.", 5],
    ["0.01", 0.01],
    ["1/100", 0.01],
  ])("reads %j", (typed, quantity) => {
    expect(readQuantity(typed)).toEqual({ quantity });
  });

  it.each([
    ["", /Type how much/],
    ["   ", /Type how much/],
    ["a few", /Type a number/],
    ["2-3", /Type a number/],
    ["2 or 3", /Type a number/],
    ["2 lb", /Type a number/],
    ["1/0", /Type a number/],
    ["<b>", /Type a number/],
    ["0", /more than zero/],
    ["0.0", /more than zero/],
    ["0/2", /more than zero/],
    ["-1", /more than zero/],
    ["1000", /999 or less/],
    ["999.5", /999 or less/],
    ["999 1/2", /999 or less/],
    ["1".repeat(400), /999 or less/],
    ["1,000", /999 or less/],
    ["12,500.5", /999 or less/],
    ["1,5", /Type a number/],
    ["0.009", /0\.01 or more/],
    ["1/1000", /0\.01 or more/],
    ["0.0000001", /0\.01 or more/],
  ])("refuses %j", (typed, problem) => {
    expect(readQuantity(typed)).toEqual({
      problem: expect.stringMatching(problem),
    });
  });
});

describe("an amount as shown", () => {
  it.each([
    [4, null, "4"],
    [2, "lb", "2 lb"],
    [8, "oz", "8 oz"],
    [1, "bag", "1 bag"],
    [2, "bag", "2 bags"],
    [0.5, "cup", "1/2 cup"],
    [1.5, "cup", "1 1/2 cups"],
    [3, "bowl", "3 bowls"],
    [1, "loaf", "1 loaf"],
    [2, "loaf", "2 loaves"],
    [1.2, "lb", "1.2 lb"],
  ])("shows %d of %j as %j", (quantity, unit, shown) => {
    expect(showAmount(quantity, unit)).toBe(shown);
  });

  // The edit form is filled with what's shown, so saving it changes nothing.
  it.each([
    "1/3",
    "2 2/3",
    "1/8",
    "1/6",
    "5/12",
    "1/99",
    "1.35",
    "0.333",
    "0.01",
    "998 7/8",
  ])("reads %j back as the same amount", (typed) => {
    const read = readQuantity(typed) as { quantity: number };

    expect(readQuantity(showQuantity(read.quantity))).toEqual(read);
  });
});

// Only a row written by hand could hold one this small.
it.each([1e-10, 4e-7, 0.001])("never shows %d as nothing", (quantity) => {
  expect(showQuantity(quantity)).not.toBe("0");
});

describe("the freezer's groups", () => {
  const frozen = (name: string, frozenOn: string) => ({ name, frozenOn });
  const headings = (foods: { frozenOn: string }[]) =>
    frozenGroups(foods, TODAY).map(({ heading }) => heading);

  it.each([
    [0, "2026-12-31", "Just frozen"],
    [13, "2026-12-18", "Just frozen"],
    [14, "2026-12-17", "A few weeks"],
    [29, "2026-12-02", "A few weeks"],
    [30, "2026-12-01", "Use these first"],
    [400, "2025-11-26", "Use these first"],
  ])("puts food frozen %i days ago under the right one", (_, day, heading) => {
    expect(headings([frozen("peas", day)])).toEqual([heading]);
  });

  it("runs oldest first and leaves out empty ones", () => {
    const old = frozen("broth", "2026-11-01");
    const older = frozen("soup", "2026-10-01");
    const fresh = frozen("bread", "2026-12-30");

    expect(frozenGroups([older, old, fresh], TODAY)).toEqual([
      { heading: "Use these first", foods: [older, old] },
      { heading: "Just frozen", foods: [fresh] },
    ]);
    expect(frozenGroups([], TODAY)).toEqual([]);
  });
});

describe("a frozen day", () => {
  it.each(["2000-01-01", "2026-12-31"])("takes %j", (day) => {
    expect(frozenDayProblem(day, TODAY)).toBeUndefined();
  });

  it.each([
    ["", /Pick the day/],
    ["soon", /isn’t a day/],
    ["2026-02-30", /isn’t a day/],
    ["1999-12-31", /isn’t a day/],
    ["2027-01-01", /hasn’t come yet/],
    ["9999-01-01", /hasn’t come yet/],
  ])("refuses %j", (day, problem) => {
    expect(frozenDayProblem(day, TODAY)).toMatch(problem);
  });

  it.each([
    ["2026-12-06", "Dec 6"],
    ["2025-12-06", "Dec 6, 2025"],
  ])("shows %s as %j", (day, shown) => {
    expect(shortDay(day, TODAY)).toBe(shown);
  });
});

it.each([
  ["ground beef", "ground-beef"],
  ["moon pear", "something-else"],
])("draws %s in its cube as %s", (name, sticker) => {
  expect(cubeSticker(name)).toBe(sticker);
});
