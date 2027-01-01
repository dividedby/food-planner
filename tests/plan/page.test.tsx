// The Week and a night's page as they're sent, on a temporary database.

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import Night from "@/app/plan/[date]/page";
import Week from "@/app/plan/page";
import warnings from "@/app/recipes/warnings.module.css";
import card from "@/components/NightCard.module.css";
import { CHOICES } from "@/lib/allergy/choices";
import { notChecked } from "@/lib/allergy/words";
import { addFoodRule, setGear } from "@/lib/db/household";
import { stockItem } from "@/lib/db/kitchen";
import { planNight, recordActual, setLocked } from "@/lib/db/nights";
import {
  addChange,
  deleteRecipe,
  listRecipes,
  saveRecipe,
} from "@/lib/db/recipes";
import { foodRules } from "@/lib/db/schema";
import { NOW, testDb } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
  // A Wednesday.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-06T18:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const PAST = "2027-01-05";
const TODAY = "2027-01-06";
const LATER = "2027-01-07";

type Query = Record<string, string>;
const week = async (query: Query = {}) =>
  renderToStaticMarkup(
    await Week({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(query),
    }),
  );
const night = async (date: string, query: Query = {}) =>
  renderToStaticMarkup(
    await Night({
      params: Promise.resolve({ date }),
      searchParams: Promise.resolve(query),
    }),
  );

/** The text on the page, one piece for each run between tags. */
const pieces = (html: string) => html.split(/<[^>]*>/).filter(Boolean);
const text = (html: string) => pieces(html).join(" ").replace(/\s+/g, " ");
/** The Week's seven cards. */
const cards = (html: string) =>
  [...html.matchAll(/<li>(.*?)<\/li>/g)].map(([, card]) => card);

function save(
  title: string,
  { ingredients = ["2 slices bread"], category = "" } = {},
) {
  return saveRecipe(
    db(),
    {
      title,
      sticker: "bread",
      original: {
        ...(category && { category }),
        ingredients: ingredients.map((line) => ({ text: line })),
        steps: [],
      },
    },
    NOW,
  );
}
const plan = (date: string, recipeId: number) =>
  planNight(db(), date, { kind: "dinner", recipeId });

/** The classes of the element whose whole text is `words`. */
const classesOf = (html: string, words: string) =>
  [...html.matchAll(/class="([^"]*)">([^<]*)</g)]
    .find(([, , inside]) => inside === words)?.[1]
    .split(" ");

/** One recipe with an allergy warning and one with only an avoid warning. */
function saveWarned() {
  for (const food of CHOICES.allergy) addFoodRule(db(), "allergy", food, NOW);
  for (const food of CHOICES.avoid) addFoodRule(db(), "avoid", food, NOW);
  const toast = save("Moon Toast");
  const stew = save("Comet Stew", { ingredients: ["1 lb ground beef"] });
  const rows = listRecipes(db());
  const warningOf = (id: number) => rows.find((row) => row.id === id)!.warning!;
  expect(warningOf(toast).allergy).toBe(true);
  expect(warningOf(stew).allergy).toBe(false);
  return {
    toast,
    stew,
    allergy: warningOf(toast).text,
    avoid: warningOf(stew).text,
  };
}

it("opens the Week from the home page", () => {
  expect(() => Home()).toThrow(
    expect.objectContaining({ digest: "NEXT_REDIRECT;replace;/plan;307;" }),
  );
});

describe("the Week", () => {
  it("shows seven nights in order, Monday to Sunday", async () => {
    const html = await week();

    expect(cards(html).map((card) => pieces(card)[0])).toEqual([
      "Mon 4",
      "Tue 5",
      "Wed 6",
      "Thu 7",
      "Fri 8",
      "Sat 9",
      "Sun 10",
    ]);
    expect(text(html)).toContain("This week");
    expect(text(html)).toContain("Jan 4 to 10");
    expect(html).toContain('href="/plan?week=2026-12-28"');
    expect(html).toContain('href="/plan?week=2027-01-11"');
    expect(html).not.toContain("Back to this week");
  });

  it("shows another week, with a way back", async () => {
    const html = await week({ week: "2027-01-14" });

    expect(text(html)).toContain("Next week");
    expect(text(html)).toContain("Jan 11 to 17");
    expect(text(html)).toContain("Back to this week");
  });

  it("links no week past 2000 or 2100", async () => {
    const first = await week({ week: "2000-01-01" });
    const last = await week({ week: "2100-12-31" });

    expect(first).not.toContain("Week before");
    expect(last).not.toContain("Week after");
    expect(last).not.toContain('href="/plan/2101-01-01"');
  });

  it("tells past, tonight and open apart", async () => {
    const [monday, , tonight, later] = cards(await week());

    expect(text(monday)).toContain("Nothing planned");
    expect(monday).not.toContain("<a ");
    expect(monday).not.toContain("<svg");
    expect(text(tonight)).toContain("Wed 6 Tonight Pick a dinner");
    expect(tonight).toContain('aria-current="date"');
    expect(tonight).toContain(`href="/plan/${TODAY}"`);
    expect(later).toContain(`href="/plan/${LATER}"`);
    expect(later).not.toContain("aria-current");
    expect(later).not.toContain("<svg");
  });

  it("shows dinners, leftovers and eating out, past ones linked", async () => {
    plan(PAST, save("Moon Toast"));
    planNight(db(), TODAY, { kind: "leftovers" });
    planNight(db(), LATER, { kind: "eating-out" });

    const [, past, tonight, later] = cards(await week());

    expect(text(past)).toContain("Moon Toast");
    expect(past).toContain("#bread");
    expect(past).toContain(`href="/plan/${PAST}"`);
    expect(text(tonight)).toContain("Leftovers");
    expect(tonight).toContain("#leftovers");
    expect(text(later)).toContain("Eating out");
    expect(later).toContain("#ate-out");
  });

  it("uses the current title, and the saved one once deleted", async () => {
    const renamed = save("Moon Toast");
    plan(LATER, renamed);
    const deleted = save("Comet Stew");
    plan(PAST, deleted);
    addChange(
      db(),
      {
        recipeId: renamed,
        edit: { op: "set", field: "title", value: "Sun Toast" },
        verdict: "keep",
      },
      NOW,
    );
    deleteRecipe(db(), deleted, TODAY);

    const [, past, , later] = cards(await week());

    expect(text(later)).toContain("Sun Toast");
    expect(text(past)).toContain("Comet Stew");
    expect(past).toContain("#something-else");
  });

  it("warns in the words of the Recipes list, allergies in bold", async () => {
    const { toast, stew, allergy, avoid } = saveWarned();
    plan(TODAY, stew);
    plan(LATER, toast);

    const [, , tonight, later] = cards(await week());

    expect(classesOf(later, allergy)).toContain(card.allergy);
    expect(classesOf(tonight, avoid)).toContain(card.warning);
    expect(classesOf(tonight, avoid)).not.toContain(card.allergy);
  });

  it.each([
    ["dinner", "Thursday: Moon Toast."],
    ["leftovers", "Thursday: leftovers."],
    ["eating-out", "Thursday: eating out."],
  ] as const)("says what was saved for %s", async (kind, words) => {
    if (kind === "dinner") plan(LATER, save("Moon Toast"));
    else planNight(db(), LATER, { kind });

    expect(pieces(await week({ saved: LATER }))).toContain(words);
  });

  it("says a cleared night is open, and nothing of other nights", async () => {
    planNight(db(), LATER, { kind: "leftovers" });
    expect(text(await week({ saved: TODAY }))).not.toContain("Wednesday");
    expect(text(await week({ saved: "2027-01-14" }))).not.toContain("Thursday");
    db().$client.exec(
      `UPDATE nights SET planned_kind = NULL WHERE date = '${LATER}'`,
    );

    expect(pieces(await week({ saved: LATER }))).toContain(
      "Thursday is open again.",
    );
  });
});

describe("late in the evening, US Central", () => {
  // Still the 6th at home, and already the 7th in UTC.
  beforeEach(() => {
    vi.setSystemTime(new Date("2027-01-07T02:00:00Z"));
  });

  it("still calls the 6th tonight on the Week", async () => {
    const [, , sixth, seventh] = cards(await week());

    expect(text(sixth)).toContain("Wed 6 Tonight");
    expect(text(seventh)).not.toContain("Tonight");
  });

  it("still offers to plan the 6th", async () => {
    const html = await night(TODAY);

    expect(text(html)).toContain("Wednesday, January 6 Tonight");
    expect(html).toContain('value="leftovers"');
    expect(html).not.toContain("This night has passed.");
  });
});

describe("a night's page", () => {
  it.each(["soon", "2027-02-30", "1999-12-31", "2101-01-01"])(
    "has nothing at %s",
    async (date) => {
      await expect(night(date)).rejects.toMatchObject({
        digest: "NEXT_HTTP_ERROR_FALLBACK;404",
      });
    },
  );

  it("names the day, and offers what to plan", async () => {
    const id = save("Moon Toast");

    const html = await night(TODAY);

    expect(text(html)).toContain("Wednesday, January 6 Tonight");
    expect(text(html)).toContain("Pick a dinner");
    expect(html).toContain(`value="${id} ${NOW.getTime()}"`);
    expect(html).toContain('name="was" value="open"');
    expect(html).toContain('href="/plan?week=2027-01-06"');
    expect(html).not.toContain("Clear this night");
    expect(html).not.toContain('aria-pressed="true"');
    expect(text(await night("2028-01-07"))).toContain(
      "Friday, January 7, 2028",
    );
  });

  it("marks what's planned", async () => {
    planNight(db(), LATER, { kind: "eating-out" });

    const out = await night(LATER);

    expect(out).toMatch(/value="eating-out"[^>]*aria-pressed="true"/);
    expect(out).toContain("Clear this night");
    expect(text(out)).toContain("Pick a dinner");

    const id = save("Moon Toast");
    plan(LATER, id);
    const dinner = await night(LATER);

    expect(text(dinner)).toContain("Pick another dinner");
    expect(text(dinner)).toContain("Moon Toast Planned");
    expect(dinner).toContain(`href="/recipes/${id}"`);
    expect(dinner).not.toContain('aria-pressed="true"');
  });

  it("warns on a recipe's row before it's planned", async () => {
    const { allergy, avoid } = saveWarned();

    const html = await night(LATER);

    expect(classesOf(html, allergy)).toContain(warnings.allergy);
    expect(classesOf(html, avoid)).toContain(warnings.note);
    expect(classesOf(html, avoid)).not.toContain(warnings.allergy);
  });

  it("warns on the planned dinner of a night with no rows", async () => {
    const { toast, stew, allergy, avoid } = saveWarned();
    plan("2027-01-04", stew);
    plan(PAST, toast);

    const withAllergy = await night(PAST);
    const withAvoid = await night("2027-01-04");

    expect(withAllergy).not.toContain("<button");
    expect(classesOf(withAllergy, allergy)).toContain(warnings.allergy);
    expect(classesOf(withAvoid, avoid)).toContain(warnings.note);
    expect(classesOf(withAvoid, avoid)).not.toContain(warnings.allergy);
  });

  it("says nothing of what a past dinner needs", async () => {
    plan(PAST, save("Moon Toast", { ingredients: ["2 limes"] }));
    stockItem(db(), { place: "fridge", name: "milk" }, TODAY);

    const html = await night(PAST);

    expect(text(html)).toContain("Moon Toast");
    expect(html).not.toContain("Buy:");
  });

  it("says what the planned dinner still needs", async () => {
    plan(LATER, save("Moon Toast", { ingredients: ["2 limes"] }));
    // Nothing is said while the kitchen is empty.
    expect(await night(LATER)).not.toContain("Buy:");

    stockItem(db(), { place: "fridge", name: "milk" }, TODAY);
    expect(pieces(await night(LATER))).toContain("Buy: limes");

    stockItem(db(), { place: "fridge", name: "limes" }, TODAY);
    expect(pieces(await night(LATER))).toContain("We have everything.");
  });

  it("claims nothing for a recipe with no ingredients", async () => {
    plan(LATER, save("Moon Toast", { ingredients: [] }));
    stockItem(db(), { place: "fridge", name: "milk" }, TODAY);

    expect(await night(LATER)).not.toContain("We have everything.");
  });

  it("groups the recipes as the Recipes list does", async () => {
    save("Comet Stew", { ingredients: ["1 moon pear", "2 limes", "1 egg"] });
    save("Moon Toast", { ingredients: ["2 limes"] });
    save("Sun Salad", { ingredients: ["1 cup milk"] });
    const titles = async () =>
      pieces(await night(LATER)).filter((piece) =>
        /^(Comet|Moon Toast|Sun|We have|Just need|Everything|Buy)/.test(piece),
      );

    expect(await titles()).toEqual(["Comet Stew", "Moon Toast", "Sun Salad"]);

    stockItem(db(), { place: "fridge", name: "milk" }, TODAY);
    expect(await titles()).toEqual([
      "We have everything",
      "Sun Salad",
      "Just need a thing or two",
      "Moon Toast",
      "Buy: limes",
      "Everything else",
      "Comet Stew",
    ]);
  });

  it("says when a food on our list can't be checked", async () => {
    save("Moon Toast");
    db().insert(foodRules).values({ kind: "avoid", food: "moonroot" }).run();

    expect(text(await night(LATER))).toContain(notChecked("moonroot"));
  });

  it("searches by title", async () => {
    save("Moon Toast");
    save("Comet Stew");

    const found = await night(LATER, { q: "toast" });

    expect(text(found)).toContain("Moon Toast");
    expect(text(found)).not.toContain("Comet Stew");
    expect(text(found)).toContain("Clear the search");
    expect(text(await night(LATER, { q: "soup" }))).toContain(
      "No recipes match.",
    );
  });

  it("points to a new recipe when there are none", async () => {
    const html = await night(LATER);

    expect(text(html)).toContain("No recipes yet. Add one you love.");
    expect(html).toContain('href="/recipes/new"');
  });

  it.each([
    ["passed", PAST, () => {}, "This night has passed."],
    [
      "locked",
      LATER,
      () => setLocked(db(), LATER, true),
      "This night is locked.",
    ],
    [
      "recorded",
      TODAY,
      () => recordActual(db(), TODAY, { kind: "ate-out" }),
      "This night is already recorded.",
    ],
  ])("has no forms once it's %s", async (_, date, fix, why) => {
    const id = save("Moon Toast");
    plan(date, id);
    fix();

    const html = await night(date);

    expect(pieces(html)).toContain(why);
    expect(text(html)).toContain("Moon Toast");
    expect(html).toContain(`href="/recipes/${id}"`);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
  });

  it("keeps the title of a deleted recipe, with no link", async () => {
    const id = save("Moon Toast");
    plan(PAST, id);
    deleteRecipe(db(), id, TODAY);

    const html = await night(PAST);

    expect(text(html)).toContain("Moon Toast");
    expect(html).toContain("#something-else");
    expect(html).not.toContain(`href="/recipes/${id}"`);
  });

  it.each([
    ["stale", "This night changed since this page was opened"],
    ["gone", "That recipe was deleted, so nothing was saved."],
  ])("says why a %s form saved nothing", async (did, words) => {
    expect(text(await night(LATER, { did }))).toContain(words);
  });

  it("notes gear to ask about or that we don't have", async () => {
    plan(LATER, save("Moon Toast", { category: "air-fryer" }));
    save("Comet Stew", { category: "slow-cooker" });
    save("Sun Salad", { category: "grill" });
    const notes = async () =>
      pieces(await night(LATER)).filter((piece) =>
        /: (Ask first|Don’t have|A lot|Sometimes)/.test(piece),
      );

    // Nobody has answered the gear page.
    expect(await notes()).toEqual([]);

    setGear(db(), "grill", "dont-have");
    setGear(db(), "slow-cooker", "sometimes");
    // The planned dinner, then the rows A to Z. The air fryer was never
    // answered, so it's ask first.
    expect(await notes()).toEqual([
      "Air fryer: Ask first",
      "Air fryer: Ask first",
      "Grill: Don’t have",
    ]);
  });

  it("offers nothing for the parts not built", async () => {
    plan(TODAY, save("Moon Toast"));

    const html = (await week()) + (await night(TODAY));

    expect(html).not.toMatch(
      /Move|Swap|Lock|Month|Cooked it|How did|Draft|Start by|Rate|draggable/,
    );
  });
});
