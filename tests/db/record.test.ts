// Saying how a night went from a page that showed it: recording, undoing, the
// dinner we didn't make and the answers about a meal, on a temporary database.

import { describe, expect, it } from "vitest";
import { checkOff, clearDinner, getLines } from "@/lib/db/list";
import {
  answerDisplaced,
  getNight,
  moveNight,
  nextOpenNight,
  planNight,
  planWas,
  recordActual,
  recordedWas,
  recordNight,
  saveAnswers,
  setBadge,
  setLocked,
  undoRecord,
  undoWas,
  type RecordChoice,
} from "@/lib/db/nights";
import { addChange, deleteRecipe, getRecipe } from "@/lib/db/recipes";
import { NOW, saveToast, TODAY, testDb } from "./helpers";

const db = testDb();
const NEXT = "2027-01-01";
const LATER = "2027-01-02";
const PAST = "2026-12-29";

const planToast = (date: string) => {
  const recipeId = saveToast(db());
  planNight(db(), date, { kind: "dinner", recipeId });
  return recipeId;
};
const cook = (recipeId: number): RecordChoice => ({
  kind: "recipe",
  recipeId,
  made: getRecipe(db(), recipeId)!.createdAt.getTime(),
});
/** As a form filled in right now would send it. */
const record = (
  choice: RecordChoice,
  date = TODAY,
  was = planWas(db(), date),
) => recordNight(db(), date, was, choice, TODAY);
const undo = (date = TODAY, was = undoWas(getNight(db(), date))) =>
  undoRecord(db(), date, was, TODAY);
const night = (date = TODAY) => getNight(db(), date)!;
const buy = (nightDate: string, name: string) =>
  checkOff(db(), { nightDate, name }, NOW);

const NOTHING = {
  actualKind: null,
  actualRecipeId: null,
  actualTitle: null,
  actualSticker: null,
  actualMeal: null,
  displaced: null,
  rating: null,
  ease: null,
  tookMinutes: null,
  notes: null,
};

describe("recording a night", () => {
  it("keeps the planned recipe's own copy as made it", () => {
    const id = planToast(TODAY);

    expect(record(cook(id))).toBe("saved");

    expect(night()).toMatchObject({
      actualKind: "made-it",
      actualRecipeId: id,
      actualTitle: "Moon Toast",
      actualSticker: "bread",
      plannedRecipeId: id,
    });
    expect(night().actualMeal!.ingredients).toHaveLength(2);
  });

  it("calls another recipe something else", () => {
    planToast(TODAY);
    const other = saveToast(db());

    expect(record(cook(other))).toBe("saved");

    expect(night()).toMatchObject({
      actualKind: "something-else",
      actualRecipeId: other,
    });
  });

  it.each<[string, RecordChoice, string | null]>([
    ["ate out", { kind: "ate-out" }, null],
    ["leftovers", { kind: "leftovers" }, null],
    ["something named", { kind: "something-else", title: "Pie" }, "Pie"],
    ["something with no name", { kind: "something-else" }, null],
  ])("records %s", (_, choice, title) => {
    expect(record(choice)).toBe("saved");

    expect(night()).toMatchObject({
      actualKind: choice.kind,
      actualTitle: title,
      actualMeal: null,
      plannedKind: null,
    });
  });

  it.each<[string, (id: number) => RecordChoice]>([
    ["a recipe", cook],
    ["ate out", () => ({ kind: "ate-out" })],
    ["a name", () => ({ kind: "something-else", title: "Pie" })],
    ["no name", () => ({ kind: "something-else" })],
  ])("takes %s tapped twice as saved", (_, choose) => {
    const choice = choose(planToast(TODAY));
    const was = planWas(db(), TODAY);
    expect(record(choice, TODAY, was)).toBe("saved");
    const after = night();

    expect(record(choice, TODAY, was)).toBe("saved");
    expect(night()).toEqual(after);
  });

  it.each<[string, RecordChoice, (id: number) => RecordChoice]>([
    ["another kind", { kind: "ate-out" }, () => ({ kind: "leftovers" })],
    [
      "another name",
      { kind: "something-else", title: "Pie" },
      () => ({ kind: "something-else", title: "Soup" }),
    ],
    ["a recipe after none", { kind: "something-else" }, cook],
  ])("refuses %s once recorded", (_, first, second) => {
    const id = planToast(TODAY);
    const was = planWas(db(), TODAY);
    record(first, TODAY, was);
    const before = night();

    expect(record(second(id), TODAY, was)).toBe("stale");
    expect(night()).toEqual(before);
  });

  it("refuses the typed title of a recipe that was cooked", () => {
    const id = planToast(TODAY);
    const other = saveToast(db());
    record(cook(other));
    const choice = { kind: "something-else" as const, title: "Moon Toast" };

    expect(record(choice)).toBe("stale");
    expect(record(cook(id))).toBe("stale");
  });

  it("never records a meal the page didn't show as planned", () => {
    const id = planToast(TODAY);
    const was = planWas(db(), TODAY);
    planNight(db(), TODAY, { kind: "dinner", recipeId: saveToast(db()) });

    expect(record(cook(id), TODAY, was)).toBe("stale");
    expect(night().actualKind).toBeNull();
  });

  it("refuses a recipe that has been deleted", () => {
    const id = saveToast(db());
    const choice = cook(id);
    deleteRecipe(db(), id, TODAY);

    expect(record(choice)).toBe("gone");
    expect(record({ ...choice, made: 1 } as RecordChoice)).toBe("gone");
    expect(getNight(db(), TODAY)).toBeUndefined();
  });

  it("refuses a day after today", () => {
    expect(record({ kind: "ate-out" }, NEXT)).toBe("fixed");
    expect(getNight(db(), NEXT)).toBeUndefined();
  });

  it.each([
    ["locked", () => setLocked(db(), PAST, true), "something-else"],
    ["open", () => {}, "made-it"],
    [
      "planned as leftovers",
      () => planNight(db(), PAST, { kind: "leftovers" }),
      "something-else",
    ],
  ])("records a past night that was %s", (state, fix, kind) => {
    // A locked night keeps a dinner that wasn't the one cooked.
    if (state === "locked") planToast(PAST);
    fix();

    expect(record(cook(saveToast(db())), PAST)).toBe("saved");

    expect(night(PAST).actualKind).toBe(kind);
    expect(night(PAST).locked).toBe(state === "locked");
  });
});

describe("undoing what was recorded", () => {
  it("clears what happened and the answers, and nothing else", () => {
    const id = planToast(TODAY);
    setLocked(db(), TODAY, true);
    setBadge(db(), TODAY, "birthday");
    record(cook(id));
    saveAnswers(db(), TODAY, recordedWas(night()), {
      rating: "loved",
      ease: "harder",
      tookMinutes: 30,
      notes: "More pears.",
    });
    addChange(
      db(),
      { recipeId: id, nightDate: TODAY, note: "Less bread." },
      NOW,
    );

    expect(undo()).toBe("saved");

    expect(night()).toMatchObject({
      ...NOTHING,
      plannedRecipeId: id,
      plannedTitle: "Moon Toast",
      locked: true,
      badge: "birthday",
    });
    expect(
      db().$client.prepare("SELECT night_date FROM changes").all(),
    ).toEqual([{ night_date: TODAY }]);
  });

  it("leaves tonight open when its planned recipe has been deleted", () => {
    const id = planToast(TODAY);
    buy(TODAY, "bread");
    clearDinner(db(), TODAY);
    buy(TODAY, "limes");
    setLocked(db(), TODAY, true);
    setBadge(db(), TODAY, "birthday");
    record(cook(id));
    deleteRecipe(db(), id, TODAY);

    expect(undo()).toBe("saved");

    expect(night()).toMatchObject({
      ...NOTHING,
      plannedKind: null,
      plannedRecipeId: null,
      plannedTitle: null,
      locked: false,
      listCleared: false,
      badge: "birthday",
    });
    expect(getLines(db())).toEqual([]);

    // It can be planned and moved like any other open night.
    planNight(db(), TODAY, { kind: "leftovers" });
    const shown = (date: string) => ({ date, was: planWas(db(), date) });
    expect(moveNight(db(), shown(TODAY), shown(NEXT), TODAY)).toBe("saved");
    expect(night(NEXT).plannedKind).toBe("leftovers");
  });

  it("keeps a past night's plan when its recipe has been deleted", () => {
    const id = planToast(PAST);
    buy(PAST, "bread");
    record({ kind: "ate-out" }, PAST);
    deleteRecipe(db(), id, TODAY);

    expect(undo(PAST)).toBe("saved");

    expect(night(PAST)).toMatchObject({
      ...NOTHING,
      plannedKind: "dinner",
      plannedTitle: "Moon Toast",
    });
    expect(getLines(db())).toHaveLength(1);
  });

  it.each([
    ["moved", NEXT as string | null],
    ["dropped", null],
  ])("refuses a page from before the dinner was %s", (_, to) => {
    planToast(TODAY);
    record({ kind: "ate-out" });
    const was = undoWas(night());
    answerDisplaced(db(), TODAY, planWas(db(), TODAY), to, TODAY);
    const before = night();

    expect(undo(TODAY, was)).toBe("stale");
    expect(night()).toEqual(before);
  });

  it("lets the night be recorded again", () => {
    record({ kind: "ate-out" });
    undo();

    expect(record({ kind: "leftovers" })).toBe("saved");
    expect(night().actualKind).toBe("leftovers");
  });

  it("counts a night that isn't recorded as undone", () => {
    record({ kind: "ate-out" });
    const was = undoWas(night());

    expect(undo(TODAY, was)).toBe("saved");
    expect(undo(TODAY, was)).toBe("saved");
    expect(undo(PAST, was)).toBe("saved");
    expect(getNight(db(), PAST)).toBeUndefined();
  });

  it.each([
    [
      "recorded differently",
      () => {
        undo();
        record({ kind: "leftovers" });
      },
    ],
    [
      "answered",
      () =>
        saveAnswers(db(), TODAY, recordedWas(night()), { notes: "Too salty." }),
    ],
  ])("refuses a page from before the night was %s", (_, change) => {
    record({ kind: "ate-out" });
    const was = undoWas(night());
    change();
    const before = night();

    expect(undo(TODAY, was)).toBe("stale");
    expect(night()).toEqual(before);
  });

  it.each([
    ["moved", NEXT as string | null],
    ["dropped", null],
  ])("leaves a dinner that was %s where it went", (displaced, to) => {
    planToast(TODAY);
    record({ kind: "ate-out" });
    answerDisplaced(db(), TODAY, planWas(db(), TODAY), to, TODAY);
    expect(night().displaced).toBe(displaced);

    expect(undo()).toBe("saved");

    expect(night()).toMatchObject({ ...NOTHING, plannedTitle: "Moon Toast" });
    expect(getNight(db(), NEXT)?.plannedKind ?? null).toBe(to && "dinner");
  });
});

describe("the next open night", () => {
  it("skips locked, planned and recorded nights", () => {
    setLocked(db(), NEXT, true);
    planNight(db(), LATER, { kind: "leftovers" });
    recordActual(db(), "2027-01-03", { kind: "ate-out" });
    setBadge(db(), "2027-01-04", "away");

    expect(nextOpenNight(db(), TODAY, TODAY)).toBe("2027-01-04");
  });

  it("is never before today for an old night, and can be today", () => {
    expect(nextOpenNight(db(), "2026-11-01", TODAY)).toBe(TODAY);
    expect(nextOpenNight(db(), "2026-12-30", TODAY)).toBe(TODAY);
    expect(nextOpenNight(db(), TODAY, TODAY)).toBe(NEXT);
  });

  it("reaches 14 days from today and no further", () => {
    for (let day = 1; day <= 13; day++) {
      setLocked(db(), `2027-01-${String(day).padStart(2, "0")}`, true);
    }
    expect(nextOpenNight(db(), TODAY, TODAY)).toBe("2027-01-14");

    setLocked(db(), "2027-01-14", true);
    expect(nextOpenNight(db(), TODAY, TODAY)).toBeUndefined();
  });
});

describe("the dinner we didn't make", () => {
  const answer = (to: string | null, was = planWas(db(), PAST)) =>
    answerDisplaced(db(), PAST, was, to, TODAY);
  const setUp = () => {
    planToast(PAST);
    buy(PAST, "bread");
    record({ kind: "ate-out" }, PAST);
  };

  it("moves to an open night, once however often it's tapped", () => {
    setUp();

    expect(answer(TODAY)).toBe("saved");
    expect(answer(TODAY)).toBe("saved");

    expect(night(PAST).displaced).toBe("moved");
    expect(night(TODAY).plannedTitle).toBe("Moon Toast");
    expect(getLines(db()).map((line) => line.nightDate)).toEqual([TODAY]);
    expect(answer(NEXT)).toBe("stale");
    expect(answer(null)).toBe("stale");
    expect(getNight(db(), NEXT)).toBeUndefined();
  });

  it("is dropped, once however often it's tapped", () => {
    setUp();

    expect(answer(null)).toBe("saved");
    expect(answer(null)).toBe("saved");

    expect(night(PAST).displaced).toBe("dropped");
    expect(getLines(db())).toEqual([]);
    expect(answer(TODAY)).toBe("stale");
  });

  it.each([
    ["planned", TODAY, () => planNight(db(), TODAY, { kind: "leftovers" })],
    ["locked", TODAY, () => setLocked(db(), TODAY, true)],
    ["recorded", TODAY, () => record({ kind: "leftovers" })],
    ["past", "2026-12-30", () => {}],
    ["too far off", "2027-01-15", () => {}],
    ["not a day", "2027-02-30", () => {}],
  ])("stays put when the night shown is %s", (_, to, fill) => {
    setUp();
    fill();
    const before = getNight(db(), to);

    expect(answer(to)).toBe("taken");

    expect(night(PAST).displaced).toBeNull();
    expect(getNight(db(), to)).toEqual(before);
    expect(getLines(db()).map((line) => line.nightDate)).toEqual([PAST]);
  });

  it.each([
    ["made as planned", () => {}],
    ["undone", () => undo(PAST)],
  ])("refuses a page for a night since %s", (state, change) => {
    const id = planToast(PAST);
    record(state === "undone" ? { kind: "ate-out" } : cook(id), PAST);
    const was = planWas(db(), PAST);
    change();

    expect(answer(TODAY, was)).toBe("stale");
    expect(answer(null, was)).toBe("stale");
    expect(night(PAST).displaced).toBeNull();
  });

  it("offers nothing once the recipe is deleted", () => {
    setUp();
    const was = planWas(db(), PAST);
    deleteRecipe(db(), night(PAST).plannedRecipeId!, TODAY);

    expect(answer(TODAY, was)).toBe("stale");
    expect(answer(null, planWas(db(), PAST))).toBe("stale");
  });
});

describe("answers about a meal", () => {
  it("writes only those given, and takes one back", () => {
    record({ kind: "ate-out" });
    const was = recordedWas(night());
    const save = (answers: Parameters<typeof saveAnswers>[3]) =>
      saveAnswers(db(), TODAY, was, answers);

    expect(save({ rating: "good", notes: "Loud." })).toBe("saved");
    expect(save({ tookMinutes: 40 })).toBe("saved");
    expect(save({})).toBe("saved");
    expect(night()).toMatchObject({
      rating: "good",
      notes: "Loud.",
      tookMinutes: 40,
    });

    expect(save({ rating: null })).toBe("saved");
    expect(night()).toMatchObject({ rating: null, notes: "Loud." });
  });

  it.each([
    ["undone", () => undo()],
    [
      "recorded differently",
      () => {
        undo();
        record({ kind: "leftovers" });
      },
    ],
  ])("refuses a night since %s", (_, change) => {
    record({ kind: "ate-out" });
    const was = recordedWas(night());
    change();
    const before = night();

    expect(saveAnswers(db(), TODAY, was, { rating: "loved" })).toBe("stale");
    expect(saveAnswers(db(), TODAY, was, {})).toBe("stale");
    expect(night()).toEqual(before);
  });
});
