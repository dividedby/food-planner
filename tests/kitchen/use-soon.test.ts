import { describe, expect, it } from "vitest";
import { dayLabel, useSoon } from "@/lib/kitchen/use-soon";

// A Friday
const TODAY = "2027-01-01";

type Item = Parameters<typeof useSoon>[0][number];
const item = (name: string, useBy: string | null, other?: Partial<Item>) => ({
  place: "fridge" as Item["place"],
  level: "have" as Item["level"],
  name,
  useBy,
  ...other,
});

describe("useSoon", () => {
  it.each([
    ["4 days ahead", item("moon pear", "2027-01-05")],
    ["today", item("moon pear", TODAY)],
    ["long past", item("moon pear", "2026-11-01")],
    ["running low", item("moon pear", TODAY, { level: "low" })],
    ["in the pantry", item("moon pear", TODAY, { place: "pantry" })],
  ])("lists food due %s", (_, food) => {
    expect(useSoon([food], TODAY)).toEqual([food]);
  });

  it.each([
    ["5 days ahead", item("moon pear", "2027-01-06")],
    ["run out", item("moon pear", TODAY, { level: "out" })],
    ["with no day", item("moon pear", null)],
    ["frozen", item("moon pear", TODAY, { place: "freezer", level: null })],
  ])("leaves out food %s", (_, food) => {
    expect(useSoon([food], TODAY)).toEqual([]);
  });

  it("puts the soonest first, then goes by name", () => {
    const foods = [
      item("moon plum", "2027-01-03"),
      item("moon fig", "2027-01-03", { place: "pantry" }),
      item("moon pear", "2026-12-30"),
    ];

    expect(useSoon(foods, TODAY).map((food) => food.name)).toEqual([
      "moon pear",
      "moon fig",
      "moon plum",
    ]);
  });
});

describe("dayLabel", () => {
  it.each([
    [TODAY, TODAY, "by today"],
    [TODAY, "2027-01-02", "by Sat"],
    [TODAY, "2027-01-07", "by Thu"],
    [TODAY, "2027-01-08", "by Jan 8"],
    ["2026-12-30", "2027-01-02", "by Sat"],
    ["2026-12-30", "2027-01-06", "by Jan 6, 2027"],
    ["2027-01-03", "2027-01-01", "was Jan 1"],
    [TODAY, "2026-12-31", "was Dec 31, 2026"],
  ])("on %s, calls %s %j", (today, useBy, label) => {
    expect(dayLabel(useBy, today)).toBe(label);
  });
});
