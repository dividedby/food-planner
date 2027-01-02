// Where bought food goes, and what's worth freezing.

import { describe, expect, it } from "vitest";
import { FOODS, matchFood } from "@/lib/ingredients";
import { GROUP_OF, type FoodId } from "@/lib/ingredients/foods";
import { cleanName, PLACES } from "@/lib/kitchen/items";
import { placeFor, worthFreezing } from "@/lib/kitchen/put-away";
import { startName } from "@/lib/kitchen/start";

const ids = FOODS.map((food) => food.id as FoodId);

const DAIRY = `american-cheese blue-cheese butter buttermilk cheddar cheese
  cotija cottage-cheese cream cream-cheese creme-fraiche egg egg-white egg-yolk
  evaporated-milk feta fresh-mozzarella ghee goat-cheese greek-yogurt gruyere
  half-and-half heavy-cream ice-cream low-fat-milk milk mexican-cheese-blend
  monterey-jack mozzarella parmesan pecorino pepper-jack provolone queso-fresco
  ricotta salted-butter sharp-cheddar shredded-cheese skim-milk sour-cream
  sweetened-condensed-milk swiss-cheese two-percent-milk unsalted-butter
  whipped-cream whipped-topping whole-milk yogurt`.split(/\s+/) as FoodId[];

describe("putting food away", () => {
  it("names every food so that it reads back as the same one", () => {
    const wrong = ids.filter((id) => {
      const name = cleanName(startName(id));
      return (
        !name || matchFood(name)?.id !== id || !PLACES.includes(placeFor(id))
      );
    });

    expect(wrong).toEqual([]);
  });

  it("never puts meat, poultry, fish or dairy in the pantry", () => {
    const chilled = ids.filter((id) =>
      ["meat", "seafood"].includes(GROUP_OF.get(id)!),
    );

    expect(
      [...chilled, ...DAIRY].filter((id) => placeFor(id) === "pantry"),
    ).toEqual([]);
  });

  it.each<[FoodId, string]>([
    // The checklist's place
    ["egg", "fridge"],
    ["bread", "pantry"],
    // The shelf-life table
    ["lime", "fridge"],
    ["potato", "pantry"],
    // Its figure is for an opened can.
    ["canned-corn", "pantry"],
    // The written-out list, then the pantry
    ["basil", "fridge"],
    ["frozen-peas", "fridge"],
    ["cumin", "pantry"],
  ])("puts %s in the %s", (food, place) => {
    expect(placeFor(food)).toBe(place);
  });

  it.each<[FoodId, boolean]>([
    ["chicken-thigh", true],
    ["ground-beef", true],
    ["salmon", true],
    ["bread", true],
    ["lime", false],
    ["milk", false],
    ["canned-tuna", false],
  ])("offers to freeze %s: %s", (food, offered) => {
    expect(worthFreezing(food)).toBe(offered);
  });
});
