import { describe, expect, it } from "vitest";
import {
  holdsAmount,
  readSize,
  sizedLine,
  type Size,
} from "@/lib/recipes/size";

const body = (servings?: number) => ({
  servings,
  ingredients: [{ id: "i1", text: "2 cups flour" }],
  steps: [],
});

describe("readSize", () => {
  it.each<[Record<string, string | string[]>, number | undefined, Size?]>([
    [{ for: "4" }, 2, { for: 4 }],
    [{ for: "24" }, 2, { for: 24 }],
    [{}, 2],
    [{ for: "36" }, 36, { for: 36 }],
    [{ for: "100" }, 100, { for: 100 }],
    [{ for: "0" }, 2],
    [{ for: "25" }, 2],
    [{ for: "2.5" }, 2],
    [{ for: "-3" }, 2],
    [{ for: "lots" }, 2],
    [{ for: "" }, 2],
    [{ for: ["3", "4"] }, 2],
    // A recipe that says what it makes is picked for by number only.
    [{ x: "double" }, 2],
    [{ x: "half" }, undefined, { x: "half" }],
    [{ x: "1.5" }, undefined, { x: "1.5" }],
    [{ x: "3" }, undefined],
    [{ x: "toString" }, undefined],
    [{ x: ["half", "double"] }, undefined],
    // Nothing says what it makes, so no number of people means anything.
    [{ for: "4" }, undefined],
  ])("reads %j for a recipe that makes %s", (query, servings, size) => {
    expect(readSize(query, body(servings))).toEqual(size);
  });

  it("has no size for a recipe with no ingredients", () => {
    const empty = { servings: 2, ingredients: [], steps: [] };

    expect(readSize({ for: "4" }, empty)).toBeUndefined();
  });
});

describe("sizedLine", () => {
  const line = (text: string, at?: number) => ({ id: "i1", text, at });
  it.each<[string, number | undefined, number | undefined, Size?, string?]>([
    ["2 cups flour", undefined, 2, { for: 4 }, "4 cups flour"],
    // Typed for 4, on a recipe that makes 2.
    ["2 cups flour", 4, 2, { for: 4 }, "2 cups flour"],
    ["2 cups flour", 4, 2, { for: 2 }, "1 cup flour"],
    ["2 cups flour", 4, 2, undefined, "1 cup flour"],
    ["2 cups flour", 4, 2, { for: 8 }, "4 cups flour"],
    ["2 cups flour", undefined, undefined, { x: "1.5" }, "3 cups flour"],
    ["2 cups flour", undefined, undefined, { x: "half" }, "1 cup flour"],
    ["2 cups flour", 4, undefined, undefined, "2 cups flour"],
  ])(
    "shows %s typed at %s, making %s, at %j",
    (text, at, serves, size, out) => {
      expect(sizedLine(line(text, at), serves, size).text).toBe(out);
    },
  );

  it("won't multiply a line typed for a number when the recipe has none", () => {
    const size = { x: "double" } as const;

    expect(sizedLine(line("2 cups flour", 4), undefined, size)).toEqual({
      text: "2 cups flour",
      status: "not-changed",
      halfEgg: false,
    });
    expect(sizedLine(line("salt to taste", 4), undefined, size).status).toBe(
      "same",
    );
  });
});

describe("holdsAmount", () => {
  it.each([
    "Add 1/2 cup of the stock.",
    "Stir in ½ tsp salt.",
    "Add the remaining 2 tablespoons butter.",
    "Pour in two cups water.",
    "Add a pinch of salt.",
    "Add a quarter cup of milk.",
    "Whisk in 1 heaping tbsp flour.",
    "Drain one 14-oz can.",
    "Toss with 2 T oil.",
    "Add 1-2 tbsp water if dry.",
  ])("finds an amount in “%s”", (step) => {
    expect(holdsAmount(step)).toBe(true);
  });

  it.each([
    "Heat the oven to 200 C.",
    "Bake for 25 minutes at 400°F.",
    "Use a 9x13 pan.",
    "Cut into 1-inch pieces.",
    "Marinate in a bag.",
    "Divide between 2 bowls.",
    "Add the rest of the stock.",
  ])("finds none in “%s”", (step) => {
    expect(holdsAmount(step)).toBe(false);
  });
});
