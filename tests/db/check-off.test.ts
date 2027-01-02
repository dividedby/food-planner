import { describe, expect, it } from "vitest";
import {
  checkOffList,
  getCheckOff,
  putBack,
  undoCheckOff,
  type Tapped,
} from "@/lib/db/check-off";
import { addItem, changeItem, listItems, stockItem } from "@/lib/db/kitchen";
import {
  addExtra,
  dropFromList,
  getLines,
  getList,
  undoDrop,
  undoStore,
} from "@/lib/db/list";
import {
  planNight,
  planWas,
  recordActual,
  setLocked,
  swapNights,
} from "@/lib/db/nights";
import { saveRecipe } from "@/lib/db/recipes";
import { PLACES, type Level } from "@/lib/kitchen/items";
import { NOW, TODAY, testDb } from "./helpers";

const db = testDb();
const NEXT = "2027-01-01";
const LATER = new Date(NOW.getTime() + 60_000);
const LATEST = new Date(NOW.getTime() + 120_000);

function plan(date: string, ingredients: string[]) {
  const recipeId = saveRecipe(
    db(),
    {
      title: `Comet ${date}`,
      sticker: "bread",
      original: {
        ingredients: ingredients.map((text) => ({ text })),
        steps: [],
      },
    },
    NOW,
  );
  planNight(db(), date, { kind: "dinner", recipeId });
}

const check = (tapped: Partial<Tapped> | string, now = NOW) =>
  checkOffList(
    db(),
    typeof tapped === "string" ? { keys: [tapped] } : { keys: [], ...tapped },
    now,
  );
const undo = (token: string | undefined) => undoCheckOff(db(), token!);
const back = (key: string, now = LATEST) =>
  getCheckOff(db(), putBack(db(), key, now) ?? "");

const shelf = () =>
  PLACES.flatMap((place) => listItems(db(), place)).map(
    (row) => `${row.place} ${row.name} ${row.level}`,
  );
const lines = () =>
  getLines(db()).map(
    (line) =>
      `${line.nightDate ?? "extra"} ${line.name} ${line.amount ?? "-"} ${line.checkedAt ? "checked" : "open"}`,
  );
const basket = (day = TODAY) =>
  getList(db(), day).basket.map(
    (food) => `${food.name}: ${food.amount || "-"}`,
  );
const plates = () =>
  getList(db(), TODAY).dinners.map((dinner) =>
    dinner.foods.map((one) => ("check" in one ? one.check : one.food)),
  );

/** What the kitchen says now, as a page would. */
function mark(name: string, level: Level) {
  const row = PLACES.flatMap((place) => listItems(db(), place)).find(
    (item) => item.name === name,
  )!;
  changeItem(db(), row.id, row, { level }, TODAY);
}

describe("checking off", () => {
  it("covers every dinner and the Extras with one tap", () => {
    plan(TODAY, ["2 limes"]);
    plan(NEXT, ["3 limes", "1 cup milk"]);
    addExtra(db(), { name: "Lime", amount: "1" }, NOW);

    check("lime");

    expect(lines()).toEqual([
      "extra Lime 1 checked",
      `${TODAY} limes 2 checked`,
      `${NEXT} limes 3 checked`,
    ]);
    expect(shelf()).toEqual(["fridge Limes have"]);
    expect(plates()).toEqual([[], ["milk"]]);
    expect(basket()).toEqual(["limes: 6"]);
  });

  it("restocks the food's own row, wherever it is", () => {
    stockItem(db(), { place: "pantry", name: "lime" }, TODAY);
    mark("lime", "out");
    plan(TODAY, ["2 limes"]);

    check("lime");

    expect(shelf()).toEqual(["pantry lime have"]);
  });

  it("keeps what Picnic doesn't know out of the kitchen", () => {
    plan(TODAY, ["2 moon pears"]);
    const id = addExtra(db(), { name: "moon cheese" }, NOW);

    check("moon pears");
    check({ extra: { id, made: NOW.getTime() } }, LATER);

    expect(shelf()).toEqual([]);
    expect(plates()).toEqual([[]]);
    expect(basket()).toEqual(["moon pears: -", "moon cheese: -"]);
  });

  it("checks off a food the kitchen has when an Extra asks for it", () => {
    stockItem(db(), { place: "fridge", name: "Milk" }, TODAY);
    const id = addExtra(db(), { name: "milk" }, NOW);

    check({ extra: { id, made: NOW.getTime() } });

    expect(lines()).toEqual(["extra milk - checked"]);
    expect(basket()).toEqual(["milk: -"]);
  });

  it("gives a double tap the first one's token, and writes nothing more", () => {
    plan(TODAY, ["2 limes"]);
    const first = check("lime");
    const before = [lines(), shelf()];

    expect(check("lime", LATER)).toBe(first);
    expect([lines(), shelf()]).toEqual(before);
  });

  it.each<[string, Partial<Tapped>]>([
    ["a food no dinner needs", { keys: ["milk"] }],
    ["a made-up id", { keys: ["moon-cheese"] }],
    ["an Extra that isn't there", { extra: { id: 99, made: 1 } }],
    ["another Extra's time", { extra: { id: 1, made: 1 } }],
  ])("changes nothing for %s", (_, tapped) => {
    plan(TODAY, ["2 limes"]);
    addExtra(db(), { name: "foil" }, NOW);

    expect(check(tapped)).toBeUndefined();
    expect(lines()).toEqual(["extra foil - open"]);
    expect(shelf()).toEqual([]);
  });

  it("goes by the nights as they are now", () => {
    plan(TODAY, ["2 limes"]);
    plan(NEXT, ["3 limes"]);
    recordActual(db(), TODAY, { kind: "ate-out" });
    swapNights(db(), NEXT, "2027-01-02");
    setLocked(db(), "2027-01-02", true);

    check("lime");

    expect(lines()).toEqual(["2027-01-02 limes 3 checked"]);
  });

  it("stays off when low, and comes back when out, once in the basket", () => {
    plan(NEXT, ["2 limes"]);
    check("lime");

    mark("Limes", "low");
    expect(plates()).toEqual([[]]);

    mark("Limes", "out");
    expect(plates()).toEqual([["lime"]]);

    const tomorrow = new Date(NOW.getTime() + 86_400_000);
    check("lime", tomorrow);

    expect(getLines(db())).toMatchObject([{ checkedAt: tomorrow }]);
    expect(basket(TODAY)).toEqual([]);
    expect(basket(NEXT)).toEqual(["limes: 2"]);
  });

  it("counts a day as US Central does", () => {
    addExtra(db(), { name: "foil" }, NOW);
    // 9 pm on 31 December, Central.
    check(
      { extra: { id: 1, made: NOW.getTime() } },
      new Date("2027-01-01T03:00:00Z"),
    );

    expect(basket(TODAY)).toEqual(["foil: -"]);
    expect(basket("2027-01-01")).toEqual([]);
  });

  it("remembers what the dinners needed of food worth freezing", () => {
    plan(TODAY, ["1 lb ground beef", "2 limes"]);
    plan(NEXT, ["1 lb ground beef"]);

    const token = check({ keys: ["ground-beef", "lime"] });

    const record = getCheckOff(db(), token!);
    expect(record?.kind === "check" && record.items).toMatchObject([
      {
        key: "ground-beef",
        freeze: { dates: [TODAY, NEXT], amount: "2 lb" },
      },
      { key: "lime", freeze: undefined },
    ]);
  });
});

describe("Undo", () => {
  it("takes the lines off and puts the kitchen back, however often", () => {
    stockItem(db(), { place: "fridge", name: "Milk" }, TODAY);
    mark("Milk", "out");
    const before = listItems(db(), "fridge");
    plan(TODAY, ["2 limes", "1 cup milk"]);
    addExtra(db(), { name: "lime" }, NOW);

    const token = check({ keys: ["lime", "milk"] });

    expect(undo(token)).toBe("saved");
    expect(undo(token)).toBe("saved");
    expect(lines()).toEqual(["extra lime - open"]);
    expect(listItems(db(), "fridge")).toEqual(before);
  });

  it("leaves a row that changed since, and says which", () => {
    plan(TODAY, ["2 limes"]);
    const token = check("lime");
    mark("Limes", "low");

    undo(token);

    expect(lines()).toEqual([]);
    expect(shelf()).toEqual(["fridge Limes low"]);
    expect(getCheckOff(db(), token!)).toMatchObject({
      items: [{ back: { kept: true } }],
    });
  });

  it.each(["older", "newer"])(
    "ends the same once both are undone, the %s first",
    (which) => {
      plan(TODAY, ["2 limes"]);
      const first = check("lime");
      mark("Limes", "out");
      const second = check("lime", LATER);
      const order = which === "older" ? [first, second] : [second, first];

      undo(order[0]);

      // One still stands, so its line says bought.
      expect(lines()).toEqual([`${TODAY} limes 2 checked`]);

      undo(order[1]);

      expect(lines()).toEqual([]);
      // Out was said by hand, so that's what is left.
      expect(shelf()).toEqual(["fridge Limes out"]);
    },
  );

  it("leaves the row to a later check-off of the same food", () => {
    plan(TODAY, ["2 limes"]);
    const first = check("lime");
    mark("Limes", "out");
    check("lime", LATER);

    undo(first);

    expect(shelf()).toEqual(["fridge Limes have"]);
    expect(lines()).toEqual([`${TODAY} limes 2 checked`]);
  });

  it.each(["older", "newer"])(
    "takes out a row two check-offs share, the %s undone first",
    (which) => {
      plan(TODAY, ["2 limes"]);
      const first = check("lime");
      const id = addExtra(db(), { name: "limes" }, LATER);
      const second = check({ extra: { id, made: LATER.getTime() } }, LATER);
      const order = which === "older" ? [first, second] : [second, first];

      undo(order[0]);
      expect(shelf()).toEqual(["fridge Limes have"]);
      undo(order[1]);

      expect(shelf()).toEqual([]);
      expect(lines()).toEqual(["extra limes - open"]);
      expect(plates()).toEqual([["lime"]]);
    },
  );

  it("finds the lines after a move, and after a Drop that was undone", () => {
    plan(TODAY, ["2 limes"]);
    plan(NEXT, ["1 cup milk"]);
    const limes = check("lime");
    const milk = check("milk", LATER);
    swapNights(db(), TODAY, "2027-01-02");
    const dropped = dropFromList(db(), NEXT, planWas(db(), NEXT), TODAY);
    undoDrop(db(), dropped.token!, TODAY);

    undo(limes);
    undo(milk);

    expect(lines()).toEqual([]);
    expect(shelf()).toEqual([]);
  });

  it.each(["Undo", "Put back", "Put back once forgotten"])(
    "takes a dropped dinner's line with it too, by %s",
    (how) => {
      stockItem(db(), { place: "fridge", name: "Milk" }, TODAY);
      mark("Milk", "low");
      plan(TODAY, ["1 cup milk"]);
      plan(NEXT, ["1 cup milk"]);
      const token = check("milk");
      const dropped = dropFromList(db(), TODAY, planWas(db(), TODAY), TODAY);
      if (how === "Put back once forgotten") undoStore(db()).delete(token!);

      if (how === "Undo") undo(token);
      else back("milk");
      undoDrop(db(), dropped.token!, TODAY);

      expect(lines()).toEqual([]);
    },
  );

  it("finds a line moved after its Drop was undone", () => {
    plan(TODAY, ["2 limes"]);
    const token = check("lime");
    const dropped = dropFromList(db(), TODAY, planWas(db(), TODAY), TODAY);
    // Takes the dropped line's old id.
    addExtra(db(), { name: "foil" }, NOW);
    undoDrop(db(), dropped.token!, TODAY);
    swapNights(db(), TODAY, "2027-01-02");

    undo(token);

    expect(lines()).toEqual(["extra foil - open"]);
    expect(shelf()).toEqual([]);
  });

  it("is too late once it's forgotten", () => {
    plan(TODAY, ["2 limes"]);
    const token = check("lime");
    undoStore(db()).clear();

    expect(undo(token)).toBe("late");
    expect(lines()).toHaveLength(1);
  });
});

describe("Put back", () => {
  it("puts back one food of an Add all", () => {
    plan(TODAY, ["2 limes", "1 cup milk"]);
    const token = check({ keys: ["lime", "milk"] });

    expect(back("lime")).toMatchObject({ kept: false, stays: false });

    expect(shelf()).toEqual(["fridge Milk have"]);
    expect(lines()).toEqual([`${TODAY} milk 1 cup checked`]);
    // Undo then has only the rest to do.
    undo(token);
    expect(shelf()).toEqual([]);
  });

  it("goes back through everything checked off today", () => {
    plan(TODAY, ["2 limes"]);
    check("lime");
    const id = addExtra(db(), { name: "lime" }, LATER);
    check({ extra: { id, made: LATER.getTime() } }, LATER);

    expect(back("lime")).toMatchObject({ kept: false, stays: false });

    expect(shelf()).toEqual([]);
    expect(lines()).toEqual(["extra lime - open"]);
  });

  it("only takes the lines off once forgotten, and says so", () => {
    plan(TODAY, ["2 limes"]);
    addExtra(db(), { name: "lime" }, NOW);
    check("lime");
    undoStore(db()).clear();

    expect(back("lime")).toMatchObject({ stays: true });

    expect(shelf()).toEqual(["fridge Limes have"]);
    expect(lines()).toEqual(["extra lime - open"]);
  });

  it("says the same when sent twice, and nothing for a made-up food", () => {
    plan(TODAY, ["2 limes"]);
    check("lime");

    const first = putBack(db(), "lime", LATER);

    expect(putBack(db(), "lime", LATEST)).toBe(first);
    expect(putBack(db(), "milk", LATEST)).toBeUndefined();
  });

  it("removes only the row it added", () => {
    plan(TODAY, ["2 limes"]);
    addItem(db(), { place: "pantry", name: "moon jam", level: "have" });
    check("lime");

    back("lime");

    expect(shelf()).toEqual(["pantry moon jam have"]);
  });
});
