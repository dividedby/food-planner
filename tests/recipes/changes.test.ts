import { describe, expect, it } from "vitest";
import type { ChangeEdit } from "@/lib/db/schema";
import { BUILT_IN } from "@/lib/recipes/categories";
import { describeChanges } from "@/lib/recipes/changes";
import { ourSize, ourVersion, staleChanges } from "@/lib/recipes/our-version";

const original = {
  title: "Moon Toast",
  body: {
    ingredients: [{ id: "i1", text: "bread" }],
    steps: [{ id: "s2", text: "Toast it." }],
  },
};
const change = (
  id: number,
  edit: ChangeEdit,
  verdict: "keep" | "not-again" = "keep",
) => ({ id, edit, verdict, note: null });

describe("staleChanges", () => {
  it.each([
    [
      "a line a correction removed",
      [change(1, { op: "remove-ingredient", line: "i9" })],
      [1],
    ],
    [
      "a Not again change whose step is gone",
      [change(1, { op: "replace-step", step: "s9", text: "x" }, "not-again")],
      [1],
    ],
    [
      "a line an earlier kept change removed",
      [
        change(1, { op: "remove-ingredient", line: "i1" }),
        change(2, { op: "replace-ingredient", line: "i1", text: "rye" }),
      ],
      [2],
    ],
    [
      "nothing when the removal was Not again",
      [
        change(1, { op: "remove-ingredient", line: "i1" }, "not-again"),
        change(2, { op: "replace-ingredient", line: "i1", text: "rye" }),
      ],
      [],
    ],
    [
      "a change to a line that's no longer added",
      [
        change(1, { op: "add-ingredient", text: "jam" }, "not-again"),
        change(2, { op: "remove-ingredient", line: "c1" }),
      ],
      [2],
    ],
  ])("finds %s", (_, changes, stale) => {
    expect(staleChanges(original, changes)).toEqual(stale);
  });
});

describe("ourVersion", () => {
  it("keeps the size each line was typed for, until it's swapped", () => {
    const { body } = ourVersion(original, [
      change(1, { op: "replace-ingredient", line: "i1", text: "rye", at: 4 }),
      change(2, { op: "add-ingredient", text: "jam", at: 6 }),
    ]);
    expect(body.ingredients).toEqual([
      { id: "i1", text: "rye", at: 4 },
      { id: "c2", text: "jam", at: 6 },
    ]);

    const swapped = ourVersion({ title: original.title, body }, [
      change(3, { op: "replace-ingredient", line: "c2", text: "honey" }),
    ]);
    expect(swapped.body.ingredients[1]).toEqual({ id: "c2", text: "honey" });
  });
});

describe("describeChanges", () => {
  it("names the line as it was before each change", () => {
    const changes = [
      change(2, { op: "remove-ingredient", line: "i1" }),
      change(1, { op: "replace-ingredient", line: "i1", text: "rye" }),
    ];

    const described = describeChanges(original, changes, BUILT_IN);

    expect(described.map((item) => item.words)).toEqual([
      "Swapped “bread” for “rye”",
      "Left out “rye”",
    ]);
  });
});

const scale = (id: number, servings: number, verdict?: "keep" | "not-again") =>
  change(id, { op: "scale", servings }, verdict);

describe("our size", () => {
  it.each([
    ["the latest kept one", [scale(2, 3), scale(1, 4)], 3],
    ["the one before a Not again", [scale(1, 4), scale(2, 3, "not-again")], 4],
    ["none when it's Not again", [scale(1, 4, "not-again")], undefined],
  ])("is %s", (_, changes, size) => {
    expect(ourSize(changes)?.servings).toBe(size);
  });

  it("rewrites nothing", () => {
    expect(ourVersion(original, [scale(1, 4)])).toEqual(original);
  });

  const replaced = "A newer size replaces this.";
  const unknown =
    "Does nothing now: the recipe doesn’t say how many it serves.";
  const serves = change(3, { op: "set", field: "servings", value: 6 });

  it.each([
    ["no servings number", [scale(1, 4), scale(2, 3)], [replaced, unknown]],
    [
      "a number given since",
      [scale(1, 4), scale(2, 3), serves],
      [replaced, undefined, undefined],
    ],
  ])("says which sizes do nothing, with %s", (_, changes, idle) => {
    const described = describeChanges(original, changes, BUILT_IN);

    expect(described[0].words).toBe("Make it for 4");
    expect(described.map((item) => item.idle)).toEqual(idle);
  });
});

describe("a change of category", () => {
  const several = {
    title: original.title,
    body: {
      ...original.body,
      category: "slow-cooker",
      categories: ["slow-cooker", "one-pot"],
    },
  };
  const set = (value: string, all?: string[], verdict?: "keep" | "not-again") =>
    change(1, { op: "set", field: "category", value, all }, verdict);

  it.each([
    [
      "the whole set, when it names several",
      set("oven", ["oven", "wok"]),
      { category: "oven", categories: ["oven", "wok"] },
    ],
    ["one alone, as every older change did", set("oven"), { category: "oven" }],
    [
      "one alone, when its set is for another",
      set("oven", ["wok", "grill"]),
      { category: "oven" },
    ],
  ])("sets %s", (_, changed, expected) => {
    expect(ourVersion(several, [changed]).body).toStrictEqual({
      ...original.body,
      ...expected,
    });
  });

  it("brings back what was there on Not again", () => {
    expect(
      ourVersion(several, [set("oven", undefined, "not-again")]),
    ).toStrictEqual(several);
  });

  const list = [
    ...BUILT_IN,
    { id: "own-1", label: "Campfire", sticker: "kettle", removed: true },
  ];

  it.each([
    [set("slow-cooker", ["slow-cooker", "one-pot"]), "Slow cooker, One pot"],
    // A removed one keeps its name in the history. An unknown one has none.
    [set("own-1", ["own-1", "own-7", "wok"]), "Campfire, Wok"],
  ])("lists every name: %#", (changed, names) => {
    expect(describeChanges(several, [changed], list)[0].words).toBe(
      `Cooked as: ${names}`,
    );
  });
});
