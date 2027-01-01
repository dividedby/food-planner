// The kitchen pages as they're sent, on a temporary database.

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Open from "@/app/kitchen/[place]/page";
import ItemPage from "@/app/kitchen/item/[id]/page";
import Kitchen from "@/app/kitchen/page";
import Start from "@/app/kitchen/start/page";
import { changeItem, getItem, stockItem } from "@/lib/db/kitchen";
import type { Place } from "@/lib/kitchen/items";
import { today } from "@/lib/today";
import { testDb } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// The doors need the app's router, which only a running app has.
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {} }),
}));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
});

type Query = Record<string, string>;
const query = (values: Query) => Promise.resolve(values);

const kitchen = async (values: Query = {}) =>
  renderToStaticMarkup(
    await Kitchen({ params: query({}), searchParams: query(values) }),
  );
const open = async (place: string, values: Query = {}) =>
  renderToStaticMarkup(
    await Open({
      params: Promise.resolve({ place }),
      searchParams: query(values),
    }),
  );
const food = async (id: number, values: Query = {}) =>
  renderToStaticMarkup(
    await ItemPage({
      params: Promise.resolve({ id: String(id) }),
      searchParams: query(values),
    }),
  );

const text = (html: string) => html.replace(/<[^>]*>/g, " ");

function stock(name: string, useBy?: string | null, place: Place = "fridge") {
  const { id } = stockItem(db(), { place, name }, today());
  if (useBy !== undefined) {
    changeItem(db(), id, getItem(db(), id)!, { useBy }, today());
  }
  return id;
}
const runOut = (id: number) =>
  changeItem(db(), id, getItem(db(), id)!, { level: "out" }, today());

describe("the closed kitchen", () => {
  const useSoon = (html: string) =>
    /<section[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1];

  it("lists what to use soon, soonest first, and hides when nothing is", async () => {
    stock("moonroot", "2099-01-01");
    expect(useSoon(await kitchen())).toBeUndefined();

    stock("comet jam", today(), "pantry");
    stock("star paste", "2020-01-01");

    const soon = text(useSoon(await kitchen())!);
    expect(soon.indexOf("Star paste")).toBeLessThan(soon.indexOf("Comet jam"));
    expect(soon).toContain("By today, in the pantry");
    expect(soon).not.toContain("Moonroot");
    expect(soon).not.toContain("more");
  });

  it("folds away all but six", async () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) stock(`moon ${n}`, today());

    const [shown, rest] = useSoon(await kitchen())!.split("<details>");

    expect(shown.match(/<li>/g)).toHaveLength(6);
    expect(rest).toContain("and 2 more");
    expect(rest.match(/<li>/g)).toHaveLength(2);
  });

  it("links the fridge and pantry doors, and not the freezer", async () => {
    const html = await kitchen();

    expect(html).toContain('href="/kitchen/fridge"');
    expect(html).toContain('href="/kitchen/pantry"');
    expect(html).toContain("Freezer<small>soon</small>");
    expect(html).not.toContain("/kitchen/freezer");
    expect(html).not.toMatch(/<button[^>]*>(?:(?!<\/button>)[\s\S])*Freezer/);
  });

  it("offers to fill an empty kitchen before anything else", async () => {
    const before = await kitchen();
    stock("milk");
    const after = await kitchen();

    expect(before.indexOf("/kitchen/start")).toBeLessThan(
      before.indexOf("/kitchen/add"),
    );
    expect(before).toContain("Fill your kitchen");
    expect(after).not.toContain("Fill your kitchen");
    expect(after.indexOf("/kitchen/start")).toBeGreaterThan(
      after.indexOf("/kitchen/add"),
    );
  });

  it.each(["<b>9</b>", "999", "-1"])(
    "doesn't echo %j as a count",
    async (added) => {
      expect(await kitchen({ added })).not.toContain("Added <");
      expect(text(await kitchen({ added }))).not.toContain(added);
    },
  );
});

describe("an open place", () => {
  it("shelves what's there, with run out food listed apart", async () => {
    const low = stock("milk", null);
    changeItem(db(), low, getItem(db(), low)!, { level: "low" }, today());
    const out = stock("butter");
    expect(await open("fridge")).not.toContain("Run out");
    runOut(out);

    const html = await open("fridge");
    const [shelves, ranOut] = html.split("<details");

    expect(text(shelves)).toMatch(/Milk\s+Low/);
    expect(shelves).not.toContain("Butter");
    expect(text(ranOut)).toContain("Run out (1)");
    expect(text(ranOut)).toContain("Got more");
    expect(ranOut).not.toMatch(/^[^>]*\sopen/);
  });

  it("says when there's nothing on the shelves", async () => {
    expect(await open("pantry")).toContain("Room for plenty.");
  });

  it("names a food in a message from its row, never the address", async () => {
    const id = stock("milk", "2099-01-05");

    const said = await open("fridge", { did: "have", id: String(id) });
    const made = await open("fridge", { did: "Moonroot", id: "Moonroot" });

    expect(said).toContain("Milk is in the fridge, by Jan 5, 2099");
    expect(made).not.toContain("Moonroot");
  });

  it.each(["out", "low"])("doesn't claim %s when it isn't so", async (did) => {
    const id = stock("milk");

    const html = await open("fridge", { did, id: String(id) });

    expect(html).not.toMatch(/Milk is (out|marked)/);
  });

  it("doesn't claim a food still there was removed", async () => {
    const id = stock("milk");

    const html = await open("fridge", { did: "removed", id: String(id) });

    expect(html).not.toContain("Removed");
  });

  it("isn't there for the freezer", async () => {
    await expect(open("freezer")).rejects.toThrow();
  });
});

describe("a food's page", () => {
  it("marks the level, and says whose the day is", async () => {
    const id = stock("milk");
    const guessed = await food(id);
    changeItem(db(), id, getItem(db(), id)!, { useBy: "2099-01-05" }, today());
    const set = await food(id);

    expect(guessed).toMatch(/value="have" aria-pressed="true"/);
    expect(guessed).toContain("Our guess.");
    expect(set).toContain("You set this.");
    expect(set).toContain('value="2099-01-05"');
  });

  it("has no use-by while out", async () => {
    const id = stock("milk");
    runOut(id);

    const html = await food(id);

    expect(html).toMatch(/value="out" aria-pressed="true"/);
    expect(html).not.toContain('type="date"');
  });

  it("isn't there once removed", async () => {
    await expect(food(999)).rejects.toThrow();
  });
});

describe("filling the kitchen", () => {
  it("has no tickbox for what's in, and one for what ran out", async () => {
    stock("milk");
    runOut(stock("butter"));

    const html = renderToStaticMarkup(
      await Start({ params: query({}), searchParams: query({}) }),
    );

    expect(html).not.toContain('value="milk"');
    expect(html).toContain('value="butter"');
    expect(text(html)).toContain("already in");
  });
});
