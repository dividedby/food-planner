// A simple meal on a night: what goes on the List and into the meal eaten, and
// what moving, editing and undoing do to its number and ticks.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { asks } from "@/app/plan/said";
import { addFoodRule } from "@/lib/db/household";
import { freezeNew } from "@/lib/db/kitchen";
import { getLeft } from "@/lib/db/left";
import {
  clearDinner,
  dropFromList,
  getList,
  getThaw,
  undoDrop,
} from "@/lib/db/list";
import { checkOffList } from "@/lib/db/check-off";
import {
  answerDisplaced,
  changePlan,
  cookedIt,
  dropDinner,
  getNight,
  moveNight,
  planNight,
  planWas,
  recordActual,
  recordNight,
  swapNights,
  undoRecord,
  undoWas,
} from "@/lib/db/nights";
import {
  addSteps,
  deleteRecipe,
  editSimpleMeal,
  getRecipe,
  listRecipes,
  plannedRows,
  saveSimpleMeal,
  simpleWas,
} from "@/lib/db/recipes";
import { nights } from "@/lib/db/schema";
import { writeAmounts } from "@/lib/kitchen/list";
import { NOW, saveToast, testDb, TODAY } from "./helpers";

const db = testDb();
const TOMORROW = "2027-01-01";
const LATER = "2027-01-02";

const MEAL = {
  title: "Toast supper",
  need: ["2 slices bread", "2 eggs", "1 avocado"],
  extras: ["2 tbsp salsa", "1/4 cup sour cream", "2 tbsp peanut butter"],
};
const save = (meal: Partial<typeof MEAL> = {}) =>
  saveSimpleMeal(db(), { ...MEAL, ...meal }, NOW);
const recipe = (id: number) => getRecipe(db(), id)!;
const made = (id: number) => recipe(id).createdAt.getTime();
const idOf = (id: number, text: string) =>
  recipe(id).original.ingredients.find((line) => line.text === text)!.id;
const picks = (id: number, eating: number | null, ...extras: string[]) => ({
  eating,
  extras: extras.map((text) => idOf(id, text)),
});
const plan = (
  id: number,
  date: string,
  eating: number | null,
  ...extras: string[]
) =>
  planNight(db(), date, {
    kind: "dinner",
    recipeId: id,
    picks: picks(id, eating, ...extras),
  });
const dinner = (date: string) =>
  getList(db(), TODAY).dinners.find((one) => one.date === date)!;
const listed = (date: string) =>
  Object.fromEntries(
    dinner(date).foods.map((one) =>
      "check" in one
        ? [one.check, "check"]
        : [one.food, writeAmounts(one.amounts)],
    ),
  );
const nightOf = (date: string) => getNight(db(), date)!;
const warning = (date: string) =>
  plannedRows(db(), [nightOf(date)]).get(date)!.warning?.text;

describe("the List for a simple meal", () => {
  it("has the must-haves and that night's ticks, times the number", () => {
    const id = save();

    plan(id, TODAY, 4, "2 tbsp salsa", "1/4 cup sour cream");

    expect(listed(TODAY)).toEqual({
      bread: "8 slices",
      egg: "8",
      avocado: "4",
      salsa: "1/2 cup",
      "sour-cream": "1 cup",
    });
  });

  it("keeps one meal on two nights apart", () => {
    const id = save({ need: ["2 eggs"] });

    plan(id, TODAY, 2, "2 tbsp salsa");
    plan(id, TOMORROW, 3, "1/4 cup sour cream");

    expect(listed(TODAY)).toEqual({ egg: "4", salsa: "1/4 cup" });
    expect(listed(TOMORROW)).toEqual({ egg: "6", "sour-cream": "3/4 cup" });
    const total = getList(db(), TODAY).totals.get("egg")!;
    expect(writeAmounts(total.amounts)).toBe("10");
  });

  it("says “each” with the number skipped, and never adds that up", () => {
    plan(save({ need: ["2 slices bread"], extras: [] }), TODAY, null);
    planNight(db(), TOMORROW, { kind: "dinner", recipeId: saveToast(db()) });

    expect(listed(TODAY)).toEqual({ bread: "2 slices each" });
    const total = getList(db(), TODAY).totals.get("bread")!;
    expect(writeAmounts(total.amounts)).toBe("2 slices each + 2 slices");
  });

  it("keeps a two-part “each” amount whole once it's checked off", () => {
    plan(save({ need: ["1 cup plus 1 tbsp salsa"], extras: [] }), TODAY, null);
    expect(listed(TODAY)).toEqual({ salsa: "1 cup and 1 tbsp each" });

    checkOffList(db(), { keys: ["salsa"] }, NOW);

    expect(getList(db(), TODAY).basket[0].amount).toBe("1 cup and 1 tbsp each");
  });

  it.each([
    [4, { "chicken-thigh": "2" }, "4 chicken thighs"],
    [null, {}, ""],
  ])(
    "with %s eating, takes from the freezer only what it can count",
    (eating, buys, thawed) => {
      const frozen = { quantity: 6, unit: null, frozenOn: TODAY };
      freezeNew(db(), { name: "chicken thighs", ...frozen }, TODAY);
      const id = save({ need: ["1 chicken thigh"], extras: [] });

      plan(id, TOMORROW, eating);
      planNight(db(), LATER, {
        kind: "dinner",
        recipeId: save({ need: ["4 chicken thighs"], extras: [] }),
        picks: { eating: 1, extras: [] },
      });

      expect(listed(LATER)).toEqual(buys);
      const [first] = getThaw(db(), TODAY)!.thaw;
      expect(writeAmounts(first.amounts)).toBe(thawed ? "4" : "");
    },
  );

  it("thaws nothing for an extra that isn't ticked", () => {
    const frozen = { quantity: 6, unit: null, frozenOn: TODAY };
    freezeNew(db(), { name: "chicken thighs", ...frozen }, TODAY);
    const id = save({ need: ["2 eggs"], extras: ["1 chicken thigh"] });

    plan(id, TOMORROW, 2);
    expect(getThaw(db(), TODAY)).toBeUndefined();

    plan(id, TOMORROW, 2, "1 chicken thigh");
    expect(getThaw(db(), TODAY)!.thaw).toHaveLength(1);
  });

  it("stops asking for an extra unticked after it was checked off", () => {
    const id = save({ need: ["2 eggs"] });
    plan(id, TODAY, 2, "2 tbsp salsa");
    checkOffList(db(), { keys: ["salsa"] }, NOW);

    plan(id, TODAY, 2);

    expect(listed(TODAY)).toEqual({ egg: "4" });
  });

  it("names only the ticked extras as missing once the night has passed", () => {
    const id = save({ need: ["2 eggs"] });
    plan(id, TODAY, 2, "2 tbsp salsa");

    const [passed] = getList(db(), TOMORROW).passed;

    expect(passed.missing.map((one) => "food" in one && one.food)).toEqual([
      "egg",
      "salsa",
    ]);
    clearDinner(db(), TODAY);
    expect(getList(db(), TOMORROW).passed).toEqual([]);
  });
});

describe("a planned simple meal's kitchen marks", () => {
  it.each([
    [1, { group: "everything", get: [] }],
    [4, { group: "few", get: ["chicken-thigh"] }],
  ])("go by the number eating: %i", (eating, stock) => {
    const frozen = { quantity: 2, unit: null, frozenOn: TODAY };
    freezeNew(db(), { name: "chicken thighs", ...frozen }, TODAY);
    const id = save({ need: ["1 chicken thigh"], extras: [] });

    plan(id, TODAY, eating);

    const row = plannedRows(db(), [nightOf(TODAY)]).get(TODAY)!;
    expect(row.stock).toMatchObject(stock);
  });
});

describe("a planned simple meal's warnings", () => {
  it("go by the must-haves and that night's ticks", () => {
    addFoodRule(db(), "allergy", "allergen:peanut", NOW);
    const id = save();

    plan(id, TODAY, 2);
    plan(id, TOMORROW, 2, "2 tbsp peanut butter");

    expect(warning(TODAY)).toBeUndefined();
    expect(warning(TOMORROW)).toBe("Has peanuts");
    // The meal itself warns of every food.
    expect(listRecipes(db())[0].warning?.text).toBe("Has peanuts");
    const [today, tomorrow] = getList(db(), TODAY).dinners;
    expect(today.warning).toBeUndefined();
    expect(tomorrow.warning?.text).toBe("Has peanuts");
  });

  it("never take an unknown food as safe", () => {
    addFoodRule(db(), "allergy", "allergen:peanut", NOW);
    const id = save({ need: ["2 eggs"], extras: ["moonroot paste"] });

    plan(id, TODAY, null, "moonroot paste");

    expect(warning(TODAY)).toBe("Check the label");
  });
});

describe("a night with a simple meal", () => {
  const choice = (id: number, eating: number | null, ...extras: string[]) => ({
    kind: "dinner" as const,
    recipeId: id,
    made: made(id),
    picks: picks(id, eating, ...extras),
  });

  it("saves, changes, refuses a stale page and takes a double tap", () => {
    const id = save();
    const first = choice(id, 2, "2 tbsp salsa");

    expect(changePlan(db(), TODAY, "open", first, TODAY)).toBe("saved");
    expect(changePlan(db(), TODAY, "open", first, TODAY)).toBe("saved");

    const was = planWas(db(), TODAY);
    expect(changePlan(db(), TODAY, was, choice(id, 3), TODAY)).toBe("saved");
    expect(changePlan(db(), TODAY, was, choice(id, 4), TODAY)).toBe("stale");
    expect(nightOf(TODAY).plannedPicks).toMatchObject({
      eating: 3,
      extras: [],
    });
  });

  it("refuses a tick for a line that isn't an extra now", () => {
    const id = save();
    const bad = { ...choice(id, 2), picks: picks(id, 2, "2 eggs") };

    expect(changePlan(db(), TODAY, "open", bad, TODAY)).toBe("stale");
    expect(getNight(db(), TODAY)).toBeUndefined();
  });

  it("opens next time with the last picks, also once cleared", () => {
    const id = save();
    plan(id, TODAY, 4, "2 tbsp salsa");

    dropDinner(db(), TODAY);

    expect(nightOf(TODAY).plannedPicks).toBeNull();
    expect(recipe(id).lastPicks).toEqual(picks(id, 4, "2 tbsp salsa"));
  });

  it("carries number and ticks through a move, a swap and a Drop's Undo", () => {
    const id = save();
    plan(id, TODAY, 4, "2 tbsp salsa");
    plan(id, TOMORROW, 2);
    const first = nightOf(TODAY).plannedPicks;
    const second = nightOf(TOMORROW).plannedPicks;

    swapNights(db(), TODAY, TOMORROW);
    expect(nightOf(TOMORROW).plannedPicks).toEqual(first);
    expect(nightOf(TODAY).plannedPicks).toEqual(second);

    moveNight(
      db(),
      { date: TOMORROW, was: planWas(db(), TOMORROW) },
      { date: LATER, was: "open" },
      TODAY,
    );
    expect(nightOf(LATER).plannedPicks).toEqual(first);
    expect(nightOf(TOMORROW).plannedPicks).toBeNull();

    const was = planWas(db(), LATER);
    const { token } = dropFromList(db(), LATER, was, TODAY);
    plan(id, TOMORROW, 6);
    expect(undoDrop(db(), token!, TODAY)).toBe("saved");
    expect(nightOf(LATER).plannedPicks).toEqual(first);
    expect(recipe(id).lastPicks!.eating).toBe(6);
  });

  it("carries them to the night a displaced dinner moves to", () => {
    const id = save();
    plan(id, TODAY, 4, "2 tbsp salsa");
    const first = nightOf(TODAY).plannedPicks;
    recordActual(db(), TODAY, { kind: "ate-out" });

    answerDisplaced(db(), TODAY, planWas(db(), TODAY), TOMORROW, TODAY);

    expect(nightOf(TOMORROW).plannedPicks).toEqual(first);
  });

  it("loses them to another plan, and with the meal deleted", () => {
    const id = save();
    plan(id, TODAY, 4);
    planNight(db(), TODAY, { kind: "leftovers" });
    expect(nightOf(TODAY).plannedPicks).toBeNull();

    plan(id, TODAY, 4);
    deleteRecipe(db(), id, TODAY);
    expect(nightOf(TODAY)).toMatchObject({
      plannedKind: null,
      plannedPicks: null,
    });
  });

  it("ignores picks made for another meal, as a rollback can leave", () => {
    const id = save();
    plan(id, TODAY, 4, "2 tbsp salsa");
    const other = save({ title: "Moon supper", need: ["2 eggs"] });
    // A release from before moves the recipe and leaves the picks.
    db()
      .update(nights)
      .set({ plannedRecipeId: other, plannedTitle: "Moon supper" })
      .where(eq(nights.date, TODAY))
      .run();

    expect(listed(TODAY)).toEqual({ egg: "2 each" });
    expect(dinner(TODAY).lines).toEqual([
      { text: "2 eggs", exact: true, each: true },
    ]);
  });
});

describe("cooking a simple meal", () => {
  const eaten = (date = TODAY) => nightOf(date).actualMeal!;
  const texts = () => eaten().ingredients.map((line) => line.text);
  const left = () => getLeft(db(), TODAY, {}, TODAY)!;
  const cooked = (id: number, eating: number | null, ...extras: string[]) => ({
    kind: "recipe" as const,
    recipeId: id,
    made: made(id),
    picks: picks(id, eating, ...extras),
  });

  it("keeps what was chosen for the night, at its number", () => {
    const id = save();
    plan(id, TODAY, 4, "2 tbsp salsa");

    cookedIt(db(), TODAY, id);

    expect(nightOf(TODAY).actualKind).toBe("made-it");
    expect(texts()).toEqual([...MEAL.need, "2 tbsp salsa"]);
    expect(eaten()).toMatchObject({ simple: true, servings: 4 });
    expect(asks(nightOf(TODAY)).ease).toBe(false);
  });

  it("takes picks for one that wasn't planned, once", () => {
    const id = save();
    const first = cooked(id, 3, "1/4 cup sour cream");
    const record = (choice: typeof first) =>
      recordNight(db(), TODAY, "open", choice, TODAY);

    expect(record(first)).toBe("saved");
    expect(record(first)).toBe("saved");
    expect(record(cooked(id, 5))).toBe("stale");

    expect(texts()).toEqual([...MEAL.need, "1/4 cup sour cream"]);
    expect(recipe(id).lastPicks).toEqual(first.picks);
    undoRecord(db(), TODAY, undoWas(nightOf(TODAY)), TODAY);
    expect(nightOf(TODAY).actualMeal).toBeNull();
  });

  it.each([
    [4, { quantity: 2, guess: "leave" }],
    [2, { quantity: 8, guess: 4 }],
  ])("guesses What’s left at %s eating", (eating, { quantity, guess }) => {
    const id = save({ need: ["2 chicken thighs"], extras: [] });
    const frozen = { quantity, unit: null, frozenOn: TODAY };
    freezeNew(db(), { name: "chicken thighs", ...frozen }, TODAY);
    plan(id, TODAY, eating);

    cookedIt(db(), TODAY, id);

    const [row] = left().rows;
    expect(row.guess).toBe(quantity >= eating * 2 ? guess : "used");
  });

  it("guesses nothing frozen with the number skipped", () => {
    const id = save({ need: ["2 chicken thighs"], extras: [] });
    const frozen = { quantity: 8, unit: null, frozenOn: TODAY };
    freezeNew(db(), { name: "chicken thighs", ...frozen }, TODAY);
    plan(id, TODAY, null);

    cookedIt(db(), TODAY, id);

    expect(eaten()).toMatchObject({ servings: 1, each: true });
    expect(left().rows[0].guess).toBe("leave");
  });

  it("never asks about an extra that wasn't ticked", () => {
    const id = save({ need: ["2 eggs"], extras: ["1 chicken thigh"] });
    const frozen = { quantity: 8, unit: null, frozenOn: TODAY };
    freezeNew(db(), { name: "chicken thighs", ...frozen }, TODAY);
    plan(id, TODAY, 2);

    cookedIt(db(), TODAY, id);

    expect(left().rows).toEqual([]);
  });

  it("keeps an old night's size once the meal has steps", () => {
    const id = save({ need: ["1 chicken thigh"], extras: [] });
    const frozen = { quantity: 8, unit: null, frozenOn: TODAY };
    freezeNew(db(), { name: "chicken thighs", ...frozen }, TODAY);
    plan(id, TODAY, 2);
    cookedIt(db(), TODAY, id);
    plan(id, TOMORROW, 4);

    addSteps(db(), id, ["Fry."], simpleWas(recipe(id)));

    expect(left().rows[0].guess).toBe(6);
  });
});

describe("editing a planned simple meal", () => {
  const edit = (id: number, meal: Partial<typeof MEAL>) =>
    editSimpleMeal(db(), id, { ...MEAL, ...meal }, simpleWas(recipe(id)));

  it("drops the tick of a line that's needed now, for good", () => {
    const id = save();
    plan(id, TODAY, 2, "2 tbsp salsa");
    const need = [...MEAL.need, "2 tbsp salsa"];
    const extras = MEAL.extras.slice(1);

    edit(id, { need, extras });
    edit(id, {});

    expect(nightOf(TODAY).plannedPicks!.extras).toEqual([]);
    expect(recipe(id).lastPicks!.extras).toEqual([]);
    expect(listed(TODAY)).not.toHaveProperty("salsa");
  });

  it("keeps the extra's tick when the same needed line goes", () => {
    const meal = { need: ["cheese", "2 eggs"], extras: ["cheese"] };
    const id = save(meal);
    const extra = recipe(id).extraLines![0];
    planNight(db(), TODAY, {
      kind: "dinner",
      recipeId: id,
      picks: { eating: 2, extras: [extra] },
    });

    edit(id, { need: ["2 eggs"], extras: ["cheese"] });

    expect(recipe(id).extraLines).toEqual([extra]);
    expect(nightOf(TODAY).plannedPicks!.extras).toEqual([extra]);
  });
});

describe("adding steps to a planned simple meal", () => {
  it("keeps the last number as our size, and stops buying extras", () => {
    const id = save({ need: ["2 eggs"] });
    plan(id, TODAY, 4, "2 tbsp salsa");

    addSteps(db(), id, ["Fry."], simpleWas(recipe(id)));

    expect(listed(TODAY)).toEqual({ egg: "8" });
    expect(planWas(db(), TODAY)).toBe(`dinner ${id} ${made(id)}`);
  });
});
