import { describe, expect, it } from "vitest";
import { parseRecipeForm } from "@/lib/recipes/form";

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
