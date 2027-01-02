import { describe, expect, it } from "vitest";
import {
  addChange,
  clarifyLine,
  correctOriginal,
  getChanges,
  getOurVersion,
  getRecipe,
  saveRecipe,
  setVerdict,
} from "@/lib/db/recipes";
import { cookedIt, getNight, planNight } from "@/lib/db/nights";
import type { ChangeEdit } from "@/lib/db/schema";
import { NOW, saveToast, testDb } from "./helpers";

const db = testDb();

const keep = (recipeId: number, edit: ChangeEdit) =>
  addChange(db(), { recipeId, edit, verdict: "keep" }, NOW);
const texts = (lines: { text: string }[]) => lines.map((line) => line.text);

describe("recipes", () => {
  it("saves the recipe with its source", () => {
    const id = saveRecipe(
      db(),
      {
        title: "Cloud Soup",
        source: { kind: "book", name: "A Made-Up Book" },
        sourceDetail: "page 12",
        original: { ingredients: [{ text: "1 cloud" }], steps: [] },
      },
      NOW,
    );

    expect(getRecipe(db(), id)).toMatchObject({
      title: "Cloud Soup",
      kind: "full",
      sourceDetail: "page 12",
      source: { kind: "book", name: "A Made-Up Book" },
      original: { ingredients: [{ id: "i1", text: "1 cloud" }] },
    });
  });

  it("shows the Original plus kept changes as our version", () => {
    const id = saveToast(db());
    keep(id, { op: "replace-ingredient", line: "i2", text: "2 moon pears" });
    const added = keep(id, { op: "add-ingredient", text: "butter" });
    keep(id, { op: "replace-ingredient", line: `c${added}`, text: "ghee" });
    keep(id, { op: "remove-step", step: "s3" });
    keep(id, { op: "add-step", text: "Toast it twice." });
    keep(id, { op: "set", field: "servings", value: 4 });
    keep(id, { op: "set", field: "title", value: "Our Moon Toast" });

    const { title, body } = getOurVersion(db(), id);

    expect(title).toBe("Our Moon Toast");
    expect(body.servings).toBe(4);
    expect(texts(body.ingredients)).toEqual([
      "2 slices bread",
      "2 moon pears",
      "ghee",
    ]);
    expect(texts(body.steps)).toEqual(["Toast it twice."]);
    expect(getRecipe(db(), id)).toMatchObject({
      title: "Moon Toast",
      original: { servings: 2 },
    });
  });

  it("leaves out undecided and Not again changes", () => {
    const id = saveToast(db());
    const edit: ChangeEdit = { op: "add-ingredient", text: "jam" };
    addChange(db(), { recipeId: id, edit }, NOW);
    addChange(db(), { recipeId: id, edit, verdict: "not-again" }, NOW);

    expect(getOurVersion(db(), id).body.ingredients).toHaveLength(2);
  });

  it("goes back when a verdict is flipped", () => {
    const id = saveToast(db());
    const change = keep(id, { op: "remove-ingredient", line: "i1" });
    expect(getOurVersion(db(), id).body.ingredients).toHaveLength(1);

    setVerdict(db(), change, "not-again");

    expect(getOurVersion(db(), id).body.ingredients).toHaveLength(2);
  });

  it.each([
    ["an edit naming a missing line", { op: "remove-ingredient", line: "i9" }],
    ["a replacement of a missing step", { op: "replace-step", step: "s9" }],
    ["an unknown op", { op: "flambe" }],
    ["an unknown field", { op: "set", field: "ingredients", value: "none" }],
  ])("skips %s", (_, edit) => {
    const id = saveToast(db());
    const before = getOurVersion(db(), id);
    keep(id, edit as ChangeEdit);

    expect(getOurVersion(db(), id)).toEqual(before);
  });

  it("corrects the Original and keeps kept changes applied", () => {
    const id = saveToast(db());
    keep(id, { op: "replace-ingredient", line: "i1", text: "rye bread" });

    correctOriginal(db(), id, {
      title: "Moon Toasts",
      original: {
        ingredients: [
          { id: "i1", text: "3 slices bread" },
          { id: "i2", text: "1 sun pear" },
        ],
        steps: [{ id: "s3", text: "Toast the bread well." }],
      },
    });

    expect(getRecipe(db(), id)!.original.ingredients[0].text).toBe(
      "3 slices bread",
    );
    const { title, body } = getOurVersion(db(), id);
    expect(title).toBe("Moon Toasts");
    expect(texts(body.ingredients)).toEqual(["rye bread", "1 sun pear"]);
  });

  it("never gives a new line an id the recipe has used", () => {
    const id = saveToast(db());
    const bread = { id: "i1", text: "2 slices bread" };
    const correct = (ingredients: { id?: string; text: string }[]) =>
      correctOriginal(db(), id, {
        title: "Moon Toast",
        original: { ingredients, steps: [] },
      });
    keep(id, { op: "remove-ingredient", line: "i2" });

    correct([bread]);
    correct([bread, { text: "1 comet lime" }]);

    const added = getRecipe(db(), id)!.original.ingredients[1].id;
    expect(["i1", "i2", "s3"]).not.toContain(added);
    expect(getOurVersion(db(), id).body.ingredients).toHaveLength(2);
    expect(() => correct([{ id: "i2", text: "1 moon pear" }])).toThrow();
    expect(() => correct([bread, bread])).toThrow();
  });

  it.each([
    ["the corrected title", undefined, "Sun Toast"],
    ["our version's title", "Our Toast", "Our Toast"],
  ])("renames nights still to happen with %s", (_, ourTitle, expected) => {
    const id = saveToast(db());
    for (const date of ["2026-12-01", "2027-01-01"]) {
      planNight(db(), date, { kind: "dinner", recipeId: id });
    }
    cookedIt(db(), "2026-12-01", id);
    if (ourTitle) keep(id, { op: "set", field: "title", value: ourTitle });

    correctOriginal(db(), id, {
      title: "Sun Toast",
      original: { ingredients: [], steps: [] },
    });

    expect(getNight(db(), "2027-01-01")!.plannedTitle).toBe(expected);
    expect(getNight(db(), "2026-12-01")!.plannedTitle).toBe("Moon Toast");
  });

  it("counts a fix as saved with its categories in another order", () => {
    const id = saveToast(db());
    const title = "Moon Toast";
    const before = getRecipe(db(), id)!.original;
    const withSet = (...categories: string[]) => ({
      ...before,
      category: categories[0],
      categories,
    });
    const fix = (...categories: string[]) =>
      correctOriginal(
        db(),
        id,
        { title, original: withSet(...categories) },
        { title, original: before },
      );
    expect(fix("slow-cooker", "one-pot", "oven")).toBe(true);

    // The form is now stale, so only "already so" lets this through.
    expect(fix("slow-cooker", "oven", "one-pot")).toBe(true);
    expect(getRecipe(db(), id)!.original.categories).toEqual(
      withSet("slow-cooker", "one-pot", "oven").categories,
    );
  });

  it("refuses a second recipe with the same URL", () => {
    saveToast(db(), "https://example.test/toast");

    expect(() => saveToast(db(), "https://example.test/toast")).toThrow();
  });
});

describe("clarifyLine", () => {
  const save = (...ingredients: string[]) =>
    saveRecipe(
      db(),
      {
        title: "Comet Hash",
        original: {
          servings: 4,
          ingredients: ingredients.map((text) => ({ text })),
          steps: [],
        },
      },
      NOW,
    );
  const original = (id: number) =>
    texts(getRecipe(db(), id)!.original.ingredients);
  const ours = (id: number) => texts(getOurVersion(db(), id).body.ingredients);
  const edits = (id: number) =>
    getChanges(db(), id).map(({ edit }) => edit && "text" in edit && edit.text);
  const answer = (
    id: number,
    line: string,
    shown: string,
    { choice = "black-pepper", onOriginal = false } = {},
  ) => clarifyLine(db(), id, { line, shown, choice, onOriginal });

  it("writes the word into the recipe's own line, keeping its id", () => {
    const id = save("1 moon yam", "1 pepper, to taste");

    expect(answer(id, "i2", "1 pepper, to taste")).toBe(true);

    expect(getRecipe(db(), id)!.original.ingredients[1]).toEqual({
      id: "i2",
      text: "1 black pepper, to taste",
    });
    expect(ours(id)).toEqual(["1 moon yam", "1 black pepper, to taste"]);
    expect(getChanges(db(), id)).toEqual([]);
  });

  it.each([false, true])(
    "writes it in a kept swap and the line it swapped (from the Original: %s)",
    (onOriginal) => {
      const id = save("1/2 pepper");
      const change = keep(id, {
        op: "replace-ingredient",
        line: "i1",
        text: "1 pepper",
        at: 2,
      });
      const before = getChanges(db(), id)[0];

      const shown = onOriginal ? "1/2 pepper" : "1 pepper";
      expect(answer(id, "i1", shown, { onOriginal })).toBe(true);

      expect(original(id)).toEqual(["1/2 black pepper"]);
      expect(getChanges(db(), id)).toEqual([
        {
          ...before,
          id: change,
          edit: {
            op: "replace-ingredient",
            line: "i1",
            text: "1 black pepper",
            at: 2,
          },
        },
      ]);
    },
  );

  it("leaves a line we added in our words, and the Original alone", () => {
    const id = save("1 moon yam");
    const added = keep(id, { op: "add-ingredient", text: "onion and pepper" });

    expect(answer(id, `c${added}`, "onion and pepper")).toBe(true);

    expect(ours(id)).toEqual(["1 moon yam", "onion and black pepper"]);
    expect(original(id)).toEqual(["1 moon yam"]);
    expect(getChanges(db(), id)).toHaveLength(1);
  });

  it("writes only the latest of our words for a line", () => {
    const id = save("1 moon yam");
    const added = keep(id, { op: "add-ingredient", text: "pepper" });
    keep(id, {
      op: "replace-ingredient",
      line: `c${added}`,
      text: "1/2 pepper",
    });

    expect(answer(id, `c${added}`, "1/2 pepper")).toBe(true);

    expect(edits(id)).toEqual(["pepper", "1/2 black pepper"]);
  });

  it("leaves Not again and undecided changes as they were", () => {
    const id = save("1 pepper");
    const edit: ChangeEdit = {
      op: "replace-ingredient",
      line: "i1",
      text: "3 pepper",
    };
    addChange(db(), { recipeId: id, edit, verdict: "not-again" }, NOW);
    addChange(db(), { recipeId: id, edit }, NOW);

    expect(answer(id, "i1", "1 pepper", { choice: "bell-pepper" })).toBe(true);

    expect(original(id)).toEqual(["1 bell pepper"]);
    expect(edits(id)).toEqual(["3 pepper", "3 pepper"]);
  });

  it("keeps our line when only the Original has a bare pepper", () => {
    const id = save("1 pepper");
    keep(id, {
      op: "replace-ingredient",
      line: "i1",
      text: "1 green pepper",
    });

    expect(answer(id, "i1", "1 pepper", { onOriginal: true })).toBe(true);

    expect(original(id)).toEqual(["1 black pepper"]);
    expect(ours(id)).toEqual(["1 green pepper"]);
  });

  it("counts the same answer sent twice as saved, writing once", () => {
    const id = save("1 pepper");
    answer(id, "i1", "1 pepper");

    expect(answer(id, "i1", "1 pepper")).toBe(true);
    expect(answer(id, "i1", "1 pepper", { choice: "jalapeno" })).toBe(false);

    expect(original(id)).toEqual(["1 black pepper"]);
  });

  it.each([
    ["a line that says something else now", "i1", "2 pepper", "black-pepper"],
    ["a line it doesn't have", "i9", "1 pepper", "black-pepper"],
    ["a line with no bare pepper", "i2", "1 moon yam", "black-pepper"],
    ["a choice not on the list", "i1", "1 pepper", "moon-pepper"],
  ])("writes nothing for %s", (_, line, shown, choice) => {
    const id = save("1 pepper", "1 moon yam");

    expect(answer(id, line, shown, { choice })).toBe(false);

    expect(original(id)).toEqual(["1 pepper", "1 moon yam"]);
  });

  it("leaves a recorded night's copy", () => {
    const id = save("1 pepper");
    planNight(db(), "2026-12-01", { kind: "dinner", recipeId: id });
    cookedIt(db(), "2026-12-01", id);

    answer(id, "i1", "1 pepper");

    expect(
      texts(getNight(db(), "2026-12-01")!.actualMeal!.ingredients),
    ).toEqual(["1 pepper"]);
  });
});
