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
  const parsed = parseRecipeForm(
    form({ title: "Moon Toast", ...fields }),
    BUILT_IN,
  );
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
      BUILT_IN,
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
    const parsed = parseRecipeForm(
      form({ title: "Moon Toast", ...fields }),
      BUILT_IN,
      [{ kind: "book", name: "Comet Suppers" }],
    );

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
    const parsed = parseRecipeForm(
      form({ title: "Moon Toast", ...fields }),
      BUILT_IN,
    );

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
    parseRecipeForm(form({ ...ALL, ...fields }), BUILT_IN, [], true);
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

describe("picking several categories", () => {
  const list = [
    ...BUILT_IN,
    { id: "own-1", label: "Moon oven", sticker: "toaster", removed: true },
  ];
  // As a browser posts them: the select, then the ticks in list order.
  const ticks = (...ids: string[]) =>
    Object.fromEntries(ids.map((id) => [`also-${id}`, "on"]));
  const set = (body: { category?: string; categories?: string[] }) => [
    body.category,
    body.categories,
  ];
  const add = (fields: Record<string, string>) =>
    parseRecipeForm(form({ title: "Comet Supper", ...fields }), list);
  const FIVE = ["one-pan", "one-pot", "sheet-pan", "slow-cooker"];

  it.each([
    [
      "the main one, then the ticked in list order",
      { category: "slow-cooker", ...ticks("one-pot", "wok") },
      ["slow-cooker", ["slow-cooker", "one-pot", "wok"]],
    ],
    [
      "a tick for the main one once",
      { category: "oven", ...ticks("oven") },
      ["oven", undefined],
    ],
    [
      "the first ticked as the main one, with none picked",
      { category: "", ...ticks("one-pot", "wok") },
      ["one-pot", ["one-pot", "wok"]],
    ],
    [
      "five, the main one ticked too",
      { category: "oven", ...ticks(...FIVE, "oven") },
      ["oven", ["oven", ...FIVE]],
    ],
  ])("takes %s", (_, fields, expected) => {
    const parsed = add(fields);

    expect(parsed.ok && set(parsed.recipe.original)).toEqual(expected);
  });

  it("draws the main one's sticker", () => {
    const parsed = add(ticks("one-pot", "wok"));

    expect(parsed.ok && parsed.recipe.sticker).toBe("one-pot");
  });

  it.each([
    [
      "six",
      { category: "oven", ...ticks(...FIVE, "wok") },
      "Pick 5 at most, counting the main one.",
    ],
    ["a removed one", ticks("own-1"), "Pick from the list."],
    ["an unknown one", ticks("campfire"), "Pick from the list."],
  ])("refuses %s", (_, fields, message) => {
    expect(add(fields)).toEqual({ ok: false, errors: { also: message } });
  });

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

  it.each([
    [
      "the set as it was loaded",
      two,
      { category: "slow-cooker", ...ticks("one-pot") },
      set(two),
    ],
    [
      "a box unticked",
      two,
      { category: "slow-cooker" },
      ["slow-cooker", undefined],
    ],
    [
      "another main one",
      two,
      { category: "oven", ...ticks("one-pot") },
      ["oven", ["oven", "one-pot"]],
    ],
    ["everything cleared", two, { category: "" }, [undefined, undefined]],
    ["a hidden main left alone", hidden, { category: "one-pot" }, set(hidden)],
    [
      "another main over a hidden one",
      hidden,
      { category: "oven", ...ticks("one-pot") },
      ["oven", ["oven", "one-pot", "own-1"]],
    ],
    [
      "every shown one cleared",
      hidden,
      { category: "" },
      [undefined, undefined],
    ],
    ["only hidden ones, left alone", gone, { category: "" }, set(gone)],
    [
      "one picked beside a hidden one",
      gone,
      { category: "oven" },
      ["oven", ["oven", "own-1"]],
    ],
    [
      "five beside a hidden one",
      gone,
      { category: "oven", ...ticks(...FIVE) },
      ["oven", ["oven", ...FIVE, "own-1"]],
    ],
  ])("on Fix the Original: %s", (_, was, fields, expected) => {
    const values: Record<string, string> = {
      title: "Moon Toast",
      servings: "",
      handsOnMinutes: "",
      totalMinutes: "",
      ...fields,
    };

    const parsed = parseFixForm(
      { values, ingredients: [], steps: [] },
      list,
      was,
    );

    expect(parsed.ok && set(parsed.correction.original)).toEqual(expected);
  });

  const change = (fields: Record<string, string>) =>
    parseChangeForm(
      form({ what: "category", verdict: "keep", ...fields }),
      list,
      hidden,
    );

  it.each([
    [
      "the whole set",
      { value: "oven", ...ticks("wok") },
      { value: "oven", all: ["oven", "wok", "own-1"] },
    ],
    [
      "a hidden main with it",
      { value: "one-pot" },
      { value: "own-1", all: ["own-1", "one-pot"] },
    ],
  ])("on Change our version saves %s", (_, fields, edit) => {
    expect(change(fields)).toEqual({
      ok: true,
      edit: { op: "set", field: "category", ...edit },
      verdict: "keep",
    });
  });

  it.each(["", "own-1", "own-7"])(
    "on Change our version refuses %j",
    (value) => {
      expect(change({ value })).toMatchObject({
        ok: false,
        errors: { value: "Pick from the list." },
      });
    },
  );
});
