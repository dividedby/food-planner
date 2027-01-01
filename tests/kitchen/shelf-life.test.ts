import { describe, expect, it } from "vitest";
import { guessFor } from "@/lib/kitchen/shelf-life";

describe("guessFor", () => {
  it.each([
    ["past the end of a month", "milk", "2027-01-30", "2027-02-04"],
    ["into a new year", "milk", "2026-12-31", "2027-01-05"],
    ["over a leap day", "milk", "2028-02-26", "2028-03-02"],
    ["with no leap day", "milk", "2027-02-26", "2027-03-03"],
    ["when the clocks go forward", "milk", "2027-03-12", "2027-03-17"],
    ["when the clocks go back", "milk", "2027-11-05", "2027-11-10"],
    ["for a plural", "Eggs", "2027-01-01", "2027-01-22"],
  ])("counts days %s", (_, name, today, useBy) => {
    expect(guessFor(name, "fridge", today)).toBe(useBy);
  });

  it("goes by the place", () => {
    expect(guessFor("onions", "pantry", "2027-01-01")).toBe("2027-01-31");
    expect(guessFor("onions", "fridge", "2027-01-01")).toBe("2027-03-02");
  });

  it.each([
    ["a food with no figure for the place", "milk"],
    ["a food that keeps", "salt"],
    ["a food it doesn't know", "moon pear"],
  ])("doesn't guess for %s", (_, name) => {
    expect(guessFor(name, "pantry", "2027-01-01")).toBeNull();
  });
});
