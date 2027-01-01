// The kitchen actions as a form posts them, on a temporary database.

import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addFood,
  addStart,
  freezeFromShelf,
  freezeSomething,
  gotMore,
  remove,
  saveFrozen,
  setDay,
  setLevel,
  usedItAll,
} from "@/app/kitchen/actions";
import {
  changeFrozen,
  freezeNew,
  getFrozen,
  getItem,
  listFrozen,
  listItems,
  stockItem,
  type FrozenItem,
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

const FOUR = { amount: "4", unit: "", day: "2026-01-05" };
const ALREADY = "This was already frozen earlier, so nothing was added.";

const hidden = ({ name, quantity, unit, frozenOn }: FrozenItem) =>
  JSON.stringify({ name, quantity, unit, frozenOn });
const used = (food: FrozenItem) =>
  sentTo(usedItAll(food.id, form({ was: hidden(food) })));

/** Takes the only frozen food out, and maybe gives its id to another. */
async function useUp(reused: boolean) {
  const [food] = listFrozen(db());
  await used(food);
  if (reused) {
    const beef = { name: "beef", quantity: 2, unit: "lb" };
    const day = { frozenOn: "2026-01-05" };
    expect(freezeNew(db(), { ...beef, ...day }, today())).toBe(food.id);
  }
  return listFrozen(db());
}
const GONE = [
  ["it's used up", false],
  ["its id went to another food", true],
] as const;

describe("Freeze some", () => {
  /** The form as one page sends it: the same token and hidden fields. */
  function filled(item: ShelfItem, typed: Record<string, string> = {}) {
    const fields = {
      token: randomUUID(),
      was: was(item),
      ...FOUR,
      left: "have",
      ...typed,
    };
    return () => freezeFromShelf(item.id, EMPTY, form(fields));
  }

  it.each(["have", "low", "out"])(
    "goes to the freezer, leaving the shelf at %s",
    async (left) => {
      const item = stocked("chicken");

      const to = await sentTo(filled(item, { left })());

      const [frozen] = listFrozen(db());
      expect(to).toBe(`/kitchen/freezer?did=froze&id=${frozen.id}`);
      expect(frozen).toMatchObject({ name: "chicken", quantity: 4 });
      expect(now(item)!.level).toBe(left);
    },
  );

  // "Have some" leaves the item as it was, so only the token stops a second.
  it.each(["have", "low"])(
    "freezes once when sent twice with %s left",
    async (left) => {
      const item = stocked("chicken");
      const send = filled(item, { left });

      const first = await sentTo(send());

      expect(await sentTo(send())).toBe(first);
      expect(listFrozen(db())).toHaveLength(1);
    },
  );

  it.each(GONE)(
    "says nothing was added when resent after %s",
    async (_, reused) => {
      const send = filled(stocked("ham"));
      await sentTo(send());
      const left = await useUp(reused);

      // And again: the form is still remembered.
      for (const time of [1, 2]) {
        expect(await sentTo(send()), `resend ${time}`).toBe(
          "/kitchen/freezer?did=already",
        );
      }
      expect(listFrozen(db())).toEqual(left);
    },
  );

  it("freezes again from another page, or with the form edited", async () => {
    const item = stocked("chicken");
    const token = randomUUID();

    await sentTo(filled(item, { token })());
    await sentTo(filled(item, { token, amount: "2" })());
    await sentTo(filled(item)());

    expect(listFrozen(db())).toHaveLength(3);
  });

  it.each([
    ["amount", "", /Type how much/],
    ["amount", "lots", /Type a number/],
    ["amount", "0", /more than zero/],
    ["amount", "1000", /999 or less/],
    ["unit", "stone", /Pick a unit/],
    ["day", "2999-01-01", /hasn’t come yet/],
    ["day", "", /Pick the day/],
    ["left", "plenty", /how much is left/],
  ])("keeps what was typed when %s is %j", async (field, typed, problem) => {
    const item = stocked("chicken");

    const state = await filled(item, { [field]: typed })();

    expect(state.errors).toEqual({ [field]: expect.stringMatching(problem) });
    expect(state.values).toMatchObject({ [field]: typed });
    expect(listFrozen(db())).toEqual([]);
    expect(now(item)).toEqual(item);
  });

  it("goes back to the place when the food is out or gone", async () => {
    const item = stocked("chicken");
    const send = filled(item);
    await level(item, "out");

    expect(await sentTo(send())).toBe(
      `/kitchen/fridge?did=nofreeze&id=${item.id}`,
    );
    await sentTo(remove(item.id, form({ was: was(now(item)!) })));
    expect(await sentTo(send())).toBe("/kitchen/fridge?did=gone");
    expect(listFrozen(db())).toEqual([]);
  });

  it("shows the latest when the food changed since", async () => {
    const item = stocked("chicken");
    await level(item, "low");

    expect(await sentTo(filled(item)())).toBe(
      `/kitchen/item/${item.id}/freeze?did=stale`,
    );
    expect(listFrozen(db())).toEqual([]);
  });
});

describe("Freeze something", () => {
  const typed = (fields: Record<string, string> = {}) => ({
    token: randomUUID(),
    food: "chicken",
    ...FOUR,
    ...fields,
  });
  const send = (fields: Record<string, string>) =>
    freezeSomething(EMPTY, form(fields));

  it("says so, and empties the form for the next one", async () => {
    const state = await send(typed({ unit: "lb", food: "  ground  beef " }));

    expect(state).toMatchObject({
      errors: {},
      values: {},
      message: "Ground beef is in the freezer, 4 lb.",
    });
    expect(listFrozen(db())).toMatchObject([{ name: "ground beef" }]);
  });

  it("says a food it doesn't know won't be counted", async () => {
    expect((await send(typed({ food: "moon pie" }))).message).toBe(
      "Moon pie is in the freezer, 4. Picnic doesn’t know this one yet, so recipes won’t count it.",
    );
  });

  it("adds one row for a form sent twice, and says the same", async () => {
    const fields = typed();

    const first = await send(fields);
    const second = await send(fields);

    expect(second.message).toBe(first.message);
    expect(listFrozen(db())).toHaveLength(1);
  });

  it("gives the amount there is now when resent after a change", async () => {
    const fields = typed({ food: "soup" });
    await send(fields);
    const [row] = listFrozen(db());
    changeFrozen(db(), row.id, row, { ...row, quantity: 1 }, today());

    expect((await send(fields)).message).toMatch(
      /^Soup is in the freezer, 1\./,
    );
    expect(listFrozen(db())).toHaveLength(1);
  });

  it.each(GONE)(
    "says nothing was added when resent after %s",
    async (_, reused) => {
      const fields = typed({ food: "peas" });
      await send(fields);
      const left = await useUp(reused);

      for (const time of [1, 2]) {
        expect((await send(fields)).message, `resend ${time}`).toBe(ALREADY);
      }
      expect(listFrozen(db())).toEqual(left);
    },
  );

  it("adds the same food again with the token it hands back", async () => {
    const fields = typed();
    const { token } = await send(fields);
    // A refused try in between keeps the new token.
    const refused = await send({ ...fields, token: token!, amount: "" });

    await send({ ...fields, token: refused.token! });

    expect(listFrozen(db())).toHaveLength(2);
  });

  it("keeps what was typed and says what's wrong", async () => {
    const fields = typed({ food: " ", amount: "none", day: "2999-01-01" });

    const state = await send(fields);

    expect(Object.keys(state.errors)).toEqual(["amount", "day", "food"]);
    expect(state.values).toMatchObject({ food: " ", amount: "none" });
    expect(listFrozen(db())).toEqual([]);
  });
});

describe("a frozen food's page", () => {
  function frozen() {
    const food = { name: "soup", quantity: 2, unit: "bowl" };
    const day = { frozenOn: "2026-01-05" };
    const id = freezeNew(db(), { ...food, ...day }, today());
    return getFrozen(db(), id)!;
  }
  const save = (food: FrozenItem, fields: Record<string, string> = {}) =>
    saveFrozen(
      food.id,
      EMPTY,
      form({ was: hidden(food), ...FOUR, unit: "cup", ...fields }),
    );

  it("saves what was changed", async () => {
    const food = frozen();

    const to = await sentTo(save(food, { amount: "1 1/2" }));

    expect(to).toBe(`/kitchen/freezer/${food.id}?did=saved`);
    expect(getFrozen(db(), food.id)).toMatchObject({
      quantity: 1.5,
      unit: "cup",
    });
  });

  it("keeps what was typed when it's wrong", async () => {
    const food = frozen();

    const state = await save(food, { amount: "0" });

    expect(state.errors.amount).toBeDefined();
    expect(state.values.amount).toBe("0");
    expect(getFrozen(db(), food.id)).toEqual(food);
  });

  it("refuses a save or a Used it all over someone else's change", async () => {
    const old = frozen();
    await sentTo(save(old));
    const stale = `/kitchen/freezer/${old.id}?did=stale`;

    expect(await sentTo(save(old, { amount: "9" }))).toBe(stale);
    expect(await used(old)).toBe(stale);
    expect(getFrozen(db(), old.id)).toMatchObject({ quantity: 4 });
  });

  it("says it's used up, also when tapped twice, then gone", async () => {
    const food = frozen();
    const done = `/kitchen/freezer?did=used&id=${food.id}`;

    expect(await used(food)).toBe(done);
    expect(await used(food)).toBe(done);
    expect(await sentTo(save(food))).toBe("/kitchen/freezer?did=gone");
  });

  it("says it's used up when its id has gone to another food", async () => {
    const food = frozen();
    await used(food);
    const peas = { name: "peas", quantity: 1, unit: null };
    const day = { frozenOn: "2026-01-05" };
    expect(freezeNew(db(), { ...peas, ...day }, today())).toBe(food.id);

    // No id: the page would have that food to answer for.
    expect(await used(food)).toBe("/kitchen/freezer?did=used");
    expect(listFrozen(db())).toMatchObject([{ name: "peas" }]);
  });

  it.each(["", "{", "null", '{"name":"soup","quantity":"2"}'])(
    "does nothing for a form that says %j was there",
    async (sent) => {
      const food = frozen();

      const to = await sentTo(usedItAll(food.id, form({ was: sent })));

      expect(to).toBe("/kitchen/freezer");
      expect(getFrozen(db(), food.id)).toEqual(food);
    },
  );
});
