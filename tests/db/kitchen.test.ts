import { describe, expect, it } from "vitest";
import {
  addItem,
  changeItem,
  getItem,
  listItems,
  removeItem,
  stockItem,
  type Was,
} from "@/lib/db/kitchen";
import { kitchenItems } from "@/lib/db/schema";
import type { Level, Place } from "@/lib/kitchen/items";
import { testDb, TODAY } from "./helpers";

const db = testDb();

const frozen = {
  place: "freezer",
  name: "milk",
  frozenQuantity: 4,
  frozenUnit: "cups",
  frozenOn: "2026-12-01",
} as const;
const chilled = { place: "fridge", name: "milk", level: "have" } as const;

/** What the guess for milk in the fridge comes to, today and a week on. */
const GUESS = "2027-01-05";
const LATER = "2027-01-07";
const LATER_GUESS = "2027-01-12";
const HAND = "2027-01-20";

const rows = () => db().select().from(kitchenItems).all();
const stock = (name: string, place: Place = "fridge", today = TODAY) =>
  stockItem(db(), { place, name }, today);
const item = (id: number) => getItem(db(), id)!;
const level = (id: number, to: Level, was: Was = item(id), today = TODAY) =>
  changeItem(db(), id, was, { level: to }, today);
const day = (id: number, useBy: string | null, was: Was = item(id)) =>
  changeItem(db(), id, was, { useBy }, TODAY);

describe("the database", () => {
  it.each([
    ["frozen food with no amount", { ...frozen, frozenQuantity: null }],
    ["frozen food with nothing left", { ...frozen, frozenQuantity: 0 }],
    ["frozen food with no day", { ...frozen, frozenOn: null }],
    ["frozen food with a level", { ...frozen, level: "have" }],
    ["frozen food with a use-by day", { ...frozen, useBy: "2027-01-03" }],
    ["a fridge item with no level", { ...chilled, level: null }],
    ["a fridge item with an amount", { ...chilled, frozenQuantity: 2 }],
    ["a day that doesn't exist", { ...chilled, useBy: "2027-02-30" }],
    ["a day that isn't a date", { ...chilled, useBy: "tomorrow" }],
  ] as const)("refuses %s", (_, row) => {
    expect(() => addItem(db(), row)).toThrow("CHECK constraint failed");
  });
});

describe("stockItem", () => {
  it("adds a food as had, with a guess", () => {
    const { id, isNew } = stock("milk");

    expect(isNew).toBe(true);
    expect(item(id)).toMatchObject({
      place: "fridge",
      name: "milk",
      level: "have",
      useBy: GUESS,
      useBySetByHand: false,
    });
  });

  it("tidies the name, and refuses one with nothing in it", () => {
    expect(item(stock("  moon   pear ").id).name).toBe("moon pear");
    expect(() => stock("  \u200b ")).toThrow("name");
    expect(rows()).toHaveLength(1);
  });

  it.each([
    ["egg", "Eggs"],
    ["scallions", "green onion"],
    ["Moon Pear", "moon  pear"],
  ])("keeps one item for %s and %s, under the first name", (first, second) => {
    const { id } = stock(first);

    expect(stock(second)).toEqual({ id, isNew: false });
    expect(rows()).toMatchObject([{ name: first }]);
  });

  it("holds one food in the fridge, the pantry and the freezer apart", () => {
    addItem(db(), frozen);
    addItem(db(), { ...frozen, frozenQuantity: 2, frozenOn: "2026-12-20" });
    const before = rows();

    expect(stock("milk", "fridge").isNew).toBe(true);
    expect(stock("milk", "pantry").isNew).toBe(true);
    expect(rows().slice(0, 2)).toEqual(before);
    expect(rows()).toHaveLength(4);
  });

  it("gives a food it doesn't know no day", () => {
    const pear = stock("moon pear");
    const plum = stock("moon plum");

    expect(plum.isNew).toBe(true);
    expect(item(pear.id)).toMatchObject({ level: "have", useBy: null });
  });

  it.each(["have", "low", "out"] as const)(
    "restocks a food left at %s with a fresh guess over a day set by hand",
    (left) => {
      const { id } = stock("milk");
      day(id, HAND);
      level(id, left);

      expect(stock("milk", "fridge", LATER)).toEqual({ id, isNew: false });
      expect(item(id)).toMatchObject({
        level: "have",
        useBy: LATER_GUESS,
        useBySetByHand: false,
      });
    },
  );

  it("drops a hand-set day on restocking a food with no guess", () => {
    const { id } = stock("moon pear");
    day(id, HAND);

    stock("moon pear");

    expect(item(id)).toMatchObject({ useBy: null, useBySetByHand: false });
  });
});

describe("listItems", () => {
  it("lists one place by name", () => {
    stock("moon plum");
    stock("Moon pear");
    stock("apples");
    stock("salt", "pantry");
    addItem(db(), frozen);

    expect(listItems(db(), "fridge").map((row) => row.name)).toEqual([
      "apples",
      "Moon pear",
      "moon plum",
    ]);
    expect(listItems(db(), "pantry").map((row) => row.name)).toEqual(["salt"]);
  });
});

describe("changeItem", () => {
  it.each([
    ["have", "low"],
    ["low", "have"],
    ["have", "out"],
    ["low", "out"],
  ] as const)("keeps a hand-set day from %s to %s", (from, to) => {
    const { id } = stock("milk");
    level(id, from);
    day(id, HAND);

    expect(level(id, to, item(id), LATER)).toBe("saved");
    expect(item(id)).toMatchObject({
      level: to,
      useBy: HAND,
      useBySetByHand: true,
    });
  });

  it.each(["have", "low"] as const)(
    "guesses afresh from out to %s",
    (to: Level) => {
      const { id } = stock("milk");
      day(id, HAND);
      level(id, "out");

      expect(level(id, to, item(id), LATER)).toBe("saved");
      expect(item(id)).toMatchObject({
        level: to,
        useBy: LATER_GUESS,
        useBySetByHand: false,
      });
    },
  );

  it.each([
    ["another day", HAND],
    ["no day", null],
    ["the day that was guessed", GUESS],
  ])("takes %s as set by hand", (_, useBy) => {
    const { id } = stock("milk");

    expect(day(id, useBy)).toBe("saved");
    expect(item(id)).toMatchObject({ useBy, useBySetByHand: true });
  });

  it.each(["2027-02-30", "2027-02-29", "2027-02", "2027-1-5", "tomorrow", ""])(
    "refuses %j as a day",
    (useBy) => {
      const { id } = stock("milk");

      expect(() => day(id, useBy)).toThrow("real day");
      expect(item(id).useBy).toBe(GUESS);
    },
  );

  it.each([
    ["a level", (id: number, was: Was) => level(id, "out", was)],
    ["a day", (id: number, was: Was) => day(id, HAND, was)],
    ["a removal", (id: number, was: Was) => removeItem(db(), id, was)],
  ])("refuses %s from a form that is out of date", (_, save) => {
    const { id } = stock("milk");
    const old = item(id);
    level(id, "low");
    const now = rows();

    expect(save(id, old)).toBe("stale");
    expect(rows()).toEqual(now);
  });

  it.each([
    ["useBy", { useBy: HAND }],
    ["useBySetByHand", { useBySetByHand: true }],
  ])("sees a form with another %s as out of date", (_, other) => {
    const { id } = stock("milk");

    expect(level(id, "low", { ...item(id), ...other })).toBe("stale");
  });

  it("saves a level sent twice, without guessing again", () => {
    const { id } = stock("milk");
    level(id, "out");
    const old = item(id);

    expect(level(id, "have", old)).toBe("saved");
    expect(level(id, "have", old, LATER)).toBe("saved");
    expect(item(id).useBy).toBe(GUESS);
  });

  it("saves a day sent twice", () => {
    const { id } = stock("milk");
    const old = item(id);

    expect(day(id, HAND, old)).toBe("saved");
    expect(day(id, HAND, old)).toBe("saved");
    expect(item(id).useBy).toBe(HAND);
  });

  it.each([
    ["another food", "moon pear", "fridge"],
    ["the same food elsewhere", "milk", "pantry"],
  ] as const)("leaves %s that took a removed id", (_, name, place) => {
    const { id } = stock("milk");
    const old = item(id);
    removeItem(db(), id, old);
    expect(stock(name, place).id).toBe(id);
    const now = rows();

    expect(level(id, "have", old)).toBe("gone");
    expect(level(id, "out", old)).toBe("gone");
    expect(day(id, HAND, old)).toBe("gone");
    expect(removeItem(db(), id, old)).toBe("gone");
    expect(rows()).toEqual(now);
  });
});

describe("removeItem", () => {
  it("removes an item once", () => {
    const { id } = stock("milk");
    const old = item(id);

    expect(removeItem(db(), id, old)).toBe("saved");
    expect(getItem(db(), id)).toBeUndefined();
    expect(removeItem(db(), id, old)).toBe("gone");
    expect(level(id, "low", old)).toBe("gone");
  });
});

describe("a freezer row", () => {
  it("is never read or changed as a fridge or pantry item", () => {
    const id = addItem(db(), frozen);
    const before = rows();
    // As a made-up form might send it.
    const was = { ...before[0] } as Was;

    expect(getItem(db(), id)).toBeUndefined();
    expect(level(id, "out", was)).toBe("gone");
    expect(day(id, HAND, was)).toBe("gone");
    expect(removeItem(db(), id, was)).toBe("gone");
    expect(rows()).toEqual(before);
  });
});
