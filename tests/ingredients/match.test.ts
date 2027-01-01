import { describe, expect, it } from "vitest";
import { FOODS, getFood, matchFood } from "@/lib/ingredients";
import { STICKERS } from "@/lib/stickers";

const names = FOODS.flatMap((food) =>
  [food.name, food.plural, ...food.aliases]
    .filter((name) => name !== undefined)
    .map((name) => [name, food.id]),
);

describe("matchFood", () => {
  // A name shared by two foods would fail for one of them.
  it.each(names)("finds %s as %s and no other food", (name, id) => {
    expect(matchFood(name)?.id).toBe(id);
  });

  it.each([
    ["  Scallions ", "scallion"],
    ["GREEN ONIONS", "scallion"],
    ["all‑purpose flour", "flour"],
    ["pea­nut butter", "peanut-butter"],
    ["Crème Fraîche", "creme-fraiche"],
  ])("ignores case, accents and odd characters in %j", (name, id) => {
    expect(matchFood(name)?.id).toBe(id);
  });

  it.each([
    "",
    "pepper",
    "chili",
    "red pepper",
    "natural peanut butter",
    "peanut butter substitute",
    "butter flavored shortening",
    "large eggs",
    "milk of magnesia",
    "x".repeat(10000),
  ])("does not guess at %j", (name) => {
    expect(matchFood(name)).toBeNull();
  });
});

describe("the catalog", () => {
  it("has one food per id, each found by that id", () => {
    expect(new Set(FOODS.map((food) => food.id)).size).toBe(FOODS.length);
    for (const food of FOODS) expect(getFood(food.id)).toBe(food);
  });

  it("knows no food by an unknown id", () => {
    expect(getFood("moon-cheese")).toBeUndefined();
  });

  it("has a food for every food sticker", () => {
    const used = new Set<string>(FOODS.map((food) => food.sticker));
    const unused = Object.entries(STICKERS)
      .filter(([, file]) =>
        ["ingredients", "pantry", "packaging"].includes(file),
      )
      .map(([id]) => id)
      .filter((id) => !used.has(id));

    expect(unused).toEqual([]);
  });
});
