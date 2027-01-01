// The recipe and Change it pages as they're sent, on a temporary database.

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Change from "@/app/recipes/[id]/change/page";
import Fix from "@/app/recipes/[id]/fix/page";
import RecipePage from "@/app/recipes/[id]/page";
import { NewRecipeForm } from "@/app/recipes/new/NewRecipeForm";
import Recipes from "@/app/recipes/page";
import { CHOICES } from "@/lib/allergy/choices";
import { listCategories } from "@/lib/db/categories";
import { addFoodRule } from "@/lib/db/household";
import {
  addChange,
  getChanges,
  listRecipes,
  saveRecipe,
  setVerdict,
} from "@/lib/db/recipes";
import { BUILT_IN } from "@/lib/recipes/categories";
import { NOW, saveSeveral, SEVERAL, testDb } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
});

function save(servings: number | undefined, ingredients: string[]) {
  return saveRecipe(
    db(),
    {
      title: "Moon Supper",
      sticker: "bread",
      original: {
        servings,
        ingredients: ingredients.map((text) => ({ text })),
        steps: [{ text: "Stir in 2 tbsp butter." }, { text: "Bake it." }],
      },
    },
    NOW,
  );
}

type Query = Record<string, string>;
const props = (id: number, query: Query) => ({
  params: Promise.resolve({ id: String(id) }),
  searchParams: Promise.resolve(query),
});
const open = async (id: number, query: Query = {}) =>
  renderToStaticMarkup(await RecipePage(props(id, query)));

/** The text on the page, one piece for each run between tags. */
const pieces = (html: string) => html.split(/<[^>]*>/).filter(Boolean);

describe("a recipe at another size", () => {
  const LINES = [
    "2 cups milk",
    "3 eggs",
    "2 cups moonroot",
    "1 x 400g tin jam",
  ];

  it("warns exactly the same at every size", async () => {
    for (const food of CHOICES.allergy) addFoodRule(db(), "allergy", food, NOW);
    const id = save(2, LINES);
    const warnings = async (query: Query) =>
      pieces(await open(id, query)).filter((text) =>
        /allergy list|Check the label|didn’t spot|know this one/.test(text),
      );

    const asWritten = await warnings({});

    expect(asWritten.join()).toContain("2 cups moonroot");
    for (const size of ["1", "3", "4", "24"]) {
      expect(await warnings({ for: size })).toEqual(asWritten);
    }
  });

  it("changes the ingredient list, marking what it leaves", async () => {
    const id = save(2, LINES);

    const shown = pieces(await open(id, { for: "1" }));

    expect(shown).toEqual(
      expect.arrayContaining([
        "1 cup milk",
        "1 1/2 eggs",
        "Beat an egg and use half.",
        "1 x 400g tin jam",
        "Not changed. Check this amount.",
        "Stir in 2 tbsp butter.",
        "Amount as written",
        "makes 2, shown for 1",
      ]),
    );
    expect(shown.join()).toContain("Only the ingredient list is changed.");
    expect(shown.filter((text) => text === "Amount as written")).toHaveLength(
      1,
    );
    expect(getChanges(db(), id)).toEqual([]);
  });

  it("leaves the Original as written, with no picker", async () => {
    const id = save(2, LINES);

    const html = await open(id, { tab: "original", for: "4" });

    expect(pieces(html)).toEqual(expect.arrayContaining(LINES));
    expect(pieces(html)).toContain("serves 2");
    expect(html).not.toContain("Cooking for");
    // The size stays for the way back.
    expect(html).toContain(`href="/recipes/${id}?for=4"`);
  });

  it("offers multiples, not numbers, with no servings", async () => {
    const id = save(undefined, LINES);

    const html = await open(id, { x: "double", for: "4" });

    expect(html).toContain("This recipe doesn’t say how many it serves.");
    expect(html).not.toContain('name="for"');
    expect(pieces(html)).toContain("4 cups milk");
    // The one thing on the facts line, which is read out.
    expect(html).toContain('<small role="status">shown doubled</small>');
  });

  it("brings the size to Change it, showing lines at it", async () => {
    const id = save(2, LINES);
    addChange(
      db(),
      {
        recipeId: id,
        edit: { op: "add-ingredient", text: "1 cup rice", at: 4 },
        verdict: "keep",
      },
      NOW,
    );

    const html = renderToStaticMarkup(
      await Change(props(id, { what: "replace-ingredient", for: "4" })),
    );

    expect(html).toContain('name="at" value="4"');
    expect(html).toContain("Amounts are for 4.");
    // Shown at the size picked, and compared as written.
    expect(pieces(html)).toEqual(
      expect.arrayContaining(["4 cups milk", "1 cup rice"]),
    );
    expect(html).toContain('value="2 cups milk"');
    expect(pieces(html)).toContain("Not changed. Check this amount.");
    // On the recipe, the change says what size it was typed for.
    expect(pieces(await open(id)).join()).toContain("“1 cup rice” (for 4)");
  });

  it("lists lines as written where amounts are typed that way", async () => {
    const id = save(undefined, LINES);

    const html = renderToStaticMarkup(
      await Change(props(id, { what: "replace-ingredient", x: "double" })),
    );

    expect(html).toContain("Write amounts as the recipe has them.");
    expect(pieces(html)).toEqual(expect.arrayContaining(LINES));
    expect(html).not.toContain('name="at"');
  });
});

describe("a recipe with a size of our own", () => {
  const LINES = ["3 cups milk", "3 cups moonroot"];
  const ours = (id: number, servings: number) =>
    addChange(
      db(),
      { recipeId: id, edit: { op: "scale", servings }, verdict: "keep" },
      NOW,
    );
  /** The picker's links, by their words, the current one starred. */
  const picker = (html: string) =>
    Object.fromEntries(
      [...html.matchAll(/<li><a ([^>]*)>([^<]*)<\/a><\/li>/g)].map(
        ([, attributes, words]) => [
          attributes.includes("aria-current") ? `${words} *` : words,
          /href="\/recipes\/\d+([^"]*)"/.exec(attributes)![1],
        ],
      ),
    );

  it("shows it from the bare address, and as written by number", async () => {
    const id = save(6, LINES);
    ours(id, 4);

    const bare = await open(id);
    const written = await open(id, { for: "6" });

    expect(pieces(bare)).toEqual(
      expect.arrayContaining(["makes 6, shown for 4", "2 cups milk"]),
    );
    expect(bare).toContain("Only the ingredient list is changed.");
    expect(picker(bare)).toEqual({
      "2": "?for=2",
      "3": "?for=3",
      "4, ours *": "",
      "As written (6)": "?for=6",
    });
    expect(pieces(written)).toEqual(
      expect.arrayContaining(["serves 6", "3 cups milk"]),
    );
    expect(written).not.toContain("Only the ingredient list is changed.");
    expect(picker(written)).toHaveProperty("As written (6) *", "?for=6");
    expect(picker(written)).toHaveProperty("4, ours", "");
  });

  it("keeps our number offered when another is picked", async () => {
    const id = save(6, LINES);
    ours(id, 5);

    expect(picker(await open(id, { for: "2" }))).toHaveProperty("5, ours", "");
  });

  it("goes back to the written amounts on Not again", async () => {
    const id = save(6, LINES);
    setVerdict(db(), ours(id, 4), "not-again");

    const html = await open(id);

    expect(pieces(html)).toEqual(
      expect.arrayContaining(["serves 6", "3 cups milk"]),
    );
    expect(picker(html)).toHaveProperty("As written (6) *", "");
    expect(html).not.toContain(", ours");
  });

  it("does nothing with no servings number, and says so", async () => {
    const id = save(undefined, LINES);
    ours(id, 4);

    const html = await open(id);

    expect(pieces(html)).toEqual(expect.arrayContaining(LINES));
    expect(pieces(html)).toContain(
      "Does nothing now: the recipe doesn’t say how many it serves.",
    );
    const change = await Change(props(id, {}));
    expect(renderToStaticMarkup(change)).not.toContain("a different size");
  });

  it("isn't claimed with no ingredients to show at it", async () => {
    const id = save(2, []);
    ours(id, 4);

    expect(pieces(await open(id))).toContain("serves 2");
  });

  it("types an added ingredient for our size", async () => {
    const id = save(6, LINES);
    ours(id, 4);

    const html = renderToStaticMarkup(
      await Change(props(id, { what: "add-ingredient" })),
    );

    expect(html).toContain('name="at" value="4"');
    expect(html).toContain("Amounts are for 4.");
  });

  it("drops the day's pick on the way back from a new size", async () => {
    const id = save(6, LINES);

    const html = renderToStaticMarkup(
      await Change(props(id, { what: "scale", for: "2" })),
    );

    expect(html).toContain('name="picked" value=""');
  });

  it("warns and draws the same as before", async () => {
    for (const food of CHOICES.allergy) addFoodRule(db(), "allergy", food, NOW);
    const id = save(6, LINES);
    const said = async () => {
      const html = await open(id);
      return [
        pieces(html).filter((text) =>
          /allergy list|Check the label|didn’t spot|know this one/.test(text),
        ),
        html.match(/\/stickers\/[^"]+/g),
        listRecipes(db()),
      ];
    };
    const before = await said();

    ours(id, 2);

    expect(await said()).toEqual(before);
    expect(pieces(await open(id))).toContain("1 cup milk");
  });
});

describe("New recipe", () => {
  it("asks what size to make our version, as written picked", () => {
    const html = renderToStaticMarkup(
      <NewRecipeForm
        start="typed"
        token="t"
        sources={[]}
        categories={BUILT_IN}
      />,
    );

    const choices = html.match(/<input[^>]*name="makeFor"[^>]*>/g)!;
    expect(choices.map((tag) => /value="(\d*)"/.exec(tag)![1])).toEqual([
      "",
      "2",
      "3",
      "4",
    ]);
    expect(choices.map((tag) => tag.includes("checked"))).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });
});

describe("a recipe with several categories", () => {
  /** What a select offers, by its words, the chosen one starred. */
  const options = (html: string, name: string) => {
    const select = new RegExp(`<select name="${name}"[^>]*>(.*?)</select>`);
    return [
      ...select
        .exec(html)![1]
        .matchAll(/<option value="[^"]*"( selected="")?>([^<]*)</g),
    ].map(([, chosen, words]) => (chosen ? `${words} *` : words));
  };

  it("shows every live one, main first, and no other", async () => {
    const id = saveSeveral(db());

    const recipe = await open(id);
    const original = await open(id, { tab: "original" });
    const list = renderToStaticMarkup(
      await Recipes(props(id, { category: "own-1" })),
    );

    const names = "One pot, Slow cooker, Campfire";
    expect(pieces(recipe)).toContain(`${names}, serves 2`);
    expect(pieces(original)).toContain(`${names}, serves 2`);
    expect(pieces(list)).toEqual(expect.arrayContaining([names, "Moon Toast"]));
    expect(options(list, "category")).toContain("Campfire *");
    expect(options(list, "category")).not.toContain("Moon oven");
  });

  /** The tickboxes under "More categories", the ticked ones starred. */
  const boxes = (html: string) =>
    [...html.matchAll(/<input type="checkbox"[^>]*>/g)].map(([tag]) => {
      const id = /name="also-([^"]*)"/.exec(tag)![1];
      return tag.includes('checked=""') ? `${id} *` : id;
    });
  it("holds the whole set on Fix a mistake", async () => {
    const id = saveSeveral(db());

    const html = renderToStaticMarkup(await Fix(props(id, {})));

    expect(options(html, "category")).toContain("One pot *");
    expect(options(html, "category")).not.toContain("Moon oven");
    expect(boxes(html).filter((box) => box.endsWith("*"))).toEqual([
      "slow-cooker *",
      "own-1 *",
    ]);
    expect(boxes(html)).not.toContain("own-2");
    expect(html).toMatch(/<details open="">/);
  });

  it("holds the whole set on Change it, and says what it is now", async () => {
    const id = saveSeveral(db());

    const html = renderToStaticMarkup(
      await Change(props(id, { what: "category" })),
    );

    expect(html).toContain("One pot, Slow cooker, Campfire");
    expect(options(html, "value")).toContain("One pot *");
    expect(options(html, "value")).not.toContain("Moon oven");
    expect(boxes(html)).toEqual(
      expect.arrayContaining(["slow-cooker *", "own-1 *", "oven"]),
    );
    expect(html).toContain(
      `name="was-categories" value="${SEVERAL.join(",")}"`,
    );
  });

  it("offers the added on New recipe, with More categories shut", () => {
    saveSeveral(db());

    const html = renderToStaticMarkup(
      <NewRecipeForm
        start="typed"
        token="t"
        sources={[]}
        categories={listCategories(db())}
      />,
    );

    expect(options(html, "category")).toContain("Campfire");
    expect(options(html, "category")).not.toContain("Moon oven");
    expect(boxes(html)).toContain("own-1");
    expect(html).not.toMatch(/<details open="">/);
  });
});
