import { describe, expect, it } from "vitest";
import { cookedIt, rateNight } from "@/lib/db/nights";
import {
  addChange,
  findRecipeByUrl,
  listRecipes,
  listSources,
  saveRecipe,
} from "@/lib/db/recipes";
import { filterRecipes, type Filters } from "@/lib/recipes/browse";
import { NOW, saveToast, testDb } from "./helpers";

const db = testDb();
const original = { ingredients: [], steps: [] };

function ate(recipeId: number, date: string, rating: "okay" | "loved") {
  cookedIt(db(), date, recipeId);
  rateNight(db(), date, { rating });
}

function saveSome() {
  const toast = saveToast(db(), "https://moonkitchen.example/toast");
  const stew = saveRecipe(
    db(),
    {
      title: "Comet Stew",
      source: { kind: "book", name: "Comet Suppers" },
      original: { ...original, category: "slow-cooker" },
    },
    NOW,
  );
  const pie = saveRecipe(db(), { title: "apple moon pie", original }, NOW);
  return { toast, stew, pie };
}

describe("listRecipes", () => {
  it("lists A to Z with our version's title and category", () => {
    const { toast } = saveSome();
    const keep = { recipeId: toast, verdict: "keep" as const };
    addChange(
      db(),
      { ...keep, edit: { op: "set", field: "title", value: "Zebra Toast" } },
      NOW,
    );
    addChange(
      db(),
      { ...keep, edit: { op: "set", field: "category", value: "oven" } },
      NOW,
    );

    expect(listRecipes(db()).map((row) => [row.title, row.category])).toEqual([
      ["apple moon pie", undefined],
      ["Comet Stew", "slow-cooker"],
      ["Zebra Toast", "oven"],
    ]);
  });

  it("gives each recipe's latest rating", () => {
    const { toast } = saveSome();
    ate(toast, "2026-12-29", "loved");
    ate(toast, "2026-12-20", "okay");

    expect(listRecipes(db()).map((row) => row.rating)).toEqual([
      null,
      null,
      "loved",
    ]);
  });

  it.each<[string, (ids: { book: number }) => Filters, string[]]>([
    ["no filter", () => ({}), ["apple moon pie", "Comet Stew", "Moon Toast"]],
    ["words in any order", () => ({ q: "PIE moon" }), ["apple moon pie"]],
    ["a category", () => ({ category: "slow-cooker" }), ["Comet Stew"]],
    ["a source", ({ book }) => ({ sourceId: book }), ["Comet Stew"]],
    ["a rating", () => ({ rating: "loved" }), ["Moon Toast"]],
    ["all at once", () => ({ q: "moon", category: "oven" }), []],
  ])("filters by %s", (_, filters, titles) => {
    const { toast } = saveSome();
    ate(toast, "2026-12-29", "loved");
    const book = listSources(db())[0].id;

    expect(
      filterRecipes(listRecipes(db()), filters({ book })).map(
        (row) => row.title,
      ),
    ).toEqual(titles);
  });
});

describe("findRecipeByUrl", () => {
  it("finds the recipe saved with that address", () => {
    const { toast } = saveSome();

    expect(findRecipeByUrl(db(), "https://moonkitchen.example/toast")).toBe(
      toast,
    );
    expect(
      findRecipeByUrl(db(), "https://moonkitchen.example/other"),
    ).toBeUndefined();
  });
});
