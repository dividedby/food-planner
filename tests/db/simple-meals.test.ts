import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addFoodRule } from "@/lib/db/household";
import { stockItem } from "@/lib/db/kitchen";
import { undoDrop, dropFromList } from "@/lib/db/list";
import {
  changePlan,
  cookedIt,
  getNight,
  planNight,
  recordNight,
} from "@/lib/db/nights";
import {
  addChange,
  addSteps,
  editSimpleMeal,
  getChanges,
  getOurVersion,
  getRecipe,
  listRecipes,
  saveSimpleMeal,
  simpleWas,
} from "@/lib/db/recipes";
import { recipes } from "@/lib/db/schema";
import { NOW, saveToast, testDb, TODAY } from "./helpers";

const db = testDb();

const MEAL = {
  title: "Toast supper",
  need: ["2 slices bread", "1 tbsp butter"],
  extras: ["2 tbsp peanut butter", "honey"],
};
const save = (meal: Partial<typeof MEAL> = {}) =>
  saveSimpleMeal(db(), { ...MEAL, ...meal }, NOW);
const recipe = (id: number) => getRecipe(db(), id)!;
const lines = (id: number) =>
  recipe(id).original.ingredients.map((line) => line.text);
const extras = (id: number) =>
  recipe(id)
    .original.ingredients.filter((line) =>
      recipe(id).extraLines!.includes(line.id),
    )
    .map((line) => line.text);
const idOf = (id: number, text: string) =>
  recipe(id).original.ingredients.find((line) => line.text === text)!.id;

describe("a simple meal", () => {
  it("keeps its extras apart, with amounts for one person", () => {
    const id = save();

    expect(recipe(id).kind).toBe("simple");
    expect(recipe(id).original).toMatchObject({ servings: 1, steps: [] });
    expect(lines(id)).toEqual([...MEAL.need, ...MEAL.extras]);
    expect(extras(id)).toEqual(MEAL.extras);
  });

  it("warns of every food, extras included", () => {
    addFoodRule(db(), "allergy", "allergen:peanut", NOW);

    save();

    expect(listRecipes(db())[0].warning).toEqual({
      text: "Has peanuts",
      allergy: true,
    });
  });

  it("asks the kitchen only for what's needed, not the extras", () => {
    stockItem(db(), { place: "fridge", name: "bread" }, TODAY);
    save({ need: ["2 slices bread", "2 eggs"] });

    expect(listRecipes(db())[0].stock!.get).toEqual(["egg"]);
  });

  it("has one version, whatever changes an older release added", () => {
    addFoodRule(db(), "allergy", "allergen:peanut", NOW);
    const id = save({ extras: ["honey"] });
    const edit = { op: "add-ingredient" as const, text: "peanuts" };
    addChange(db(), { recipeId: id, edit, verdict: "keep" }, NOW);

    expect(getChanges(db(), id)).toEqual([]);
    expect(getOurVersion(db(), id).body).toEqual(recipe(id).original);
    expect(listRecipes(db())[0].warning).toBeUndefined();
  });
});

describe("editing a simple meal", () => {
  const edit = (
    id: number,
    meal: Partial<typeof MEAL>,
    was = simpleWas(recipe(id)),
  ) => editSimpleMeal(db(), id, { ...MEAL, ...meal }, was);

  it("keeps a line's id over a new amount or box, and drops a gone one's", () => {
    const id = save();
    const bread = idOf(id, "2 slices bread");
    const honey = idOf(id, "honey");

    expect(
      edit(id, {
        need: ["3 slices bread", "honey"],
        extras: ["1 tbsp butter"],
      }),
    ).toBe("saved");

    expect(idOf(id, "3 slices bread")).toBe(bread);
    expect(idOf(id, "honey")).toBe(honey);
    expect(extras(id)).toEqual(["1 tbsp butter"]);
    expect(recipe(id).extraLines).toHaveLength(1);
  });

  it("refuses a stale form, and counts the same one twice as saved", () => {
    const id = save();
    const was = simpleWas(recipe(id));

    expect(edit(id, { title: "Moon supper" }, was)).toBe("saved");
    expect(edit(id, { title: "Moon supper" }, was)).toBe("saved");
    expect(edit(id, { title: "Sun supper" }, was)).toBe("stale");
    expect(edit(id, {}, was)).toBe("stale");
    expect(recipe(id).title).toBe("Moon supper");
  });

  it("sees an extra moved to needed as a change", () => {
    const id = save();
    const was = simpleWas(recipe(id));

    edit(id, { need: [...MEAL.need, MEAL.extras[0]], extras: ["honey"] }, was);

    expect(extras(id)).toEqual(["honey"]);
    expect(edit(id, { title: "Sun supper" }, was)).toBe("stale");
  });
});

describe("adding steps", () => {
  const add = (id: number, steps: string[], was = simpleWas(recipe(id))) =>
    addSteps(db(), id, steps, was);

  it("makes a recipe with optional extras and the amounts as written", () => {
    const id = save();

    expect(add(id, ["Toast the bread."])).toBe("saved");

    expect(recipe(id)).toMatchObject({ kind: "full", extraLines: null });
    expect(recipe(id).original.servings).toBe(1);
    expect(lines(id)).toEqual([
      "2 slices bread",
      "1 tbsp butter",
      "2 tbsp peanut butter, optional",
      "honey, optional",
    ]);
    expect(recipe(id).original.steps.map((step) => step.text)).toEqual([
      "Toast the bread.",
    ]);
  });

  it("writes once, and refuses a stale page or a second set of steps", () => {
    const id = save();
    const was = simpleWas(recipe(id));
    editSimpleMeal(db(), id, { ...MEAL, title: "Moon supper" }, was);

    expect(add(id, ["Toast."], was)).toBe("stale");
    expect(recipe(id).kind).toBe("simple");

    const now = simpleWas(recipe(id));
    expect(add(id, ["Toast."], now)).toBe("saved");
    expect(add(id, ["Toast."], now)).toBe("saved");
    expect(add(id, ["Fry."], now)).toBe("full");
    expect(editSimpleMeal(db(), id, MEAL, now)).toBe("full");
    expect(lines(id)).toHaveLength(4);
  });
});

describe("no night takes a simple meal", () => {
  const made = (id: number) => recipe(id).createdAt.getTime();
  const dinner = (id: number) => ({
    kind: "dinner" as const,
    recipeId: id,
    made: made(id),
  });

  it("refuses it wherever a dinner is planned or recorded", () => {
    const id = save();
    const cooked = { kind: "recipe" as const, recipeId: id, made: made(id) };

    expect(() => planNight(db(), TODAY, dinner(id))).toThrow(/simple meal/);
    expect(() => cookedIt(db(), TODAY, id)).toThrow(/simple meal/);
    expect(changePlan(db(), TODAY, "open", dinner(id), TODAY)).toBe("gone");
    expect(recordNight(db(), TODAY, "open", cooked, TODAY)).toBe("gone");
    expect(getNight(db(), TODAY)).toBeUndefined();
  });

  it("refuses to bring one back with a Drop's Undo", () => {
    const id = saveToast(db());
    planNight(db(), TODAY, dinner(id));
    const was = `dinner ${id} ${made(id)}`;
    const { token } = dropFromList(db(), TODAY, was, TODAY);
    // Only a database an older release wrote to could hold this.
    db()
      .update(recipes)
      .set({ kind: "simple" })
      .where(eq(recipes.id, id))
      .run();

    expect(undoDrop(db(), token!, TODAY)).toBe("gone");
    expect(getNight(db(), TODAY)!.plannedKind).toBeNull();
  });
});
