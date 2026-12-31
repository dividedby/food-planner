import { describe, expect, it } from "vitest";
import {
  cookedIt,
  getNight,
  planNight,
  setBadge,
  setLocked,
} from "@/lib/db/nights";
import {
  addChange,
  correctOriginal,
  deleteRecipe,
  getRecipe,
} from "@/lib/db/recipes";
import { changes, type ChangeEdit } from "@/lib/db/schema";
import { NOW, saveToast, TODAY, testDb } from "./helpers";

const db = testDb();
const PAST = "2026-12-01";

function cookPastNight() {
  const id = saveToast(db());
  planNight(db(), PAST, { kind: "dinner", recipeId: id });
  cookedIt(db(), PAST, id);
  return { id, eaten: getNight(db(), PAST)! };
}

describe("history", () => {
  it.each([
    [
      "a kept change",
      (id: number) =>
        addChange(
          db(),
          {
            recipeId: id,
            edit: { op: "add-ingredient", text: "jam" },
            verdict: "keep",
          },
          NOW,
        ),
    ],
    [
      "a correction",
      (id: number) =>
        correctOriginal(db(), id, {
          title: "Sun Toast",
          original: { ingredients: [{ text: "1 sun pear" }], steps: [] },
        }),
    ],
    ["deleting the recipe", (id: number) => deleteRecipe(db(), id, TODAY)],
  ])("leaves a past night's meal alone after %s", (_, act) => {
    const { id, eaten } = cookPastNight();

    act(id);

    expect(getNight(db(), PAST)).toMatchObject({
      plannedTitle: eaten.plannedTitle,
      actualTitle: "Moon Toast",
      actualSticker: "bread",
      actualMeal: eaten.actualMeal,
    });
  });

  it("adds what we changed that night to its meal, kept or not", () => {
    const id = saveToast(db());
    const change = (nightDate: string, text: string) =>
      addChange(
        db(),
        {
          recipeId: id,
          nightDate,
          edit: { op: "add-ingredient", text },
          verdict: "not-again",
        },
        NOW,
      );
    change(PAST, "jam");
    change("2026-11-01", "from another night");
    cookedIt(db(), PAST, id);
    change(PAST, "honey");

    const eaten = getNight(db(), PAST)!.actualMeal!.ingredients;

    expect(eaten.map((line) => line.text)).toEqual([
      "2 slices bread",
      "1 moon pear",
      "jam",
      "honey",
    ]);
  });

  it.each<ChangeEdit>([
    { op: "replace-ingredient", line: "i9", text: "jam" },
    { op: "remove-ingredient", line: "i9" },
    { op: "replace-step", step: "s9", text: "Toast it twice." },
    { op: "remove-step", step: "s9" },
  ])("refuses a $op that misses the night's meal", (edit) => {
    const { id, eaten } = cookPastNight();
    const add = (change: ChangeEdit) =>
      addChange(db(), { recipeId: id, nightDate: PAST, edit: change }, NOW);

    expect(() => add(edit)).toThrow("isn't in the meal");
    expect(db().select().from(changes).all()).toEqual([]);
    expect(getNight(db(), PAST)).toEqual(eaten);

    add({ op: "remove-ingredient", line: "i1" });
    expect(getNight(db(), PAST)!.actualMeal!.ingredients).toHaveLength(1);
  });

  it("unlocks the nights that deleting a recipe opens", () => {
    const id = saveToast(db());
    for (const date of [PAST, TODAY]) {
      planNight(db(), date, { kind: "dinner", recipeId: id });
      setLocked(db(), date, true);
    }
    setBadge(db(), TODAY, "birthday");

    deleteRecipe(db(), id, TODAY);

    expect(getNight(db(), PAST)!.locked).toBe(true);
    expect(getNight(db(), TODAY)).toMatchObject({
      locked: false,
      badge: "birthday",
    });
    planNight(db(), TODAY, { kind: "leftovers" });
  });

  it("deleting a recipe opens only the nights still to come", () => {
    const id = saveToast(db());
    const dates = [PAST, TODAY, "2027-01-05"];
    for (const date of dates) {
      planNight(db(), date, { kind: "dinner", recipeId: id });
    }

    deleteRecipe(db(), id, TODAY);

    expect(getRecipe(db(), id)).toBeUndefined();
    expect(dates.map((date) => getNight(db(), date)!.plannedTitle)).toEqual([
      "Moon Toast",
      null,
      null,
    ]);
  });

  it("keeps a night recorded today, and its noted changes, on delete", () => {
    const id = saveToast(db());
    planNight(db(), TODAY, { kind: "dinner", recipeId: id });
    cookedIt(db(), TODAY, id);
    addChange(db(), { recipeId: id, nightDate: TODAY, note: "more jam" }, NOW);
    addChange(db(), { recipeId: id, note: "not tied to a night" }, NOW);

    deleteRecipe(db(), id, TODAY);

    expect(getNight(db(), TODAY)!.plannedTitle).toBe("Moon Toast");
    expect(db().select().from(changes).all()).toMatchObject([
      { note: "more jam", recipeId: null },
    ]);
  });
});
