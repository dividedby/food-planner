// What a check result says on a recipe and in the list. Every rule is made up.

import { describe, expect, it } from "vitest";
import { checkRecipe, type Rules } from "@/lib/allergy/check";
import { typedRules } from "@/lib/allergy/choices";
import { ALLERGEN_FOODS, covers } from "@/lib/allergy/families";
import { lineNotes, rowWarning, summarise } from "@/lib/allergy/words";
import { FOODS } from "@/lib/ingredients";
import type { FoodId } from "@/lib/ingredients/foods";

type Parts = {
  title?: string;
  lines?: string[];
  steps?: string[];
  notes?: string[];
};

function say(parts: Parts, rules: Partial<Rules>) {
  const body = {
    ingredients: (parts.lines ?? ["2 apples"]).map((text, i) => ({
      id: `i${i + 1}`,
      text,
    })),
    steps: (parts.steps ?? []).map((text, i) => ({ id: `s${i + 1}`, text })),
  };
  const all = { allergies: null, avoid: [], ...rules };
  const result = checkRecipe(
    {
      title: parts.title ?? "Moon Supper",
      body,
      notes: (parts.notes ?? []).map((text, i) => ({ id: `n${i}`, text })),
    },
    all,
  );
  return {
    summary: summarise(result, all, body).map((note) => note.text),
    row: rowWarning(result, all)?.text,
    lines: Object.fromEntries(
      [...lineNotes(result, all, body)].map(([id, notes]) => [
        id,
        notes.map((note) => note.text),
      ]),
    ),
  };
}

const CLEAR =
  "Picnic didn’t spot your allergies in these words. Read the labels anyway.";

describe("what a recipe says", () => {
  it.each<[string, Parts, Partial<Rules>, string[], string | undefined]>([
    [
      "an allergy food",
      { lines: ["1 tbsp sesame oil"] },
      { allergies: ["allergen:sesame"] },
      ["Has sesame. That’s on your allergy list."],
      "Has sesame",
    ],
    [
      "only one choice",
      { lines: ["2 tbsp butter or olive oil"] },
      { allergies: ["allergen:milk"] },
      ["One choice here has milk."],
      "Has milk",
    ],
    [
      "one choice and another that may",
      { lines: ["2 tbsp butter or margarine"] },
      { allergies: ["allergen:milk"] },
      ["One choice here has milk. The other may have it too. Check the label."],
      "Has milk",
    ],
    [
      "wheat in one sauce or the other",
      { lines: ["1 tbsp soy sauce or tamari"] },
      { allergies: ["allergen:wheat"] },
      [
        "One choice here has wheat. The other may have it too. Check the label.",
      ],
      "Has wheat",
    ],
    [
      "three choices, one of which only may",
      { lines: ["butter or margarine or olive oil"] },
      { allergies: ["allergen:milk"] },
      ["One choice here has milk. Another may have it too. Check the label."],
      "Has milk",
    ],
    [
      "three choices, two of which may",
      { lines: ["butter or margarine or chocolate"] },
      { allergies: ["allergen:milk"] },
      ["One choice here has milk. Others may have it too. Check the label."],
      "Has milk",
    ],
    [
      "two of three choices",
      { lines: ["butter or ghee or olive oil"] },
      { allergies: ["allergen:milk"] },
      ["Some choices here have milk."],
      "Has milk",
    ],
    [
      "two of four choices and one that may",
      { lines: ["butter or ghee or margarine or olive oil"] },
      { allergies: ["allergen:milk"] },
      [
        "Some choices here have milk. Another may have it too. Check the label.",
      ],
      "Has milk",
    ],
    [
      "choices that only may",
      { lines: ["margarine or shortening or olive oil"] },
      { allergies: ["allergen:soy"] },
      ["Some choices here may have soy. Check the label."],
      "May have soy",
    ],
    [
      "a choice to avoid that another may have",
      { lines: ["1 cup chicken broth or stock"] },
      { avoid: ["group:poultry"] },
      [
        "One choice here has poultry, which you’d rather skip. The other may have it too.",
      ],
      "Has poultry",
    ],
    [
      "a food that may have it",
      { lines: ["1 cup chicken broth"] },
      { allergies: ["allergen:soy"] },
      ["May have soy. Check the label."],
      "May have soy",
    ],
    [
      "a step",
      { steps: ["Warm the pan.", "Boil.", "Add the shrimp."] },
      { allergies: ["allergen:shellfish"] },
      ["Step 3 mentions shellfish."],
      "Mentions shellfish",
    ],
    [
      "the name",
      { title: "Walnut Surprise" },
      { allergies: ["allergen:tree-nut"] },
      ["The name mentions tree nuts."],
      "Mentions tree nuts",
    ],
    [
      "a note",
      { notes: ["We fried an egg on top."] },
      { allergies: ["allergen:egg"] },
      ["A note mentions eggs."],
      "Mentions eggs",
    ],
    [
      "a heading",
      { lines: ["For the tofu:", "2 apples"] },
      { allergies: ["allergen:soy"] },
      ["A heading mentions soy."],
      "Mentions soy",
    ],
    [
      "an optional line",
      { lines: ["1 mango (optional)"] },
      { allergies: ["food:mango"] },
      ["An optional ingredient has mangoes. That’s on your allergy list."],
      "Has mangoes",
    ],
    [
      "a food to avoid",
      { lines: ["1 cup mushrooms"] },
      { avoid: ["food:mushroom"] },
      ["Has mushrooms, which you’d rather skip."],
      "Has mushrooms",
    ],
    [
      "no ingredients",
      { lines: [] },
      { allergies: ["food:celery"] },
      ["No ingredients listed, so Picnic can’t check this one."],
      "Can’t check",
    ],
    [
      "no ingredients and only a food to avoid",
      { lines: [] },
      { avoid: ["food:celery"] },
      ["No ingredients listed, so Picnic can’t check this one."],
      "Can’t check",
    ],
    [
      "no ingredients and a dish's name",
      { title: "Moon Pie", lines: [] },
      { allergies: ["food:celery"] },
      [
        "The name mentions something that may have celery. Check the label.",
        "No ingredients listed, so Picnic can’t check this one.",
      ],
      "Can’t check",
    ],
    ["nothing found", {}, { allergies: ["food:celery"] }, [CLEAR], undefined],
    ["allergies not set", {}, {}, [], undefined],
    [
      "no allergies",
      { lines: ["1 moon pear"] },
      { allergies: [] },
      [],
      undefined,
    ],
    ["no rules and no ingredients", { lines: [] }, {}, [], undefined],
    [
      "a line Picnic doesn't know",
      { lines: ["1 moon pear", "2 apples", "3 star figs"] },
      { allergies: ["food:celery"] },
      [
        "Check the label. Picnic couldn’t read “1 moon pear” and “3 star figs”.",
      ],
      "Check the label",
    ],
    [
      "a rule Picnic doesn't know",
      {},
      { allergies: ["moon dust"] },
      ["Picnic isn’t checking for “moon dust”: it doesn’t know what that is."],
      "Check the label",
    ],
    [
      "an unknown food to avoid beside a clear allergy",
      {},
      { allergies: ["food:celery"], avoid: ["moon dust"] },
      [
        CLEAR,
        "Picnic isn’t checking for “moon dust”: it doesn’t know what that is.",
      ],
      undefined,
    ],
  ])("for %s", (_, parts, rules, summary, row) => {
    const said = say(parts, rules);

    expect(said.summary).toEqual(summary);
    expect(said.row).toBe(row);
  });

  it("puts allergies first and joins what's said the same way", () => {
    const { summary } = say(
      { lines: ["1 cup mushrooms", "2 eggs", "1 tbsp sesame oil"] },
      {
        allergies: ["allergen:egg", "allergen:sesame"],
        avoid: ["food:mushroom"],
      },
    );

    expect(summary).toEqual([
      "Has eggs and sesame. Those are on your allergy list.",
      "Has mushrooms, which you’d rather skip.",
    ]);
  });

  // The reader doesn't take a comma list as choices, so it says to check.
  it("says it couldn't read a list of choices with commas", () => {
    const { summary } = say(
      { lines: ["butter, margarine or olive oil"] },
      { allergies: ["allergen:milk"] },
    );

    expect(summary).toEqual([
      "Has milk. That’s on your allergy list.",
      "Check the label. Picnic couldn’t read “butter, margarine or olive oil”.",
    ]);
  });

  it("doesn't run two foods into one choice", () => {
    const { summary } = say(
      { lines: ["butter or mayonnaise"] },
      { allergies: ["allergen:milk", "allergen:egg"] },
    );

    expect(summary).toEqual([
      "One choice here has milk.",
      "One choice here has eggs.",
    ]);
  });

  it("names each line when two offer choices", () => {
    const { summary, lines } = say(
      { lines: ["butter or olive oil", "mayonnaise or mustard"] },
      { allergies: ["allergen:milk", "allergen:egg"] },
    );

    expect(summary).toEqual([
      "One choice in “butter or olive oil” has milk.",
      "One choice in “mayonnaise or mustard” has eggs.",
    ]);
    expect(lines.i1).toEqual(["One choice here has milk."]);
  });

  it("names each line when two are optional", () => {
    const { summary } = say(
      { lines: ["1 cup milk (optional)", "2 eggs (optional)"] },
      { allergies: ["allergen:milk", "allergen:egg"] },
    );

    expect(summary).toEqual([
      "“1 cup milk (optional)” has milk. That’s on your allergy list.",
      "“2 eggs (optional)” has eggs. That’s on your allergy list.",
    ]);
  });

  it("says one food once when it's an allergy and a food to avoid", () => {
    const { summary, lines } = say(
      { lines: ["1 mango"] },
      { allergies: ["food:mango"], avoid: ["food:mango"] },
    );

    expect(summary).toEqual(["Has mangoes. That’s on your allergy list."]);
    expect(lines.i1).toEqual(["Has mangoes. That’s on your allergy list."]);
  });

  it("drops a may once a line surely has it, but keeps the line's note", () => {
    const { summary, lines } = say(
      { lines: ["1 cup chicken broth", "1 cup tofu"] },
      { allergies: ["allergen:soy"] },
    );

    expect(summary).toEqual(["Has soy. That’s on your allergy list."]);
    expect(lines.i1).toEqual(["May have soy. Check the label."]);
  });

  it("still says what it couldn't read beside a hit", () => {
    const { summary, row } = say(
      { lines: ["2 eggs", "1 moon pear"] },
      { allergies: ["allergen:egg"] },
    );

    expect(summary).toEqual([
      "Has eggs. That’s on your allergy list.",
      "Check the label. Picnic couldn’t read “1 moon pear”.",
    ]);
    expect(row).toBe("Has eggs");
  });

  it("shows only the worst in the list, allergies before foods to avoid", () => {
    const rules = { allergies: ["allergen:soy"], avoid: ["food:mushroom"] };

    expect(say({ lines: ["1 cup mushrooms", "1 moon pear"] }, rules).row).toBe(
      "Check the label",
    );
    expect(
      say({ lines: ["1 cup mushrooms", "1 cup chicken broth"] }, rules).row,
    ).toBe("May have soy");
  });
});

describe("what a line says", () => {
  it("combines several hits", () => {
    const { lines } = say(
      { lines: ["1 cup pesto"] },
      {
        allergies: ["allergen:milk", "allergen:tree-nut", "allergen:peanut"],
        avoid: ["food:basil"],
      },
    );

    expect(lines.i1).toEqual([
      "Has milk and tree nuts. Those are on your allergy list.",
      "May have peanuts. Check the label.",
      "Has basil, which you’d rather skip.",
    ]);
  });

  it.each([
    [
      { allergies: ["food:celery"] },
      "Check the label. Picnic doesn’t know this one.",
    ],
    [{ allergies: [] }, "Picnic doesn’t know this one yet"],
    [{}, "Picnic doesn’t know this one yet"],
  ])("says an unknown line for %j", (rules, text) => {
    expect(say({ lines: ["1 moon pear"] }, rules).lines.i1).toEqual([text]);
  });

  it("checks a line ending in a colon that has an amount", () => {
    const { lines } = say(
      { lines: ["2 eggs:"] },
      { allergies: ["allergen:egg"] },
    );

    expect(lines.i1).toEqual([
      "Has eggs. That’s on your allergy list.",
      "Check the label. Picnic doesn’t know this one.",
    ]);
  });

  it("never calls anything safe", () => {
    const said = say(
      { lines: ["2 apples"], steps: ["Slice."] },
      { allergies: ["allergen:egg"] },
    );

    expect(JSON.stringify(said)).not.toMatch(/safe/i);
  });
});

describe("names", () => {
  it("uses the word a cook would", () => {
    expect(
      say({ lines: ["1 lb shrimp"] }, { avoid: ["food:shrimp"] }).row,
    ).toBe("Has shrimp");
  });
});

describe("an allergy typed as a food", () => {
  it.each(Object.keys(ALLERGEN_FOODS) as FoodId[])(
    "still finds everything %s covers once stored as the allergen",
    (food) => {
      const typed = FOODS.find(({ id }) => id === food)!.name;
      const keys = typedRules("allergy", typed)!.keys;
      const missed = FOODS.filter(
        (other) =>
          covers(food, other.id as FoodId) &&
          !say({ lines: [`1 cup ${other.name}`] }, { allergies: keys }).lines
            .i1,
      );

      expect(missed.map((other) => other.id)).toEqual([]);
    },
  );
});
