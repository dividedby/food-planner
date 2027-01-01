import { describe, expect, it } from "vitest";
import { checkOff, clearDinner, getLines } from "@/lib/db/list";
import {
  changePlan,
  cookedIt,
  dropDinner,
  dropDisplaced,
  getNight,
  listNights,
  moveDisplaced,
  planNight,
  planWas,
  rateNight,
  recordActual,
  setBadge,
  setLocked,
  swapNights,
} from "@/lib/db/nights";
import {
  addChange,
  correctOriginal,
  deleteRecipe,
  getRecipe,
} from "@/lib/db/recipes";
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

describe("changing a night's plan from its page", () => {
  const dinner = (recipeId: number) => ({
    kind: "dinner" as const,
    recipeId,
    made: getRecipe(db(), recipeId)!.createdAt.getTime(),
  });
  const leftovers = { kind: "leftovers" as const };
  const clear = { kind: null };
  /** As a form filled in right now would send it. */
  const change = (
    to: Parameters<typeof changePlan>[3],
    date = NEXT,
    was = planWas(db(), date),
  ) => changePlan(db(), date, was, to, TODAY);

  it("plans a dinner, then replaces and clears it with its List lines", () => {
    const first = saveToast(db());
    const second = saveToast(db());

    expect(change(dinner(first))).toBe("saved");
    expect(getNight(db(), NEXT)).toMatchObject({
      plannedRecipeId: first,
      plannedTitle: "Moon Toast",
    });

    buy(NEXT, "bread");
    expect(change(dinner(second))).toBe("saved");
    expect(getLines(db())).toEqual([]);

    buy(NEXT, "limes");
    expect(change(leftovers)).toBe("saved");
    expect(getNight(db(), NEXT)!.plannedKind).toBe("leftovers");
    expect(getLines(db())).toEqual([]);

    expect(change(dinner(first))).toBe("saved");
    buy(NEXT, "bread");
    expect(change(clear)).toBe("saved");
    expect(getNight(db(), NEXT)!.plannedKind).toBeNull();
    expect(getLines(db())).toEqual([]);
  });

  it("can plan today", () => {
    expect(change({ kind: "eating-out" }, TODAY)).toBe("saved");
    expect(getNight(db(), TODAY)!.plannedKind).toBe("eating-out");
  });

  it.each([
    ["a dinner", () => dinner(1)],
    ["leftovers", () => leftovers],
    ["clearing", () => clear],
  ])("takes %s tapped twice as saved", (_, choice) => {
    saveToast(db());
    planNight(db(), NEXT, { kind: "eating-out" });
    const was = planWas(db(), NEXT);
    expect(change(choice(), NEXT, was)).toBe("saved");
    const after = getNight(db(), NEXT);

    expect(change(choice(), NEXT, was)).toBe("saved");
    expect(getNight(db(), NEXT)).toEqual(after);
  });

  it("refuses a form from before the night changed", () => {
    const id = saveToast(db());
    const was = planWas(db(), NEXT);
    planNight(db(), NEXT, { kind: "eating-out" });

    expect(change(dinner(id), NEXT, was)).toBe("stale");
    expect(change(clear, NEXT, was)).toBe("stale");
    expect(getNight(db(), NEXT)!.plannedKind).toBe("eating-out");
  });

  it("refuses a recipe that has been deleted", () => {
    const id = saveToast(db());
    const choice = dinner(id);
    deleteRecipe(db(), id, TODAY);

    expect(change(choice)).toBe("gone");
    expect(getNight(db(), NEXT)).toBeUndefined();
  });

  it("refuses an id that now belongs to another recipe", () => {
    const id = saveToast(db());
    const old = { ...dinner(id), made: 1 };

    expect(change(old)).toBe("gone");
    expect(getNight(db(), NEXT)).toBeUndefined();

    // Also when that other recipe is what's planned now.
    planNight(db(), NEXT, { kind: "dinner", recipeId: id });
    expect(change(old)).toBe("gone");
  });

  it("calls a form stale when the planned recipe's id was reused", () => {
    const id = saveToast(db());
    planNight(db(), NEXT, { kind: "dinner", recipeId: id });
    const [kind, shownId, made] = planWas(db(), NEXT).split(" ");

    const was = [kind, shownId, Number(made) - 1].join(" ");

    expect(change(leftovers, NEXT, was)).toBe("stale");
    expect(getNight(db(), NEXT)!.plannedKind).toBe("dinner");
  });

  it.each([
    ["locked", () => setLocked(db(), NEXT, true)],
    ["recorded", () => recordActual(db(), NEXT, { kind: "ate-out" })],
  ])("leaves a %s night as it is", (_, fix) => {
    const id = saveToast(db());
    fix();
    const before = getNight(db(), NEXT);

    for (const choice of [dinner(id), leftovers]) {
      expect(change(choice)).toBe("fixed");
    }

    expect(getNight(db(), NEXT)).toEqual(before);
  });

  it("leaves a past night as it is, and adds no row for it", () => {
    expect(change(leftovers, PAST)).toBe("fixed");
    expect(getNight(db(), PAST)).toBeUndefined();

    planToast(PAST);
    expect(change(clear, PAST)).toBe("fixed");
    expect(getNight(db(), PAST)!.plannedKind).toBe("dinner");
  });

  it.each([
    ["stale", "gone"],
    ["stale", "fixed"],
    ["gone", "fixed"],
  ] as const)("says %s when it's also %s", (said, also) => {
    const id = saveToast(db());
    const choice = dinner(id);
    const was = planWas(db(), NEXT);
    const applies = [said, also] as string[];
    if (applies.includes("stale")) {
      planNight(db(), NEXT, { kind: "eating-out" });
    }
    if (applies.includes("fixed")) setLocked(db(), NEXT, true);
    if (applies.includes("gone")) deleteRecipe(db(), id, TODAY);

    expect(change(choice, NEXT, was)).toBe(said);
  });

  it("lists the nights from one day to another, in order", () => {
    for (const date of [LATER, PAST, TODAY, "2027-01-03"]) {
      planNight(db(), date, { kind: "leftovers" });
    }

    expect(listNights(db(), TODAY, LATER).map((night) => night.date)).toEqual([
      TODAY,
      LATER,
    ]);
  });
});
