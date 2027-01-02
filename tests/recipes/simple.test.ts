import { describe, expect, it } from "vitest";
import { isOptional } from "@/lib/allergy/check";
import {
  asOptional,
  matchLines,
  nightBody,
  parseSimpleForm,
} from "@/lib/recipes/simple";

const line = (id: string, text: string) => ({ id, text });
const BODY = {
  servings: 1,
  ingredients: [
    line("i1", "2 slices bread"),
    line("i2", "1 tbsp butter"),
    line("i3", "1 moon pear"),
    line("i4", "honey"),
  ],
  steps: [],
};
const texts = (picks?: string[]) =>
  nightBody(BODY, ["i3", "i4"], picks).ingredients.map((one) => one.text);

describe("what a night takes of a simple meal", () => {
  it("is the must-haves and only the extras picked", () => {
    expect(texts()).toEqual(["2 slices bread", "1 tbsp butter"]);
    expect(texts(["i4", "i9"])).toEqual([
      "2 slices bread",
      "1 tbsp butter",
      "honey",
    ]);
  });
});

describe("which line is which after an edit", () => {
  const old = [
    line("i1", "2 slices bread"),
    line("i2", "1 tbsp butter"),
    line("i3", "honey"),
  ];
  const ids = (...need: string[]) =>
    matchLines({ need, extras: [] }, old).map((one) => one.id);

  it("goes by the same words, then the same food", () => {
    expect(ids("honey", "3 slices bread", "1 tbsp butter")).toEqual([
      "i3",
      "i1",
      "i2",
    ]);
  });

  it("gives a new food a new line, and never one line twice", () => {
    expect(ids("jam", "moonroot paste")).toEqual([undefined, undefined]);
    expect(ids("1 slice bread", "2 slices bread")).toEqual([undefined, "i1"]);
  });

  it.each([
    ["the extra", { need: [], extras: ["cheese"] }, ["i2"]],
    ["the needed one", { need: ["cheese"], extras: [] }, ["i1"]],
    ["both", { need: ["jam"], extras: ["jam"] }, ["i3", "i4"]],
  ])("looks in a line's own box first: %s", (_, typed, expected) => {
    const both = [
      line("i1", "cheese"),
      line("i2", "cheese"),
      line("i3", "jam"),
      line("i4", "jam"),
    ];

    const found = matchLines(typed, both, ["i2", "i4"]);

    expect(found.map((one) => one.id)).toEqual(expected);
  });
});

it.each(["sour cream", "2 tbsp salsa.", "1 egg (large)", "cheese, optional"])(
  "reads “%s” as optional once it's an optional line",
  (text) => {
    expect(isOptional(asOptional(text))).toBe(true);
    expect(asOptional(asOptional(text))).toBe(asOptional(text));
  },
);

describe("the simple meal form", () => {
  const read = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return parseSimpleForm(data);
  };
  const errors = (fields: Record<string, string>) => {
    const parsed = read({ title: "Toast supper", need: "bread", ...fields });
    return parsed.ok ? {} : parsed.errors;
  };

  it("reads the two boxes one food to a line", () => {
    expect(
      read({
        title: " Toast  supper ",
        need: "2 slices bread\r\n\r\n1 tbsp butter",
        extras: "honey\n",
      }),
    ).toMatchObject({
      ok: true,
      meal: {
        title: "Toast supper",
        need: ["2 slices bread", "1 tbsp butter"],
        extras: ["honey"],
      },
    });
  });

  it("needs a name and at least one food that's needed", () => {
    expect(errors({ title: " ", need: "", extras: "honey" })).toEqual({
      title: expect.any(String),
      need: expect.any(String),
    });
  });

  it.each([
    ["need", "Toppings:"],
    ["extras", "For after:"],
    ["need", "Optional: cheese"],
    ["need", "cheese, if you like"],
    ["need", "cheese (if desired)"],
    ["extras", "optional honey"],
  ])("refuses, under %s, the line “%s”", (field, text) => {
    expect(Object.keys(errors({ [field]: text }))).toEqual([field]);
  });

  const lines = (count: number) => Array(count).fill("bread").join("\n");

  it("counts both boxes against the most lines", () => {
    expect(errors({ need: lines(150), extras: lines(50) })).toEqual({});
    expect(
      Object.keys(errors({ need: lines(150), extras: lines(51) })),
    ).toEqual(["extras"]);
  });

  it("leaves an extra room to be marked optional later", () => {
    const long = "a".repeat(495);

    expect(errors({ need: long })).toEqual({});
    expect(Object.keys(errors({ extras: long }))).toEqual(["extras"]);
  });
});
