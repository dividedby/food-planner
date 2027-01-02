// A simple meal's pages, and the ones that leave it out, as they're sent.
// Claude's module answers what each case needs.

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import List from "@/app/list/page";
import Night from "@/app/plan/[date]/page";
import SomethingElse from "@/app/plan/[date]/else/page";
import Month from "@/app/plan/month/page";
import Week from "@/app/plan/page";
import Change from "@/app/recipes/[id]/change/page";
import CheckPage from "@/app/recipes/[id]/check/page";
import Edit from "@/app/recipes/[id]/edit/page";
import EditMeal from "@/app/recipes/[id]/edit-meal/page";
import Fix from "@/app/recipes/[id]/fix/page";
import MakeOriginal from "@/app/recipes/[id]/make-original/page";
import RecipePage from "@/app/recipes/[id]/page";
import Steps from "@/app/recipes/[id]/steps/page";
import Recipes from "@/app/recipes/page";
import NewSimpleMeal from "@/app/recipes/simple/new/page";
import { claudeStatus } from "@/lib/claude";
import { addFoodRule } from "@/lib/db/household";
import { stockItem } from "@/lib/db/kitchen";
import {
  addSteps,
  getRecipe,
  saveSimpleMeal,
  simpleWas,
} from "@/lib/db/recipes";
import { nights } from "@/lib/db/schema";
import { today } from "@/lib/today";
import { NOW, saveToast, testDb, TODAY } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/claude", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/claude")>()),
  askClaude: vi.fn(),
  claudeStatus: vi.fn(),
}));

const db = testDb();
const claude = (on: boolean, paused = false, note?: string) =>
  vi.mocked(claudeStatus).mockReturnValue({ on, paused, note });
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
  claude(false);
});

const save = () =>
  saveSimpleMeal(
    db(),
    {
      title: "Toast supper",
      need: ["2 slices bread"],
      extras: ["2 tbsp peanut butter", "moonroot paste"],
    },
    NOW,
  );
const props = (
  params: Record<string, string>,
  query: Record<string, string> = {},
) => ({
  params: Promise.resolve(params),
  searchParams: Promise.resolve(query),
});
type Page = (at: never) => unknown;
const open = async (
  page: Page,
  params: Record<string, string> = {},
  query: Record<string, string> = {},
) =>
  renderToStaticMarkup(
    (await page(props(params, query) as never)) as React.ReactNode,
  );
const of = (id: number) => ({ id: String(id) });
const addAllergy = () => addFoodRule(db(), "allergy", "allergen:peanut", NOW);

describe("a simple meal's page", () => {
  it("warns of every line, extras included", async () => {
    addAllergy();

    const html = await open(RecipePage, of(save()));

    expect(html).toContain("Has peanuts");
    expect(html).toContain("Check the label");
    expect(html).toContain("moonroot paste");
  });

  it("has one version, and no way to cook it yet", async () => {
    const id = save();
    const html = await open(RecipePage, of(id));

    expect(html).toContain("What you need");
    expect(html).toContain("Extras, if you want them");
    expect(html).toContain(`href="/recipes/${id}/edit-meal"`);
    expect(html).toContain(`href="/recipes/${id}/steps"`);
    expect(html).toContain("Delete meal");
    for (const gone of [
      "Our version",
      "Cooked it",
      "Cooking for",
      `href="/recipes/${id}/fix`,
      `href="/recipes/${id}/change`,
    ]) {
      expect(html).not.toContain(gone);
    }
  });

  it("offers Claude's check only when Claude is set up", async () => {
    const id = save();
    const link = "Have Claude check the wording";

    expect(await open(RecipePage, of(id))).not.toContain(link);
    claude(true);
    expect(await open(RecipePage, of(id))).toContain(link);
    const check = await open(CheckPage, of(id));
    expect(check).toContain("Claude reads the ingredients, and asks");
    claude(true, true, "Claude is paused.");
    expect(await open(RecipePage, of(id))).toContain("Claude is paused.");
  });

  it.each([
    ["change", Change],
    ["fix", Fix],
    ["edit", Edit],
    ["make-original", MakeOriginal],
  ])("has no %s page", async (_, page) => {
    const id = save();

    await expect(open(page as Page, of(id))).rejects.toMatchObject({
      digest: expect.stringContaining(`;/recipes/${id};`),
    });
  });
});

describe("the simple meal forms", () => {
  it("are sent whole, ready to post without JavaScript", async () => {
    const id = save();

    const fresh = await open(NewSimpleMeal);
    const edit = await open(EditMeal, of(id));
    const steps = await open(Steps, of(id));

    for (const name of ["token", "title", "need", "extras", "sticker"]) {
      expect(fresh).toContain(`name="${name}"`);
    }
    expect(fresh).toContain("Something simple");
    expect(fresh).toContain("Change it");
    expect(edit).toContain("2 tbsp peanut butter\nmoonroot paste</textarea>");
    expect(edit).toContain("The one it has");
    expect(edit).toContain('name="was"');
    expect(steps).toContain('name="steps"');
    expect(steps).toContain("no way back");
  });

  it("aren't offered once the meal has steps", async () => {
    const id = save();
    addSteps(db(), id, ["Toast."], simpleWas(getRecipe(db(), id)!));

    for (const page of [EditMeal, Steps]) {
      const html = await open(page as Page, of(id));
      expect(html).not.toContain("<form");
      expect(html).toContain("has steps");
    }
  });
});

describe("Recipes", () => {
  it("lists simple meals on their own, warned of", async () => {
    addAllergy();
    saveToast(db());
    const id = save();

    const html = await open(Recipes);
    const [recipes, meals] = html.split("Simple meals</h2>");

    expect(recipes).toContain("Moon Toast");
    expect(recipes).not.toContain("Toast supper");
    expect(meals).toContain(`href="/recipes/${id}"`);
    expect(meals).toContain("Has peanuts");
    expect(meals).toContain('href="/recipes/simple/new"');
  });

  it("offers to add one before there are any", async () => {
    saveToast(db());

    const html = await open(Recipes);

    expect(html).toContain('href="/recipes/simple/new"');
    expect(html).not.toContain("Simple meals</h2>");
  });

  it("searches them too", async () => {
    saveToast(db());
    save();

    const meal = await open(Recipes, {}, { q: "supper" });
    const recipe = await open(Recipes, {}, { q: "moon" });

    expect(meal).toContain("Toast supper");
    expect(meal).not.toContain("No recipes");
    expect(recipe).toContain("No simple meals match.");
  });

  it("says what one that needs a thing or two is short of", async () => {
    stockItem(db(), { place: "fridge", name: "butter" }, TODAY);
    save();

    expect(await open(Recipes)).toContain("Buy: bread");
  });
});

describe("a night", () => {
  it("isn't offered a simple meal", async () => {
    saveToast(db());
    save();
    const date = today();

    for (const page of [Night, SomethingElse]) {
      const html = await open(page as Page, { date });
      expect(html).toContain("Moon Toast");
      expect(html).not.toContain("Toast supper");
    }
  });

  // Only a release from before simple meals could have, after a rollback.
  it("that already holds one still warns of every line", async () => {
    addAllergy();
    const id = save();
    const date = today();
    db()
      .insert(nights)
      .values({
        date,
        plannedKind: "dinner",
        plannedRecipeId: id,
        plannedTitle: "Toast supper",
      })
      .run();

    for (const page of [Night, Week, Month, List]) {
      const html = await open(page as Page, { date });
      expect(html).toContain("Toast supper");
      expect(html).toContain("Has peanuts");
      expect(html).not.toContain("Made it");
    }
  });
});
