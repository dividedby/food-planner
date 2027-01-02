// New recipe and "Check the wording" as their forms post them, with the real SDK
// and a stand-in for the network.

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addRecipe, checkWording } from "@/app/recipes/actions";
import {
  addChange,
  correctOriginal,
  getChanges,
  getOurVersion,
  getRecipe,
  listRecipes,
  saveRecipe,
} from "@/lib/db/recipes";
import { claudeCalls, recipes } from "@/lib/db/schema";
import { fetchPage } from "@/lib/import/fetch";
import { addFoodRule } from "@/lib/db/household";
import { reserveClaudeCall } from "@/lib/db/spending";
import type { AddState } from "@/lib/recipes/form";
import { NOW, testDb } from "../db/helpers";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/import/fetch", () => ({ fetchPage: vi.fn() }));

const db = testDb();
const api = vi.fn<typeof fetch>();

type Said = { line: number; words: string; better: string[] };
const answers = (...unclear: Said[]) =>
  api.mockImplementation(async () =>
    Response.json({
      content: [{ type: "text", text: JSON.stringify({ unclear }) }],
      stop_reason: "end_turn",
      usage: { input_tokens: 500, output_tokens: 100 },
    }),
  );
/** What the last call sent of the recipe */
const sent = () =>
  JSON.parse(
    JSON.parse(String(api.mock.lastCall![1]!.body)).messages[0].content,
  );

beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
  api.mockReset();
  answers();
  vi.stubGlobal("fetch", api);
  vi.stubEnv("ANTHROPIC_API_KEY", "not-a-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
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

const TYPED: AddState = { view: "typed", errors: {}, values: {} };
const STEW = {
  title: "Moon stew",
  ingredients: "2 cups moon milk\n1 onion",
  steps: "Stir.",
};
const create = (fields: Record<string, string | string[]>) =>
  run(addRecipe(TYPED, form(fields)));
const MILK = { line: 1, words: "moon milk", better: ["whole milk"] };

/** What the form holds after being asked about the moon milk */
const answer = (pick: string) => ({
  ask0line: "2 cups moon milk",
  ask0word: "moon milk",
  ask0option: "whole milk",
  ask0pick: pick,
  looked: ["2 cups moon milk", "1 onion"],
});

const saved = () => listRecipes(db()).map(({ id }) => getRecipe(db(), id)!);
const lines = () => saved()[0].original.ingredients.map((line) => line.text);

describe("New recipe", () => {
  it("asks before saving, and saves what was picked in the Original", async () => {
    answers(MILK);
    const token = randomUUID();

    const first = await create({ ...STEW, token });

    expect(first.state).toMatchObject({
      unsaved: true,
      words: [{ line: "2 cups moon milk", picked: "" }],
    });
    expect(saved()).toEqual([]);

    await create({ ...STEW, token, ...answer("whole milk") });

    expect(lines()).toEqual(["2 cups whole milk", "1 onion"]);
    expect(saved()[0].lookedAt).not.toBeNull();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("saves as written when nothing is picked", async () => {
    await create({ ...STEW, ...answer("") });

    expect(lines()).toEqual(["2 cups moon milk", "1 onion"]);
    expect(api).not.toHaveBeenCalled();
  });

  it("looks at an edited line again, and drops the old answer", async () => {
    await create({
      ...STEW,
      ingredients: "3 cups moon milk\n1 onion",
      ...answer("whole milk"),
    });

    expect(sent().ingredients).toEqual([{ line: 1, text: "3 cups moon milk" }]);
    expect(lines()).toEqual(["3 cups moon milk", "1 onion"]);
  });

  it("saves once, with one call, however fast it's tapped", async () => {
    const fields = { ...STEW, token: randomUUID() };

    const both = await Promise.all([create(fields), create(fields)]);

    expect(both[0].to).toBe(both[1].to);
    expect(saved()).toHaveLength(1);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("looks at a link as it's read, and doesn't ask again on Save", async () => {
    answers(MILK);
    const recipe = {
      "@type": "Recipe",
      name: "Moon stew",
      recipeIngredient: ["2 cups moon milk", "1 onion"],
      recipeInstructions: "Stir.",
    };
    vi.mocked(fetchPage).mockResolvedValue({
      ok: true,
      finalUrl: "https://example.com/moon-stew",
      html: `<script type="application/ld+json">${JSON.stringify(recipe)}</script>`,
    });

    const { state } = await create({
      step: "read",
      link: "https://example.com/moon-stew",
    });

    expect(state).toMatchObject({
      view: "check",
      words: [{ line: "2 cups moon milk" }],
      looked: ["2 cups moon milk", "1 onion"],
    });
    await run(
      addRecipe(state!, form({ ...state!.values, ...answer("whole milk") })),
    );
    expect(lines()[0]).toBe("2 cups whole milk");
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("shows the title's question with the words, and either button saves", async () => {
    answers(MILK);
    const stew = { ...STEW, ingredients: "Moon stew\n2 cups moon milk" };

    const first = await create(stew);
    expect(first.state).toMatchObject({ titleLine: "Moon stew" });
    expect(first.state!.words).toHaveLength(1);

    await create({
      ...stew,
      ...answer(""),
      looked: ["2 cups moon milk"],
      titleLine: "Moon stew",
      titleAnswer: "drop",
    });

    expect(lines()).toEqual(["2 cups moon milk"]);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("sends a kept title line on the next save, then calls it checked", async () => {
    const stew = { ...STEW, ingredients: "Moon stew\n2 cups moon milk" };

    const first = await create(stew);
    expect(first.state!.looked).toEqual(["2 cups moon milk"]);
    await create({
      ...stew,
      looked: first.state!.looked!,
      titleLine: "Moon stew",
      titleAnswer: "keep",
    });

    expect(sent().ingredients).toEqual([{ line: 1, text: "Moon stew" }]);
    expect(saved()[0].lookedAt).not.toBeNull();
  });

  it("asks which pepper in the same list", async () => {
    const first = await create({ ...STEW, ingredients: "1 cup pepper" });

    expect(first.state!.words![0].question.ask).toBe("Which pepper?");
  });

  it("names the lines with a broad name, and nothing of the household's", async () => {
    addFoodRule(db(), "allergy", "allergen:peanut", NOW);
    answers({ line: 1, words: "oil", better: ["peanut oil", "olive oil"] });

    const { state } = await create({
      ...STEW,
      ingredients: "2 tbsp oil\n8 flour tortillas\n4 cups chicken broth",
    });

    expect(sent().broad).toEqual([1]);
    expect(JSON.stringify(sent())).not.toContain("peanut");
    expect(state!.words![0].question.choices).toMatchObject([
      { words: "olive oil", clears: "Clears “may have peanuts or soy”" },
      { words: "peanut oil", warns: [{ allergy: true }] },
    ]);
  });

  it("sends the title, lines and steps, and nothing else", async () => {
    await create({
      ...STEW,
      sourceKind: "book",
      bookName: "Moon Book",
      sourceDetail: "p. 4",
    });

    expect(Object.keys(sent())).toEqual([
      "title",
      "ingredients",
      "steps",
      "unknown",
      "broad",
    ]);
  });

  it.each([
    ["the key is missing", () => vi.stubEnv("ANTHROPIC_API_KEY", "")],
    ["the call fails", () => api.mockRejectedValue(new TypeError("down"))],
    [
      "the month is spent",
      () =>
        reserveClaudeCall(
          db(),
          { job: "look", model: "made-up", costMicros: 80_000_000 },
          new Date(),
        ),
    ],
  ])("saves as before when %s", async (_, arrange) => {
    arrange();

    const { to } = await create({ ...STEW, ingredients: "1 cup pepper" });

    expect(to).toMatch(/^\/recipes\/\d+$/);
    expect(saved()[0].lookedAt).toBeNull();
  });

  it.each<Record<string, string>>([
    { sourceKind: "website", url: "https://www.delish.com/moon-stew" },
    // Typed in after the link couldn't be read
    { sourceKind: "", url: "https://www.delish.com/moon-stew" },
    { sourceKind: "book", bookName: "Delish" },
    // Whatever the answer picked
    { sourceKind: "", bookName: "Delish" },
    { sourceKind: "person", personName: "Ann", bookName: "Delish" },
    { sourceKind: "book", bookName: "Moon Mag", sourceDetail: "delish.com" },
  ])("never sends Delish: %j", async (source) => {
    await create({ ...STEW, ...source });

    expect(saved()).toHaveLength(1);
    expect(api).not.toHaveBeenCalled();
  });
});

describe("Check the wording", () => {
  function moonTea() {
    const id = saveRecipe(
      db(),
      {
        title: "Moon tea",
        original: {
          ingredients: [{ text: "2 cups moon milk" }, { text: "1 onion" }],
          steps: [],
        },
      },
      NOW,
    );
    const made = String(getRecipe(db(), id)!.createdAt.getTime());
    const post = (fields: Record<string, string | string[]>) =>
      run(checkWording(id, {}, form({ made, token: randomUUID(), ...fields })));
    return { id, post };
  }
  const pick = (id: string) => ({
    ...answer("whole milk"),
    ask0id: id,
  });

  it("asks, writes nothing until Save, then corrects both versions", async () => {
    answers(MILK);
    const { id, post } = moonTea();
    const edit = {
      op: "replace-ingredient",
      line: "i1",
      text: "3 cups moon milk",
    } as const;
    addChange(db(), { recipeId: id, edit, verdict: "keep" }, NOW);

    const { state } = await post({ step: "look" });

    expect(state!.asked).toMatchObject([{ id: "i1", picked: "" }]);
    expect(getRecipe(db(), id)!.lookedAt).not.toBeNull();
    expect(lines()[0]).toBe("2 cups moon milk");

    await post(pick("i1"));
    // Sent twice, it's already so.
    expect((await post(pick("i1"))).to).toBe(`/recipes/${id}`);

    expect(lines()[0]).toBe("2 cups whole milk");
    expect(getOurVersion(db(), id).body.ingredients[0].text).toBe(
      "3 cups whole milk",
    );
    expect(getChanges(db(), id)).toHaveLength(1);
  });

  it.each([
    ["title", { title: "Sun tea" }],
    ["lines", { ingredients: [{ text: "9 cups moon milk" }] }],
    ["steps", { steps: [{ text: "Boil." }] }],
  ])("says so when the %s change while Claude looks", async (_, change) => {
    const { id, post } = moonTea();
    const reply = api.getMockImplementation()!;
    api.mockImplementation((...args) => {
      const { title, original } = getRecipe(db(), id)!;
      const next = {
        ...original,
        ingredients: original.ingredients,
        steps: [],
      };
      correctOriginal(db(), id, {
        title: "title" in change ? change.title : title,
        original: {
          ...next,
          ...("ingredients" in change && {
            ingredients: change.ingredients,
          }),
          ...("steps" in change && { steps: change.steps }),
        },
      });
      return reply(...args);
    });

    const { state } = await post({ step: "look" });

    expect(state!.message).toContain("changed");
    expect(state!.nothing).toBeUndefined();
    expect(getRecipe(db(), id)!.lookedAt).toBeNull();
  });

  it("never sends a saved recipe whose page says Delish", async () => {
    const { id, post } = moonTea();
    db()
      .update(recipes)
      .set({ sourceDetail: "from delish.com" })
      .where(eq(recipes.id, id))
      .run();

    expect((await post({ step: "look" })).state!.message).toContain("Delish");
    expect(api).not.toHaveBeenCalled();
  });

  it("saves nothing from an out-of-date page", async () => {
    const { post } = moonTea();

    const { state } = await post({
      ...pick("i1"),
      ask0line: "9 cups moon milk",
    });

    expect(state!.message).toContain("nothing was saved");
    expect(lines()[0]).toBe("2 cups moon milk");
  });

  it("says there's nothing to clear up", async () => {
    const { post } = moonTea();

    expect((await post({ step: "look" })).state).toEqual({ nothing: true });
    expect(db().select().from(claudeCalls).all()).toHaveLength(1);
  });
});
