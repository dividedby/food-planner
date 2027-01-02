// The List and "Add something" as they're sent and as their forms post, on a
// temporary database.

import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freezeFromShelf } from "@/app/kitchen/actions";
import FreezeSome from "@/app/kitchen/item/[id]/freeze/page";
import {
  addSomething,
  checkOffFromList,
  clearPassed,
  dropFromPlate,
  putBackFood,
  removeFromExtras,
  undoChecked,
  undoDropped,
} from "@/app/list/actions";
import Add from "@/app/list/add/page";
import List from "@/app/list/page";
import { CHOICES } from "@/lib/allergy/choices";
import { addFoodRule } from "@/lib/db/household";
import {
  changeItem,
  freezeNew,
  listFrozen,
  listItems,
  removeItem,
  stockItem,
} from "@/lib/db/kitchen";
import { addExtra, dropFromList, listExtras, undoStore } from "@/lib/db/list";
import { getNight, planNight, planWas, setLocked } from "@/lib/db/nights";
import { saveRecipe } from "@/lib/db/recipes";
import { kitchenItems, listLines, nights } from "@/lib/db/schema";
import type { Level } from "@/lib/kitchen/items";
import { NOW, testDb } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
  vi.useFakeTimers({ toFake: ["Date"] });
  // A Wednesday.
  vi.setSystemTime(new Date("2027-01-06T18:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const PAST = "2027-01-04";
const TODAY = "2027-01-06";
const FRIDAY = "2027-01-08";
const NEXT = "2027-01-13";

type Query = Record<string, string>;
const list = async (query: Query = {}) =>
  renderToStaticMarkup(
    await List({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(query),
    }),
  );
const addPage = async (query: Query = {}) =>
  renderToStaticMarkup(
    await Add({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(query),
    }),
  );
const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1");

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

/** Where an action sends the browser. */
async function sentTo(action: Promise<unknown>) {
  const digest = await action.then(
    () => "",
    (error: { digest?: string }) => error.digest ?? "",
  );
  return digest.split(";")[2];
}
const queryOf = (path: string): Query =>
  Object.fromEntries(new URL(path, "http://picnic.test").searchParams);

function plan(date: string, title: string, ingredients: string[]) {
  const recipeId = saveRecipe(
    db(),
    {
      title,
      sticker: "bread",
      original: {
        ingredients: ingredients.map((line) => ({ text: line })),
        steps: [],
      },
    },
    NOW,
  );
  planNight(db(), date, { kind: "dinner", recipeId });
  return recipeId;
}

const drop = (date = TODAY, was = planWas(db(), date)) =>
  sentTo(dropFromPlate(date, form({ was })));

describe("the List", () => {
  it("asks for a plan when there's none", async () => {
    const html = await list();

    expect(text(html)).toContain(
      "Plan a dinner and what it needs shows up here.",
    );
    expect(html).toContain('href="/plan"');
    expect(html).toContain('href="/list/add"');
  });

  it("says so when every dinner has everything", async () => {
    stockItem(db(), { place: "fridge", name: "Milk" }, TODAY);
    plan(TODAY, "Comet Stew", ["1 cup milk"]);

    expect(text(await list())).toContain(
      "You have everything for the dinners you’ve planned.",
    );
  });

  it("puts what each dinner needs on its plate", async () => {
    for (const food of CHOICES.allergy) {
      addFoodRule(db(), "allergy", food, NOW);
    }
    stockItem(db(), { place: "pantry", name: "Cumin" }, TODAY);
    const frozen = { quantity: 1, unit: "lb", frozenOn: TODAY };
    freezeNew(db(), { name: "Chicken thighs", ...frozen }, TODAY);
    plan(TODAY, "Comet Stew", [
      "1 cup milk",
      "2 limes",
      "4 chicken thighs",
      "1 tsp cumin",
      "cilantro, optional",
      "2 moon pears",
    ]);
    plan(FRIDAY, "Moon fajitas", ["2 limes"]);
    addExtra(db(), { name: "foil", amount: "1 roll" }, NOW);

    const html = await list();
    const said = text(html);

    expect(html).toContain(`href="/plan/${TODAY}"`);
    for (const words of [
      "Tonight Comet Stew",
      "Friday Moon fajitas",
      "Milk 1 cup",
      "Limes 2",
      "Moon pears check",
      "Limes: 4 in all, for Comet Stew and Moon fajitas.",
      "In the freezer: 1 lb chicken thighs. This needs 4.",
      "Optional: cilantro.",
      "Already have: cumin",
      "Extras",
      "Foil 1 roll",
    ]) {
      expect(said).toContain(words);
    }
    // The same warning as the recipe's row in Recipes.
    expect(said).toMatch(/Comet Stew Drop [^.]*[Mm]ilk/);
    expect(html.indexOf("Extras")).toBeGreaterThan(
      html.indexOf("Moon fajitas"),
    );
  });

  it("heads next week's dinners when both weeks have some", async () => {
    plan(NEXT, "Moon fajitas", ["2 limes"]);
    expect(await list()).not.toContain("Next week");

    plan(TODAY, "Comet Stew", ["1 cup milk"]);
    const said = text(await list());

    expect(said.indexOf("Next week")).toBeGreaterThan(
      said.indexOf("Comet Stew"),
    );
    expect(said.indexOf("Next week")).toBeLessThan(
      said.indexOf("Moon fajitas"),
    );
    expect(said).toContain("Wednesday, January 13");
  });

  it("heads next week's when this week's dinner needs no plate", async () => {
    stockItem(db(), { place: "fridge", name: "Milk" }, TODAY);
    plan(TODAY, "Comet Stew", ["1 cup milk"]);
    plan(NEXT, "Moon fajitas", ["2 limes"]);

    const said = text(await list());

    expect(said).not.toContain("Comet Stew");
    expect(said.indexOf("Next week")).toBeGreaterThan(-1);
    expect(said.indexOf("Next week")).toBeLessThan(
      said.indexOf("Moon fajitas"),
    );
  });

  it.each<[string, string[]]>([
    ["no lines", []],
    ["only headings", ["For the sauce:"]],
  ])("gives a dinner with %s a plate that says so", async (_, lines) => {
    plan(TODAY, "Comet Stew", lines);

    const html = await list();

    expect(text(html)).toContain(
      "Tonight Comet Stew Drop No ingredients are listed for this one.",
    );
    expect(html).toContain('aria-label="Drop Comet Stew"');
    expect(text(html)).not.toContain("You have everything");
  });

  it("has no passed line for a dinner with no ingredients", async () => {
    plan(PAST, "Comet Stew", []);

    expect(text(await list())).not.toContain("passed");
  });

  it("has no Drop on a locked night", async () => {
    plan(TODAY, "Comet Stew", ["1 cup milk"]);
    setLocked(db(), TODAY, true);

    const html = await list();

    expect(text(html)).toContain("Locked");
    expect(html).not.toContain('aria-label="Drop Comet Stew"');
  });

  it("drops a dinner and puts it back", async () => {
    const recipeId = plan(TODAY, "Comet Stew", ["1 cup milk"]);

    const dropped = queryOf(await drop());

    expect(dropped.did).toBe("dropped");
    expect(getNight(db(), TODAY)!.plannedKind).toBeNull();
    const page = await list(dropped);
    expect(text(page)).toContain("Dropped Comet Stew.");
    expect(page).toContain(`value="${dropped.undo}"`);

    const back = queryOf(
      await sentTo(undoDropped(form({ token: dropped.undo }))),
    );

    expect(getNight(db(), TODAY)!.plannedRecipeId).toBe(recipeId);
    expect(text(await list(back))).toContain("Comet Stew is back tonight.");
  });

  it("says why an Undo was refused, or that it's too late", async () => {
    plan(TODAY, "Comet Stew", ["1 cup milk"]);
    const { undo } = queryOf(await drop());
    planNight(db(), TODAY, { kind: "leftovers" });

    const refused = await sentTo(undoDropped(form({ token: undo })));
    expect(text(await list(queryOf(refused)))).toContain(
      "Tonight has been planned or recorded since, so Comet Stew wasn’t put back.",
    );

    // As after a restart.
    const late = await list({ did: "dropped", undo: randomUUID() });
    expect(text(late)).toContain("It’s too late to undo that.");
    expect(late).not.toContain(">Undo<");
  });

  it("refuses a Drop from an old page, and says so", async () => {
    plan(TODAY, "Comet Stew", ["1 cup milk"]);
    const was = planWas(db(), TODAY);
    plan(TODAY, "Moon fajitas", ["2 limes"]);

    const refused = await drop(TODAY, was);

    expect(text(await list(queryOf(refused)))).toContain(
      "This night changed since this page was opened, so nothing was dropped.",
    );
    expect(getNight(db(), TODAY)!.plannedKind).toBe("dinner");
  });

  it("says a dinner has passed, until it's cleared", async () => {
    plan(PAST, "Moon fajitas", ["2 limes"]);

    expect(text(await list())).toContain(
      "Monday’s Moon fajitas have passed. Limes weren’t bought.",
    );

    await sentTo(clearPassed(PAST));
    await sentTo(clearPassed(PAST));

    expect(text(await list())).not.toContain("passed");
  });
});

describe("a forged form", () => {
  const made = () => String(NOW.getTime());
  const bound = (value: unknown) => value as string;

  it.each<[string, (extra: number) => Promise<unknown>]>([
    ["Drop, no day", () => drop("soon", planWas(db(), TODAY))],
    ["Drop, not a day", () => drop(bound([TODAY]), planWas(db(), TODAY))],
    ["Drop, another night", () => drop(FRIDAY, planWas(db(), TODAY))],
    ["Drop, another recipe", () => drop(TODAY, "dinner 999 1")],
    ["Drop, not a dinner", () => drop(TODAY, "open")],
    ["Undo, no token", () => sentTo(undoDropped(form({})))],
    ["Undo, not a token", () => sentTo(undoDropped(form({ token: "x" })))],
    [
      "Undo, a token never given",
      () => sentTo(undoDropped(form({ token: randomUUID() }))),
    ],
    ["Clear, tonight", () => sentTo(clearPassed(TODAY))],
    ["Clear, to come", () => sentTo(clearPassed(FRIDAY))],
    ["Clear, no day", () => sentTo(clearPassed("2026-13-40"))],
    ["Clear, not a day", () => sentTo(clearPassed(bound([PAST])))],
    [
      "Remove, another time",
      (id) => sentTo(removeFromExtras(id, form({ made: "1" }))),
    ],
    [
      "Remove, no id",
      () => sentTo(removeFromExtras(1.5, form({ made: made() }))),
    ],
  ])("changes nothing: %s", async (_, send) => {
    plan(PAST, "Comet Stew", ["1 cup milk"]);
    plan(TODAY, "Moon fajitas", ["2 limes"]);
    plan(FRIDAY, "Moon Toast", ["2 slices bread"]);
    const extra = addExtra(db(), { name: "foil" }, NOW);
    // One that could be put back, were its token known.
    plan("2027-01-09", "Comet Soup", ["1 cup rice"]);
    await drop("2027-01-09");
    const saved = () => [
      db().select().from(nights).all(),
      db().select().from(listLines).all(),
    ];
    const before = saved();

    await send(extra);

    expect(saved()).toEqual(before);
  });
});

describe("Add something", () => {
  const send = (fields: Query) =>
    addSomething({ errors: {}, values: {} }, form(fields));
  const names = () => listExtras(db()).map((line) => line.name);

  it("adds one however often it's sent, and takes the next one", async () => {
    const fields = { what: "limes", amount: "2", token: randomUUID() };

    const first = await send(fields);
    await send(fields);

    expect(first.message).toBe("Limes are on the List.");
    expect(names()).toEqual(["limes"]);

    await send({ ...fields, token: first.token! });

    expect(names()).toEqual(["limes", "limes"]);
  });

  it.each<[Query, Query]>([
    [{ what: " " }, { what: "Type a food first." }],
    [{ what: "x".repeat(81) }, { what: "Keep it to 80 characters." }],
    [
      { what: "foil", amount: "x".repeat(31) },
      { amount: "Keep it to 30 characters." },
    ],
  ])("refuses %j", async (fields, errors) => {
    const answer = await send({ token: randomUUID(), ...fields });

    expect(answer.errors).toEqual(errors);
    expect(names()).toEqual([]);
  });

  it("lists what isn't bought, each with Remove", async () => {
    await send({ what: "moon cheese", amount: "", token: randomUUID() });
    const [extra] = listExtras(db());

    const html = await addPage();
    expect(html).toContain('aria-label="Remove moon cheese"');
    expect(html).toContain("#something-else");

    const made = String(extra.createdAt.getTime());
    await sentTo(removeFromExtras(extra.id, form({ made })));

    expect(names()).toEqual([]);
  });
});

const unescape = (value: string) =>
  value.replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/** What the form holding this button posts, as the page was drawn. */
function formWith(html: string, button: string) {
  const own = html
    .split("<form")
    .map((part) => part.split("</form>")[0])
    .find((part) => part.includes(button))!;
  const data = new FormData();
  for (const [, name, value] of own.matchAll(
    /<input type="hidden" name="([^"$]+)" value="([^"]*)"/g,
  )) {
    data.append(name, unescape(value));
  }
  return data;
}

const labelled = (label: string) => `aria-label="${label}"`;

/** Taps a button on the List, and says where that leads. */
const tap = async (label: string, action = checkOffFromList, html?: string) =>
  queryOf(
    await sentTo(action(formWith(html ?? (await list()), labelled(label)))),
  );

const undo = async (token: string) =>
  queryOf(await sentTo(undoChecked(form({ token }))));

const rows = () =>
  [...listItems(db(), "fridge"), ...listItems(db(), "pantry")].map(
    (row) => `${row.name} ${row.level}`,
  );

function mark(name: string, level: Level) {
  const row = [...listItems(db(), "fridge"), ...listItems(db(), "pantry")].find(
    (item) => item.name === name,
  )!;
  changeItem(db(), row.id, row, { level }, TODAY);
}

describe("checking off", () => {
  it("makes each food a button, with Add all on a dinner's plate", async () => {
    plan(TODAY, "Comet Stew", ["2 limes", "2 moon pears"]);
    addExtra(db(), { name: "foil", amount: "1 roll" }, NOW);

    const html = await list();

    for (const label of [
      "Check off limes, 2",
      "Check off moon pears",
      "Check off foil, 1 roll",
      "Add all for Comet Stew",
    ]) {
      expect(html).toContain(labelled(label));
    }
    expect(html).not.toContain(labelled("Add all for Extras"));
    expect(html).not.toContain("in the basket");
    // With nothing to say, nothing takes focus.
    expect(html).not.toMatch(/autofocus/i);
  });

  it("checks off a tapped food, and counts it in the basket", async () => {
    plan(TODAY, "Comet Stew", ["2 limes", "1 cup milk"]);

    const said = await tap("Check off limes, 2");
    const html = await list(said);

    expect(text(html)).toContain("Limes are in the basket.");
    expect(html).toContain(">Undo<");
    expect(html).toContain('href="?basket=open#basket"');
    expect(html).toContain(labelled("1 in the basket"));
    expect(html).toContain(labelled("Put back limes"));
    expect(text(html)).toContain("In the basket Limes 2 Put back");
    expect(html).not.toContain(labelled("Check off limes, 2"));
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(await list({ basket: "open" })).toMatch(
      /<details id="basket"[^>]* open/,
    );
  });

  it("answers a double tap from the same page as the first one", async () => {
    plan(TODAY, "Comet Stew", ["2 limes"]);
    const html = await list();

    const first = await tap("Check off limes, 2", checkOffFromList, html);
    const second = await tap("Check off limes, 2", checkOffFromList, html);

    expect(second.undo).toBe(first.undo);
    expect(db().select().from(listLines).all()).toHaveLength(1);
  });

  it("adds all, and offers to freeze what's worth it", async () => {
    plan(TODAY, "Comet Stew", ["2 lb chicken thighs", "2 limes"]);
    plan(FRIDAY, "Moon fajitas", ["1 lb ground beef"]);

    const said = await tap("Add all for Comet Stew");
    const html = await list(said);
    const thighs = listItems(db(), "fridge").find((row) =>
      row.name.startsWith("Chicken"),
    )!;

    expect(text(html)).toContain(
      "2 things are in the basket. Chicken thighs: Tonight needs 2 lb.",
    );
    expect(html).toContain(
      `href="/kitchen/item/${thighs.id}/freeze?from=list&amp;undo=${said.undo}"`,
    );
    expect(html).toContain(labelled("Freeze the extra chicken thighs"));
    expect(html).not.toContain(labelled("Freeze the extra limes"));
    expect(html).toContain(labelled("Check off ground beef, 1 lb"));
  });

  it("says what all the dinners need of a food to freeze", async () => {
    plan(TODAY, "Comet Stew", ["1 lb ground beef"]);
    plan(FRIDAY, "Moon fajitas", ["1 lb ground beef"]);

    const said = await tap("Check off ground beef, 1 lb");

    expect(text(await list(said))).toContain(
      "Ground beef is in the basket. Tonight and Friday need 2 lb. Freeze the extra",
    );
  });

  it("takes it back with Undo, and names a row changed since", async () => {
    plan(TODAY, "Comet Stew", ["2 limes", "1 cup milk"]);
    const said = await tap("Add all for Comet Stew");
    mark("Milk", "low");

    const taken = await undo(said.undo);
    const html = await list(taken);

    expect(text(html)).toContain(
      "2 things are out of the basket. Milk changed since, so it was left as it is.",
    );
    expect(html).not.toContain(">Undo<");
    expect(rows()).toEqual(["Milk low"]);
    expect(await undo(said.undo)).toMatchObject({ did: "taken" });
  });

  it.each([
    ["older", "Milk is out of the basket. Limes were"],
    ["newer", "List Limes were"],
  ])(
    "says what's still in the basket by another check-off, the %s undone",
    async (which, start) => {
      plan(TODAY, "Comet Stew", ["2 limes", "1 cup milk"]);
      const first = await tap("Add all for Comet Stew");
      mark("Limes", "out");
      const second = await tap("Check off limes, 2");

      const taken = await undo((which === "older" ? first : second).undo);

      const said = text(await list(taken));
      expect(said).toContain(
        `${start} checked off more than once, so they’re still in the basket.`,
      );
    },
  );

  it.each(["dropped", "planned over"])(
    "doesn't say a food is still in the basket when its dinner was %s",
    async (how) => {
      plan(TODAY, "Comet Stew", ["2 limes"]);
      await tap("Check off limes, 2");
      if (how === "dropped")
        dropFromList(db(), TODAY, planWas(db(), TODAY), TODAY);
      else planNight(db(), TODAY, { kind: "eating-out" });
      addExtra(db(), { name: "limes" }, NOW);
      const extra = await tap("Check off limes");

      const said = text(await list(await undo(extra.undo)));

      expect(said).toContain("Limes are out of the basket.");
      expect(said).not.toContain("still in the basket");
    },
  );

  it.each(["older", "newer"])(
    "names a row changed by hand with another check-off standing, the %s undone",
    async (which) => {
      plan(TODAY, "Comet Stew", ["2 limes"]);
      const first = await tap("Check off limes, 2");
      addExtra(db(), { name: "limes" }, NOW);
      const second = await tap("Check off limes");
      mark("Limes", "out");

      const taken = await undo((which === "older" ? first : second).undo);

      expect(text(await list(taken))).toContain(
        "still in the basket. Limes changed since, so they were left as they are.",
      );
      expect(rows()).toEqual(["Limes out"]);
    },
  );

  it.each(["out", "low"] as const)(
    "doesn't say the kitchen stays when Put back makes it %s",
    async (level) => {
      plan(TODAY, "Comet Stew", ["2 limes"]);
      await tap("Check off limes, 2");
      undoStore(db()).clear();
      mark("Limes", level);
      addExtra(db(), { name: "limes" }, NOW);
      await tap("Check off limes");

      const said = text(await list(await tap("Put back limes", putBackFood)));

      expect(said).toContain("Limes are out of the basket.");
      expect(said).not.toContain("stays as it is");
      expect(rows()).toEqual([`Limes ${level}`]);
    },
  );

  it("puts back from the basket, and says when the kitchen stays", async () => {
    plan(TODAY, "Comet Stew", ["2 limes", "1 cup milk"]);
    await tap("Check off limes, 2");

    const back = await tap("Put back limes", putBackFood);
    expect(text(await list(back))).toContain("Limes are out of the basket.");
    expect(rows()).toEqual([]);

    await tap("Check off milk, 1 cup");
    // As after a restart.
    undoStore(db()).clear();
    const forgotten = await tap("Put back milk", putBackFood);

    expect(text(await list(forgotten))).toContain(
      "Milk is out of the basket. The kitchen stays as it is.",
    );
    expect(rows()).toEqual(["Milk have"]);
  });

  it("says it's too late to undo once forgotten", async () => {
    plan(TODAY, "Comet Stew", ["2 limes"]);
    const said = await tap("Check off limes, 2");
    undoStore(db()).clear();

    const html = await list(said);

    expect(text(html)).toContain("It’s too late to undo that.");
    expect(html).not.toContain(">Undo<");
    expect(await undo(said.undo)).toMatchObject({ did: "late" });
  });

  it.each<[string, () => Promise<unknown>]>([
    ["nothing", () => checkOffFromList(form({}))],
    ["a made-up food", () => checkOffFromList(form({ food: "moon" }))],
    ["a food no dinner needs", () => checkOffFromList(form({ food: "egg" }))],
    [
      "a very long line",
      () => checkOffFromList(form({ line: "x".repeat(81) })),
    ],
    [
      "a made-up Extra",
      () => checkOffFromList(form({ extra: "9", made: "1" })),
    ],
    ["an Undo with no token", () => undoChecked(form({}))],
    ["an Undo never given", () => undoChecked(form({ token: randomUUID() }))],
    ["a Put back of nothing", () => putBackFood(form({}))],
    ["a made-up Put back", () => putBackFood(form({ key: "egg" }))],
  ])("changes nothing for %s", async (_, send) => {
    plan(TODAY, "Comet Stew", ["2 limes"]);
    addExtra(db(), { name: "foil" }, NOW);
    const saved = () => [
      db().select().from(listLines).all(),
      db().select().from(kitchenItems).all(),
    ];
    const before = saved();

    await sentTo(send());

    expect(saved()).toEqual(before);
  });
});

describe("Freeze the extra", () => {
  const freezePage = async (id: number, query: Query) =>
    renderToStaticMarkup(
      await FreezeSome({
        params: Promise.resolve({ id: String(id) }),
        searchParams: Promise.resolve(query),
      }),
    );

  /** Two foods to freeze checked off, and the page for the first. */
  async function offered() {
    plan(TODAY, "Comet Stew", ["2 lb chicken thighs", "1 lb ground beef"]);
    const { undo } = await tap("Add all for Comet Stew");
    const item = listItems(db(), "fridge").find((row) =>
      row.name.startsWith("Chicken"),
    )!;
    return { item, undo, query: { from: "list", undo } };
  }

  /** The page's own form, filled in and sent. */
  async function freeze(id: number, html: string, typed: Query = {}) {
    const data = formWith(html, "Freeze it");
    const fields = { amount: "1", unit: "lb", day: TODAY, left: "have" };
    for (const [name, value] of Object.entries({ ...fields, ...typed })) {
      data.set(name, value);
    }
    return freezeFromShelf(id, { errors: {}, values: {} }, data);
  }

  it("goes back to the List, with the other offers and Undo", async () => {
    const { item, undo, query } = await offered();
    const page = await freezePage(item.id, query);

    expect(page).toContain(
      `href="/list?did=checked&amp;undo=${undo}">Back without freezing`,
    );

    const path = await sentTo(freeze(item.id, page));
    const [frozen] = listFrozen(db());

    expect(queryOf(path)).toMatchObject({
      did: "froze",
      id: String(frozen.id),
      undo,
    });
    const html = await list(queryOf(path));
    expect(text(html)).toContain("Chicken thighs is in the freezer, 1 lb.");
    expect(html).toContain(labelled("Freeze the extra ground beef"));
    expect(html).not.toContain(labelled("Freeze the extra chicken thighs"));
    expect(html).toContain(">Undo<");
  });

  it("leaves a row the freezing changed when undone", async () => {
    const { item, undo: token, query } = await offered();
    const page = await freezePage(item.id, query);
    await sentTo(freeze(item.id, page, { left: "low" }));

    const html = await list(await undo(token));

    expect(text(html)).toContain(
      "Chicken thighs changed since, so they were left as they are.",
    );
    expect(rows()).toEqual(["Chicken thighs low"]);
  });

  it("keeps the way back when the form is wrong", async () => {
    const { item, query } = await offered();
    const page = await freezePage(item.id, query);

    const answer = await freeze(item.id, page, { amount: "" });

    expect(answer.errors).toHaveProperty("amount");
    expect(formWith(page, "Freeze it").get("from")).toBe("list");
    expect(formWith(page, "Freeze it").get("undo")).toBe(query.undo);
  });

  it.each<[string, string, (item: ReturnType<typeof listItems>[0]) => void]>([
    [
      "changed",
      "/kitchen/item/",
      (item) => changeItem(db(), item.id, item, { level: "low" }, TODAY),
    ],
    [
      "out",
      "did=freeze-out",
      (item) => changeItem(db(), item.id, item, { level: "out" }, TODAY),
    ],
    ["gone", "did=freeze-gone", (item) => removeItem(db(), item.id, item)],
  ])("keeps the way back when the food has %s", async (_, to, happen) => {
    const { item, undo, query } = await offered();
    const page = await freezePage(item.id, query);
    happen(item);

    const path = await sentTo(freeze(item.id, page));

    expect(path).toContain(to);
    expect(queryOf(path).undo).toBe(undo);
    expect(listFrozen(db())).toEqual([]);
  });

  it.each<[Level | "gone", string]>([
    ["out", "Chicken thighs is out, so there’s nothing to freeze."],
    ["gone", "Someone removed this, so nothing was saved."],
  ])(
    "sends the page for food that's %s back, and says so",
    async (what, said) => {
      const { item, undo, query } = await offered();
      if (what === "gone") removeItem(db(), item.id, item);
      else changeItem(db(), item.id, item, { level: what }, TODAY);

      const path = await sentTo(freezePage(item.id, query));

      expect(queryOf(path).undo).toBe(undo);
      expect(text(await list(queryOf(path)))).toContain(said);
    },
  );

  it("is as it was for any other `from`", async () => {
    const { item, undo } = await offered();

    const page = await freezePage(item.id, { from: "moon", undo });

    expect(page).toContain(
      `href="/kitchen/item/${item.id}">Back without freezing`,
    );
    expect(formWith(page, "Freeze it").has("from")).toBe(false);
    expect(formWith(page, "Freeze it").has("undo")).toBe(false);
  });
});
