// "Which pepper?": which lines ask it, and what an answer writes.

import { describe, expect, it } from "vitest";
import { parseIngredient } from "@/lib/ingredients";
import { clarified, questionFor } from "@/lib/recipes/unclear";

describe("questionFor", () => {
  it.each([
    "pepper",
    "2 peppers",
    "pepper, to taste",
    "1/2 tsp. pepper.",
    "salt and/or pepper",
    "salt, pepper, and garlic powder",
    "2 large peppers, sliced",
    "1 (4 oz) can of peppers",
    "pepper and onion",
    "onions and peppers",
    "lemon, pepper",
    "pepper (red)",
    "butter (or pepper)",
  ])("asks about %j", (line) => {
    expect(questionFor(line)?.ask).toBe("Which pepper?");
  });

  it.each([
    // Black pepper, next to salt or by the spoon.
    "salt and pepper",
    "salt & pepper",
    "Salt and pepper to taste",
    "1 tsp pepper",
    "1 tsp pepper, to taste",
    "a pinch of pepper",
    "black pepper",
    "bell pepper",
    "2 bell peppers",
    "ground pepper",
    "freshly ground pepper",
    "salt and freshly cracked pepper",
    "pepper, ground",
    "pepper (bell)",
    "red pepper",
    "1 tsp red pepper flakes",
    "pepper flakes",
    "pepper jack cheese",
    "pepper-jack cheese",
    "pepper sauce",
    "lemon pepper",
    "black or white pepper",
    "red and green peppers",
    "peppercorns",
    "For the pepper:",
    "Peppers:",
    "1 onion",
    "",
  ])("doesn't ask about %j", (line) => {
    expect(questionFor(line)).toBeUndefined();
  });

  it.each([
    [
      "1 pepper",
      [
        "Black pepper",
        "Bell pepper",
        "Chili pepper",
        "Jalapeño",
        "Red pepper flakes",
      ],
    ],
    ["2 peppers", ["Bell pepper", "Chili pepper", "Jalapeño"]],
  ])("offers what fits %j", (line, labels) => {
    expect(questionFor(line)!.choices.map(({ label }) => label)).toEqual(
      labels,
    );
  });
});

describe("clarified", () => {
  it.each([
    [
      "onion, pepper, to taste",
      "black-pepper",
      "onion, black pepper, to taste",
    ],
    ["onion & pepper", "black-pepper", "onion & black pepper"],
    ["Pepper, to taste", "black-pepper", "Black pepper, to taste"],
    ["1 pepper, diced", "bell-pepper", "1 bell pepper, diced"],
    ["2 peppers", "bell-pepper", "2 bell peppers"],
    ["2 peppers, sliced", "chili-pepper", "2 chili peppers, sliced"],
    ["2 Peppers", "jalapeno", "2 Jalapeños"],
    ["1 pepper", "jalapeno", "1 jalapeño"],
    ["pepper", "red-pepper-flakes", "red pepper flakes"],
    ["bell pepper and pepper", "black-pepper", "bell pepper and black pepper"],
  ])("writes %j with %s as %j", (line, choice, expected) => {
    expect(clarified(line, choice)).toBe(expected);
    expect(questionFor(expected)).toBeUndefined();
  });

  it.each([
    ["2 peppers", "black-pepper"],
    ["2 peppers", "red-pepper-flakes"],
    ["1 pepper", "moon-pepper"],
    ["black pepper", "bell-pepper"],
  ])("has nothing to write in %j for %s", (line, choice) => {
    expect(clarified(line, choice)).toBeUndefined();
  });

  // The answer has to be a line the reader knows.
  it.each(
    ["1 pepper", "pepper, to taste", "2 peppers"].flatMap((line) =>
      questionFor(line)!.choices.map(({ id }) => [line, id]),
    ),
  )("leaves %j known once it's %s", (line, choice) => {
    expect(parseIngredient(clarified(line, choice)!).recognised).toBe(true);
  });
});
