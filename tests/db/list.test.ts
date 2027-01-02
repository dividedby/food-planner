import { describe, expect, it } from "vitest";
import {
  addExtra,
  checkOff,
  checkOffExtra,
  clearDinner,
  dropFromList,
  getDropped,
  getLines,
  getList,
  getThaw,
  listExtras,
  removeExtra,
  undoDrop,
} from "@/lib/db/list";
import { checkOffList } from "@/lib/db/check-off";
import { freezeNew } from "@/lib/db/kitchen";
import { listLines } from "@/lib/db/schema";
import {
  dropDinner,
  getNight,
  planNight,
  planWas,
  recordActual,
  cookedIt,
  setLocked,
} from "@/lib/db/nights";
import { addChange, deleteRecipe, saveRecipe } from "@/lib/db/recipes";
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

const plan = (date: string, recipeId: number) =>
  planNight(db(), date, { kind: "dinner", recipeId });
const save = (title: string, ingredients: string[], servings = 2) =>
  saveRecipe(
    db(),
    {
      title,
      sticker: "bread",
      original: {
        servings,
        ingredients: ingredients.map((text) => ({ text })),
        steps: [],
      },
    },
    NOW,
  );

describe("what the List is made of", () => {
  // TODAY is a Thursday, and next week ends on 10 January.
  it("has the dinners from today to the end of next week", () => {
    const id = saveToast(db());
    for (const date of ["2026-12-30", TODAY, "2027-01-10", "2027-01-11"]) {
      plan(date, id);
    }
    plan("2027-01-02", id);
    cookedIt(db(), "2027-01-02", id);

    const { dinners } = getList(db(), TODAY);

    expect(dinners.map((dinner) => dinner.date)).toEqual([TODAY, "2027-01-10"]);
  });

  it("sizes the lines as our version is shown", () => {
    const id = save("Comet Stew", ["1 cup milk"]);
    const edit = { op: "scale" as const, servings: 4 };
    addChange(db(), { recipeId: id, edit, verdict: "keep" }, NOW);
    plan(TODAY, id);

    const [dinner] = getList(db(), TODAY).dinners;

    expect(dinner.foods).toMatchObject([
      { food: "milk", amounts: { parts: [{ quantity: 2, unit: "cup" }] } },
    ]);
  });

  const passedDates = () =>
    getList(db(), TODAY).passed.map((dinner) => dinner.date);

  it("has the passed dinners of the last seven days that weren't made", () => {
    const id = saveToast(db());
    for (const date of ["2026-12-23", "2026-12-24", "2026-12-29"]) {
      plan(date, id);
    }
    plan("2026-12-30", id);
    cookedIt(db(), "2026-12-30", id);
    plan("2026-12-28", id);
    recordActual(db(), "2026-12-28", { kind: "ate-out" });

    expect(passedDates()).toEqual(["2026-12-24", "2026-12-28", "2026-12-29"]);

    clearDinner(db(), "2026-12-24");
    clearDinner(db(), "2026-12-24");

    expect(passedDates()).toEqual(["2026-12-28", "2026-12-29"]);
  });

  it("drops a passed dinner with nothing to buy, unless it has lines", () => {
    const id = save("Comet Stew", ["1 tsp salt"]);
    plan("2026-12-29", id);
    plan("2026-12-30", id);
    checkOff(db(), { nightDate: "2026-12-30", name: "salt" }, NOW);

    expect(getList(db(), TODAY).passed).toMatchObject([
      { date: "2026-12-30", title: "Comet Stew", missing: [] },
    ]);
  });

  it("leaves what was bought out of what a passed dinner is missing", () => {
    plan("2026-12-30", save("Comet Stew", ["1 cup milk", "2 limes"]));
    checkOff(db(), { nightDate: "2026-12-30", name: "Milk" }, NOW);

    expect(getList(db(), TODAY).passed[0].missing).toMatchObject([
      { food: "lime" },
    ]);
  });

  it("removes only the Extra the page showed", () => {
    const id = addExtra(db(), { name: "foil" }, NOW);

    removeExtra(db(), id, NOW.getTime() - 1);
    expect(listExtras(db())).toHaveLength(1);

    removeExtra(db(), id, NOW.getTime());
    expect(listExtras(db())).toHaveLength(0);
  });
});

describe("what to thaw for tomorrow", () => {
  const freeze = (quantity: number) => {
    const frozen = { quantity, unit: null, frozenOn: TODAY };
    freezeNew(db(), { name: "Chicken thighs", ...frozen }, TODAY);
  };
  const thighs = (count: number) =>
    save("Comet Stew", [`${count} chicken thighs`]);
  const thawed = () =>
    getThaw(db(), TODAY)?.thaw.map(({ food, amounts }) => [
      food,
      amounts.parts,
    ]);
  const of = (quantity: number) => [
    ["chicken-thigh", [{ quantity, unit: null }]],
  ];

  it("names tomorrow's dinner, after tonight's has had its share", () => {
    freeze(4);
    plan(TODAY, thighs(3));
    plan(NEXT, save("Moon Bake", ["3 chicken thighs"]));

    expect(getThaw(db(), TODAY)).toMatchObject({
      date: NEXT,
      title: "Moon Bake",
    });
    expect(thawed()).toEqual(of(1));

    cookedIt(db(), TODAY, getNight(db(), TODAY)!.plannedRecipeId!);
    // What's left is what the freezer says, once tonight's is recorded.
    expect(thawed()).toEqual(of(3));
  });

  it("still says what was frozen once the rest is checked off", () => {
    freeze(4);
    plan(NEXT, thighs(6));
    expect(thawed()).toEqual(of(4));

    checkOffList(db(), { keys: ["chicken-thigh"] }, NOW);

    expect(getLines(db())).toMatchObject([{ nightDate: NEXT, amount: "2" }]);
    expect(thawed()).toEqual(of(4));
  });

  it("still says it when the rest was bought for a later dinner", () => {
    freeze(4);
    plan(NEXT, thighs(3));
    plan("2027-01-04", thighs(3));

    checkOffList(db(), { keys: ["chicken-thigh"] }, NOW);

    expect(getLines(db())).toMatchObject([
      { nightDate: "2027-01-04", amount: "2" },
    ]);
    expect(thawed()).toEqual(of(3));
  });

  it.each<[string, () => void]>([
    ["leftovers", () => planNight(db(), NEXT, { kind: "leftovers" })],
    ["eating out", () => planNight(db(), NEXT, { kind: "eating-out" })],
    ["an open night", () => {}],
    [
      "a recorded night",
      () => {
        plan(NEXT, thighs(2));
        recordActual(db(), NEXT, { kind: "ate-out" });
      },
    ],
    [
      "a deleted recipe",
      () => {
        const id = thighs(2);
        plan(NEXT, id);
        deleteRecipe(db(), id, TODAY);
      },
    ],
    ["a dinner later than tomorrow", () => plan("2027-01-02", thighs(2))],
  ])("is nothing for %s", (_, fill) => {
    freeze(4);
    fill();

    expect(getThaw(db(), TODAY)).toBeUndefined();
  });
});

describe("Drop and Undo", () => {
  const drop = (date = TODAY) =>
    dropFromList(db(), date, planWas(db(), date), TODAY);
  function planned() {
    const recipeId = saveToast(db());
    plan(TODAY, recipeId);
    checkOff(db(), { nightDate: TODAY, name: "bread" }, NOW);
    return recipeId;
  }

  it("takes the dinner off and puts it back with its lines", () => {
    const recipeId = planned();

    const { result, token } = drop();

    expect(result).toBe("saved");
    expect(getNight(db(), TODAY)!.plannedKind).toBeNull();
    expect(getLines(db())).toEqual([]);

    expect(undoDrop(db(), token!, TODAY)).toBe("saved");
    // Sent twice.
    expect(undoDrop(db(), token!, TODAY)).toBe("saved");
    expect(getNight(db(), TODAY)!.plannedRecipeId).toBe(recipeId);
    expect(getLines(db())).toMatchObject([
      { nightDate: TODAY, name: "bread", checkedAt: NOW },
    ]);
  });

  it("hands the same token to a Drop sent twice", () => {
    planned();
    const was = planWas(db(), TODAY);

    const first = dropFromList(db(), TODAY, was, TODAY);
    const second = dropFromList(db(), TODAY, was, TODAY);

    expect(second).toEqual(first);
  });

  it("refuses a page that showed another plan, and a locked night", () => {
    planned();
    const was = planWas(db(), TODAY);
    setLocked(db(), TODAY, true);
    expect(dropFromList(db(), TODAY, was, TODAY)).toEqual({ result: "fixed" });

    setLocked(db(), TODAY, false);
    planNight(db(), TODAY, { kind: "leftovers" });
    expect(dropFromList(db(), TODAY, was, TODAY)).toEqual({ result: "stale" });
  });

  it.each<[string, string, (recipeId: number) => void]>([
    ["planned", "taken", (id) => plan(TODAY, id)],
    ["recorded", "taken", () => recordActual(db(), TODAY, { kind: "ate-out" })],
    ["locked", "fixed", () => setLocked(db(), TODAY, true)],
    ["left without its recipe", "gone", (id) => deleteRecipe(db(), id, TODAY)],
  ])("won't undo once the night is %s", (_, refused, happen) => {
    const recipeId = planned();
    const { token } = drop();
    happen(recipeId);

    expect(undoDrop(db(), token!, TODAY)).toBe(refused);
    expect(getLines(db())).toEqual([]);
  });

  it("won't undo again once the night has changed since", () => {
    planned();
    const { token } = drop();
    undoDrop(db(), token!, TODAY);
    dropDinner(db(), TODAY);

    expect(undoDrop(db(), token!, TODAY)).toBe("taken");
  });

  it("is too late once it's forgotten, and only so many are kept", () => {
    const recipeId = saveToast(db());
    const tokens = Array.from({ length: 51 }, () => {
      plan(TODAY, recipeId);
      return drop().token!;
    });

    expect(getDropped(db(), tokens[0])).toBeUndefined();
    expect(getDropped(db(), tokens[1])).toBeDefined();
    expect(undoDrop(db(), tokens[0], TODAY)).toBe("late");
  });
});
