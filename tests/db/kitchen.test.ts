import { describe, expect, it } from "vitest";
import { addItem, getItems, guessUseBy, setUseBy } from "@/lib/db/kitchen";
import { testDb } from "./helpers";

const db = testDb();

const frozen = {
  place: "freezer",
  name: "thighs",
  frozenQuantity: 4,
  frozenUnit: "thighs",
  frozenOn: "2026-12-01",
} as const;
const chilled = { place: "fridge", name: "thighs", level: "have" } as const;

describe("kitchen", () => {
  it("holds one food in the fridge and in two freezer batches", () => {
    addItem(db(), chilled);
    addItem(db(), frozen);
    addItem(db(), { ...frozen, frozenQuantity: 2, frozenOn: "2026-12-20" });

    expect(getItems(db())).toMatchObject([
      { place: "fridge", level: "have", frozenQuantity: null },
      { place: "freezer", level: null, frozenQuantity: 4 },
      { place: "freezer", frozenQuantity: 2, frozenOn: "2026-12-20" },
    ]);
  });

  it.each([
    ["frozen food with no amount", { ...frozen, frozenQuantity: null }],
    ["frozen food with nothing left", { ...frozen, frozenQuantity: 0 }],
    ["frozen food with no day", { ...frozen, frozenOn: null }],
    ["frozen food with a level", { ...frozen, level: "have" }],
    ["frozen food with a use-by day", { ...frozen, useBy: "2027-01-03" }],
    ["a fridge item with no level", { ...chilled, level: null }],
    ["a fridge item with an amount", { ...chilled, frozenQuantity: 2 }],
    ["a day that doesn't exist", { ...chilled, useBy: "2027-02-30" }],
    ["a day that isn't a date", { ...chilled, useBy: "tomorrow" }],
  ] as const)("refuses %s", (_, item) => {
    expect(() => addItem(db(), item)).toThrow("CHECK constraint failed");
  });

  it("guesses a use-by day until one is set by hand", () => {
    const id = addItem(db(), chilled);
    const useBy = () => getItems(db())[0].useBy;

    guessUseBy(db(), id, "2027-01-02");
    expect(useBy()).toBe("2027-01-02");

    setUseBy(db(), id, "2027-01-06");
    guessUseBy(db(), id, "2027-01-02");
    expect(useBy()).toBe("2027-01-06");
  });
});
