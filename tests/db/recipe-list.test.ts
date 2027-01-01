import { describe, expect, it } from "vitest";
import { addFoodRule } from "@/lib/db/household";
import { cookedIt, rateNight } from "@/lib/db/nights";
import {
  addChange,
  findRecipeByUrl,
  listRecipes,
  listSources,
  saveRecipe,
} from "@/lib/db/recipes";
import { listCategories } from "@/lib/db/categories";
import { filterRecipes, readFilters, type Filters } from "@/lib/recipes/browse";
import { NOW, saveSeveral, saveToast, testDb } from "./helpers";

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

    expect(listRecipes(db()).map((row) => [row.title, row.categories])).toEqual(
      [
        ["apple moon pie", []],
        ["Comet Stew", ["slow-cooker"]],
        ["Zebra Toast", ["oven"]],
      ],
    );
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

describe("filtering by category", () => {
  it.each([
    ["a second one", "slow-cooker", ["Moon Toast"]],
    ["an added one", "own-1", ["Moon Toast"]],
    ["one it doesn't have", "oven", []],
    // Not a filter at all, so nothing is left out
    ["a removed one", "own-2", ["Moon Toast", "Moon Toast"]],
  ])("by %s", (_, category, titles) => {
    saveSeveral(db());
    saveToast(db());
    addChange(
      db(),
      {
        recipeId: 2,
        verdict: "keep",
        edit: { op: "set", field: "category", value: "wok" },
      },
      NOW,
    );

    const filters = readFilters({ category }, listCategories(db()));

    expect(
      filterRecipes(listRecipes(db()), filters).map((row) => row.title),
    ).toEqual(titles);
  });
});

describe("listRecipes with ids", () => {
  it("gives only those rows, as the full list has them", () => {
    const { toast, pie } = saveSome();
    const edit = { op: "set" as const, field: "title" as const };
    addChange(
      db(),
      {
        recipeId: toast,
        verdict: "keep",
        edit: { ...edit, value: "Zebra Toast" },
      },
      NOW,
    );
    ate(pie, "2026-12-01", "loved");
    const ids = [toast, pie];

    const some = listRecipes(db(), undefined, ids);

    expect(some.map((row) => row.title)).toEqual([
      "apple moon pie",
      "Zebra Toast",
    ]);
    expect(some).toEqual(
      listRecipes(db()).filter((row) => ids.includes(row.id)),
    );
  });

  it("gives none for an empty list", () => {
    saveSome();

    expect(listRecipes(db(), undefined, [])).toEqual([]);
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

describe("what the list says about allergies", () => {
  const rows = () => listRecipes(db()).map((row) => row.warning?.text);

  it("says nothing without any rules", () => {
    saveSome();

    expect(rows()).toEqual([undefined, undefined, undefined]);
  });

  it("checks our version, also when searched", () => {
    const { toast } = saveSome();
    addFoodRule(db(), "allergy", "food:celery", NOW);
    addChange(
      db(),
      {
        recipeId: toast,
        verdict: "keep",
        edit: { op: "add-ingredient", text: "1 rib celery" },
      },
      NOW,
    );

    const found = filterRecipes(listRecipes(db()), { q: "toast" });

    expect(found.map((row) => row.warning?.text)).toEqual(["Has celery"]);
    expect(rows()).toEqual(["Can’t check", "Can’t check", "Has celery"]);
  });

  it.each([
    ["keep", "Mentions fish"],
    ["not-again", "Check the label"],
    [null, "Check the label"],
  ] as const)("reads a note marked %s", (verdict, words) => {
    const { toast } = saveSome();
    addFoodRule(db(), "allergy", "allergen:fish", NOW);
    addChange(db(), { recipeId: toast, verdict, note: "Added salmon." }, NOW);

    expect(rows()[2]).toBe(words);
  });
});
