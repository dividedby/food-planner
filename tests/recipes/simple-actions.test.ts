// The simple meal forms, and every action that could reach one, as a form posts
// them, on a temporary database. Claude's module answers what each case needs.

import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dropFromPlate, undoDropped } from "@/app/list/actions";
import { cookTonight, planSimple, recordMeal } from "@/app/plan/actions";
import {
  addMealSteps,
  addRecipeChange,
  addSimpleMeal,
  changeSimpleMeal,
  checkWording,
  clarifyIngredient,
  fixOriginal,
  makeThisOriginal,
  saveDetails,
} from "@/app/recipes/actions";
import { askClaude, claudeStatus } from "@/lib/claude";
import { addFoodRule } from "@/lib/db/household";
import { getNight, planWas, recordActual, setLocked } from "@/lib/db/nights";
import {
  deleteRecipe,
  detailsOf,
  editSimpleMeal,
  getChanges,
  getRecipe,
  listRecipes,
  saveSimpleMeal,
  simpleWas,
} from "@/lib/db/recipes";
import { ourSize } from "@/lib/recipes/our-version";
import type { SimpleState } from "@/lib/recipes/simple";
import { today } from "@/lib/today";
import { NOW, testDb } from "../db/helpers";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/claude", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/claude")>()),
  askClaude: vi.fn(),
  claudeStatus: vi.fn(),
}));

const db = testDb();

const answers = (
  ...unclear: { line: number; words: string; better: string[] }[]
) => vi.mocked(askClaude).mockResolvedValue({ ok: true, answer: { unclear } });
const sent = () => JSON.parse(vi.mocked(askClaude).mock.lastCall![1].content);

beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
  vi.mocked(askClaude).mockReset();
  answers();
  vi.mocked(claudeStatus).mockReturnValue({
    on: true,
    paused: false,
    note: undefined,
  });
});

function form(fields: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const item of [value].flat()) data.append(name, item);
  }
  return data;
}

async function run<T>(action: Promise<T>) {
  try {
    return { state: await action, to: undefined };
  } catch (error) {
    const digest = (error as { digest?: string }).digest;
    if (!digest?.startsWith("NEXT_REDIRECT")) throw error;
    return { state: undefined, to: digest.split(";")[2] };
  }
}

const EMPTY: SimpleState = { errors: {}, values: {} };
const TYPED = {
  title: "Toast supper",
  need: "2 slices bread\n1 tbsp butter",
  extras: "cheese",
  sticker: "",
};
const create = (fields: Record<string, string | string[]> = {}) =>
  run(addSimpleMeal(EMPTY, form({ token: randomUUID(), ...TYPED, ...fields })));

const save = () =>
  saveSimpleMeal(
    db(),
    {
      title: "Toast supper",
      need: ["2 slices bread", "1 tbsp butter"],
      extras: ["cheese"],
    },
    NOW,
  );
const recipe = (id: number) => getRecipe(db(), id)!;
const made = (id: number) => String(recipe(id).createdAt.getTime());
const lines = (id: number) =>
  recipe(id).original.ingredients.map((line) => line.text);
const savedId = (to?: string) => Number(to!.split("/").at(-1));

describe("making a simple meal", () => {
  it("saves once however often it's sent, then shows it", async () => {
    const token = randomUUID();

    const first = await create({ token });
    const again = await create({ token });

    expect(first.to).toMatch(/^\/recipes\/\d+$/);
    expect(again.to).toBe(first.to);
    expect(listRecipes(db())).toHaveLength(1);
  });

  it("keeps what was typed when something's wrong", async () => {
    const { state } = await create({ title: "", extras: "Sauces:" });

    expect(state!.errors).toEqual({
      title: expect.any(String),
      extras: expect.any(String),
    });
    expect(state!.values).toMatchObject({
      need: TYPED.need,
      extras: "Sauces:",
    });
    expect(listRecipes(db())).toHaveLength(0);
    expect(askClaude).not.toHaveBeenCalled();
  });

  it("asks Claude about both boxes, sending only the name and lines", async () => {
    addFoodRule(db(), "allergy", "allergen:peanut", NOW);
    answers({ line: 3, words: "cheese", better: ["cheddar cheese"] });

    const first = await create({ token: "one" });

    expect(first.state).toMatchObject({ unsaved: true });
    expect(listRecipes(db())).toHaveLength(0);
    expect(sent()).toEqual({
      title: "Toast supper",
      ingredients: [
        { line: 1, text: "2 slices bread" },
        { line: 2, text: "1 tbsp butter" },
        { line: 3, text: "cheese" },
      ],
      steps: "",
      unknown: [],
      broad: [],
    });

    const { words, looked } = first.state!;
    const { to } = await create({
      token: "one",
      looked: looked!,
      ask0line: words![0].line,
      ask0word: words![0].question.word,
      ask0option: words![0].question.choices.map((one) => one.words),
      ask0pick: "cheddar cheese",
    });

    const id = savedId(to);
    expect(lines(id)).toEqual([
      "2 slices bread",
      "1 tbsp butter",
      "cheddar cheese",
    ]);
    expect(recipe(id).extraLines).toEqual([
      recipe(id).original.ingredients[2].id,
    ]);
    expect(recipe(id).lookedAt).toBeTruthy();
    expect(askClaude).toHaveBeenCalledTimes(1);
  });

  it.each(["off", "paused", "failed"] as const)(
    "saves at once when the look is %s",
    async (why) => {
      vi.mocked(askClaude).mockResolvedValue({ ok: false, why });

      const { to } = await create();

      expect(recipe(savedId(to)).lookedAt).toBeNull();
    },
  );

  it("checks a saved one's wording, and keeps its extras", async () => {
    const id = save();
    answers({ line: 3, words: "cheese", better: ["cheddar cheese"] });
    const fields = { made: made(id), token: randomUUID() };

    const { state } = await run(
      checkWording(id, {}, form({ ...fields, step: "look" })),
    );
    const [asked] = state!.asked!;
    await run(
      checkWording(
        id,
        {},
        form({
          ...fields,
          ask0id: asked.id!,
          ask0line: asked.line,
          ask0word: asked.question.word,
          ask0option: asked.question.choices.map((one) => one.words),
          ask0pick: "cheddar cheese",
        }),
      ),
    );

    expect(lines(id)[2]).toBe("cheddar cheese");
    expect(recipe(id).extraLines).toEqual([asked.id]);
  });
});

const edit = (id: number, typed: Record<string, string> = {}) =>
  form({
    made: made(id),
    was: simpleWas(recipe(id)),
    ...TYPED,
    sticker: "keep",
    ...typed,
  });

describe("editing and adding steps", () => {
  it("keeps the text on a stale save", async () => {
    const id = save();
    const stale = edit(id, { title: "Sun supper" });
    await run(changeSimpleMeal(id, EMPTY, edit(id, { title: "Moon supper" })));

    const { state } = await run(changeSimpleMeal(id, EMPTY, stale));

    expect(state).toMatchObject({
      message: expect.stringContaining("nothing was saved"),
      values: { title: "Sun supper" },
    });
    expect(recipe(id).title).toBe("Moon supper");
  });

  it("adds steps once, and asks for at least one", async () => {
    const id = save();
    const steps = (text: string) =>
      form({ made: made(id), was: simpleWas(recipe(id)), steps: text });

    const empty = await run(addMealSteps(id, EMPTY, steps(" ")));
    const first = steps("Toast the bread.");
    const saved = await run(addMealSteps(id, EMPTY, first));
    const again = await run(addMealSteps(id, EMPTY, first));

    expect(empty.state!.errors.steps).toBeTruthy();
    expect(saved.to).toBe(`/recipes/${id}`);
    expect(again.to).toBe(`/recipes/${id}`);
    expect(recipe(id).original.steps).toHaveLength(1);

    const late = await run(changeSimpleMeal(id, EMPTY, edit(id)));
    expect(late.state!.message).toContain("steps");
    expect(lines(id)[2]).toBe("cheese, optional");
  });

  it("answers “Which pepper?” on the meal itself", async () => {
    const id = saveSimpleMeal(
      db(),
      { title: "Toast", need: ["pepper"], extras: [] },
      NOW,
    );

    await run(
      clarifyIngredient(
        id,
        form({
          made: made(id),
          line: recipe(id).original.ingredients[0].id,
          was: "pepper",
          choice: "black-pepper",
        }),
      ),
    );

    expect(lines(id)).toEqual(["black pepper"]);
  });
});

describe("a simple meal has one version", () => {
  it.each([
    [
      "Change our version",
      (id: number) =>
        addRecipeChange(
          id,
          EMPTY,
          form({
            made: made(id),
            what: "add-ingredient",
            text: "jam",
            verdict: "keep",
          }),
        ),
    ],
    [
      "Fix the Original",
      (id: number) =>
        fixOriginal(
          id,
          { errors: {} },
          form({
            made: made(id),
            was: JSON.stringify({
              title: recipe(id).title,
              original: recipe(id).original,
            }),
            title: "Moon",
            category: "",
            servings: "4",
            handsOnMinutes: "",
            totalMinutes: "",
          }),
        ),
    ],
    [
      "Make this the original",
      (id: number) => makeThisOriginal(id, form({ made: made(id), was: "{}" })),
    ],
    [
      "Edit source and sticker",
      (id: number) =>
        saveDetails(
          id,
          EMPTY,
          form({
            made: made(id),
            was: JSON.stringify(detailsOf(recipe(id))),
            sourceKind: "person",
            sourceName: "Moon",
            sourceDetail: "",
            url: "",
            sticker: "keep",
          }),
        ),
    ],
  ])("so “%s” writes nothing", async (_, action) => {
    const id = save();
    const before = recipe(id);

    await run<unknown>(action(id));

    expect(recipe(id)).toEqual(before);
    expect(getChanges(db(), id)).toEqual([]);
    expect(listRecipes(db())).toHaveLength(1);
  });
});

describe("a deleted meal whose id was given out again", () => {
  it.each([
    [
      "Edit this meal",
      (id: number, made: string, was: string) =>
        changeSimpleMeal(
          id,
          EMPTY,
          form({ made, was, ...TYPED, title: "Sun supper", sticker: "keep" }),
        ),
    ],
    [
      "Add steps",
      (id: number, made: string, was: string) =>
        addMealSteps(id, EMPTY, form({ made, was, steps: "Toast." })),
    ],
  ])("is refused by “%s”", async (_, send) => {
    const id = save();
    const old = made(id);
    const was = simpleWas(recipe(id));
    deleteRecipe(db(), id, today());
    const other = saveSimpleMeal(
      db(),
      { title: "Moon supper", need: ["2 eggs"], extras: [] },
      new Date("2027-01-02T18:00:00Z"),
    );
    expect(other).toBe(id);
    const before = recipe(id);

    const { state } = await run(send(id, old, was));

    expect(state!.message).toContain("deleted");
    expect(recipe(id)).toEqual(before);
  });
});

it("goes on to plan the night a meal was made from", async () => {
  const { to } = await create({ night: "2027-01-09" });

  const [{ id }] = listRecipes(db());
  expect(to).toBe(`/plan/2027-01-09/simple/${id}`);
});

const button = (id: number) => `${id} ${made(id)}`;
const idOf = (id: number, text: string) =>
  recipe(id).original.ingredients.find((line) => line.text === text)!.id;
/** The screen's form, with the extra ticked unless `fields` says otherwise. */
const screen = (id: number, fields: Record<string, string | string[]> = {}) =>
  form({
    token: randomUUID(),
    recipe: button(id),
    meal: simpleWas(recipe(id)),
    was: planWas(db(), today()),
    eating: "none",
    other: "",
    extra: [idOf(id, "cheese")],
    ...fields,
  });
const send = (data: FormData, mode: "plan" | "record" = "plan") =>
  run(planSimple(today(), mode, data));

describe("planning a simple meal from its screen", () => {
  it.each([
    ["a number tapped", { eating: "none", show: "3" }, "for=3"],
    ["another number", { eating: "3", show: "typed", other: "7" }, "for=7"],
    ["Skip", { eating: "3", show: "skip" }, "for=skip"],
    ["Show with nothing typed", { eating: "3", show: "typed" }, "for=3"],
  ])("comes back with the ticks and saves nothing: %s", async (_, sent, at) => {
    const id = save();

    const { to } = await send(screen(id, sent));

    expect(to).toBe(
      `/plan/${today()}/simple/${id}?${at}&x=${idOf(id, "cheese")}`,
    );
    expect(getNight(db(), today())).toBeUndefined();
  });

  it.each([
    ["the number picked", { eating: "3" }, 3],
    ["another number typed since", { eating: "3", other: "5" }, 5],
    ["no number", {}, null],
  ])("plans it with %s, once", async (_, sent, eating) => {
    const id = save();
    const data = screen(id, sent);

    const first = await send(data);
    const again = await send(data);

    expect(first.to).toBe(`/plan?week=${today()}&saved=${today()}`);
    expect(again.to).toBe(first.to);
    expect(getNight(db(), today())!.plannedPicks).toMatchObject({
      eating,
      extras: [idOf(id, "cheese")],
    });
  });

  it("plans it with nothing ticked", async () => {
    const id = save();

    await send(screen(id, { extra: [] }));

    expect(getNight(db(), today())!.plannedPicks!.extras).toEqual([]);
  });

  it.each([
    ["a number out of range", { other: "99" }, "did=number"],
    ["a tick that's no extra now", { extra: ["i1"] }, "did=meal"],
    ["a night that changed", { was: "leftovers" }, "did=stale"],
  ])("saves nothing for %s", async (_, sent, did) => {
    const id = save();

    const { to } = await send(screen(id, sent));

    expect(to).toContain(did);
    expect(getNight(db(), today())).toBeUndefined();
  });

  it.each([
    ["locked", () => setLocked(db(), today(), true), `/plan/${today()}`],
    [
      "recorded",
      () => recordActual(db(), today(), { kind: "ate-out" }),
      `/plan/${today()}`,
    ],
  ])("leaves a %s night alone", async (_, fix, to) => {
    const id = save();
    fix();

    expect((await send(screen(id))).to).toBe(to);
    expect(getNight(db(), today())!.plannedKind).toBeNull();
  });

  it.each([
    ["the button", {}],
    ["a number", { show: "3" }],
  ])("saves nothing for a deleted meal: %s", async (_, sent) => {
    const id = save();
    const data = screen(id, sent);
    deleteRecipe(db(), id, today());

    const { to } = await send(data);

    expect(to).toContain(`/plan/${today()}?did=gone`);
    expect(getNight(db(), today())).toBeUndefined();
  });

  it("records one that wasn't planned, then asks how it was", async () => {
    const id = save();

    const { to } = await send(screen(id, { eating: "2" }), "record");

    expect(to).toBe(`/plan/${today()}/rate`);
    expect(getNight(db(), today())).toMatchObject({
      actualKind: "made-it",
      actualMeal: { servings: 2, simple: true },
    });
  });

  it.each([
    [
      "Made it",
      (id: number) =>
        recordMeal(
          today(),
          form({ was: planWas(db(), today()), made: button(id) }),
        ),
    ],
    [
      "Cooked it",
      (id: number) =>
        cookTonight(
          form({
            date: today(),
            was: planWas(db(), today()),
            recipe: button(id),
          }),
        ),
    ],
  ])("“%s” records the night's own picks", async (_, cook) => {
    const id = save();
    await send(screen(id, { eating: "3" }));

    await run(cook(id));

    const meal = getNight(db(), today())!.actualMeal!;
    expect(meal.servings).toBe(3);
    expect(meal.ingredients).toHaveLength(3);
  });

  it("can be moved and dropped from the List with its picks", async () => {
    const id = save();
    await send(screen(id, { eating: "3" }));

    const was = planWas(db(), today());
    const { to } = await run(dropFromPlate(today(), form({ was })));

    expect(to).toContain("did=dropped");
    expect(getNight(db(), today())!.plannedKind).toBeNull();
  });
});

/** Someone else saves the meal with these in its two boxes. */
const boxes = (id: number, need: string[], extras: string[]) => {
  const meal = { title: "Toast supper", need, extras };
  editSimpleMeal(db(), id, meal, simpleWas(recipe(id)));
};
const NEEDED = ["2 slices bread", "1 tbsp butter"];
const cheeseNeeded = (id: number) => boxes(id, [...NEEDED, "cheese"], []);
const butterExtra = (id: number) =>
  boxes(id, ["2 slices bread"], ["cheese", "1 tbsp butter"]);

describe("a meal edited while its screen is open", () => {
  it.each([
    ["plan", "an unticked extra that's needed now", cheeseNeeded, false],
    ["plan", "a needed line that's an extra now", butterExtra, true],
    ["record", "an unticked extra that's needed now", cheeseNeeded, false],
    ["record", "a needed line that's an extra now", butterExtra, true],
  ] as const)("saves nothing to %s, with %s", async (mode, _, change, tick) => {
    const id = save();
    const cheese = idOf(id, "cheese");
    const data = screen(id, { eating: "3", extra: tick ? [cheese] : [] });
    change(id);

    const { to } = await send(data, mode);

    // Back on the screen, with the number and the ticks that still fit.
    expect(to).toContain(`simple/${id}?for=3${tick ? `&x=${cheese}` : ""}`);
    expect(to).toContain("did=meal");
    expect(getNight(db(), today())).toBeUndefined();
  });

  it("says so on a tap on a number too", async () => {
    const id = save();
    const data = screen(id, { show: "3", extra: [] });
    cheeseNeeded(id);

    expect((await send(data)).to).toContain("did=meal");
  });

  it.each(["plan", "record"] as const)(
    "counts a %s sent again after the edit as saved",
    async (mode) => {
      const id = save();
      const data = screen(id, { eating: "3" });
      const first = await send(data, mode);
      const meal = getNight(db(), today())!.actualMeal;
      cheeseNeeded(id);

      const again = await send(data, mode);

      expect(again.to).toBe(first.to);
      expect(getNight(db(), today())!.actualMeal).toEqual(meal);
    },
  );
});

it.each(["before", "after"])(
  "never brings back a tick on Undo, with the Undo %s it's an extra again",
  async (when) => {
    const id = save();
    await send(screen(id));
    const was = planWas(db(), today());
    const { to } = await run(dropFromPlate(today(), form({ was })));
    const token = new URL(to!, "http://picnic").searchParams.get("undo")!;
    const undo = () => run(undoDropped(form({ token })));
    const move = (need: string, extras: string) =>
      run(changeSimpleMeal(id, EMPTY, edit(id, { need, extras })));

    await move([...NEEDED, "cheese"].join("\n"), "");
    if (when === "before") await undo();
    await move(NEEDED.join("\n"), "cheese");
    if (when === "after") await undo();

    expect(getNight(db(), today())!.plannedPicks!.extras).toEqual([]);
  },
);

it("makes our size the number the Add steps page stated", async () => {
  const id = save();
  await send(screen(id, { eating: "4" }));
  const page = form({
    made: made(id),
    was: simpleWas(recipe(id)),
    size: "4",
    steps: "Toast.",
  });
  // Planned again since, for more.
  await send(screen(id, { eating: "6" }));

  await run(addMealSteps(id, EMPTY, page));

  expect(ourSize(getChanges(db(), id))?.servings).toBe(4);
});
