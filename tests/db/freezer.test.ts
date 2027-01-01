import { describe, expect, it } from "vitest";
import {
  addItem,
  changeFrozen,
  changeItem,
  freezeNew,
  freezeSome,
  getFrozen,
  getItem,
  listFrozen,
  removeItem,
  stockItem,
  useAllFrozen,
  type Was,
  type WasFrozen,
} from "@/lib/db/kitchen";
import { kitchenItems } from "@/lib/db/schema";
import type { Level, Place } from "@/lib/kitchen/items";
import { testDb, TODAY } from "./helpers";

const db = testDb();

const HAND = "2027-01-20";
const FOUR = { quantity: 4, unit: null, frozenOn: "2026-12-28" } as const;

const rows = () => db().select().from(kitchenItems).all();
const stock = (name = "chicken", place: Place = "fridge") =>
  stockItem(db(), { place, name }, TODAY).id;
const item = (id: number) => getItem(db(), id)!;
const level = (id: number, to: Level) =>
  changeItem(db(), id, item(id), { level: to }, TODAY);
const some = (
  id: number,
  was: Was = item(id),
  left: Level = "low",
  next: object = {},
) => freezeSome(db(), id, was, { ...FOUR, left, ...next }, TODAY);
const add = (name: string, next: object = {}) =>
  freezeNew(db(), { name, ...FOUR, ...next }, TODAY);
const frozen = (id: number) => getFrozen(db(), id)!;
const change = (id: number, next: object, was: WasFrozen = frozen(id)) =>
  changeFrozen(db(), id, was, { ...FOUR, ...next }, TODAY);

const BAD = [
  ["no amount", { quantity: 0 }],
  ["less than nothing", { quantity: -1 }],
  ["too little", { quantity: 0.009 }],
  ["too much", { quantity: 1000 }],
  ["not a number", { quantity: NaN }],
  ["a unit it doesn't know", { unit: "stone" }],
  ["a day to come", { frozenOn: "2027-01-01" }],
  ["a day before 2000", { frozenOn: "1999-12-31" }],
  ["a day that doesn't exist", { frozenOn: "2026-02-30" }],
] as const;

describe("freezeSome", () => {
  it.each(["have", "low", "out"] as const)(
    "adds a freezer row and leaves the shelf at %s, its day as it was",
    (left) => {
      const id = stock();
      changeItem(db(), id, item(id), { useBy: HAND }, TODAY);

      const result = some(id, item(id), left);

      expect(result).toEqual({ saved: "saved", id: expect.any(Number) });
      expect(frozen((result as { id: number }).id)).toEqual({
        id: (result as { id: number }).id,
        name: "chicken",
        ...FOUR,
      });
      expect(item(id)).toMatchObject({
        level: left,
        useBy: HAND,
        useBySetByHand: true,
      });
    },
  );

  it("takes from the pantry too, as another row each time", () => {
    const id = stock("bread", "pantry");

    some(id, item(id), "have");
    some(id, item(id), "have");

    expect(listFrozen(db())).toMatchObject([
      { name: "bread" },
      { name: "bread" },
    ]);
  });

  it("refuses a form that is out of date, writing nothing", () => {
    const id = stock();
    const old = item(id);
    level(id, "low");
    const now = rows();

    expect(some(id, old)).toEqual({ saved: "stale" });
    expect(rows()).toEqual(now);
  });

  it("has nothing to take from a removed item, or one that took its id", () => {
    const id = stock();
    const old = item(id);
    removeItem(db(), id, old);
    expect(some(id, old)).toEqual({ saved: "gone" });

    expect(stock("moon pear")).toBe(id);
    const now = rows();

    expect(some(id, old)).toEqual({ saved: "gone" });
    expect(rows()).toEqual(now);
  });

  it.each([
    ["shown as out", false],
    ["run out since the page was opened", true],
  ])("has nothing to take from food %s", (_, since) => {
    const id = stock();
    const old = item(id);
    level(id, "out");
    const now = rows();

    expect(some(id, since ? old : item(id))).toEqual({ saved: "gone" });
    expect(rows()).toEqual(now);
  });

  it("never takes from a freezer row", () => {
    const id = add("chicken");
    const now = rows();
    // As a made-up form might send it.
    const was = { ...now[0] } as Was;

    expect(some(id, was)).toEqual({ saved: "gone" });
    expect(rows()).toEqual(now);
  });

  it.each(BAD)("refuses %s, writing nothing", (_, next) => {
    const id = stock();
    const now = rows();

    expect(() => some(id, item(id), "low", next)).toThrow();
    expect(rows()).toEqual(now);
  });
});

describe("freezeNew", () => {
  it("keeps every freezing apart, even of one food on one day", () => {
    expect(add("chicken")).not.toBe(add("chicken"));
    expect(listFrozen(db())).toHaveLength(2);
    expect(rows()[0]).toMatchObject({
      place: "freezer",
      level: null,
      useBy: null,
    });
  });

  it("tidies the name", () => {
    expect(frozen(add("  moon   pear ")).name).toBe("moon pear");
  });

  it.each([...BAD, ["no name", { name: " \u200b " }]] as const)(
    "refuses %s",
    (_, next) => {
      expect(() => add("peas", next)).toThrow();
      expect(rows()).toEqual([]);
    },
  );
});

describe("reading the freezer", () => {
  it("lists oldest first, then by name, and nothing off the shelves", () => {
    stock("milk");
    add("peas", { frozenOn: "2026-12-20" });
    add("chili", { frozenOn: "2026-12-20" });
    add("soup", { frozenOn: "2026-11-01" });

    expect(listFrozen(db()).map((food) => food.name)).toEqual([
      "soup",
      "chili",
      "peas",
    ]);
  });

  it("treats a fridge item as gone", () => {
    const id = stock("milk");
    const was = { name: "milk", ...FOUR };
    const now = rows();

    expect(getFrozen(db(), id)).toBeUndefined();
    expect(change(id, { quantity: 2 }, was)).toBe("gone");
    expect(useAllFrozen(db(), id, was)).toBe("gone");
    expect(rows()).toEqual(now);
  });
});

describe("changing frozen food", () => {
  it("saves another amount, unit and day, also when sent twice", () => {
    const id = add("soup");
    const old = frozen(id);
    const next = { quantity: 1.5, unit: "cup", frozenOn: "2026-12-01" };

    expect(change(id, next, old)).toBe("saved");
    expect(change(id, next, old)).toBe("saved");
    expect(frozen(id)).toEqual({ id, name: "soup", ...next });
  });

  it.each([
    ["amount", { quantity: 3 }],
    ["unit", { unit: "bag" }],
    ["day", { frozenOn: "2026-12-01" }],
  ])("refuses a form showing an old %s", (_, other) => {
    const id = add("soup");
    const old = frozen(id);
    change(id, other);
    const now = rows();

    expect(change(id, { quantity: 9 }, old)).toBe("stale");
    expect(useAllFrozen(db(), id, old)).toBe("stale");
    expect(rows()).toEqual(now);
  });

  it("uses it all once", () => {
    const id = add("soup");
    const old = frozen(id);

    expect(useAllFrozen(db(), id, old)).toBe("saved");
    expect(rows()).toEqual([]);
    expect(useAllFrozen(db(), id, old)).toBe("gone");
    expect(change(id, { quantity: 2 }, old)).toBe("gone");
  });

  it("leaves another food that took a removed id", () => {
    const id = add("soup");
    const old = frozen(id);
    useAllFrozen(db(), id, old);
    expect(add("peas")).toBe(id);
    const now = rows();

    expect(change(id, { quantity: 2 }, old)).toBe("gone");
    expect(useAllFrozen(db(), id, old)).toBe("gone");
    expect(rows()).toEqual(now);
  });

  it.each(BAD)("refuses %s, writing nothing", (_, next) => {
    const id = add("soup");
    const now = rows();

    expect(() => change(id, next)).toThrow();
    expect(rows()).toEqual(now);
  });

  it("reads a row added straight to the database", () => {
    const id = addItem(db(), {
      place: "freezer",
      name: "milk",
      frozenQuantity: 4,
      frozenOn: "2026-12-01",
    });

    expect(frozen(id)).toMatchObject({ quantity: 4, unit: null });
  });
});
