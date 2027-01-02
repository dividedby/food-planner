// What each dinner still needs, and what comes out of the freezer for it.

import { describe, expect, it } from "vitest";
import type { Level } from "@/lib/kitchen/items";
import {
  addWritten,
  shoppingList,
  writeAmount,
  writeAmounts,
  writeHeld,
  type Extra,
} from "@/lib/kitchen/list";
import type { Used } from "@/lib/kitchen/left";
import { foodName } from "@/lib/kitchen/stock";

type Shelf = [name: string, level: Level];
type Frozen = [
  name: string,
  quantity: number,
  unit?: string | null,
  on?: string,
];
type Lines = (string | Used)[];
/** A food checked off, with the amount bought when the line kept one. */
type Bought = string | [name: string, amount: string];

const shelves = (rows: Shelf[]) =>
  rows.map(([name, level]) => ({ name, level }));
const freezer = (rows: Frozen[]) =>
  rows.map(([name, quantity, unit = null, frozenOn = "2027-01-01"], i) => ({
    id: i + 1,
    name,
    quantity,
    unit,
    frozenOn,
  }));
const dinner = (
  title: string,
  lines: Lines,
  day: number,
  checked?: Bought[],
) => ({
  date: `2027-01-0${day}`,
  title,
  lines: lines.map((line) =>
    typeof line === "string" ? { text: line } : line,
  ),
  checked: checked?.map((one) =>
    typeof one === "string" ? { name: one } : { name: one[0], amount: one[1] },
  ),
});

type World = {
  shelves?: Shelf[];
  freezer?: Frozen[];
  extras?: Extra[];
  /** What's been checked off, for each dinner */
  checked?: Bought[][];
};

/** Each dinner's plate, in words short enough to read. */
function list(dinners: Lines[], world: World = {}) {
  const { dinners: plates, totals } = shoppingList(
    shelves(world.shelves ?? []),
    freezer(world.freezer ?? []),
    dinners.map((lines, i) =>
      dinner(`Dinner ${i + 1}`, lines, i + 1, world.checked?.[i]),
    ),
    world.extras ?? [],
  );
  return {
    plates: plates.map((plate) => ({
      buy: plate.foods.map((one) =>
        "check" in one
          ? `check ${one.check}`
          : [foodName(one.food), writeAmounts(one.amounts)]
              .filter(Boolean)
              .join(": "),
      ),
      freezer: plate.freezer.map(
        (one) =>
          `${one.held
            .map(({ food, amounts }) =>
              [...amounts.map(writeHeld), foodName(food)].join(" "),
            )
            .join(", ")}, needs ${writeAmounts(one.need)}`,
      ),
      optional: plate.optional,
      have: plate.have.map(foodName),
    })),
    totals: [...totals].map(
      ([food, { amounts, dinners, extras }]) =>
        `${foodName(food)}: ${writeAmounts(amounts)} for ${[...dinners, ...(extras ? ["Extras"] : [])].join(", ")}`,
    ),
  };
}
const plate = (lines: Lines, world?: World) => list([lines], world).plates[0];
const buys = (lines: Lines, world?: World) => plate(lines, world).buy;

describe("what a dinner needs", () => {
  it("buys everything but staples in an empty kitchen", () => {
    expect(
      plate(["1 cup milk", "2 limes", "1 tsp salt", "1 cup water"]),
    ).toEqual({
      buy: ["milk: 1 cup", "limes: 2"],
      freezer: [],
      optional: [],
      have: ["salt"],
    });
  });

  it.each<[Level, string[], string[]]>([
    ["have", [], ["milk"]],
    ["low", ["milk: 1 cup"], []],
    ["out", ["milk: 1 cup"], []],
  ])("goes by a shelf food that's %s", (level, buy, have) => {
    const result = plate(["1 cup milk"], { shelves: [["Milk", level]] });

    expect(result).toMatchObject({ buy, have });
  });

  it("buys a staple marked out, with nothing else in the kitchen", () => {
    expect(buys(["1 tsp salt"], { shelves: [["Salt", "out"]] })).toEqual([
      "salt: 1 tsp",
    ]);
  });

  it("takes one of a choice, and each food of a pair that isn't had", () => {
    const world: World = { shelves: [["Butter", "have"]] };

    expect(plate(["1 cup butter or milk"], world)).toMatchObject({
      buy: [],
      have: ["butter"],
    });
    expect(plate(["2 cups butter and milk"], world)).toMatchObject({
      buy: ["milk"],
      have: ["butter"],
    });
  });

  it("names the optional foods it doesn't have, and never buys them", () => {
    const result = plate(["cilantro, optional", "1 moon pear, optional"]);

    expect(result.buy).toEqual([]);
    expect(result.optional).toEqual(["cilantro", "moon pear"]);
  });

  it("leaves a food it buys out of the optional ones", () => {
    const result = plate(["cilantro", "cilantro, optional"]);

    expect(result).toMatchObject({ buy: ["cilantro"], optional: [] });
  });

  it("puts a line it can't read on the plate to check", () => {
    expect(buys(["2 moon pears", "2 moon pears"])).toEqual([
      "check moon pears",
    ]);
  });

  it("passes over headings", () => {
    expect(buys(["For the sauce:"])).toEqual([]);
  });
});

describe("amounts", () => {
  it.each<[string[], string]>([
    [["1 cup milk", "1 cup milk"], "milk: 2 cups"],
    [["1 cup milk", "2 tbsp milk"], "milk: 1 cup + 2 tbsp"],
    [["1 cup milk", "1 tbsp milk"], "milk: 1 cup + 1 tbsp"],
    [["1/2 cup milk", "1/4 cup milk"], "milk: 3/4 cup"],
    [["2 tbsp milk", "2 tbsp milk"], "milk: 4 tbsp"],
    [["1 pint milk", "1 cup milk"], "milk: 1 1/2 pints"],
    [["1 quart milk", "1 tbsp milk"], "milk: 4 cups + 1 tbsp"],
    [["1 fl oz milk", "1 tsp milk"], "milk: 2 tbsp + 1 tsp"],
    // Two can't say it, so it's the next they can, never less.
    [["1 cup milk", "1 tbsp milk", "1 tsp milk"], "milk: 1 cup + 1 1/2 tbsp"],
    [["1/3 tsp milk"], "milk: 1/3 tsp"],
    [["1/3 cup milk", "1/3 cup milk"], "milk: 2/3 cup"],
    [["8 oz ground beef", "1 lb ground beef"], "ground beef: 1 1/2 lb"],
    [["500 g ground beef", "1 kg ground beef"], "ground beef: 1 1/2 kg"],
    [["100 ml milk", "1 l milk"], "milk: 1.1 l"],
    [["1 lb ground beef", "500 g ground beef"], "ground beef: 1 lb + 500 g"],
    [["1 cup milk", "100 ml milk"], "milk: 1 cup + 100 ml"],
    [
      ["1 can chicken broth", "2 cups chicken broth"],
      "chicken broth: 1 can + 2 cups",
    ],
    [["2 limes", "limes"], "limes: 2 + some"],
    [["limes"], "limes: some"],
    [["2-3 limes"], "limes: 2"],
    [["1 cup plus 2 tbsp milk"], "milk: 1 cup + 2 tbsp"],
    [["1 (14 oz) can chicken broth"], "chicken broth: 1 can"],
    [["2 (14 oz) cans chicken broth"], "chicken broth: 2 cans"],
    [["3 cloves garlic"], "garlic: 3 cloves"],
  ])("writes %j as %s", (lines, written) => {
    // "some" alone is written as nothing.
    expect(buys(lines)).toEqual([written.replace(/: some$/, "")]);
  });

  it.each<[number, string, string]>([
    // Float noise mustn't round what's needed down.
    [1.1249999, "pint", "2 1/4 cups"],
    [0.1249999999, "tsp", "1/8 tsp"],
    [1.125, "pint", "2 1/4 cups"],
  ])("never writes %d %s as less", (quantity, unit, written) => {
    expect(writeAmount({ quantity, unit })).toBe(written);
  });

  it("has no amount where one couldn't be worked out at this size", () => {
    expect(buys([{ text: "2 limes", exact: false }])).toEqual(["limes"]);
  });
});

describe("the freezer", () => {
  const thighs = (quantity: number, unit?: string, on?: string): Frozen => [
    "Chicken thighs",
    quantity,
    unit,
    on,
  ];

  it("only asks for what's missing", () => {
    expect(buys(["6 chicken thighs"], { freezer: [thighs(4)] })).toEqual([
      "chicken thighs: 2",
    ]);
  });

  it("doesn't count the same food for two dinners", () => {
    const { plates } = list([["3 chicken thighs"], ["3 chicken thighs"]], {
      freezer: [thighs(4)],
    });

    expect(plates).toMatchObject([
      { buy: [], have: ["chicken thighs"] },
      { buy: ["chicken thighs: 2"], have: [] },
    ]);
  });

  it("takes in date order, whatever order the dinners come in", () => {
    const { dinners } = shoppingList(
      [],
      freezer([thighs(4)]),
      [
        dinner("Later", ["3 chicken thighs"], 5),
        dinner("Sooner", ["3 chicken thighs"], 2),
      ],
      [],
    );

    expect(dinners.map((one) => [one.title, one.foods.length])).toEqual([
      ["Sooner", 0],
      ["Later", 1],
    ]);
  });

  it("adds up two lines of one dinner", () => {
    const result = plate(["3 chicken thighs", "3 chicken thighs"], {
      freezer: [thighs(4)],
    });

    expect(result).toMatchObject({ buy: ["chicken thighs: 2"], have: [] });
  });

  it("takes from the oldest freezing first, across units that compare", () => {
    const { plates } = list(
      [["1 lb chicken thighs"], ["1 lb chicken thighs"]],
      {
        freezer: [thighs(1, "lb", "2027-01-01"), thighs(8, "oz", "2026-12-01")],
      },
    );

    expect(plates.map((one) => one.buy)).toEqual([
      [],
      ["chicken thighs: 1/2 lb"],
    ]);
  });

  it("says both when they can't be compared, and takes nothing", () => {
    const { plates } = list(
      [["4 chicken thighs"], ["2 chicken thighs"], ["chicken thighs"]],
      { freezer: [thighs(1, "lb")] },
    );

    expect(plates).toMatchObject([
      { buy: [], have: [], freezer: ["1 lb chicken thighs, needs 4"] },
      { buy: [], have: [], freezer: ["1 lb chicken thighs, needs 2"] },
      { buy: [], have: ["chicken thighs"], freezer: [] },
    ]);
  });

  it("covers a later dinner only with what earlier ones left of it", () => {
    const { plates, totals } = list(
      [["4 chicken thighs"], ["3 lb chicken thighs"], ["3 lb chicken thighs"]],
      { freezer: [thighs(1, "lb")] },
    );

    expect(plates).toMatchObject([
      { buy: [], have: [], freezer: ["1 lb chicken thighs, needs 4"] },
      {
        buy: ["chicken thighs: 2 lb"],
        freezer: ["1 lb chicken thighs, needs 3 lb"],
      },
      { buy: ["chicken thighs: 3 lb"], freezer: [] },
    ]);
    expect(totals).toEqual(["chicken thighs: 5 lb for Dinner 2, Dinner 3"]);
  });

  it.each<[string[], number, string[], string]>([
    [["4", "1 lb", "1 lb"], 1, ["chicken thighs: 1 lb"], "4 + 2 lb"],
    // The line before was counted off exactly, so it isn't said again.
    [["1 lb", "4"], 2, [], "4"],
  ])(
    "counts a doubted freezing once across the lines %j of a dinner",
    (amounts, pounds, buy, need) => {
      const left = amounts[0] === "4" ? pounds : pounds - 1;
      const result = plate(
        amounts.map((amount) => `${amount} chicken thighs`),
        { freezer: [thighs(pounds, "lb")] },
      );

      expect(result).toMatchObject({
        buy,
        have: [],
        freezer: [`${left} lb chicken thighs, needs ${need}`],
      });
    },
  );

  const butter: Frozen = ["Unsalted butter", 1, "lb"];
  it.each<[string[], Frozen, string[]]>([
    [
      ["14 oz butter", "8 tbsp unsalted butter"],
      butter,
      ["1/8 lb unsalted butter, needs 8 tbsp"],
    ],
    [
      ["8 tbsp unsalted butter", "14 oz butter"],
      butter,
      [
        "1 lb unsalted butter, needs 8 tbsp",
        "1 lb unsalted butter, needs 14 oz",
      ],
    ],
    [
      ["1 1/2 lb chicken", "4 chicken thighs"],
      thighs(2, "lb"),
      ["1/2 lb chicken thighs, needs 4"],
    ],
    [
      ["4 chicken thighs", "1 1/2 lb chicken"],
      thighs(2, "lb"),
      ["2 lb chicken thighs, needs 4", "2 lb chicken thighs, needs 1 1/2 lb"],
    ],
    [
      ["1/2 lb chicken", "1 lb chicken thighs", "2 chicken"],
      thighs(2, "lb"),
      ["1/2 lb chicken thighs, needs 2"],
    ],
  ])(
    "never says as frozen what an unsaid line of %j took",
    (lines, frozen, said) => {
      expect(plate(lines, { freezer: [frozen] })).toMatchObject({
        buy: [],
        freezer: said,
      });
    },
  );

  it("says a line that takes from any freezing a sentence holds", () => {
    const result = plate(
      ["4 chicken thighs", "1 lb chicken", "1 lb chicken breasts"],
      {
        freezer: [
          thighs(1, "lb", "2026-12-01"),
          ["Chicken breasts", 1, "lb", "2027-01-01"],
        ],
      },
    );

    expect(result.freezer).toEqual([
      "1 lb chicken thighs, needs 4",
      "1 lb chicken thighs, 1 lb chicken breasts, needs 1 lb",
      "1 lb chicken breasts, needs 1 lb",
    ]);
  });

  it.each<[string, Frozen, string[], string[]]>([
    [
      "1 cup plus 2 tbsp chicken broth",
      ["Chicken broth", 1, "cup"],
      ["chicken broth: 2 tbsp"],
      [],
    ],
    ["1 cup plus 2 tbsp chicken broth", ["Chicken broth", 2, "cup"], [], []],
    [
      "1 (14 oz) can chicken broth",
      ["Chicken broth", 2, "cup"],
      [],
      ["2 cups chicken broth, needs 1 can"],
    ],
    // What's frozen reads as in the Freezer, not as cups and spoons.
    [
      "1 can chicken broth",
      ["Chicken broth", 0.9, "cup"],
      [],
      ["0.9 cup chicken broth, needs 1 can"],
    ],
    // Metric has a tenth of leeway, as on a recipe.
    ["500 g ground beef", ["Ground beef", 1, "lb"], [], []],
  ])("compares %s with %j", (line, frozen, buy, said) => {
    expect(plate([line], { freezer: [frozen] })).toMatchObject({
      buy,
      freezer: said,
    });
  });

  it("has a line with no amount, and one food of a pair", () => {
    const result = plate(["chicken thighs", "chicken thighs and limes"], {
      freezer: [thighs(4)],
    });

    expect(result).toMatchObject({ buy: ["limes"], have: ["chicken thighs"] });
  });

  it("still buys when an amount unworked out is short as written", () => {
    const short = { text: "6 chicken thighs", exact: false };

    expect(buys([short], { freezer: [thighs(4)] })).toEqual(["chicken thighs"]);
  });

  it("leaves the freezer for the dinner that needs it past an optional line", () => {
    const { plates } = list(
      [["4 chicken thighs, optional"], ["4 chicken thighs"]],
      { freezer: [thighs(4)] },
    );

    expect(plates[1].buy).toEqual([]);
  });

  it("keeps the shelf food and the freezer apart", () => {
    const { plates } = list([["4 chicken thighs"], ["4 chicken thighs"]], {
      shelves: [["Chicken thighs", "have"]],
      freezer: [thighs(4)],
    });

    expect(plates.map((one) => one.buy)).toEqual([[], []]);
  });

  it("buys a staple once its frozen one is used up", () => {
    const { plates } = list([["1 cup flour"], ["1 cup flour"]], {
      freezer: [["Flour", 1, "cup"]],
    });

    expect(plates.map((one) => one.buy)).toEqual([[], ["flour: 1 cup"]]);
  });
});

describe("totals", () => {
  it("are said for a food on two plates", () => {
    const { totals } = list([["2 limes"], ["2 limes", "1 cup milk"]]);

    expect(totals).toEqual(["limes: 4 for Dinner 1, Dinner 2"]);
  });

  it.each<[string | null, string]>([
    ["2", "limes: 4 for Dinner 1, Extras"],
    ["a bag", "limes: 2 + 1 bag for Dinner 1, Extras"],
    ["a few", "limes: 2 + a few for Dinner 1, Extras"],
    [null, "limes: 2 + some for Dinner 1, Extras"],
  ])("count an Extra of %j", (amount, total) => {
    const { totals } = list([["2 limes"]], {
      extras: [{ name: "Limes", amount }],
    });

    expect(totals).toEqual([total]);
  });

  it("aren't said for Extras alone, or a food Picnic doesn't know", () => {
    const { totals } = list([["1 moon pear"]], {
      extras: [
        { name: "Limes", amount: "1" },
        { name: "Limes", amount: "1" },
        { name: "Moon pear", amount: "1" },
      ],
    });

    expect(totals).toEqual([]);
  });

  it("leave the freezer alone for what's added by hand", () => {
    const { totals, plates } = list([["4 chicken thighs"]], {
      freezer: [["Chicken thighs", 4]],
      extras: [{ name: "Chicken thighs", amount: "4" }],
    });

    expect(plates[0].buy).toEqual([]);
    expect(totals).toEqual([]);
  });
});

describe("food checked off", () => {
  const checked = [["milk"]];

  it.each<[string, Shelf[], string[], string[]]>([
    ["have", [["Milk", "have"]], [], ["milk"]],
    ["low", [["Milk", "low"]], [], ["milk"]],
    ["out", [["Milk", "out"]], ["milk: 1 cup"], []],
    ["gone", [], ["milk: 1 cup"], []],
    // Only its own row says it's still what was bought.
    [
      "out, with a stand-in low",
      [
        ["Milk", "out"],
        ["Whole milk", "low"],
      ],
      ["milk: 1 cup"],
      [],
    ],
  ])("goes by its row when that's %s", (_, rows, buy, have) => {
    const result = plate(["1 cup milk"], { shelves: rows, checked });

    expect(result).toMatchObject({ buy, have });
  });

  it("counts only for its own night, and the total follows", () => {
    const { plates, totals } = list(
      [["1 cup milk"], ["1 cup milk"], ["1 cup milk"]],
      { shelves: [["Milk", "low"]], checked },
    );

    expect(plates.map((one) => one.buy)).toEqual([
      [],
      ["milk: 1 cup"],
      ["milk: 1 cup"],
    ]);
    expect(totals).toEqual(["milk: 2 cups for Dinner 2, Dinner 3"]);
  });

  it("isn't named as an optional food we don't have", () => {
    const result = plate(["1 cup milk, optional"], {
      shelves: [["Milk", "low"]],
      checked,
    });

    expect(result).toMatchObject({ buy: [], optional: [] });
  });

  it("takes a line Picnic can't read off the plate", () => {
    const { plates } = list([["2 moon pears"], ["2 moon pears"]], {
      checked: [["moon pears"]],
    });

    expect(plates.map((one) => one.buy)).toEqual([[], ["check moon pears"]]);
  });

  const thighs: Shelf[] = [["Chicken thighs", "low"]];
  const bought = [["chicken thighs"]];

  // It may well use what's frozen, so a later dinner mustn't count on that.
  it("still draws on the freezer, and never asks for the rest", () => {
    const { plates } = list([["6 chicken thighs"], ["2 chicken thighs"]], {
      shelves: thighs,
      freezer: [["Chicken thighs", 4]],
      checked: bought,
    });

    expect(plates.map((one) => one.buy)).toEqual([[], ["chicken thighs: 2"]]);
  });

  it("has no freezer sentence of its own, but leaves one in doubt", () => {
    const { plates } = list([["4 chicken thighs"], ["1 lb chicken thighs"]], {
      shelves: thighs,
      freezer: [["Chicken thighs", 1, "lb"]],
      checked: bought,
    });

    expect(plates).toMatchObject([
      { buy: [], have: ["chicken thighs"], freezer: [] },
      { buy: [], freezer: ["1 lb chicken thighs, needs 1 lb"] },
    ]);
  });
});

/** What the last of these dinners brings out of the freezer to thaw. */
function thawed(dinners: Lines[], world: World) {
  const { dinners: plates } = shoppingList(
    shelves(world.shelves ?? []),
    freezer(world.freezer ?? []),
    dinners.map((lines, i) =>
      dinner(`Dinner ${i + 1}`, lines, i + 1, world.checked?.[i]),
    ),
    [],
  );
  return plates
    .at(-1)!
    .thaw.map(({ food, amounts }) =>
      [writeAmounts(amounts), foodName(food)].filter(Boolean).join(" "),
    );
}

describe("what to thaw", () => {
  const thighs = (quantity: number, unit?: string): Frozen => [
    "Chicken thighs",
    quantity,
    unit,
  ];

  it.each<[string, Lines[], Frozen[], string[]]>([
    [
      "no more than is frozen",
      [["6 chicken thighs"]],
      [thighs(4)],
      ["4 chicken thighs"],
    ],
    [
      "no more than it takes",
      [["2 chicken thighs"]],
      [thighs(4)],
      ["2 chicken thighs"],
    ],
    [
      "what an earlier dinner left",
      [["3 chicken thighs"], ["3 chicken thighs"]],
      [thighs(4)],
      ["1 chicken thighs"],
    ],
    [
      "nothing once an earlier dinner took it all",
      [["4 chicken thighs"], ["3 chicken thighs"]],
      [thighs(4)],
      [],
    ],
    [
      "two lines of one food as one",
      [["2 chicken thighs", "1 chicken thighs"]],
      [thighs(4)],
      ["3 chicken thighs"],
    ],
    [
      "a stand-in by its own name",
      [["2 cups chicken broth"]],
      [["Chicken stock", 4, "cup"]],
      ["2 cups chicken stock"],
    ],
    [
      "several foods in the order met",
      [["4 chicken thighs", "2 limes"]],
      [thighs(4), ["Limes", 6]],
      ["4 chicken thighs", "2 limes"],
    ],
    // Not "453.59 g", which is what the recipe's unit would make of it.
    [
      "a freezing taken whole as the Freezer has it",
      [["500 g ground beef"]],
      [["Ground beef", 1, "lb"]],
      ["1 lb ground beef"],
    ],
    [
      "no amount when it can't be compared",
      [["4 chicken thighs"]],
      [thighs(1, "lb")],
      ["chicken thighs"],
    ],
    [
      "no amount for a line without one",
      [["chicken thighs"]],
      [thighs(4)],
      ["chicken thighs"],
    ],
    [
      "no amount when it couldn't be worked out at this size",
      [[{ text: "6 chicken thighs", exact: false }]],
      [thighs(4)],
      ["chicken thighs"],
    ],
    [
      "no amount when one of two lines has none",
      [["2 chicken thighs", "chicken thighs"]],
      [thighs(4)],
      ["chicken thighs"],
    ],
    [
      "no amount when an earlier dinner took some unknown part",
      [["4 chicken thighs"], ["1 lb chicken thighs"]],
      [thighs(2, "lb")],
      ["chicken thighs"],
    ],
    [
      "nothing for an optional line",
      [["2 limes, optional"]],
      [["Limes", 4]],
      [],
    ],
    ["nothing when none is frozen", [["2 limes"]], [thighs(4)], []],
  ])("says %s", (_, dinners, frozen, said) => {
    expect(thawed(dinners, { freezer: frozen })).toEqual(said);
  });

  it("is nothing for food the shelf already has", () => {
    const world: World = {
      shelves: [["Chicken thighs", "have"]],
      freezer: [thighs(4)],
    };

    expect(thawed([["4 chicken thighs"]], world)).toEqual([]);
  });

  // 6 are needed and the rest were bought, so the shelf says we have them.
  it.each<[Level, number, Bought, string[]]>([
    ["have", 4, ["chicken thighs", "2"], ["4 chicken thighs"]],
    ["low", 4, ["chicken thighs", "2"], ["4 chicken thighs"]],
    ["out", 4, ["chicken thighs", "2"], ["4 chicken thighs"]],
    ["have", 10, ["chicken thighs", "2"], ["4 chicken thighs"]],
    ["low", 10, ["chicken thighs", "2"], ["4 chicken thighs"]],
    ["have", 3, ["chicken thighs", "2"], ["3 chicken thighs"]],
    ["have", 4, ["chicken thighs", "6"], []],
    ["have", 4, "chicken thighs", []],
    ["have", 4, ["chicken thighs", "1 lb"], []],
    ["have", 4, ["chicken thighs", "2 + some"], []],
    // Only low, so it's had from the freezer as it was before the check-off.
    ["low", 4, ["chicken thighs", "6"], ["4 chicken thighs"]],
    ["low", 4, "chicken thighs", ["4 chicken thighs"]],
  ])(
    "goes by the amount bought with the shelf at %s, %d frozen and %j",
    (level, frozen, bought, said) => {
      const world: World = {
        shelves: [["Chicken thighs", level]],
        freezer: [thighs(frozen)],
        checked: [[bought]],
      };

      expect(thawed([["6 chicken thighs"]], world)).toEqual(said);
    },
  );

  it.each<[string, string[], Frozen, string, string[]]>([
    [
      "across two lines",
      ["3 chicken thighs", "3 chicken thighs"],
      thighs(4),
      "2",
      ["4 chicken thighs"],
    ],
    [
      "across units",
      ["2 lb chicken thighs"],
      thighs(3, "lb"),
      "8 oz",
      ["1 1/2 lb chicken thighs"],
    ],
    [
      "with no amount when what's frozen can't be compared",
      ["6 chicken thighs"],
      thighs(1, "lb"),
      "2",
      ["chicken thighs"],
    ],
  ])("takes what was bought off %s", (_, lines, frozen, amount, said) => {
    const world: World = {
      shelves: [["Chicken thighs", "have"]],
      freezer: [frozen],
      checked: [[["chicken thighs", amount]]],
    };

    expect(thawed([lines], world)).toEqual(said);
  });

  it.each<[number, string[]]>([
    [4, []],
    [6, ["2 chicken thighs"]],
  ])(
    "leaves a dinner checked off earlier its share of %d frozen",
    (frozen, said) => {
      const bought: Bought[] = [["chicken thighs", "2"]];
      const world: World = {
        shelves: [["Chicken thighs", "have"]],
        freezer: [thighs(frozen)],
        checked: [bought, bought],
      };

      expect(
        thawed([["6 chicken thighs"], ["6 chicken thighs"]], world),
      ).toEqual(said);
    },
  );
});

describe("what to thaw when a food was bought for another dinner", () => {
  const thaw = (bought: Bought[][], frozen = 4, lines = ["3 chicken thighs"]) =>
    shoppingList(
      shelves([["Chicken thighs", "have"]]),
      freezer([["Chicken thighs", frozen]]),
      bought.map((checked, i) => dinner(`Dinner ${i}`, lines, i + 1, checked)),
      [],
    ).dinners.map((one) => one.thaw.map((of) => writeAmounts(of.amounts))[0]);

  it("still takes out what the freezer had for this one", () => {
    // 2 were bought for the second, so the first has 3 of the 4 frozen.
    expect(thaw([[], [["chicken thighs", "2"]]])).toEqual(["3", "1"]);
    expect(thaw([[], [], [["chicken thighs", "3"]]], 6)).toEqual([
      "3",
      "3",
      undefined,
    ]);
  });

  it.each([
    ["a line without an amount", ["chicken thighs"]],
    ["lines that don't add up", ["2 chicken thighs", "1 lb chicken thighs"]],
  ])("names it without an amount for %s", (_, lines) => {
    expect(thaw([[], [["chicken thighs", "2"]]], 4, lines)[0]).toBe("");
  });

  it("is nothing when it was bought for none of them", () => {
    expect(thaw([[], []])).toEqual([undefined, undefined]);
  });
});

describe("what's said to be frozen", () => {
  const said = (lines: string[], ...pounds: number[]) =>
    plate(lines, {
      freezer: pounds.map((quantity) => ["Chicken thighs", quantity, "lb"]),
    }).freezer.at(-1);

  it.each<[string, number[], string]>([
    // As the Freezer writes it, typed as a fraction or not.
    ["untouched", [5 / 6], "5/6 lb"],
    ["untouched", [0.6875], "0.6875 lb"],
    ["added up untouched", [5 / 6, 5 / 6], "1 2/3 lb"],
  ])("is written as typed when %s: %j", (_, pounds, written) => {
    expect(said(["4 chicken thighs"], ...pounds)).toBe(
      `${written} chicken thighs, needs 4`,
    );
  });

  it.each<[string, number, string]>([
    ["5 oz chicken thighs", 1, "0.69 lb"],
    ["1/2 lb chicken thighs", 5 / 6, "1/3 lb"],
    ["14 oz chicken thighs", 1, "1/8 lb"],
  ])("is to the hundredth after %s of %d lb", (line, pounds, written) => {
    expect(said([line, "4 chicken thighs"], pounds)).toBe(
      `${written} chicken thighs, needs 4`,
    );
  });
});

describe("amounts kept on List lines", () => {
  it.each<[(string | null)[], string]>([
    [["2", "2"], "4"],
    [["1 cup + 1 tbsp", "1 cup + 1 tbsp"], "2 cups + 2 tbsp"],
    [["1 1/2 lb", "8 oz"], "2 lb"],
    [["2", null], "2 + some"],
    [["2 + some", "1"], "3 + some"],
    // Read as the totals read it.
    [["a bag", "2"], "1 bag + 2"],
    [["a few", "2"], "a few + 2"],
    // One alone is just as it was typed.
    [["2-3"], "2-3"],
    [[null, null], ""],
  ])("add up %j as %j", (written, sum) => {
    expect(addWritten(written)).toBe(sum);
  });
});
