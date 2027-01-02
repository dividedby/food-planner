// A simple meal's pages, and the ones that leave it out, as they're sent.
// Claude's module answers what each case needs.

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import List from "@/app/list/page";
import Night from "@/app/plan/[date]/page";
import SomethingElse from "@/app/plan/[date]/else/page";
import SomethingSimple from "@/app/plan/[date]/simple/page";
import SimplePicks from "@/app/plan/[date]/simple/[id]/page";
import { planSimple } from "@/app/plan/actions";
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
import { cookedIt, planNight, recordActual, setLocked } from "@/lib/db/nights";
import {
  addSteps,
  getRecipe,
  saveSimpleMeal,
  simpleWas,
} from "@/lib/db/recipes";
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

  it("has one version, and asks before recording it unplanned", async () => {
    const id = save();
    const html = await open(RecipePage, of(id));

    expect(html).toContain("What you need");
    expect(html).toContain("Extras, if you want them");
    expect(html).toContain(`href="/recipes/${id}/edit-meal"`);
    expect(html).toContain(`href="/recipes/${id}/steps"`);
    expect(html).toContain("Delete meal");
    expect(html).toContain(`href="/plan/${today()}/simple/${id}?made=1"`);
    for (const gone of [
      "Our version",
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

  it("records tonight's own picks at once when it's planned", async () => {
    const id = save();
    planNight(db(), today(), { kind: "dinner", recipeId: id });

    const html = await open(RecipePage, of(id));

    expect(html).toContain('name="recipe"');
    expect(html).not.toContain("?made=1");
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

const DATE = today();
const at = (id: number) => ({ date: DATE, id: String(id) });
const extraIds = (id: number) => getRecipe(db(), id)!.extraLines!;
const ticks = (html: string) =>
  [...html.matchAll(/<input type="checkbox"[^>]*>/g)].map((box) =>
    box[0].includes("checked"),
  );
const pressed = (html: string) =>
  /aria-pressed="true"[^>]*>([^<]*)</.exec(html)?.[1];
const planned = (id: number, eating: number | null, ...extras: string[]) =>
  planNight(db(), DATE, {
    kind: "dinner",
    recipeId: id,
    picks: { eating, extras },
  });

describe("the number-and-extras screen", () => {
  it("starts with nothing picked, and warns of every food", async () => {
    addAllergy();
    const id = save();

    const html = await open(SimplePicks, at(id));

    expect(html).toContain("How many are eating?");
    expect(html).toContain("Which extras this time?");
    expect(pressed(html)).toBeUndefined();
    expect(ticks(html)).toEqual([false, false]);
    expect(html).toContain("Has peanuts");
    expect(html).toContain("Check the label");
    expect(html).toContain("Plan it for ");
    expect(html).toContain("Extras you don’t tick stay off the List.");
  });

  it("sends what it takes to be saved", async () => {
    const id = save();
    const html = await open(SimplePicks, at(id));
    const data = new FormData();
    for (const [, name, value] of html.matchAll(
      /<input type="hidden" name="(\w+)" value="([^"]*)"/g,
    )) {
      data.set(name, value.replaceAll("&quot;", '"'));
    }

    await expect(planSimple(DATE, "plan", data)).rejects.toMatchObject({
      digest: expect.stringContaining(`saved=${DATE}`),
    });
  });

  it("opens with the night's picks, else the last ones", async () => {
    const id = save();
    const [butter] = extraIds(id);
    planned(id, 4, butter);

    const html = await open(SimplePicks, at(id));
    expect(pressed(html)).toBe("4");
    expect(ticks(html)).toEqual([true, false]);
    expect(html).toContain("8 slices bread");

    planNight(db(), DATE, { kind: "leftovers" });
    expect(ticks(await open(SimplePicks, at(id)))).toEqual([true, false]);
  });

  it("goes by the address once a number was tapped", async () => {
    const id = save();
    planned(id, 4, extraIds(id)[0]);

    const html = await open(SimplePicks, at(id), { for: "skip" });

    expect(pressed(html)).toBe("Skip");
    expect(ticks(html)).toEqual([false, false]);
    expect(html).toContain("<small> each</small>");
  });

  it("records instead, with “?made=1”", async () => {
    const html = await open(SimplePicks, at(save()), { made: "1" });

    expect(html).toContain("We made this");
    expect(html).toContain("How many ate?");
  });

  it.each([
    ["locked", () => setLocked(db(), DATE, true)],
    ["recorded", () => recordActual(db(), DATE, { kind: "ate-out" })],
  ])("sends a %s night back", async (_, fix) => {
    const id = save();
    fix();

    await expect(open(SimplePicks, at(id))).rejects.toMatchObject({
      digest: expect.stringContaining(`;/plan/${DATE};`),
    });
  });
});

describe("a night", () => {
  it("offers a simple meal on its own screen, and making one", async () => {
    saveToast(db());
    const id = save();

    const night = await open(Night, { date: DATE });
    const other = await open(SomethingElse, { date: DATE });
    const making = await open(SomethingSimple, { date: DATE });

    expect(night).toContain(`href="/plan/${DATE}/simple/${id}"`);
    expect(night).toContain(`href="/plan/${DATE}/simple"`);
    expect(other).toContain(`href="/plan/${DATE}/simple/${id}?made=1"`);
    expect(making).toContain("Save and plan it");
    expect(making).toContain(`name="night" value="${DATE}"`);
  });

  it("with one planned warns of what's ticked, and no more", async () => {
    const id = save();
    addAllergy();
    const pages = async () =>
      Promise.all(
        [Night, Week, Month, List].map((page) =>
          open(page as Page, { date: DATE }),
        ),
      );
    // The picker and the meal's page warn of every food, so look above it.
    const above = (html: string) => html.split("Pick another dinner")[0];

    planned(id, 2);
    for (const html of await pages()) {
      expect(html).toContain("Toast supper");
      expect(above(html)).not.toContain("Has peanuts");
    }

    planned(id, 2, extraIds(id)[0]);
    for (const html of await pages()) {
      expect(above(html)).toContain("Has peanuts");
    }
  });

  it("with one planned offers Made it and a change of picks", async () => {
    const id = save();
    planned(id, 2);

    const html = await open(Night, { date: DATE });

    expect(html).toContain("Made it");
    expect(html).toContain("Change number and extras");
    expect(html).toContain(`href="/plan/${DATE}/simple/${id}"`);
  });

  it("once cooked asks for no changes to it", async () => {
    const id = save();
    planned(id, 2);
    cookedIt(db(), DATE, id);

    const html = await open(Night, { date: DATE });

    expect(html).toContain("Toast supper");
    expect(html).not.toContain("What did we change?");
    expect(html).not.toContain("Change number and extras");
  });

  it("says before adding steps what planned nights will do", async () => {
    const id = save();
    planned(id, 4);

    const html = await open(Steps, of(id));

    expect(html).toContain("Our version will be for 4");
    expect(html).toContain("stop buying their extras");
    expect(html).toContain('name="size" value="4"');
  });
});
