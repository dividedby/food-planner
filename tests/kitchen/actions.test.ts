// The kitchen actions as a form posts them, on a temporary database.

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addFood,
  addStart,
  gotMore,
  remove,
  setDay,
  setLevel,
} from "@/app/kitchen/actions";
import {
  getItem,
  listItems,
  stockItem,
  type ShelfItem,
} from "@/lib/db/kitchen";
import { START } from "@/lib/kitchen/start";
import { today } from "@/lib/today";
import { testDb } from "../db/helpers";

// Only works inside a request.
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
});

const EMPTY = { errors: {}, values: {} };

function form(fields: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const one of [value].flat()) data.append(name, one);
  }
  return data;
}

const add = (food: string, place = "fridge") =>
  addFood(EMPTY, form({ food, place }));

/** Where an action sends the browser. */
async function sentTo(action: Promise<unknown>) {
  const digest = await action.then(
    () => "",
    (error: { digest?: string }) => error.digest ?? "",
  );
  return digest.split(";")[2];
}

function stocked(name = "milk") {
  const { id } = stockItem(db(), { place: "fridge", name }, today());
  return getItem(db(), id)!;
}

/** The hidden field of a form filled in while the item looked like this. */
const was = ({ place, name, level, useBy, useBySetByHand }: ShelfItem) =>
  JSON.stringify({ place, name, level, useBy, useBySetByHand });
const level = (item: ShelfItem, next: string) =>
  sentTo(setLevel(item.id, form({ was: was(item), level: next })));
const day = (item: ShelfItem, typed: string, button = "save") =>
  sentTo(setDay(item.id, form({ was: was(item), day: typed, do: button })));
const now = (item: ShelfItem) => getItem(db(), item.id);

describe("adding a food", () => {
  it("adds it, says so by name, and keeps only the place", async () => {
    const state = await add("  Milk ");

    expect(state).toMatchObject({ errors: {}, values: { place: "fridge" } });
    expect(state.message).toMatch(/^Milk is in the fridge, by /);
    expect(listItems(db(), "fridge")).toMatchObject([
      { name: "Milk", level: "have" },
    ]);
  });

  it("restocks one already there instead of adding another", async () => {
    const item = stocked("milk");
    await level(item, "low");

    const state = await add("Milk");

    expect(state.message).toBe(
      "Milk was already in the fridge. It’s marked as restocked.",
    );
    expect(listItems(db(), "fridge")).toMatchObject([{ level: "have" }]);
  });

  it("doesn't call a run out food already there", async () => {
    await level(stocked("milk"), "out");

    expect((await add("milk")).message).toMatch(/^Milk is in the fridge/);
  });

  it("adds a food it doesn't know, and says recipes won't count it", async () => {
    const state = await add("moon cheese wheels", "pantry");

    expect(state.message).toBe(
      "Moon cheese wheels is in the pantry. Picnic doesn’t know this one yet, so recipes won’t count it.",
    );
    expect(listItems(db(), "pantry")).toHaveLength(1);
  });

  it.each([
    ["  ", "fridge", { food: "Type a food first." }],
    ["\u200b", "fridge", { food: "Type a food first." }],
    ["a".repeat(81), "fridge", { food: "Keep it to 80 characters." }],
    ["milk", "freezer", { place: "Pick Fridge or Pantry." }],
    ["milk", "", { place: "Pick Fridge or Pantry." }],
  ])("keeps %j for %j typed and saves nothing", async (food, place, errors) => {
    const state = await add(food, place);

    expect(state).toEqual({ errors, values: { food, place } });
    expect(listItems(db(), "fridge")).toEqual([]);
  });
});

describe("the level buttons", () => {
  it("stays on the food for Low and Have it, and leaves for Out", async () => {
    const item = stocked();

    expect(await level(item, "low")).toBe(`/kitchen/item/${item.id}?did=low`);
    expect(await level(now(item)!, "have")).toBe(
      `/kitchen/item/${item.id}?did=have`,
    );
    expect(await level(now(item)!, "out")).toBe(
      `/kitchen/fridge?did=out&id=${item.id}`,
    );
    expect(now(item)!.level).toBe("out");
  });

  it("restocks from the Run out list, also when tapped twice", async () => {
    const item = stocked();
    await level(item, "out");
    const ranOut = now(item)!;
    const tap = () => sentTo(gotMore(item.id, form({ was: was(ranOut) })));

    expect(await tap()).toBe(`/kitchen/fridge?did=have&id=${item.id}`);
    expect(await tap()).toBe(`/kitchen/fridge?did=have&id=${item.id}`);
    expect(now(item)!.level).toBe("have");
  });

  it.each(["", "{", "null", '{"place":"freezer"}'])(
    "saves nothing from a form that says %j was there",
    async (sent) => {
      const item = stocked();

      const to = await sentTo(
        setLevel(item.id, form({ was: sent, level: "out" })),
      );

      expect(to).toBe("/kitchen");
      expect(now(item)).toEqual(item);
    },
  );

  it("refuses a level it doesn't know", async () => {
    const item = stocked();

    expect(await level(item, "plenty")).toBe("/kitchen");
    expect(now(item)).toEqual(item);
  });
});

describe("the use-by day", () => {
  it("saves a day, and clears it", async () => {
    const item = stocked();
    const saved = `/kitchen/item/${item.id}?did=day`;

    expect(await day(item, "2031-02-03")).toBe(saved);
    expect(now(item)).toMatchObject({
      useBy: "2031-02-03",
      useBySetByHand: true,
    });
    expect(await day(now(item)!, "2031-02-03", "clear")).toBe(saved);
    expect(now(item)).toMatchObject({ useBy: null, useBySetByHand: true });
  });

  it.each(["2000-01-01", "2100-12-31"])("takes %j", async (typed) => {
    const item = stocked();

    await day(item, typed);

    expect(now(item)!.useBy).toBe(typed);
  });

  it.each([
    "",
    "2031-02-30",
    "soon",
    "0001-01-01",
    "1999-12-31",
    "2101-01-01",
    "9999-12-31",
  ])("refuses %j", async (typed) => {
    const item = stocked();

    expect(await day(item, typed)).toBe(`/kitchen/item/${item.id}?did=badday`);
    expect(now(item)).toEqual(item);
  });
});

describe("a form that's out of date", () => {
  it("saves nothing over someone else's change", async () => {
    const old = stocked();
    await level(old, "low");
    const stale = `/kitchen/item/${old.id}?did=stale`;

    expect(await level(old, "out")).toBe(stale);
    expect(await day(old, "2031-02-03")).toBe(stale);
    expect(await sentTo(remove(old.id, form({ was: was(old) })))).toBe(stale);
    expect(now(old)!.level).toBe("low");
  });

  it("goes back to the place when the food is gone", async () => {
    const old = stocked();
    await sentTo(remove(old.id, form({ was: was(old) })));
    const gone = "/kitchen/fridge?did=gone";

    expect(await level(old, "low")).toBe(gone);
    expect(await day(old, "2031-02-03")).toBe(gone);
    expect(await day(old, "")).toBe(gone);
    expect(listItems(db(), "fridge")).toEqual([]);
  });
});

it("says a food is removed when Remove is sent twice", async () => {
  const item = stocked();
  const tap = () => sentTo(remove(item.id, form({ was: was(item) })));
  const removed = `/kitchen/fridge?did=removed&id=${item.id}`;

  expect(await tap()).toBe(removed);
  expect(await tap()).toBe(removed);
});

it("removes a food", async () => {
  const item = stocked();

  expect(await sentTo(remove(item.id, form({ was: was(item) })))).toBe(
    `/kitchen/fridge?did=removed&id=${item.id}`,
  );
  expect(now(item)).toBeUndefined();
});

describe("filling the kitchen", () => {
  const send = (fields: Record<string, string[]>) =>
    sentTo(addStart(form(fields)));
  const all = { fridge: [...START.fridge], pantry: [...START.pantry] };
  const count = START.fridge.length + START.pantry.length;

  it("adds each ticked food once, however often it's sent", async () => {
    expect(await send(all)).toBe(`/kitchen?added=${count}`);
    const first = listItems(db(), "fridge");

    expect(await send(all)).toBe("/kitchen?added=0");
    expect(listItems(db(), "fridge")).toEqual(first);
    expect(first).toHaveLength(START.fridge.length);
    expect(listItems(db(), "pantry")).toHaveLength(START.pantry.length);
  });

  it("leaves a low food low, and restocks a run out one", async () => {
    const low = stocked("milk");
    await level(low, "low");
    const out = stocked("eggs");
    await level(out, "out");

    expect(await send({ fridge: ["milk", "egg"] })).toBe("/kitchen?added=1");
    expect(now(low)!.level).toBe("low");
    expect(now(out)!.level).toBe("have");
  });

  it("refuses foods that aren't offered there", async () => {
    const to = await send({ fridge: ["moon-pear", "flour"], pantry: ["rice"] });

    expect(to).toBe("/kitchen?added=1");
    expect(listItems(db(), "fridge")).toEqual([]);
    expect(listItems(db(), "pantry")).toMatchObject([{ name: "Rice" }]);
  });

  it.each([[{}], [{ fridge: ["moon-pear"] }], [{ freezer: ["milk"] }]])(
    "says nothing was ticked for %j",
    async (fields) => {
      expect(await send(fields)).toBe("/kitchen/start?did=none");
      expect(listItems(db(), "fridge")).toEqual([]);
    },
  );
});
