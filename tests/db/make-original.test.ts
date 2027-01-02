// "Make this the original" (ADR 0009 amendment): our version takes the
// Original's place, and reads the same before and after.

import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { checkRecipe } from "@/lib/allergy/check";
import { lineNotes, summarise } from "@/lib/allergy/words";
import { listCategories } from "@/lib/db/categories";
import { addFoodRule } from "@/lib/db/household";
import { stockItem } from "@/lib/db/kitchen";
import { getList } from "@/lib/db/list";
import { cookedIt, getNight, planNight } from "@/lib/db/nights";
import {
  addChange,
  clarifyLine,
  correctOriginal,
  getChanges,
  getOurVersion,
  getRecipe,
  listRecipes,
  makeOriginal,
  nightChanges,
  originalWas,
  saveRecipe,
  setVerdict,
} from "@/lib/db/recipes";
import { changes, nights, recipes, type ChangeEdit } from "@/lib/db/schema";
import type { Verdict } from "@/lib/recipes/categories";
import { describeChanges } from "@/lib/recipes/changes";
import {
  applyChanges,
  keptNotes,
  ourSize,
  ourVersion,
} from "@/lib/recipes/our-version";
import { sizedLine, type Size } from "@/lib/recipes/size";
import { addDays } from "@/lib/week";
import { NOW, saveToast, TODAY, testDb } from "./helpers";

const db = testDb();
const PAST = "2026-12-01";

const change = (
  recipeId: number,
  edit: ChangeEdit,
  verdict: Verdict | null = "keep",
  more: { nightDate?: string; note?: string } = {},
) =>
  addChange(
    db(),
    { recipeId, edit, verdict: verdict ?? undefined, ...more },
    NOW,
  );
const recipe = (id: number) => getRecipe(db(), id)!;
const shown = (id: number) =>
  JSON.parse(originalWas(recipe(id), getChanges(db(), id)));
const make = (id: number, seen = shown(id)) => makeOriginal(db(), id, seen);
const listed = (id: number) =>
  describeChanges(
    { title: recipe(id).title, body: recipe(id).original },
    getChanges(db(), id),
    listCategories(db()),
  );
const texts = (lines: { text: string }[]) => lines.map((line) => line.text);
const rows = () => db().select().from(changes).all();
const everything = () => [
  db().select().from(recipes).all(),
  rows(),
  db().select().from(nights).all(),
];

describe("making our version the Original", () => {
  it("writes our title and lines over it, numbering the ones we added", () => {
    const id = saveToast(db());
    change(id, { op: "replace-ingredient", line: "i2", text: "2 moon pears" });
    const butter = change(id, { op: "add-ingredient", text: "butter" });
    change(id, { op: "replace-ingredient", line: `c${butter}`, text: "ghee" });
    change(id, { op: "add-step", text: "Toast it twice." });
    change(id, { op: "set", field: "title", value: "Our Moon Toast" });
    change(id, { op: "set", field: "servings", value: 4 });
    const ours = getOurVersion(db(), id);

    expect(make(id)).toBe("saved");

    const { title, original } = recipe(id);
    expect(title).toBe("Our Moon Toast");
    expect(original.servings).toBe(4);
    expect(texts(original.ingredients)).toEqual(texts(ours.body.ingredients));
    expect(texts(original.steps)).toEqual(texts(ours.body.steps));
    // Kept lines keep their ids, and ours take numbers never used before.
    expect(original.ingredients.map((line) => line.id)).toEqual([
      "i1",
      "i2",
      "i4",
    ]);
    expect(original.steps.map((line) => line.id)).toEqual(["s3", "s5"]);
    expect(recipe(id).lastLineId).toBe(5);
    expect(getChanges(db(), id)).toEqual([]);
    expect(getOurVersion(db(), id)).toEqual({ title, body: original });
  });

  it.each([
    ["the recipe serves", 2, undefined],
    ["it doesn’t serve", 4, 4],
  ])("keeps a line’s size only when it isn’t what %s", (_, at, kept) => {
    const id = saveToast(db());
    change(id, { op: "add-ingredient", text: "2 cups milk", at });

    make(id);

    expect(recipe(id).original.ingredients[2].at).toBe(kept);
  });

  it("keeps a line’s size when its words are fixed", () => {
    const id = saveToast(db());
    change(id, { op: "add-ingredient", text: "2 cups milk", at: 4 });
    change(id, { op: "add-ingredient", text: "2 moon figs", at: 4 });
    make(id);
    const { title, original } = recipe(id);
    const ingredients = original.ingredients.map(({ id, text }) => ({
      id,
      text: text === "2 moon figs" ? "3 moon figs" : text,
    }));

    correctOriginal(db(), id, {
      title,
      original: { ...original, ingredients },
    });

    expect(recipe(id).original.ingredients.map((line) => line.at)).toEqual([
      undefined,
      undefined,
      4,
      4,
    ]);
  });

  it("keeps a line’s size when we answer which pepper", () => {
    const id = saveToast(db());
    change(id, { op: "add-ingredient", text: "2 peppers", at: 4 });
    make(id);
    const line = recipe(id).original.ingredients[2];

    clarifyLine(db(), id, {
      line: line.id,
      shown: line.text,
      choice: "bell-pepper",
      onOriginal: true,
    });

    expect(recipe(id).original.ingredients[2]).toEqual({
      ...line,
      text: "2 bell peppers",
    });
  });

  it("keeps our latest size and drops the ones it replaced", () => {
    const id = saveToast(db());
    change(id, { op: "scale", servings: 3 });
    const latest = change(id, { op: "scale", servings: 4 });
    change(id, { op: "add-ingredient", text: "jam" });

    make(id);

    expect(getChanges(db(), id).map((one) => one.id)).toEqual([latest]);
  });

  it("keeps notes, and the note of a change that had both", () => {
    const id = saveToast(db());
    addChange(db(), { recipeId: id, note: "Watch it.", verdict: "keep" }, NOW);
    change(id, { op: "add-ingredient", text: "jam" }, "keep", {
      note: "The dark one.",
    });

    make(id);

    expect(listed(id)).toMatchObject([
      { words: null, note: "Watch it.", verdict: "keep" },
      { words: null, note: "The dark one.", verdict: "keep" },
    ]);
  });

  // The one that stays is `edit`, marked Not again, made before or after the
  // kept one that's folded.
  it.each<[string, ChangeEdit, ChangeEdit, boolean]>([
    [
      "an addition stays a change",
      { op: "add-ingredient", text: "jam" },
      { op: "add-ingredient", text: "butter" },
      true,
    ],
    [
      "a swap of a line we left alone stays a change",
      { op: "replace-ingredient", line: "i1", text: "rye" },
      { op: "replace-ingredient", line: "i2", text: "1 sun pear" },
      true,
    ],
    [
      "a swap of a line that now says something else becomes a note",
      { op: "replace-ingredient", line: "i2", text: "1 sun pear" },
      { op: "replace-ingredient", line: "i2", text: "1 comet pear" },
      false,
    ],
    [
      "leaving out a line that’s gone becomes a note",
      { op: "remove-step", step: "s3" },
      { op: "remove-step", step: "s3" },
      false,
    ],
    [
      "a title a later one overrode becomes a note",
      { op: "set", field: "title", value: "Sun Toast" },
      { op: "set", field: "title", value: "Our Toast" },
      false,
    ],
  ])("%s", (_, edit, kept, live) => {
    const id = saveToast(db());
    change(id, edit, "not-again");
    change(id, kept);
    const [before] = listed(id);

    make(id);

    const [after] = getChanges(db(), id);
    expect(after.edit).toEqual(live ? edit : null);
    expect(listed(id)[0]).toMatchObject(
      live
        ? { words: before.words, note: null, verdict: "not-again" }
        : { words: null, note: before.words, verdict: "not-again" },
    );
  });

  it("points a change that stays at the line’s new id", () => {
    const id = saveToast(db());
    const jam = change(id, { op: "add-ingredient", text: "jam" });
    const edit = { op: "remove-ingredient", line: `c${jam}` } as const;
    const undecided = change(id, edit, null);
    const [, before] = listed(id);

    make(id);

    const added = recipe(id).original.ingredients[2].id;
    expect(listed(id)).toMatchObject([
      { id: undecided, words: before.words, verdict: null },
    ]);
    setVerdict(db(), undecided, "keep");
    expect(
      getOurVersion(db(), id).body.ingredients.map((line) => line.id),
    ).not.toContain(added);
  });

  it("drops a change that no longer fits", () => {
    const id = saveToast(db());
    change(id, { op: "remove-ingredient", line: "i2" });
    change(id, { op: "replace-ingredient", line: "i2", text: "1 sun pear" });

    make(id);

    expect(getChanges(db(), id)).toEqual([]);
    expect(texts(recipe(id).original.ingredients)).toEqual(["2 slices bread"]);
  });

  it("gives planned nights the title", () => {
    const id = saveToast(db());
    planNight(db(), TODAY, { kind: "dinner", recipeId: id });
    change(id, { op: "set", field: "title", value: "Our Moon Toast" });

    make(id);

    expect(getNight(db(), TODAY)!.plannedTitle).toBe("Our Moon Toast");
  });

  describe("and a recorded night", () => {
    const cooked = () => {
      const id = saveToast(db());
      cookedIt(db(), PAST, id);
      change(id, { op: "add-ingredient", text: "jam" }, "keep", {
        nightDate: PAST,
      });
      change(id, { op: "add-step", text: "Cool it." }, "not-again", {
        nightDate: PAST,
      });
      return id;
    };
    const noted = () =>
      nightChanges(db(), getNight(db(), PAST)!).map(
        ({ words, note, folded }) => ({ words, note, folded }),
      );

    it("lists the same words, and shows a folded one nowhere else", () => {
      const id = cooked();
      const before = noted();

      make(id);

      expect(noted()).toEqual([{ ...before[0], folded: true }, before[1]]);
      expect(listed(id).map((one) => one.words)).toEqual([before[1].words]);
      // The Keep it and Not again buttons reach only what's listed.
      expect(getChanges(db(), id)).toHaveLength(1);
    });

    it("keeps its meal, and a change to our line carries over", () => {
      const id = cooked();
      const before = getNight(db(), PAST)!.actualMeal!;

      make(id);

      const meal = getNight(db(), PAST)!.actualMeal!;
      expect(texts(meal.ingredients)).toEqual(texts(before.ingredients));
      const jam = meal.ingredients[2].id;
      change(id, { op: "replace-ingredient", line: jam, text: "fig" }, "keep", {
        nightDate: PAST,
      });
      expect(texts(getOurVersion(db(), id).body.ingredients)).toContain("fig");
    });
  });

  it("reads the same to the previous release, applying nothing twice", () => {
    const id = saveToast(db());
    cookedIt(db(), PAST, id);
    change(id, { op: "add-ingredient", text: "jam" }, "keep", {
      nightDate: PAST,
    });
    change(id, { op: "add-step", text: "Cool it." });
    const ours = getOurVersion(db(), id);

    make(id);

    expect(rows().map((row) => row.edit)).toEqual([null, null]);
    // It knows nothing of `folded`, and folds every row of the recipe.
    const { title, original } = recipe(id);
    const seen = ourVersion({ title, body: original }, rows());
    expect(texts(seen.body.ingredients)).toEqual(texts(ours.body.ingredients));
    expect(texts(seen.body.steps)).toEqual(texts(ours.body.steps));
    expect(keptNotes(rows())).toEqual([]);
  });

  it.each([
    [
      "a new change",
      (id: number) => change(id, { op: "add-step", text: "Rest." }),
    ],
    [
      "a verdict",
      (id: number) => setVerdict(db(), getChanges(db(), id)[0].id, "not-again"),
    ],
    [
      "a correction",
      (id: number) => {
        const { original } = recipe(id);
        correctOriginal(db(), id, { title: "Sun Toast", original });
      },
    ],
  ])("saves nothing over %s made since the page was shown", (_, act) => {
    const id = saveToast(db());
    change(id, { op: "add-ingredient", text: "jam" });
    const seen = shown(id);
    act(id);
    const before = everything();

    expect(make(id, seen)).toBe("stale");
    expect(everything()).toEqual(before);
  });

  it("says an old page is out of date when only a line's size differs", () => {
    const id = saveToast(db());
    const { text } = recipe(id).original.ingredients[0];
    change(id, { op: "replace-ingredient", line: "i1", text, at: 12 });
    const seen = shown(id);
    setVerdict(db(), getChanges(db(), id)[0].id, "not-again");

    expect(make(id, seen)).toBe("stale");
  });

  it("finds a second confirm done with a line for another size", () => {
    const id = saveToast(db());
    change(id, { op: "add-ingredient", text: "4 cups milk", at: 12 });
    const seen = shown(id);

    expect(make(id, seen)).toBe("saved");
    expect(make(id, seen)).toBe("saved");
  });

  it("finds a second confirm done, and writes nothing", () => {
    const id = saveToast(db());
    change(id, { op: "add-ingredient", text: "jam" });
    const seen = shown(id);
    make(id, seen);
    const before = everything();

    expect(make(id, seen)).toBe("saved");
    expect(everything()).toEqual(before);
  });

  it.each([
    ["has a web address", { url: "https://moonkitchen.example/toast" }],
    ["is from a website", { source: { kind: "website", name: "Moon" } }],
    ["is from another site", { source: { kind: "other", name: "Moon" } }],
  ] as const)("refuses a recipe that %s", (_, from) => {
    const id = saveRecipe(
      db(),
      {
        title: "Moon Toast",
        ...from,
        original: { ingredients: [{ text: "bread" }], steps: [] },
      },
      NOW,
    );
    change(id, { op: "add-ingredient", text: "jam" });
    const before = everything();

    expect(make(id)).toBe("refused");
    expect(everything()).toEqual(before);
  });
});

// Made-up lines, some the reader knows and some it doesn't.
const LINES = [
  "2 cups milk",
  "3 eggs",
  "1 moon pear",
  "2 tbsp peanut butter",
  "1 tsp pepper",
  "4 slices bread",
];
const STEPS = ["Toast it.", "Add 2 tbsp butter.", "Rest it.", "Serve."];
const NIGHT_KINDS = [
  "add-ingredient",
  "replace-ingredient",
  "remove-ingredient",
  "add-step",
  "replace-step",
  "remove-step",
  "handsOnMinutes",
  "totalMinutes",
  "note",
] as const;
const KINDS = [
  ...NIGHT_KINDS,
  "add-ingredient",
  "replace-ingredient",
  "title",
  "category",
  "servings",
  "scale",
  "scale",
] as const;

/** Mulberry32: the same history for the same seed, everywhere. */
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(list: readonly T[]) =>
    list[Math.floor(next() * list.length)];
  return { pick, chance: (p: number) => next() < p };
}

function history(seed: number) {
  const { pick, chance } = random(seed);
  const id = saveRecipe(
    db(),
    {
      title: "Moon Supper",
      original: {
        servings: pick([2, 4, undefined]),
        category: pick(["one-pot", undefined]),
        ingredients: LINES.slice(0, 3).map((text) => ({ text })),
        steps: STEPS.slice(0, 2).map((text) => ({ text })),
      },
    },
    NOW,
  );
  const dates: string[] = [];
  // Every line id seen, so some changes name a line that's gone.
  const seen = { ingredients: new Set<string>(), steps: new Set<string>() };

  const edit = (
    kind: (typeof KINDS)[number],
    body: ReturnType<typeof getOurVersion>["body"],
  ): ChangeEdit | undefined => {
    for (const list of ["ingredients", "steps"] as const) {
      for (const line of body[list]) seen[list].add(line.id);
    }
    const at = pick([undefined, 2, 4, 6]);
    const text = pick(LINES);
    const line = () => {
      const now = body.ingredients.map((one) => one.id);
      return pick(chance(0.85) && now.length ? now : [...seen.ingredients]);
    };
    const step = () => {
      const now = body.steps.map((one) => one.id);
      return pick(chance(0.85) && now.length ? now : [...seen.steps]);
    };
    switch (kind) {
      case "add-ingredient":
        return { op: kind, text, ...(at && { at }) };
      case "replace-ingredient":
        return { op: kind, line: line(), text, ...(at && { at }) };
      case "remove-ingredient":
        return { op: kind, line: line() };
      case "add-step":
        return { op: kind, text: pick(STEPS) };
      case "replace-step":
        return { op: kind, step: step(), text: pick(STEPS) };
      case "remove-step":
        return { op: kind, step: step() };
      case "title":
        return { op: "set", field: kind, value: pick(["Sun", "Comet"]) };
      case "category":
        return { op: "set", field: kind, value: pick(["wok", "oven"]) };
      case "servings":
        return { op: "set", field: kind, value: pick([2, 4, 6]) };
      case "scale":
        return { op: kind, servings: pick([2, 4, 6]) };
      case "handsOnMinutes":
      case "totalMinutes":
        return { op: "set", field: kind, value: pick([20, 90]) };
    }
  };

  const verdict = () =>
    pick(["keep", "keep", "keep", "not-again", undefined] as const);
  for (let turn = 0; turn < 16; turn++) {
    if (chance(0.1) && dates.length < 2) {
      // No two histories cook on the same night.
      const date = addDays("2026-01-01", seed * 2 + dates.length);
      cookedIt(db(), date, id);
      dates.push(date);
    }
    const night = dates.length && chance(0.35) ? pick(dates) : undefined;
    const meal = night ? getNight(db(), night)!.actualMeal! : undefined;
    const kind = pick(night ? NIGHT_KINDS : KINDS);
    const made = edit(kind, meal ?? getOurVersion(db(), id).body);
    const names = made && ("line" in made ? made.line : "step" in made);
    // A night's change has to name a line of that night's meal.
    const fits =
      !meal ||
      !names ||
      [...meal.ingredients, ...meal.steps].some(
        (one) =>
          one.id ===
          (made && "line" in made
            ? made.line
            : made && "step" in made && made.step),
      );
    if (!fits) continue;
    addChange(
      db(),
      {
        recipeId: id,
        nightDate: night,
        edit: made,
        note: !made || chance(0.1) ? `Note ${turn}, milk` : undefined,
        verdict: verdict(),
      },
      NOW,
    );
    const all = getChanges(db(), id);
    if (all.length && chance(0.2)) {
      setVerdict(db(), pick(all).id, pick(["keep", "not-again"] as const));
    }
  }
  planNight(db(), TODAY, { kind: "dinner", recipeId: id });
  return { id, dates };
}

const SIZES: (Size | undefined)[] = [
  undefined,
  { for: 1 },
  { for: 3 },
  { x: "double" },
];
const RULES = { allergies: ["allergen:milk", "allergen:peanuts"], avoid: [] };

/** Everything our version says, with no line ids. */
function reading(id: number) {
  const { title, body } = getOurVersion(db(), id);
  const { ingredients, steps, ...facts } = body;
  const own = getChanges(db(), id);
  const result = checkRecipe({ title, body, notes: keptNotes(own) }, RULES);
  const notes = lineNotes(result, RULES, body);
  return {
    title,
    facts,
    size: ourSize(own)?.servings,
    ingredients: ingredients.map((line) => ({
      text: line.text,
      at: line.at === body.servings ? undefined : line.at,
      sizes: SIZES.map((size) => sizedLine(line, body.servings, size)),
      notes: notes.get(line.id),
    })),
    steps: texts(steps),
    warnings: summarise(result, RULES, body),
    // The row in Recipes, with its kitchen marks, and the List.
    row: listRecipes(db(), undefined, [id]),
    list: getList(db(), TODAY),
  };
}

const said = (one: { words?: string | null; note: string | null }) =>
  [one.words, one.note].filter(Boolean).join("\n");

/** What each night lists, and what it was cooked as. */
const nightsRead = (dates: string[]) =>
  dates.map((date) => {
    const night = getNight(db(), date)!;
    return {
      listed: nightChanges(db(), night)
        .flatMap((one) => [one.words, one.note].filter(Boolean))
        .sort(),
      title: night.actualTitle,
      ingredients: texts(night.actualMeal!.ingredients),
      steps: texts(night.actualMeal!.steps),
    };
  });

describe("over seeded random histories", { timeout: 60_000 }, () => {
  const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

  it("reads the same before and after, and a second confirm does nothing", () => {
    for (const food of RULES.allergies) {
      addFoodRule(db(), "allergy", food, NOW);
    }
    stockItem(db(), { place: "fridge", name: "milk" }, TODAY);
    let made = 0;

    for (const seed of SEEDS) {
      const { id, dates } = db().transaction(() => history(seed));
      const before = reading(id);
      const nightsBefore = nightsRead(dates);
      const size = ourSize(getChanges(db(), id))?.id;
      const byId = new Map(getChanges(db(), id).map((one) => [one.id, one]));
      // What stays: all but what's folded, and a kept change's note.
      const staying = listed(id).flatMap((one) => {
        const { edit, note } = byId.get(one.id)!;
        const goes = one.verdict === "keep" && edit && one.id !== size;
        if (goes && !note) return [];
        return [`${one.verdict} ${goes ? note : said(one)}`];
      });
      const old = {
        title: recipe(id).title,
        body: recipe(id).original,
        changes: getChanges(db(), id),
        ours: getOurVersion(db(), id).body,
      };
      const seen = shown(id);

      const did = make(id, seen);
      // Nothing to fold, so there's nothing to compare.
      if (did !== "saved" || isDeepStrictEqual(seen, shown(id))) continue;
      made += 1;

      const why = `seed ${seed}`;
      expect(reading(id), why).toEqual(before);
      expect(
        listed(id)
          .map((one) => `${one.verdict} ${said(one)}`)
          .sort(),
        why,
      ).toEqual(staying.sort());
      expect(nightsRead(dates), why).toEqual(nightsBefore);

      // Keeping a change that stayed does what it would have done before.
      const { title, original, lastLineId } = recipe(id);
      const ids = new Map(
        (["ingredients", "steps"] as const).flatMap((list) =>
          old.ours[list].map((line, i) => [line.id, original[list][i].id]),
        ),
      );
      const ifKept = (
        base: { title: string; body: typeof original },
        all: typeof old.changes,
        one: number,
        names = new Map<string, string>(),
      ) => {
        const version = applyChanges(
          base,
          all.filter((other) => other.verdict === "keep" || other.id === one),
        );
        const { ingredients, steps } = version.body;
        return {
          title: version.title,
          servings: version.body.servings,
          lines: [...ingredients, ...steps]
            .map((line) => `${names.get(line.id) ?? line.id} ${line.text}`)
            .sort(),
        };
      };
      for (const one of getChanges(db(), id)) {
        if (!one.edit || one.verdict === "keep") continue;
        expect(
          ifKept({ title, body: original }, getChanges(db(), id), one.id),
          why,
        ).toEqual(
          ifKept(
            { title: old.title, body: old.body },
            old.changes,
            one.id,
            ids,
          ),
        );
      }

      const all = [...original.ingredients, ...original.steps];
      expect(new Set(all.map((line) => line.id)).size, why).toBe(all.length);
      expect(
        all.every((line) => Number(line.id.slice(1)) <= lastLineId),
        why,
      ).toBe(true);
      const folded = rows().filter((row) => row.folded);
      expect(
        folded.filter((row) => row.edit || row.verdict),
        why,
      ).toEqual([]);

      const after = everything();
      expect(make(id, seen), why).toBe("saved");
      expect(make(id), why).toBe("saved");
      expect(everything(), why).toEqual(after);
    }

    // Most histories have something to fold, or this proves little.
    expect(made).toBeGreaterThan(SEEDS.length / 2);
  });
});
