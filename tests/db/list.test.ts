import { describe, expect, it } from "vitest";
import {
  addExtra,
  checkOff,
  checkOffExtra,
  clearDinner,
  getLines,
} from "@/lib/db/list";
import { listLines } from "@/lib/db/schema";
import { dropDinner, planNight } from "@/lib/db/nights";
import { deleteRecipe } from "@/lib/db/recipes";
import { NOW, saveToast, TODAY, testDb } from "./helpers";

const db = testDb();
const NEXT = "2027-01-01";

function planTwoNights() {
  const recipeId = saveToast(db());
  for (const nightDate of [TODAY, NEXT]) {
    planNight(db(), nightDate, { kind: "dinner", recipeId });
    checkOff(db(), { nightDate, name: "bread" }, NOW);
  }
  return recipeId;
}
const nightsWithLines = () => getLines(db()).map((line) => line.nightDate);

describe("List", () => {
  it("has one line for food checked off twice", () => {
    planNight(db(), TODAY, { kind: "leftovers" });

    checkOff(db(), { nightDate: TODAY, name: "bread" }, NOW);
    checkOff(db(), { nightDate: TODAY, name: "bread" }, NOW);

    expect(getLines(db())).toHaveLength(1);
  });

  it("holds Extras, checked off or not", () => {
    const id = addExtra(db(), { name: "foil" }, NOW);
    addExtra(db(), { name: "foil" }, NOW);

    checkOffExtra(db(), id, NOW);

    expect(getLines(db())).toMatchObject([
      { name: "foil", nightDate: null, checkedAt: NOW },
      { name: "foil", nightDate: null, checkedAt: null },
    ]);
  });

  it("clears a passed dinner and leaves the rest", () => {
    planTwoNights();
    addExtra(db(), { name: "foil" }, NOW);

    clearDinner(db(), TODAY);

    expect(getLines(db()).map((line) => line.nightDate)).toEqual([NEXT, null]);
  });

  it("takes a dropped dinner's lines off", () => {
    planTwoNights();

    dropDinner(db(), TODAY);

    expect(getLines(db()).map((line) => line.nightDate)).toEqual([NEXT]);
  });

  it.each([
    [
      "another dinner",
      () =>
        planNight(db(), TODAY, { kind: "dinner", recipeId: saveToast(db()) }),
    ],
    ["leftovers", () => planNight(db(), TODAY, { kind: "leftovers" })],
  ])("takes a night's lines off when %s replaces its dinner", (_, replace) => {
    planTwoNights();

    replace();

    expect(nightsWithLines()).toEqual([NEXT]);
  });

  it("keeps the lines, cleared or not, when a dinner is planned again", () => {
    const recipeId = planTwoNights();
    clearDinner(db(), TODAY);

    planNight(db(), TODAY, { kind: "dinner", recipeId });
    planNight(db(), NEXT, { kind: "dinner", recipeId });

    expect(nightsWithLines()).toEqual([NEXT]);
    expect(db().select().from(listLines).all()).toHaveLength(2);
  });

  it("takes the lines off nights opened by deleting their recipe", () => {
    const recipeId = planTwoNights();

    deleteRecipe(db(), recipeId, NEXT);

    expect(nightsWithLines()).toEqual([TODAY]);
  });
});
