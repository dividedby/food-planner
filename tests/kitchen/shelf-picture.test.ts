import { describe, expect, it } from "vitest";
import { FOODS } from "@/lib/ingredients";
import { GROUP_OF } from "@/lib/ingredients/foods";
import { shelfPicture } from "@/lib/kitchen/shelf-picture";
import { STICKERS } from "@/lib/stickers";

describe("shelfPicture", () => {
  it.each([
    ["apples", "fridge", "tub", "apples"],
    ["apples", "pantry", "basket", "apples"],
    ["basil", "fridge", "tub", "fresh-herbs"],
    ["lemons", "fridge", "tub", "lemon-lime"],
    ["cranberries", "fridge", "tub", "strawberries"],
    ["raspberries", "pantry", "basket", "strawberries"],
    ["strawberries", "fridge", "packaging", "strawberry-box"],
    ["blueberries", "pantry", "packaging", "blueberry-box"],
    ["mushrooms", "fridge", "packaging", "mushroom-box"],
    ["baby spinach", "fridge", "packaging", "salad-bag"],
    ["lemon juice", "fridge", "packaging", "lemon-lime"],
    ["eggs", "fridge", "packaging", "egg-carton"],
    ["milk", "fridge", "packaging", "milk-jug"],
    ["evaporated milk", "pantry", "packaging", "milk"],
    ["chicken thighs", "fridge", "packaging", "chicken-tray"],
    ["rotisserie chicken", "fridge", "packaging", "chicken"],
    ["flour", "pantry", "packaging", "flour-sack"],
    ["soy sauce", "pantry", "packaging", "soy-sauce"],
    ["moon pear", "fridge", "packaging", "something-else"],
    ["moon pear", "pantry", "packaging", "something-else"],
  ] as const)("draws %s in the %s as %s %s", (name, place, kind, sticker) => {
    expect(shelfPicture(name, place)).toEqual({ kind, sticker });
  });

  it.each([
    ["fridge", "tub"],
    ["pantry", "basket"],
  ] as const)("has a drawing for every food in the %s", (place, holder) => {
    const wrong = FOODS.filter((food) => {
      const { kind, sticker } = shelfPicture(food.name, place);
      if (!Object.hasOwn(STICKERS, sticker)) return true;
      if (kind === "packaging") return false;
      // Only loose produce sits in a tub or basket, never in its package.
      return (
        kind !== holder ||
        STICKERS[sticker] === "packaging" ||
        !["produce", "herbs"].includes(GROUP_OF.get(food.id)!)
      );
    });

    expect(wrong.map((food) => food.id)).toEqual([]);
  });
});
