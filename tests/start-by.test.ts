import { describe, expect, it } from "vitest";
import { startBy, timeWords } from "@/lib/start-by";

// A Wednesday.
const DAY = "2027-01-06";

describe("start by", () => {
  it.each([
    ["18:30", 61, "Start by 5:25"],
    ["18:30", 210, "Start by 3:00"],
    // Rounded down to five minutes.
    ["18:32", 90, "Start by 5:00"],
    ["18:34", 90, "Start by 5:00"],
    ["18:35", 90, "Start by 5:05"],
    // Mornings say so, and noon doesn't.
    ["18:30", 480, "Start by 10:30 am"],
    ["18:00", 360, "Start by 12:00"],
    ["18:00", 1080, "Start by 12:00 am"],
    // The days before are named.
    ["18:00", 1085, "Start by 11:55 pm Tuesday"],
    ["18:00", 1980, "Start by 9:00 am Tuesday"],
    ["18:00", 1620, "Start by 3:00 pm Tuesday"],
    ["18:00", 3420, "Start by 9:00 am Monday"],
    // Rounding down can cross into the day before.
    ["01:03", 64, "Start by 11:55 pm Tuesday"],
  ])("for dinner at %s taking %i minutes: %s", (time, total, words) => {
    expect(startBy(DAY, time, total)).toBe(words);
  });

  it.each([undefined, 30, 60])("says nothing when it takes %s", (total) => {
    expect(startBy(DAY, "18:30", total)).toBeUndefined();
  });

  it("goes by the clock on a day the clocks change", () => {
    expect(startBy("2027-03-14", "18:00", 1200)).toBe(
      "Start by 10:00 pm Saturday",
    );
  });
});

it.each([
  ["18:30", "6:30"],
  ["11:00", "11:00 am"],
  ["00:05", "12:05 am"],
])("writes %s as %s", (time, words) => {
  expect(timeWords(time)).toBe(words);
});
