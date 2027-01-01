import { describe, expect, it } from "vitest";
import { suggestSticker } from "@/lib/recipes/sticker";

describe("suggestSticker", () => {
  it.each([
    // The dish in the title comes first
    ["Chicken tacos", [], undefined, "tacos"],
    ["Taco soup", ["1 lb ground beef"], undefined, "soup"],
    ["White chicken chili", [], "slow-cooker", "chili"],
    ["Chicken pot pie", [], undefined, "pot-pie"],
    ["Mac and cheese", [], undefined, "mac-cheese"],
    ["Meatball soup with noodles", [], undefined, "soup"],
    ["Lantern noodle bowl", ["8 oz rice noodles"], undefined, "noodle-bowl"],
    ["Chicken noodle soup", [], undefined, "soup"],
    ["Tuna noodle casserole", [], undefined, "casserole"],
    ["Skillet cheeseburgers", [], undefined, "burgers"],
    ["One big pancake", [], undefined, "pancakes"],
    ["Chili dogs", [], undefined, "hot-dogs"],
    ["Green enchilada bake", [], undefined, "enchiladas"],
    ["Eggplant parmesan", [], undefined, "eggplant"],
    // Spaghetti squash is a squash, not pasta
    ["Spaghetti squash boats", ["8 oz spaghetti"], undefined, "pumpkin"],
    // Then the main ingredient, protein first
    ["Chili lime shrimp", [], undefined, "shrimp"],
    [
      "Weeknight skillet",
      ["1 onion", "2 chicken breasts"],
      "one-pan",
      "chicken",
    ],
    ["Creamy mushroom chicken", [], undefined, "chicken"],
    ["Garlic bread", [], undefined, "bread"],
    [
      "Friday bake",
      ["1 onion", "2 potatoes", "1 tsp salt"],
      "oven",
      "potatoes",
    ],
    // Then how it's cooked
    ["Friday bake", ["1 onion", "1 tsp salt"], "sheet-pan", "sheet-pan"],
    // An added category's drawing
    ["Friday bake", [], "kettle", "kettle"],
  ])("picks for %s with %j", (title, lines, category, sticker) => {
    expect(suggestSticker(title, lines, category)).toEqual({
      sticker,
      missing: false,
    });
  });

  // The spoon is an added category's sticker when no drawing suited it.
  it.each([undefined, "something-else"])(
    "says nothing fits when the category's sticker is %s",
    (sticker) => {
      expect(suggestSticker("Moon surprise", ["1 moon pear"], sticker)).toEqual(
        {
          sticker: "something-else",
          missing: true,
        },
      );
    },
  );
});
