// What the kitchen has for a recipe's lines.

import { describe, expect, it } from "vitest";
import { standsIn } from "@/lib/kitchen/counts-as";
import type { Level } from "@/lib/kitchen/items";
import {
  lineStock,
  readKitchen,
  recipeStock,
  stockNotes,
} from "@/lib/kitchen/stock";

/** A Fridge or Pantry row, then a Freezer one. */
type Row = [name: string, level: Level] | [string, number, string | null];

// Something of no use to any line here, so the kitchen is never empty.
const stocked = (rows: Row[]) =>
  readKitchen(
    [
      { name: "Moon cheese", level: "have" },
      ...rows.flatMap((row) =>
        row.length === 2 ? [{ name: row[0], level: row[1] }] : [],
      ),
    ],
    rows.flatMap((row) =>
      row.length === 3
        ? [{ name: row[0], quantity: row[1], unit: row[2] }]
        : [],
    ),
  )!;

/** A line's state, then what's said under it. */
function said(text: string, ...rows: Row[]) {
  const line = lineStock(stocked(rows), text);
  if (!line || line.state === "check") return line?.state;
  return [line.state, ...stockNotes(line)];
}

describe("readKitchen", () => {
  it("is nothing with nothing in any place, out rows or not", () => {
    expect(readKitchen([], [])).toBeUndefined();
    expect(readKitchen([{ name: "Milk", level: "out" }], [])).toBeUndefined();
  });

  it.each<Row>([
    ["Milk", "have"],
    ["Milk", "low"],
    ["Moon cheese", "have"],
    ["Moon cheese", 1, null],
  ])("is a kitchen with %s in it", (...row) => {
    const [name, second, unit] = row;

    const kitchen =
      typeof second === "number"
        ? readKitchen([], [{ name, quantity: second, unit: unit! }])
        : readKitchen([{ name, level: second }], []);

    expect(kitchen).toBeDefined();
  });
});

describe("one food on the shelves", () => {
  it.each<[string, Row[], unknown]>([
    ["1 cup milk", [["Milk", "have"]], ["have"]],
    ["1 cup milk", [["Milk", "low"]], ["low"]],
    ["1 cup milk", [["Milk", "out"]], ["buy"]],
    ["1 cup milk", [], ["buy"]],
    // Whatever way the name is written, but only a name Picnic knows.
    ["2 scallions", [["green onions", "have"]], ["have"]],
    ["1 cup milk", [["Moon milk", "have"]], ["buy"]],
    // The best of two places.
    [
      "1 cup milk",
      [
        ["Milk", "low"],
        ["Milk", "have"],
      ],
      ["have"],
    ],
  ])("%s with %j", (text, rows, expected) => {
    expect(said(text, ...rows)).toEqual(expected);
  });
});

describe("stand-ins", () => {
  it.each<[string, string, string]>([
    ["1 tbsp salted butter", "Unsalted butter", "unsalted butter"],
    ["1 tbsp unsalted butter", "Salted butter", "salted butter"],
    ["1 cup milk", "Whole milk", "whole milk"],
    ["1 cup whole milk", "Milk", "milk"],
    ["1 onion", "Yellow onions", "yellow onions"],
    // One way
    ["1 onion", "Red onions", "red onions"],
    ["1 tbsp lemon juice", "Lemons", "lemons"],
    ["2 egg whites", "Eggs", "eggs"],
    ["1 cup cheese", "Cheddar", "cheddar"],
    ["1 cup rice", "Basmati rice", "basmati rice"],
    ["1 cup broth", "Beef stock", "beef stock"],
    ["1 tbsp soy sauce", "Tamari", "tamari"],
    ["1 cup cream", "Heavy cream", "heavy cream"],
  ])("%s has %s do for it", (text, held, name) => {
    expect(said(text, [held, "have"])).toEqual(["have", `We have ${name}.`]);
  });

  it.each([
    ["1 red onion", "Onion"],
    ["1 red onion", "Yellow onion"],
    ["2 lemons", "Lemon juice"],
    ["2 eggs", "Egg whites"],
    ["1 cup cheddar", "Cheese"],
    ["1 cup heavy cream", "Cream"],
    ["1 lb white fish fillets", "Salmon"],
    ["1 cup basmati rice", "Rice"],
    // Nothing chains: basmati does for rice, not for white rice.
    ["1 cup white rice", "Basmati rice"],
    ["1 cup chicken broth", "Beef broth"],
    ["1 tbsp tamari", "Soy sauce"],
    ["1 tbsp low sodium soy sauce", "Tamari"],
  ])("%s isn't covered by %s", (text, held) => {
    expect(said(text, [held, "have"])).toEqual(["buy"]);
  });

  it("isn't said when we have the food itself", () => {
    expect(
      said("1 cup milk", ["Whole milk", "have"], ["Milk", "have"]),
    ).toEqual(["have"]);
  });

  it("names each one we have", () => {
    expect(
      said("1 onion", ["Red onions", "have"], ["Yellow onions", "have"]),
    ).toEqual(["have", "We have yellow onions and red onions."]);
  });

  it("can be low", () => {
    expect(said("1 onion", ["Red onions", "low"])).toEqual(["low"]);
  });

  it("never lists the food itself", () => {
    for (const food of ["milk", "onion", "broth", "oil"] as const) {
      expect(standsIn(food)).not.toContain(food);
    }
  });
});

describe("staples", () => {
  it.each([
    "1 tsp salt",
    "1 tsp black pepper",
    "2 tbsp olive oil",
    "2 tbsp vegetable oil",
    "cooking spray",
    "2 cups flour",
    "1 cup sugar",
  ])("%s is had with no row for it", (text) => {
    expect(said(text)).toEqual(["have"]);
  });

  it.each<[string, Row, string]>([
    ["1 tsp salt", ["Salt", "out"], "buy"],
    ["1 tsp salt", ["Salt", "low"], "low"],
    // A row for its group counts as one for it.
    ["1 tsp salt", ["Kosher salt", "out"], "buy"],
    ["1 tbsp canola oil", ["Vegetable oil", "out"], "buy"],
    ["1 cup flour", ["Flour", "out"], "buy"],
    // A one-way stand-in that's out isn't a row for it.
    ["1 tbsp oil", ["Olive oil", "out"], "have"],
  ])("%s goes by %j", (text, row, state) => {
    expect(said(text, row)).toEqual([state]);
  });

  it("says nothing more about what stood in", () => {
    expect(said("1 tsp salt", ["Kosher salt", "have"])).toEqual(["have"]);
  });

  it.each(["1 cup water", "1 cup boiling water", "ice cubes"])(
    "%s is always had",
    (text) => {
      expect(said(text)).toEqual(["have"]);
    },
  );
});

describe("the freezer", () => {
  it.each<[string, Row[], unknown]>([
    [
      "2 lb ground beef",
      [["Ground beef", 2, "lb"]],
      ["have", "2 lb in the freezer."],
    ],
    [
      "2 lb ground beef",
      [["Ground beef", 1, "lb"]],
      ["buy", "Only 1 lb in the freezer."],
    ],
    [
      "4 chicken thighs",
      [["Chicken thighs", 4, null]],
      ["have", "4 in the freezer."],
    ],
    [
      "4 chicken thighs",
      [["Chicken thighs", 2, null]],
      ["buy", "Only 2 in the freezer."],
    ],
    [
      "2 cups chicken broth",
      [["Chicken broth", 1, "cup"]],
      ["buy", "Only 1 cup in the freezer."],
    ],
    // Every freezing adds up
    [
      "4 chicken thighs",
      [
        ["Chicken thighs", 2, null],
        ["Chicken thighs", 2, null],
      ],
      ["have", "4 in the freezer."],
    ],
    // lb against oz
    [
      "1 lb shrimp",
      [["Shrimp", 8, "oz"]],
      ["buy", "Only 8 oz in the freezer."],
    ],
    ["1 lb shrimp", [["Shrimp", 16, "oz"]], ["have", "16 oz in the freezer."]],
    ["8 oz shrimp", [["Shrimp", 1, "lb"]], ["have", "1 lb in the freezer."]],
    [
      "2 lb shrimp",
      [
        ["Shrimp", 1, "lb"],
        ["Shrimp", 16, "oz"],
      ],
      ["have", "1 lb and 16 oz in the freezer."],
    ],
    // A stand-in's
    [
      "4 chicken",
      [["Chicken thighs", 4, null]],
      ["have", "We have chicken thighs.", "4 in the freezer."],
    ],
    // A range needs its low end
    [
      "2 to 3 chicken thighs",
      [["Chicken thighs", 2, null]],
      ["have", "2 in the freezer."],
    ],
    [
      "3-4 chicken thighs",
      [["Chicken thighs", 2, null]],
      ["buy", "Only 2 in the freezer."],
    ],
    // Nothing to compare
    [
      "2 lb chicken thighs",
      [["Chicken thighs", 1, null]],
      ["have", "1 in the freezer."],
    ],
    [
      "2 cups chicken broth",
      [["Chicken broth", 1, "bag"]],
      ["have", "1 bag in the freezer."],
    ],
    [
      "2 lb ground beef",
      [
        ["Ground beef", 1, "lb"],
        ["Ground beef", 1, "bag"],
      ],
      ["have", "1 lb and 1 bag in the freezer."],
    ],
    [
      "ground beef",
      [["Ground beef", 1, "lb"]],
      ["have", "1 lb in the freezer."],
    ],
    [
      "1 cup plus 2 tbsp chicken broth",
      [["Chicken broth", 0.5, "cup"]],
      ["have", "1/2 cup in the freezer."],
    ],
    [
      "2 (1 lb) packages ground beef",
      [["Ground beef", 1, "lb"]],
      ["have", "1 lb in the freezer."],
    ],
    // One amount in two units
    [
      "500g / 1 lb beef mince",
      [["Ground beef", 1, "lb"]],
      ["have", "1 lb in the freezer."],
    ],
    [
      "1 kg / 2 lb beef mince",
      [["Ground beef", 1, "lb"]],
      ["buy", "Only 1 lb in the freezer."],
    ],
  ])("%s with %j", (text, rows, expected) => {
    expect(said(text, ...rows)).toEqual(expected);
  });

  it("is passed over for what's in the fridge", () => {
    expect(
      said(
        "2 lb ground beef",
        ["Ground beef", 1, "lb"],
        ["Ground beef", "have"],
      ),
    ).toEqual(["have"]);
  });

  it("is low when short and the fridge is low", () => {
    expect(
      said(
        "2 lb ground beef",
        ["Ground beef", 1, "lb"],
        ["Ground beef", "low"],
      ),
    ).toEqual(["low", "Only 1 lb in the freezer."]);
  });

  it("counts as a row of a staple that's short", () => {
    expect(said("2 cups flour", ["Flour", 1, "cup"])).toEqual(["buy"]);
  });
});

describe("a choice of foods", () => {
  const LINE = "1 tbsp butter or margarine";

  it.each<[Row[], string[]]>([
    [[["Margarine", "have"]], ["have"]],
    [
      [
        ["Butter", "low"],
        ["Margarine", "have"],
      ],
      ["have"],
    ],
    [[["Margarine", "low"]], ["low"]],
    [[], ["buy"]],
    // The one that needs nothing said
    [
      [
        ["Salted butter", "have"],
        ["Margarine", "have"],
      ],
      ["have"],
    ],
  ])("takes the best with %j", (rows, expected) => {
    expect(said(LINE, ...rows)).toEqual(expected);
  });

  it("checks the amount against each on its own", () => {
    expect(
      said("2 lb ground beef or ground turkey", ["Ground turkey", 2, "lb"]),
    ).toEqual(["have", "2 lb in the freezer."]);
  });
});

describe("a line with a size in brackets", () => {
  it.each<[string, Row, string[]]>([
    [
      "2 lb (900 g) ground beef",
      ["Ground beef", 1, "lb"],
      ["buy", "Only 1 lb in the freezer."],
    ],
    [
      "2 pounds (32 ounces) ground beef",
      ["Ground beef", 2, "lb"],
      ["have", "2 lb in the freezer."],
    ],
    [
      "2 chicken breasts (about 1 lb)",
      ["Chicken breasts", 1, null],
      ["buy", "Only 1 in the freezer."],
    ],
    [
      "4 chicken thighs (6 oz each)",
      ["Chicken thighs", 2, null],
      ["buy", "Only 2 in the freezer."],
    ],
    [
      "2 cups (480 ml) chicken broth",
      ["Chicken broth", 1, "cup"],
      ["buy", "Only 1 cup in the freezer."],
    ],
    [
      "900 g (2 lb) ground beef",
      ["Ground beef", 1, "lb"],
      ["buy", "Only 1 lb in the freezer."],
    ],
    [
      "500 g ground beef",
      ["Ground beef", 1, "lb"],
      ["have", "1 lb in the freezer."],
    ],
    [
      "1 kg (2.2 lb) ground beef",
      ["Ground beef", 32, "oz"],
      ["have", "32 oz in the freezer."],
    ],
    [
      "1 kg ground beef",
      ["Ground beef", 1.5, "lb"],
      ["buy", "Only 1 1/2 lb in the freezer."],
    ],
    // A package's size isn't compared
    [
      "2 (12 oz) bags frozen corn",
      ["Frozen corn", 1, "bag"],
      ["have", "1 bag in the freezer."],
    ],
  ])("compares the amount in %s", (text, row, expected) => {
    expect(said(text, row)).toEqual(expected);
  });
});

describe("two foods on a line", () => {
  const LINE = "cilantro and limes";

  it.each<[Row[], string[]]>([
    [
      [
        ["Cilantro", "have"],
        ["Limes", "have"],
      ],
      ["have"],
    ],
    [[["Limes", "have"]], ["buy", "Buy: cilantro."]],
    [
      [
        ["Cilantro", "low"],
        ["Limes", "have"],
      ],
      ["low", "Low: cilantro."],
    ],
    [[["Limes", "low"]], ["buy", "Buy: cilantro.", "Low: limes."]],
    [[], ["buy", "Buy: cilantro and limes."]],
  ])("takes the worst with %j", (rows, expected) => {
    expect(said(LINE, ...rows)).toEqual(expected);
  });

  it("names a food once when both are the same", () => {
    expect(said("scallions and green onions")).toEqual([
      "buy",
      "Buy: scallions.",
    ]);
  });

  it("says once what stands in for both", () => {
    expect(
      said("white onion and yellow onion", ["Sweet onions", "have"]),
    ).toEqual(["have", "We have sweet onions."]);
  });

  it("says which food is frozen, with no amount to compare", () => {
    expect(
      said("2 cups peas and corn", ["Peas", 1, "cup"], ["Corn", "have"]),
    ).toEqual(["have", "Peas: 1 cup in the freezer."]);
  });
});

describe("a whole line", () => {
  it.each(["For the sauce:", "  ", ""])("skips %j", (text) => {
    expect(said(text)).toBeUndefined();
  });

  it.each([
    ["2 tbsp moon sauce, divided", "moon sauce"],
    // Beside a food Picnic doesn't know, "milk" could be short for one too
    ["moon sauce and milk", "moon sauce, milk"],
    // Every food is known, so the line itself says which one
    ["1 cup milk (from the blue cow)", "1 cup milk (from the blue cow)"],
    [
      "1 cup milk (from the very blue cow who lives up on the moon)",
      "1 cup milk (from the very blue cow who…",
    ],
  ])("has %s to check, as %s", (text, words) => {
    expect(lineStock(stocked([]), text)).toEqual({
      state: "check",
      optional: false,
      words,
    });
  });

  it.each([
    ["1 lime (optional)", true],
    ["1 lime, if desired", true],
    ["1 lime", false],
  ])("says whether %s is optional", (text, optional) => {
    expect(lineStock(stocked([]), text)).toMatchObject({ optional });
  });
});

describe("a whole recipe", () => {
  const recipe = (texts: string[], ...rows: Row[]) =>
    recipeStock(stocked(rows), texts);

  it.each<[string[], string]>([
    [["1 cup milk"], "few"],
    [["1 cup milk", "2 eggs"], "few"],
    [["1 cup milk", "2 eggs", "1 lime"], "rest"],
    [["1 cup milk", "moon sauce"], "few"],
    [["1 cup milk", "moon sauce", "moon pear"], "rest"],
    [["1 tsp salt", "1 cup water"], "everything"],
    // Optional lines count for neither
    [
      ["1 tsp salt", "1 lime (optional)", "moon sauce (optional)"],
      "everything",
    ],
    [[], "rest"],
    [["For the sauce:", ""], "rest"],
  ])("puts %j under %s", (texts, group) => {
    expect(recipe(texts).group).toBe(group);
  });

  it("names each food to get once, low ones too", () => {
    const { group, get, check } = recipe(
      [
        "2 limes",
        "1 lime, zested",
        "1 cup milk",
        "2 tbsp moon sauce",
        "1 tsp salt",
      ],
      ["Milk", "low"],
    );

    expect(get).toEqual(["lime", "milk"]);
    expect(check).toEqual(["moon sauce"]);
    expect(group).toBe("rest");
  });

  it("gets the first of a choice, and each short food of a pair", () => {
    expect(recipe(["butter or margarine", "cilantro and limes"]).get).toEqual([
      "butter",
      "cilantro",
      "lime",
    ]);
  });

  it("is everything with it all in", () => {
    expect(recipe(["1 cup milk"], ["Milk", "have"])).toEqual({
      group: "everything",
      get: [],
      check: [],
    });
  });
});
