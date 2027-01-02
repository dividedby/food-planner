// The Week and a night's page as they're sent, on a temporary database.

import {
  Children,
  isValidElement,
  type ComponentProps,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import Night from "@/app/plan/[date]/page";
import { Nights } from "@/app/plan/Nights";
import Week from "@/app/plan/page";
import warnings from "@/app/recipes/warnings.module.css";
import card from "@/components/NightCard.module.css";
import { CHOICES } from "@/lib/allergy/choices";
import { notChecked } from "@/lib/allergy/words";
import { addFoodRule, setGear, setHousehold } from "@/lib/db/household";
import { freezeNew, stockItem } from "@/lib/db/kitchen";
import {
  cookedIt,
  moveNight,
  planNight,
  recordActual,
  setBadge,
  setLocked,
} from "@/lib/db/nights";
import {
  addChange,
  deleteRecipe,
  getChanges,
  getRecipe,
  listRecipes,
  makeOriginal,
  originalWas,
  saveRecipe,
} from "@/lib/db/recipes";
import { foodRules, nights } from "@/lib/db/schema";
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
/** The Move to buttons, as the words on each. */
const targets = (html: string) =>
  [...html.matchAll(/<button[^>]*name="to"[^>]*>(.*?)<\/button>/g)].map(
    ([, inside]) => text(inside),
  );
/** The Week's seven cards. */
const cards = (html: string) =>
  [...html.matchAll(/<li>(.*?)<\/li>/g)].map(([, card]) => card);

function save(
  title: string,
  { ingredients = ["2 slices bread"], category = "", totalMinutes = 0 } = {},
) {
  return saveRecipe(
    db(),
    {
      title,
      sticker: "bread",
      original: {
        ...(category && { category }),
        ...(totalMinutes && { totalMinutes }),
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
    expect(monday).toContain('href="/plan/2027-01-04"');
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

  it("still moves, locks, marks and times the 6th", async () => {
    plan(TODAY, save("Comet Stew", { totalMinutes: 210 }));
    setHousehold(db(), { dinnerTime: "18:30" });

    const html = await night(TODAY);

    expect(html).toContain("Move to another night");
    expect(html).toContain("Lock this night");
    expect(html).toContain("Special night");
    expect(targets(html)[0]).toBe("Thursday, January 7 Open");
    expect(text(html)).toContain("Start by 3:00");
  });

  it("still offers to plan the 6th", async () => {
    const html = await night(TODAY);

    expect(text(html)).toContain("Wednesday, January 6 Tonight");
    expect(html).toContain('value="leftovers"');
    expect(text(html)).toContain("Pick a dinner");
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

    expect(withAllergy).not.toContain('name="recipe"');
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

  it("offers no change of plan once the night has passed", async () => {
    const id = save("Moon Toast");
    plan(PAST, id);

    const html = await night(PAST);

    expect(text(html)).toContain("Moon Toast");
    expect(html).toContain(`href="/recipes/${id}"`);
    expect(html).not.toMatch(/name="(recipe|to|badge|locked)"/);
    expect(html).not.toContain("Clear this night");
    expect(text(html)).not.toContain("Pick another dinner");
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

    expect(html).not.toMatch(/Cooked it|Draft|What did we change/);
  });
});

describe("the thaw note", () => {
  const freeze = (name: string, quantity: number, unit: string | null = null) =>
    freezeNew(db(), { name, quantity, unit, frozenOn: TODAY }, TODAY);
  /** The note's words, with where it links. */
  const note = (html: string) => {
    const [, href, words] =
      /<a[^>]*href="([^"]*)"[^>]*><div[^>]*>(Thaw [^<]*)</.exec(html) ?? [];
    return words && { href, words };
  };

  it("is above the cards, and links to tomorrow's night", async () => {
    freeze("Chicken thighs", 4);
    freeze("Shrimp", 2, "lb");
    plan(
      LATER,
      save("Comet Stew", {
        ingredients: ["6 chicken thighs", "1 lb shrimp"],
      }),
    );

    const html = await week();

    expect(note(html)).toEqual({
      href: `/plan/${LATER}`,
      words:
        "Thaw for tomorrow: 4 chicken thighs and 1 lb shrimp, for Comet Stew.",
    });
    expect(html.indexOf("Thaw for tomorrow")).toBeLessThan(
      html.indexOf("<li>"),
    );
  });

  it.each([
    ["1 avocado", "1 avocado"],
    ["2 avocados", "2 avocados"],
    ["avocado", "avocados"],
  ])("says %s as %s", async (line, words) => {
    freeze("Avocado", 3);
    plan(LATER, save("Comet Stew", { ingredients: [line] }));

    expect(note(await week())).toMatchObject({
      words: `Thaw for tomorrow: ${words}, for Comet Stew.`,
    });
  });

  it("isn't there when tomorrow takes nothing from the freezer", async () => {
    freeze("Chicken thighs", 4);
    plan(LATER, save("Moon Toast"));

    expect(await week()).not.toContain("Thaw");
  });

  it("is only on the week that holds today, even for next week", async () => {
    // A Sunday, so tomorrow is in next week.
    vi.setSystemTime(new Date("2027-01-10T18:00:00Z"));
    freeze("Chicken thighs", 4);
    plan(
      "2027-01-11",
      save("Comet Stew", {
        ingredients: ["2 chicken thighs"],
      }),
    );

    expect(note(await week())).toMatchObject({ href: "/plan/2027-01-11" });
    expect(await week({ week: "2027-01-11" })).not.toContain("Thaw");
    expect(await week({ week: "2026-12-28" })).not.toContain("Thaw");
  });
});

/** What the Week hands the cards that can be dragged. */
function cardsIn(node: ReactNode): ComponentProps<typeof Nights>["nights"] {
  return Children.toArray(node).flatMap((child) => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return [];
    return child.type === Nights
      ? (child.props as ComponentProps<typeof Nights>).nights
      : cardsIn(child.props.children);
  });
}

describe("moving", () => {
  it("gives dragged cards what a move needs to be let through", async () => {
    plan(TODAY, save("Moon Toast"));
    planNight(db(), LATER, { kind: "leftovers" });
    const nights = cardsIn(
      await Week({
        params: Promise.resolve({}),
        searchParams: Promise.resolve({}),
      }),
    );
    const night = (date: string) => nights.find((one) => one.date === date)!;

    expect(moveNight(db(), night(TODAY), night(LATER), TODAY)).toBe("saved");
  });

  it("is offered for anything planned, and not an open night", async () => {
    expect(await night(LATER)).not.toContain("Move to another night");

    planNight(db(), LATER, { kind: "eating-out" });

    expect(await night(LATER)).toContain("Move to another night");
  });

  it("lists this week and the next from today, without fixed nights", async () => {
    plan(LATER, save("Comet Stew"));
    planNight(db(), "2027-01-08", { kind: "leftovers" });
    setLocked(db(), "2027-01-09", true);
    recordActual(db(), "2027-01-10", { kind: "ate-out" });

    const html = await night(LATER);
    const offered = targets(html);

    expect(offered.slice(0, 3)).toEqual([
      "Wednesday, January 6 Open",
      "Friday, January 8 Swap with Leftovers",
      "Monday, January 11 Open",
    ]);
    // Two this week and all seven of the next.
    expect(offered).toHaveLength(9);
    expect(offered.at(-1)).toBe("Sunday, January 17 Open");
    expect(html).toContain('value="2027-01-08 leftovers"');
  });

  it("says when there's nowhere to go", async () => {
    // The last night that can be planned, with the rest of its week locked.
    planNight(db(), "2100-12-31", { kind: "leftovers" });
    for (const day of [27, 28, 29, 30]) {
      setLocked(db(), `2100-12-${day}`, true);
    }
    vi.setSystemTime(new Date("2100-12-31T18:00:00Z"));

    expect(text(await night("2100-12-31"))).toContain(
      "There’s no night to move it to.",
    );
  });

  it("says what moved, naming a night in another week by date", async () => {
    plan(LATER, save("Comet Stew"));
    planNight(db(), "2027-01-08", { kind: "leftovers" });
    planNight(db(), "2027-01-14", { kind: "eating-out" });

    const said = async (query: Query) => pieces(await week(query));

    expect(await said({ saved: LATER, from: "2027-01-08" })).toContain(
      "Thursday: Comet Stew. Friday: leftovers.",
    );
    expect(await said({ saved: LATER, from: TODAY })).toContain(
      "Thursday: Comet Stew.",
    );
    expect(
      await said({ week: "2027-01-14", saved: "2027-01-14", from: LATER }),
    ).toContain("Thursday: eating out. Thursday, January 7: Comet Stew.");
  });

  it("says a night that was left is open", async () => {
    planNight(db(), LATER, { kind: "leftovers" });
    db().insert(nights).values({ date: TODAY }).run();

    expect(pieces(await week({ saved: LATER, from: TODAY }))).toContain(
      "Thursday: leftovers. Wednesday is open again.",
    );
  });

  it.each([
    ["move-stale", "These nights changed since this page was opened"],
    ["move-fixed", "One of those nights can’t be changed"],
  ])("says why nothing moved: %s", async (did, words) => {
    expect(text(await night(LATER, { did }))).toContain(words);
    expect(text(await week({ did }))).toContain(words);
  });

  it("puts a grip only on cards that can be picked up", async () => {
    const id = save("Moon Toast");
    for (const date of [PAST, TODAY, LATER]) plan(date, id);
    setLocked(db(), LATER, true);

    const grips = cards(await week()).map((card) => card.includes("data-grip"));

    expect(grips).toEqual([false, false, true, false, false, false, false]);
  });
});

describe("a locked night", () => {
  it.each([
    ["planned", () => plan(LATER, save("Moon Toast")), "Moon Toast"],
    ["open", () => {}, "Nothing planned"],
  ])("when %s, offers only to unlock or mark it", async (_, fill, shown) => {
    fill();
    setLocked(db(), LATER, true);

    const html = await night(LATER);
    const [, , , later] = cards(await week());

    expect(pieces(html)).toContain("This night is locked.");
    expect(html).toContain("Unlock this night");
    expect(html).toContain("Special night");
    expect(html).not.toMatch(/name="(kind|recipe|to|was)"/);
    expect(text(later)).toContain(shown);
    expect(later).toContain('aria-label="Locked"');
    expect(later).toContain(`href="/plan/${LATER}"`);
  });

  it.each([
    ["lock", true, "Locked. It stays as it is until you unlock it."],
    ["lock", false, "Unlocked."],
  ])("says what was done: %s %s", async (did, locked, words) => {
    setLocked(db(), LATER, locked);

    expect(pieces(await night(LATER, { did }))).toContain(words);
  });

  it("can't be locked or marked once past or recorded", async () => {
    recordActual(db(), TODAY, { kind: "ate-out" });

    for (const html of [await night(PAST), await night(TODAY)]) {
      expect(html).not.toContain("Lock this night");
      expect(html).not.toContain("Special night");
    }
  });
});

describe("special nights", () => {
  it("offers each badge, with the one it has pressed", async () => {
    const plain = await night(LATER);

    expect(plain).toContain("<details><summary");
    expect(plain.match(/name="badge"/g)).toHaveLength(8);
    expect(plain).not.toContain("Not special");
    expect(plain).not.toContain("busy-night");

    setBadge(db(), LATER, "game-day");
    const marked = await night(LATER);

    expect(marked).toContain('<details open="">');
    expect(marked).toMatch(/value="game-day"[^>]*aria-pressed="true"/);
    expect(marked.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(marked).toContain("Not special");
  });

  it("shows the badge on the card and the page, past ones too", async () => {
    setBadge(db(), PAST, "date-night");
    setBadge(db(), LATER, "busy-night");

    const [, past, , later] = cards(await week());

    expect(past).toContain('aria-label="Date night"');
    // Not offered, so named from its id.
    expect(later).toContain('aria-label="Busy night"');
    expect(await night(PAST)).toContain('aria-label="Date night"');
    expect(await night(PAST)).not.toContain("Special night");
  });

  it("says what was done", async () => {
    setBadge(db(), LATER, "date-night");
    const said = async () => pieces(await night(LATER, { did: "special" }));

    expect(await said()).toContain("Thursday: Date night.");
    setBadge(db(), LATER, null);
    expect(await said()).toContain("Thursday: not special.");
  });
});

describe("start by", () => {
  const LINK = "Set a dinner time to see when to start";

  it("is on the card and the page of a long dinner", async () => {
    plan(LATER, save("Comet Stew", { totalMinutes: 210 }));
    setHousehold(db(), { dinnerTime: "18:30" });

    const [, , , later] = cards(await week());

    expect(text(later)).toContain("Start by 3:00");
    expect(pieces(await night(LATER))).toContain("Start by 3:00");
    expect(await night(LATER)).not.toContain(LINK);
    expect(text(await week())).toContain("Dinner is at 6:30");
    expect(await week()).toContain('href="/settings/dinner-time"');
  });

  it("goes by our version's total time", async () => {
    const id = save("Comet Stew", { totalMinutes: 30 });
    plan(LATER, id);
    setHousehold(db(), { dinnerTime: "18:30" });
    addChange(
      db(),
      {
        recipeId: id,
        edit: { op: "set", field: "totalMinutes", value: 90 },
        verdict: "keep",
      },
      NOW,
    );

    expect(text(await week())).toContain("Start by 5:00");
  });

  it("asks for a dinner time when there's none", async () => {
    plan(LATER, save("Comet Stew", { totalMinutes: 210 }));

    expect(text(await week())).toContain("Set a dinner time");
    expect(await week()).not.toContain("Start by");
    expect(await night(LATER)).toContain(LINK);
  });

  it.each([
    ["past", PAST, 210, () => {}],
    ["not long", LATER, 60, () => {}],
    ["without a total time", LATER, 0, () => {}],
    [
      "recorded",
      TODAY,
      210,
      () => recordActual(db(), TODAY, { kind: "ate-out" }),
    ],
  ])(
    "is nothing for a dinner that's %s",
    async (_, date, totalMinutes, fix) => {
      plan(date, save("Comet Stew", { totalMinutes }));
      fix();

      expect(await night(date)).not.toContain(LINK);
      setHousehold(db(), { dinnerTime: "18:30" });
      expect(await week()).not.toContain("Start by");
      expect(await night(date)).not.toContain("Start by");
    },
  );
});

describe("a night's changes once they're the Original", () => {
  it("are still listed, with nothing to answer", async () => {
    const id = save("Moon Toast");
    cookedIt(db(), PAST, id);
    addChange(
      db(),
      {
        recipeId: id,
        nightDate: PAST,
        edit: { op: "add-ingredient", text: "jam" },
        verdict: "keep",
      },
      NOW,
    );
    const asked = async () => {
      const html = await night(PAST);
      return [html.includes("Added “jam”"), html.includes('name="verdict"')];
    };
    expect(await asked()).toEqual([true, true]);

    const seen = originalWas(getRecipe(db(), id)!, getChanges(db(), id));
    makeOriginal(db(), id, JSON.parse(seen));

    expect(await asked()).toEqual([true, false]);
  });
});
