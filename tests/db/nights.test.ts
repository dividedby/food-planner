import { describe, expect, it } from "vitest";
import { checkOff, clearDinner, getLines } from "@/lib/db/list";
import {
  cookedIt,
  dropDinner,
  dropDisplaced,
  getNight,
  moveDisplaced,
  planNight,
  rateNight,
  recordActual,
  setBadge,
  setLocked,
  swapNights,
} from "@/lib/db/nights";
import { addChange, correctOriginal, deleteRecipe } from "@/lib/db/recipes";
import { NOW, saveToast, TODAY, testDb } from "./helpers";

const db = testDb();
const NEXT = "2027-01-01";
const LATER = "2027-01-02";
const PAST = "2026-12-01";

const planToast = (date: string) =>
  planNight(db(), date, { kind: "dinner", recipeId: saveToast(db()) });
const buy = (nightDate: string, name: string) =>
  checkOff(db(), { nightDate, name }, NOW);
const linesByNight = () =>
  getLines(db()).map((line) => [line.nightDate, line.name]);

describe("nights", () => {
  it("records what happened and leaves the plan", () => {
    planToast(TODAY);

    recordActual(db(), TODAY, { kind: "ate-out", title: "Noodle stall" });

    expect(getNight(db(), TODAY)).toMatchObject({
      plannedKind: "dinner",
      plannedTitle: "Moon Toast",
      actualKind: "ate-out",
      actualTitle: "Noodle stall",
      actualMeal: null,
    });
  });

  it("calls cooking a different recipe something else", () => {
    planToast(TODAY);

    cookedIt(db(), TODAY, saveToast(db()));

    expect(getNight(db(), TODAY)!.actualKind).toBe("something-else");
  });

  it("swaps two nights' dinners with their List lines", () => {
    planToast(TODAY);
    planNight(db(), NEXT, { kind: "eating-out" });
    buy(TODAY, "bread");
    buy(NEXT, "bread");
    buy(NEXT, "limes");

    swapNights(db(), TODAY, NEXT);

    expect(getNight(db(), TODAY)!.plannedKind).toBe("eating-out");
    expect(getNight(db(), NEXT)!.plannedTitle).toBe("Moon Toast");
    expect(linesByNight()).toEqual([
      [NEXT, "bread"],
      [TODAY, "bread"],
      [TODAY, "limes"],
    ]);
  });

  it.each([
    ["locked", () => setLocked(db(), TODAY, true)],
    ["already recorded", () => recordActual(db(), TODAY, { kind: "ate-out" })],
  ])("won't move, replace or drop a night that's %s", (reason, fix) => {
    planToast(TODAY);
    fix();
    const before = getNight(db(), TODAY);

    for (const act of [
      () => swapNights(db(), TODAY, NEXT),
      () => swapNights(db(), NEXT, TODAY),
      () => planNight(db(), TODAY, { kind: "leftovers" }),
      () => dropDinner(db(), TODAY),
    ]) {
      expect(act).toThrow(reason);
    }

    expect(getNight(db(), TODAY)).toEqual(before);
    expect(getNight(db(), NEXT)).toBeUndefined();
  });

  it("won't record a night twice", () => {
    const id = saveToast(db());
    cookedIt(db(), TODAY, id);

    expect(() => cookedIt(db(), TODAY, id)).toThrow("already recorded");
    expect(() => recordActual(db(), TODAY, { kind: "leftovers" })).toThrow(
      "already recorded",
    );
  });

  it("moves a displaced dinner to an open night", () => {
    planToast(TODAY);
    buy(TODAY, "bread");
    recordActual(db(), TODAY, { kind: "ate-out" });

    moveDisplaced(db(), TODAY, NEXT);

    expect(getNight(db(), TODAY)).toMatchObject({
      plannedTitle: "Moon Toast",
      displaced: "moved",
    });
    expect(getNight(db(), NEXT)!.plannedTitle).toBe("Moon Toast");
    expect(linesByNight()).toEqual([[NEXT, "bread"]]);
    expect(() => moveDisplaced(db(), TODAY, LATER)).toThrow();
  });

  it("only moves a displaced dinner to a night with nothing planned", () => {
    planToast(TODAY);
    planNight(db(), NEXT, { kind: "leftovers" });
    recordActual(db(), TODAY, { kind: "ate-out" });

    expect(() => moveDisplaced(db(), TODAY, NEXT)).toThrow("isn't open");
  });

  it("drops a displaced dinner and keeps what was planned", () => {
    planToast(TODAY);
    buy(TODAY, "bread");
    recordActual(db(), TODAY, { kind: "leftovers" });

    dropDisplaced(db(), TODAY);

    expect(getNight(db(), TODAY)).toMatchObject({
      plannedTitle: "Moon Toast",
      displaced: "dropped",
    });
    expect(getLines(db())).toEqual([]);
  });

  it("keeps a badge with its date when dinners move", () => {
    setBadge(db(), TODAY, "date-night");
    planToast(TODAY);

    swapNights(db(), TODAY, NEXT);

    expect(getNight(db(), TODAY)!.badge).toBe("date-night");
    expect(getNight(db(), NEXT)!.badge).toBeNull();
    setBadge(db(), TODAY, null);
    expect(getNight(db(), TODAY)!.badge).toBeNull();
  });

  it("refuses a badge that isn't a sticker", () => {
    expect(() => setBadge(db(), TODAY, "toString")).toThrow("No sticker");
  });

  it("keeps the answers from Rate a meal", () => {
    cookedIt(db(), TODAY, saveToast(db()));

    rateNight(db(), TODAY, {});
    rateNight(db(), TODAY, { rating: "loved", ease: "harder" });
    rateNight(db(), TODAY, { tookMinutes: 25 });

    expect(getNight(db(), TODAY)).toMatchObject({
      rating: "loved",
      ease: "harder",
      tookMinutes: 25,
      notes: null,
    });
  });

  it.each([
    [
      "moving a displaced dinner",
      TODAY,
      () => recordActual(db(), TODAY, { kind: "ate-out" }),
      () => moveDisplaced(db(), TODAY, NEXT),
      () => dropDisplaced(db(), TODAY),
      { plannedTitle: "Moon Toast", displaced: "dropped" },
    ],
    [
      "swapping from a past night",
      PAST,
      () => {},
      () => swapNights(db(), PAST, NEXT),
      () => dropDinner(db(), PAST),
      { plannedKind: null },
    ],
    [
      "swapping onto a past night",
      PAST,
      () => {},
      () => swapNights(db(), NEXT, PAST),
      () => dropDinner(db(), PAST),
      { plannedKind: null },
    ],
  ])(
    "won't plan a deleted recipe by %s, but can drop it",
    (_, date, record, plan, drop, dropped) => {
      const recipeId = saveToast(db());
      planNight(db(), date, { kind: "dinner", recipeId });
      record();
      deleteRecipe(db(), recipeId, TODAY);
      const before = getNight(db(), date);

      expect(plan).toThrow("was deleted");
      expect(getNight(db(), date)).toEqual(before);
      expect(getNight(db(), NEXT)).toBeUndefined();

      drop();
      expect(getNight(db(), date)).toMatchObject(dropped);
    },
  );

  it.each([
    [
      "a correction",
      "Sun Toast",
      (id: number) =>
        correctOriginal(db(), id, {
          title: "Sun Toast",
          original: { ingredients: [], steps: [] },
        }),
    ],
    [
      "a kept title change",
      "Our Toast",
      (id: number) =>
        addChange(
          db(),
          {
            recipeId: id,
            edit: { op: "set", field: "title", value: "Our Toast" },
            verdict: "keep",
          },
          NOW,
        ),
    ],
  ])(
    "moves a displaced dinner under its title after %s",
    (_, title, rename) => {
      const recipeId = saveToast(db());
      planNight(db(), TODAY, { kind: "dinner", recipeId });
      recordActual(db(), TODAY, { kind: "ate-out" });
      rename(recipeId);

      moveDisplaced(db(), TODAY, NEXT);

      expect(getNight(db(), NEXT)!.plannedTitle).toBe(title);
      expect(getNight(db(), TODAY)!.plannedTitle).toBe("Moon Toast");
    },
  );

  it("changes nothing when a night is swapped with itself", () => {
    planToast(TODAY);
    buy(TODAY, "bread");
    clearDinner(db(), TODAY);
    const before = getNight(db(), TODAY);

    swapNights(db(), TODAY, TODAY);
    swapNights(db(), NEXT, NEXT);

    expect(getNight(db(), TODAY)).toEqual(before);
    expect(getLines(db())).toEqual([]);
    expect(getNight(db(), NEXT)).toBeUndefined();
  });
});
