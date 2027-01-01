import { describe, expect, it } from "vitest";
import { BUILT_IN } from "@/lib/recipes/categories";
import {
  parseChangeForm,
  parseFixForm,
  parseRecipeForm,
} from "@/lib/recipes/form";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

function recipe(fields: Record<string, string>) {
  const parsed = parseRecipeForm(form({ title: "Moon Toast", ...fields }));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.recipe;
}

describe("parseRecipeForm", () => {
  it("needs only a title", () => {
    expect(recipe({})).toMatchObject({
      title: "Moon Toast",
      original: { ingredients: [], steps: [] },
    });
  });

  it("reads every field, one ingredient and step per line", () => {
    const parsed = recipe({
      title: "  Moon   Toast ",
      sourceKind: "book",
      sourceName: "Comet Suppers",
      sourceDetail: "page 42",
      url: "https://moonkitchen.example/toast",
      category: "one-pan",
      servings: "2",
      handsOnMinutes: "10",
      totalMinutes: "25",
      ingredients: " 2 slices bread \r\n\r\n1 moon pear\n",
      steps: "Toast the bread.\nAdd the pear.",
      sticker: "bread",
    });

    expect(parsed).toEqual({
      title: "Moon Toast",
      source: { kind: "book", name: "Comet Suppers" },
      sourceDetail: "page 42",
      url: "https://moonkitchen.example/toast",
      sticker: "bread",
      stickerMissing: false,
      original: {
        category: "one-pan",
        servings: 2,
        handsOnMinutes: 10,
        totalMinutes: 25,
        ingredients: [{ text: "2 slices bread" }, { text: "1 moon pear" }],
        steps: [{ text: "Toast the bread." }, { text: "Add the pear." }],
      },
    });
  });

  it.each([
    ["title", "   "],
    // Only things that can't be seen
    ["title", "\u200b\u2060 \u3164\ufeff"],
    ["title", "x".repeat(201)],
    ["url", "javascript:alert(1)"],
    ["url", " JavaScript:alert(1)"],
    ["url", "data:text/html,hi"],
    ["url", "moonkitchen.example/toast"],
    ["url", `https://moonkitchen.example/${"x".repeat(2000)}`],
    ["sourceKind", "robot"],
    ["sourceName", "x".repeat(101)],
    ["sourceDetail", "x".repeat(101)],
    ["category", "campfire"],
    ["servings", "0"],
    ["servings", "two"],
    ["servings", "2.5"],
    ["handsOnMinutes", "-5"],
    ["totalMinutes", "999999"],
    ["ingredients", "salt\n".repeat(201)],
    ["ingredients", "x".repeat(501)],
    ["steps", "Stir.\n".repeat(101)],
    ["steps", "x".repeat(2001)],
    ["sticker", "constructor"],
  ])("refuses a bad %s: %.40j", (field, value) => {
    const parsed = parseRecipeForm(
      form({ title: "Moon Toast", [field]: value }),
    );

    expect(parsed.ok ? {} : parsed.errors).toHaveProperty(field);
  });

  it.each([
    [{}, undefined],
    [{ sourceName: "Comet Suppers" }, { kind: "book", name: "Comet Suppers" }],
    [
      { sourceKind: "person", sourceName: "Comet Suppers" },
      { kind: "person", name: "Comet Suppers" },
    ],
    [
      {
        sourceKind: "website",
        url: "https://www.moonkitchen.example/toast",
      },
      { kind: "website", name: "moonkitchen.example" },
    ],
    // A new name with a web address is a website
    [
      { url: "http://moonkitchen.example", sourceName: "Moon Kitchen" },
      { kind: "website", name: "Moon Kitchen" },
    ],
  ])("works out the source from %j", (fields, source) => {
    const parsed = parseRecipeForm(form({ title: "Moon Toast", ...fields }), [
      { kind: "book", name: "Comet Suppers" },
    ]);

    expect(parsed).toMatchObject({ ok: true });
    expect(parsed.ok && parsed.recipe.source).toEqual(source);
  });

  it.each([
    // A new name needs to say what it is
    [{ sourceName: "Aunt Comet" }, "sourceKind"],
    // A picked kind is never quietly dropped
    [{ sourceKind: "person" }, "sourceName"],
    [{ sourceKind: "book", sourceDetail: "page 4" }, "sourceName"],
    [{ sourceKind: "website" }, "sourceName"],
  ])("asks for the rest of the source given %j", (fields, field) => {
    const parsed = parseRecipeForm(form({ title: "Moon Toast", ...fields }));

    expect(parsed.ok ? {} : parsed.errors).toHaveProperty(field);
  });

  it.each([
    ["", "Beef tacos", "tacos", false],
    ["", "Moon surprise", "something-else", true],
    ["pumpkin", "Beef tacos", "pumpkin", false],
    ["none", "Beef tacos", "tacos", true],
  ])(
    "with the sticker choice %j for %s, uses %s",
    (choice, title, sticker, stickerMissing) => {
      expect(recipe({ title, sticker: choice })).toMatchObject({
        sticker,
        stickerMissing,
      });
    },
  );
});

describe("parseRecipeForm, typed", () => {
  // Every answer's fields are posted, whichever one is chosen.
  const ALL = {
    title: "Moon Toast",
    bookName: "Comet Suppers",
    sourceDetail: "page 42",
    personName: "Aunt Comet",
    url: "https://www.moonkitchen.example/toast",
  };
  const typed = (fields: Record<string, string>) =>
    parseRecipeForm(form({ ...ALL, ...fields }), [], true);
  const none = { source: undefined, sourceDetail: undefined, url: undefined };

  it.each([
    ["", none],
    ["ours", none],
    [
      "book",
      {
        ...none,
        source: { kind: "book", name: "Comet Suppers" },
        sourceDetail: "page 42",
      },
    ],
    ["person", { ...none, source: { kind: "person", name: "Aunt Comet" } }],
    [
      "website",
      {
        ...none,
        source: { kind: "website", name: "moonkitchen.example" },
        url: "https://www.moonkitchen.example/toast",
      },
    ],
  ])("takes only what fits the answer %j", (sourceKind, source) => {
    expect(typed({ sourceKind })).toMatchObject({ ok: true, recipe: source });
  });

  it("calls a site it knows by its name", () => {
    const url = "https://recipetineats.com/toast";

    expect(typed({ sourceKind: "website", url })).toMatchObject({
      recipe: { source: { kind: "website", name: "RecipeTin Eats" } },
    });
  });

  it.each(["", "ours", "book", "person"])(
    "ignores a bad address under the answer %j",
    (sourceKind) => {
      expect(typed({ sourceKind, url: "not an address" }).ok).toBe(true);
    },
  );

  it.each(["", "ours", "website"])(
    "ignores names too long under the answer %j",
    (sourceKind) => {
      const long = "x".repeat(101);
      const fields = {
        sourceKind,
        bookName: long,
        sourceDetail: long,
        personName: long,
      };

      expect(typed(fields).ok).toBe(true);
    },
  );

  it.each([
    [{ sourceKind: "website", url: "http://./" }, "url"],
    [{ sourceKind: "book", bookName: " " }, "bookName"],
    [{ sourceKind: "book", bookName: "x".repeat(101) }, "bookName"],
    [{ sourceKind: "book", sourceDetail: "x".repeat(101) }, "sourceDetail"],
    [{ sourceKind: "person", personName: "" }, "personName"],
    [{ sourceKind: "website", url: "" }, "url"],
    [{ sourceKind: "website", url: "javascript:alert(1)" }, "url"],
    // Not an answer the typed form offers
    [{ sourceKind: "other" }, "sourceKind"],
    [{ sourceKind: "constructor" }, "sourceKind"],
  ])("puts the error for %j on its field alone", (fields, field) => {
    const parsed = typed(fields);

    expect(Object.keys(parsed.ok ? {} : parsed.errors)).toEqual([field]);
  });
});

describe("one category picked where there are several", () => {
  const list = [
    ...BUILT_IN,
    { id: "own-1", label: "Moon oven", sticker: "toaster", removed: true },
  ];
  const two = {
    category: "slow-cooker",
    categories: ["slow-cooker", "one-pot"],
    ingredients: [],
    steps: [],
  };
  // Its main one is removed, so the select holds "one-pot".
  const hidden = {
    ...two,
    category: "own-1",
    categories: ["own-1", "one-pot"],
  };
  const gone = { category: "own-1", ingredients: [], steps: [] };
  const set = (body: { category?: string; categories?: string[] }) => [
    body.category,
    body.categories,
  ];

  it.each([
    ["the shown one again", two, "slow-cooker", [two.category, two.categories]],
    ["another", two, "oven", ["oven", ["oven", "one-pot"]]],
    ["one it has", two, "one-pot", ["one-pot", undefined]],
    ["None", two, "", [undefined, undefined]],
    ["the shown one, main hidden", hidden, "one-pot", set(hidden)],
    ["another, main hidden", hidden, "oven", ["oven", ["oven", "own-1"]]],
    ["None, with none shown", gone, "", ["own-1", undefined]],
    ["one, with none shown", gone, "oven", ["oven", ["oven", "own-1"]]],
  ])("on Fix a mistake: %s", (_, was, category, expected) => {
    const values = {
      title: "Moon Toast",
      category,
      servings: "",
      handsOnMinutes: "",
      totalMinutes: "",
    };

    const parsed = parseFixForm(
      { values, ingredients: [], steps: [] },
      list,
      was,
    );

    expect(parsed.ok && set(parsed.correction.original)).toEqual(expected);
  });

  const pick = (value: string) =>
    parseChangeForm(
      form({ what: "category", value, verdict: "keep" }),
      list,
      two,
    );

  it.each([
    ["the main one", "slow-cooker", ["slow-cooker", "one-pot"]],
    ["another", "oven", ["oven", "one-pot"]],
    ["one it has", "one-pot", undefined],
  ])("on Change it: %s", (_, value, all) => {
    const edit = { op: "set", field: "category", value, ...(all && { all }) };

    expect(pick(value)).toEqual({ ok: true, edit, verdict: "keep" });
  });

  it.each(["", "own-1", "own-7"])("on Change it refuses %j", (value) => {
    expect(pick(value)).toMatchObject({
      ok: false,
      errors: { value: "Pick from the list." },
    });
  });
});
