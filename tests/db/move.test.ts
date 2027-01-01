// Moving a night's plan for a page that showed both nights, on a temporary
// database.

import { describe, expect, it } from "vitest";
import { checkOff, getLines } from "@/lib/db/list";
import {
  getNight,
  moveNight,
  planNight,
  planWas,
  recordActual,
  setBadge,
  setLocked,
} from "@/lib/db/nights";
import { deleteRecipe, saveRecipe } from "@/lib/db/recipes";
import { NOW, saveToast, TODAY, testDb } from "./helpers";

const db = testDb();
const NEXT = "2027-01-01";
const LATER = "2027-01-02";
const PAST = "2026-12-01";

const planToast = (date: string) => {
  const recipeId = saveToast(db());
  planNight(db(), date, { kind: "dinner", recipeId });
  return recipeId;
};
const shown = (date: string) => ({ date, was: planWas(db(), date) });
const move = (from: string, to: string) =>
  moveNight(db(), shown(from), shown(to), TODAY);
const kinds = (...dates: string[]) =>
  dates.map((date) => getNight(db(), date)?.plannedKind ?? null);
const buy = (nightDate: string, name: string) =>
  checkOff(db(), { nightDate, name }, NOW);
const linesByNight = () =>
  getLines(db())
    .map((line) => `${line.nightDate} ${line.name}`)
    .sort();

describe("moving a night", () => {
  it("takes an open night, and opens the one it left", () => {
    const id = planToast(TODAY);
    buy(TODAY, "bread");

    expect(move(TODAY, NEXT)).toBe("saved");

    expect(kinds(TODAY, NEXT)).toEqual([null, "dinner"]);
    expect(getNight(db(), NEXT)!.plannedRecipeId).toBe(id);
    expect(linesByNight()).toEqual([`${NEXT} bread`]);
  });

  it("swaps with a planned night, List lines and all", () => {
    planToast(TODAY);
    planNight(db(), NEXT, { kind: "leftovers" });
    buy(TODAY, "bread");
    buy(NEXT, "limes");

    expect(move(TODAY, NEXT)).toBe("saved");

    expect(kinds(TODAY, NEXT)).toEqual(["leftovers", "dinner"]);
    expect(linesByNight()).toEqual([`${TODAY} limes`, `${NEXT} bread`]);
  });

  it("leaves badges and locks with their dates", () => {
    planToast(TODAY);
    setBadge(db(), TODAY, "date-night");
    setBadge(db(), NEXT, "birthday");

    move(TODAY, NEXT);

    expect(getNight(db(), TODAY)!.badge).toBe("date-night");
    expect(getNight(db(), NEXT)!.badge).toBe("birthday");
    expect(getNight(db(), TODAY)!.locked).toBe(false);
  });

  it.each([
    ["open", () => {}],
    ["planned", () => planNight(db(), NEXT, { kind: "eating-out" })],
  ])("never swaps back on a double tap, from a %s night", (_, fill) => {
    planToast(TODAY);
    fill();
    const from = shown(TODAY);
    const to = shown(NEXT);

    expect(moveNight(db(), from, to, TODAY)).toBe("saved");
    const after = [getNight(db(), TODAY), getNight(db(), NEXT)];

    expect(moveNight(db(), from, to, TODAY)).toBe("saved");
    expect([getNight(db(), TODAY), getNight(db(), NEXT)]).toEqual(after);
  });

  it.each([
    ["from", TODAY],
    ["to", NEXT],
  ])("refuses when the %s night changed", (_, changed) => {
    planToast(TODAY);
    const from = shown(TODAY);
    const to = shown(NEXT);
    planNight(db(), changed, { kind: "leftovers" });
    const before = kinds(TODAY, NEXT);

    expect(moveNight(db(), from, to, TODAY)).toBe("stale");
    expect(kinds(TODAY, NEXT)).toEqual(before);
  });

  it("tells a recipe from a later one with its id", () => {
    const id = planToast(TODAY);
    const from = shown(TODAY);
    deleteRecipe(db(), id, TODAY);
    const reused = saveRecipe(
      db(),
      { title: "Comet Stew", original: { ingredients: [], steps: [] } },
      new Date("2027-01-01T18:00:00Z"),
    );
    expect(reused).toBe(id);
    planNight(db(), TODAY, { kind: "dinner", recipeId: reused });

    expect(moveNight(db(), from, shown(NEXT), TODAY)).toBe("stale");
  });

  it.each([
    ["the first night has passed", PAST, NEXT, () => {}],
    ["the second night has passed", TODAY, PAST, () => {}],
    ["the first is locked", TODAY, NEXT, () => setLocked(db(), TODAY, true)],
    ["the second is locked", TODAY, NEXT, () => setLocked(db(), NEXT, true)],
    [
      "the first is recorded",
      TODAY,
      NEXT,
      () => recordActual(db(), TODAY, { kind: "ate-out" }),
    ],
    [
      "the second is recorded",
      TODAY,
      NEXT,
      () => recordActual(db(), NEXT, { kind: "ate-out" }),
    ],
    ["it's the same night", TODAY, TODAY, () => {}],
  ])("moves nothing when %s", (_, from, to, fix) => {
    planToast(from);
    fix();
    const before = [getNight(db(), from), getNight(db(), to)];

    expect(move(from, to)).toBe("fixed");
    expect([getNight(db(), from), getNight(db(), to)]).toEqual(before);
  });

  it("moves nothing from an open night", () => {
    planToast(NEXT);

    expect(move(LATER, NEXT)).toBe("fixed");
    expect(move(LATER, TODAY)).toBe("fixed");
    expect(kinds(LATER, NEXT, TODAY)).toEqual([null, "dinner", null]);
  });
});
