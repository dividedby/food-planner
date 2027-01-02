// The List and "Add something" as they're sent and as their forms post, on a
// temporary database.

import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addSomething,
  clearPassed,
  dropFromPlate,
  removeFromExtras,
  undoDropped,
} from "@/app/list/actions";
import Add from "@/app/list/add/page";
import List from "@/app/list/page";
import { CHOICES } from "@/lib/allergy/choices";
import { addFoodRule } from "@/lib/db/household";
import { freezeNew, stockItem } from "@/lib/db/kitchen";
import { addExtra, listExtras } from "@/lib/db/list";
import { getNight, planNight, planWas, setLocked } from "@/lib/db/nights";
import { saveRecipe } from "@/lib/db/recipes";
import { listLines, nights } from "@/lib/db/schema";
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
