// What to ask about after cooking, and the guess at what's left of each.

import { describe, expect, it } from "vitest";
import type { Level, Place } from "@/lib/kitchen/items";
import { changes, whatsLeft, type Used } from "@/lib/kitchen/left";

const TODAY = "2027-01-06";

type Shelf = [name: string, level: Level, place?: Place, useBy?: string];
type Frozen = [
  name: string,
  quantity: number,
  unit?: string | null,
  on?: string,
];

const shelves = (rows: Shelf[]) =>
  rows.map(([name, level, place = "fridge", useBy], i) => ({
    id: i + 1,
    name,
    level,
    place,
    useBy: useBy ?? null,
    useBySetByHand: false,
  }));
const freezer = (rows: Frozen[]) =>
  rows.map(([name, quantity, unit = null, frozenOn = "2027-01-01"], i) => ({
    id: i + 101,
    name,
    quantity,
    unit,
    frozenOn,
  }));

const lines = (used: (string | Used)[]) =>
  used.map((line) => (typeof line === "string" ? { text: line } : line));

/** Each row asked about, as its name, the guess and, for a change, a mark. */
function asked(
  used: (string | Used)[],
  onShelves: Shelf[] = [],
  frozen: Frozen[] = [],
) {
  const rows = whatsLeft(
    lines(used),
    shelves(onShelves),
    freezer(frozen),
    TODAY,
  );
  return rows.map((row) => [
    row.item.name,
    row.guess,
    ...(changes(row) ? ["changed"] : []),
  ]);
}

describe("a food on the shelves", () => {
  it.each<[string, Shelf, unknown]>([
    ["1 cup milk", ["Milk", "have"], ["Milk", "low", "changed"]],
    ["1 cup milk", ["Milk", "low"], ["Milk", "out", "changed"]],
    // Rice keeps, so there's no guess.
    ["1 cup rice", ["Rice", "have", "pantry"], ["Rice", "have"]],
    ["1 cup rice", ["Rice", "low", "pantry"], ["Rice", "low"]],
    // It spoils in the fridge, not in the pantry.
    ["1 cup milk", ["Milk", "have", "pantry"], ["Milk", "have"]],
  ])("%s with %j", (line, row, expected) => {
    expect(asked([line], [row])).toEqual([expected]);
  });

  it.each<[string, string, Shelf[]]>([
    ["out", "1 cup milk", [["Milk", "out"]]],
    ["not in the kitchen", "1 cup milk", [["Rice", "have"]]],
    [
      "a staple",
      "1 tsp salt",
      [
        ["Salt", "have", "pantry"],
        ["Milk", "have"],
      ],
    ],
    ["water", "2 cups water", [["Water", "have"]]],
    ["ice", "1 cup ice", [["Ice", "have"]]],
    ["a heading", "For the rice:", [["Rice", "have"]]],
    ["a line Picnic can’t read", "1 moon pear", [["Rice", "have"]]],
  ])("asks nothing about %s", (_, line, rows) => {
    expect(asked([line], rows)).toEqual([]);
  });

  it("asks about the stand-in, and guesses for the one to use first", () => {
    expect(
      asked(
        ["1 onion"],
        [
          ["White onions", "have", "pantry", "2027-01-20"],
          ["Yellow onions", "have", "pantry", "2027-01-09"],
        ],
      ),
    ).toEqual([
      ["Yellow onions", "low", "changed"],
      ["White onions", "have"],
    ]);
  });

  it("prefers the food itself to a stand-in", () => {
    expect(
      asked(
        ["1 onion"],
        [
          ["Yellow onions", "have", "pantry"],
          ["Onions", "have", "pantry"],
        ],
      ),
    ).toEqual([["Onions", "low", "changed"]]);
  });

  it("asks once about a row two lines use, one step down", () => {
    expect(asked(["1 cup milk", "2 tbsp milk"], [["Milk", "have"]])).toEqual([
      ["Milk", "low", "changed"],
    ]);
  });

  it("guesses nothing for an optional line", () => {
    expect(asked(["1/4 cup milk (optional)"], [["Milk", "have"]])).toEqual([
      ["Milk", "have"],
    ]);
  });

  it("guesses for a row another line needs", () => {
    expect(
      asked(["milk, for serving (optional)", "1 cup milk"], [["Milk", "have"]]),
    ).toEqual([["Milk", "low", "changed"]]);
  });

  it("takes the one of a choice that we had", () => {
    expect(
      asked(
        ["1 cup milk or heavy cream"],
        [
          ["Heavy cream", "low"],
          ["Milk", "have"],
        ],
      ),
    ).toEqual([["Milk", "low", "changed"]]);
  });

  it("takes both of a pair", () => {
    expect(
      asked(
        ["1 cup broccoli and carrots"],
        [
          ["Broccoli", "have"],
          ["Carrots", "have"],
        ],
      ),
    ).toEqual([
      ["Broccoli", "low", "changed"],
      ["Carrots", "low", "changed"],
    ]);
  });
});

describe("a food in the freezer", () => {
  const thighs = (quantity: number, unit?: string): Frozen => [
    "Chicken thighs",
    quantity,
    unit,
  ];

  it.each<[string, string, Frozen, unknown]>([
    ["the same unit", "2 chicken thighs", thighs(4), 2],
    ["exactly what’s there", "4 chicken thighs", thighs(4), "used"],
    ["more than there is", "6 chicken thighs", thighs(4), "used"],
    ["a range, at its low end", "1 to 3 chicken thighs", thighs(4), 3],
    ["ounces from pounds", "8 oz chicken thighs", thighs(2, "lb"), 1.5],
    ["pounds from ounces", "1 lb chicken thighs", thighs(24, "oz"), 8],
    ["grams from pounds", "200 g chicken thighs", thighs(1, "lb"), 0.56],
    ["thirds", "1/3 cup chicken thighs", thighs(1, "cup"), 2 / 3],
  ])("works out %s", (_, line, row, left) => {
    const [[, guess]] = asked([line], [], [row]);

    if (typeof left === "string") expect(guess).toBe(left);
    else expect(guess).toBeCloseTo(left as number, 9);
  });

  it("counts less than the smallest amount as used up", () => {
    expect(asked(["453 g chicken thighs"], [], [thighs(1, "lb")])).toEqual([
      ["Chicken thighs", "used", "changed"],
    ]);
  });

  it.each<[string, string | Used, Frozen]>([
    ["units that don’t add up", "2 chicken thighs", thighs(1, "bag")],
    ["no amount", "chicken thighs", thighs(4)],
    [
      "an amount that couldn’t be worked out at this size",
      { text: "2 chicken thighs", exact: false },
      thighs(4),
    ],
    ["an optional line", "2 chicken thighs (optional)", thighs(4)],
  ])("leaves it with %s", (_, line, row) => {
    expect(asked([line], [], [row])).toEqual([["Chicken thighs", "leave"]]);
  });

  it("takes from the oldest freezing first", () => {
    const newer: Frozen = ["Chicken thighs", 4, null, "2027-01-04"];
    const older: Frozen = ["Chicken thighs", 2, null, "2026-12-01"];
    const rows = whatsLeft(
      lines(["3 chicken thighs"]),
      [],
      freezer([newer, older]),
      TODAY,
    );

    expect(rows.map((row) => [row.item.id, row.guess])).toEqual([
      [102, "used"],
      [101, 3],
    ]);
  });

  it("asks about a newer freezing it didn’t need, as it is", () => {
    expect(
      asked(
        ["1 chicken thigh"],
        [],
        [thighs(2), ["Chicken thighs", 4, null, "2027-01-04"]],
      ),
    ).toEqual([
      ["Chicken thighs", 1, "changed"],
      ["Chicken thighs", "leave"],
    ]);
  });

  it("takes what two lines need, asking once", () => {
    expect(
      asked(["2 chicken thighs", "1 chicken thigh"], [], [thighs(4)]),
    ).toEqual([["Chicken thighs", 1, "changed"]]);
  });

  it("leaves it when one of two lines doesn’t say how much", () => {
    expect(
      asked(["2 chicken thighs", "chicken thighs"], [], [thighs(4)]),
    ).toEqual([["Chicken thighs", "leave"]]);
  });

  it("isn’t touched while the shelf has it", () => {
    expect(
      asked(["2 chicken thighs"], [["Chicken thighs", "have"]], [thighs(4)]),
    ).toEqual([["Chicken thighs", "low", "changed"]]);
  });
});
