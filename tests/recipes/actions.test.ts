// The recipe actions as a form posts them, on a temporary database.

import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addRecipe,
  addRecipeChange,
  clarifyIngredient,
  fixOriginal,
  makeThisOriginal,
  removeRecipe,
  saveDetails,
  setChangeVerdict,
} from "@/app/recipes/actions";
import {
  detailsOf,
  getChanges,
  getOurVersion,
  getRecipe,
  listRecipes,
  originalWas,
  saveRecipe,
} from "@/lib/db/recipes";
import { cookedIt, getNight, planNight } from "@/lib/db/nights";
import { fetchPage } from "@/lib/import/fetch";
import type { AddState } from "@/lib/recipes/form";
import { NOW, saveSeveral, saveToast, SEVERAL, testDb } from "../db/helpers";

// Only works inside a request.
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// No test here goes near a network.
vi.mock("@/lib/import/fetch", () => ({ fetchPage: vi.fn() }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
  vi.mocked(fetchPage).mockReset();
});

const EMPTY = { errors: {}, values: {} };

function form(fields: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const item of [value].flat()) data.append(name, item);
  }
  return data;
}

/** Where an action sent the person, or what it answered. */
async function run<T>(action: Promise<T>) {
  try {
    return { state: await action, to: undefined };
  } catch (error) {
    const digest = (error as { digest?: string }).digest;
    if (!digest?.startsWith("NEXT_REDIRECT")) throw error;
    return { state: undefined, to: digest.split(";")[2] };
  }
}

const recipe = (id: number) => getRecipe(db(), id)!;
const made = (id: number) => String(recipe(id).createdAt.getTime());
const ours = (id: number) =>
  getOurVersion(db(), id).body.ingredients.map((line) => line.text);

const TYPED: AddState = { view: "typed", errors: {}, values: {} };
const create = (fields: Record<string, string>) =>
  run(addRecipe(TYPED, form(fields)));

const change = (id: number, fields: Record<string, string>, from = made(id)) =>
  form({
    made: from,
    token: randomUUID(),
    verdict: "keep",
    "was-i1": "2 slices bread",
    "was-i2": "1 moon pear",
    ...fields,
  });
const swapPear = { what: "replace-ingredient", line: "i2", text: "1 sun pear" };

/** Fix the Original as the page loads it, with some fields typed over. */
function fix(id: number, typed: Record<string, string | string[]> = {}) {
  const { title, original } = recipe(id);
  return form({
    made: made(id),
    was: JSON.stringify({ title, original }),
    title,
    category: "",
    servings: String(original.servings ?? ""),
    handsOnMinutes: "",
    totalMinutes: "",
    ingredientId: original.ingredients.map((line) => line.id),
    ingredientText: original.ingredients.map((line) => line.text),
    stepId: original.steps.map((line) => line.id),
    stepText: original.steps.map((line) => line.text),
    ...typed,
  });
}

const details = (id: number, typed: Record<string, string> = {}) =>
  form({
    made: made(id),
    was: JSON.stringify(detailsOf(recipe(id))),
    sourceKind: "",
    sourceName: "",
    sourceDetail: "",
    url: recipe(id).url ?? "",
    sticker: "keep",
    ...typed,
  });

describe("addRecipe, typed", () => {
  it("saves a form once however often it's sent, until it's edited", async () => {
    const fields = { token: randomUUID(), title: "Moon Toast" };

    const first = await create(fields);
    const again = await create(fields);
    const edited = await create({ ...fields, title: "Moon Toast Two" });

    expect(again.to).toBe(first.to);
    expect(edited.to).not.toBe(first.to);
    expect(listRecipes(db())).toHaveLength(2);
  });

  it("points to the recipe that already has the address", async () => {
    const id = saveToast(db(), "https://moonkitchen.example/toast");

    const { state } = await create({
      title: "Other Toast",
      sourceKind: "website",
      url: "http://www.moonkitchen.example/toast/?utm_source=x",
    });

    expect(state).toMatchObject({
      existingId: id,
      values: { title: "Other Toast" },
    });
    expect(listRecipes(db())).toHaveLength(1);
  });

  it("ignores a saved address left under another answer", async () => {
    saveToast(db(), "https://moonkitchen.example/toast");

    const { to } = await create({
      title: "Nan’s Toast",
      sourceKind: "person",
      personName: "Nan",
      url: "https://moonkitchen.example/toast",
    });

    expect(recipe(Number(to!.split("/")[2]))).toMatchObject({
      url: null,
      source: { kind: "person", name: "Nan" },
    });
  });

  it("keeps the answer and every field when a save is refused", async () => {
    const fields = {
      sourceKind: "book",
      bookName: "Comet Suppers",
      personName: "Nan",
      url: "half an addr",
      title: "Moon Toast",
      servings: "lots",
    };

    const { state } = await create(fields);

    expect(state).toMatchObject({ view: "typed", values: fields });
    expect(Object.keys(state!.errors)).toEqual(["servings"]);
  });

  it("saves anew once the recipe that form saved is deleted", async () => {
    const fields = { token: randomUUID(), title: "Moon Toast" };
    const first = await create(fields);
    const id = Number(first.to!.split("/")[2]);
    await run(removeRecipe(id, form({ made: made(id) })));
    // Takes the deleted recipe's id
    saveToast(db());

    const again = await create(fields);

    expect(again.to).not.toBe(first.to);
    expect(listRecipes(db())).toHaveLength(2);
  });
});

describe("addRecipe, with a size of our own", () => {
  const TOAST = { title: "Moon Toast", servings: "6" };
  const idOf = (to?: string) => Number(to!.split("/")[2]);

  it("saves the Original as written and the size as a kept change", async () => {
    const ingredients = "3 cups moon water";

    const { to } = await create({ ...TOAST, ingredients, makeFor: "2" });

    const id = idOf(to);
    expect(recipe(id).original).toMatchObject({
      servings: 6,
      ingredients: [{ text: ingredients }],
    });
    expect(getChanges(db(), id)).toMatchObject([
      { edit: { op: "scale", servings: 2 }, verdict: "keep" },
    ]);
  });

  it.each([
    ["As written", { ...TOAST, makeFor: "" }],
    ["what it already serves", { ...TOAST, servings: "4", makeFor: "4" }],
  ])("saves no change for %s", async (_, fields) => {
    const { to } = await create(fields);

    expect(getChanges(db(), idOf(to))).toEqual([]);
  });

  it("saves the size once, however often it's sent", async () => {
    const fields = { ...TOAST, makeFor: "2", token: randomUUID() };

    const { to } = await create(fields);
    await create(fields);

    expect(listRecipes(db())).toHaveLength(1);
    expect(getChanges(db(), idOf(to))).toHaveLength(1);
  });

  it.each([
    [
      "with no servings",
      { servings: "", makeFor: "3" },
      "servings",
      "Say how many it serves, so Picnic can work out the amounts for 3. Or pick As written.",
    ],
    [
      "with servings that aren't a number",
      { servings: "lots", makeFor: "3" },
      "servings",
      "Use a whole number from 1 to 100.",
    ],
    [
      "for a size not offered",
      { servings: "6", makeFor: "7" },
      "makeFor",
      "Pick one of these.",
    ],
  ])("refuses a save %s, keeping the answer", async (_, typed, field, why) => {
    const { state } = await create({ ...TOAST, ...typed });

    expect(state).toMatchObject({ values: typed, errors: { [field]: why } });
    expect(listRecipes(db())).toHaveLength(0);
  });

  it("is asked the same way on the check screen", async () => {
    serve(SOUP);
    const state = await go(LINK);

    const refused = await send(state, { servings: "", makeFor: "2" });
    const saved = await send(state, { makeFor: "2" });

    expect(refused.state).toMatchObject({
      view: "check",
      values: { makeFor: "2" },
    });
    expect(refused.state!.errors).toHaveProperty("servings");
    expect(getChanges(db(), idOf(saved.to))).toMatchObject([
      { edit: { op: "scale", servings: 2 } },
    ]);
  });
});

const LINK = "https://moonkitchen.example/soup";

/** The page at `finalUrl` holds this made-up recipe. */
function serve(recipe: object, finalUrl = LINK) {
  const json = JSON.stringify({ "@type": "Recipe", ...recipe });
  vi.mocked(fetchPage).mockResolvedValue({
    ok: true,
    html: `<script type="application/ld+json">${json}</script>`,
    finalUrl,
  });
}
const SOUP = {
  name: "Moon Soup",
  recipeYield: "4-6 servings",
  recipeIngredient: ["For the broth:", "2 cups moon water", "1 comet lime"],
  recipeInstructions: ["Boil the water.", "Add the lime."],
};

const START: AddState = { view: "start", errors: {}, values: {} };
const go = async (link: string) =>
  (await addRecipe(START, form({ step: "read", link }))) as AddState;
/** The form a screen shows, sent back with anything typed over it. */
const send = (state: AddState, typed: Record<string, string> = {}) =>
  run(addRecipe(state, form({ ...state.values, ...typed })));

describe("addRecipe, from a link", () => {
  it("saves what was read with nothing typed, once", async () => {
    const final = "https://www.moonkitchen.example/moon-soup";
    serve(SOUP, final);

    const state = await go(`You have to make this ${LINK}`);

    expect(state).toMatchObject({ view: "check", read: true, errors: {} });
    expect(listRecipes(db())).toHaveLength(0);

    const data = form({ ...state.values, token: randomUUID() });
    const first = await run(addRecipe(state, data));
    const again = await run(addRecipe(state, data));

    expect(again.to).toBe(first.to);
    expect(listRecipes(db())).toHaveLength(1);
    expect(recipe(Number(first.to!.split("/")[2]))).toMatchObject({
      title: "Moon Soup",
      url: final,
      source: { kind: "website", name: "moonkitchen.example" },
      original: {
        servings: 4,
        ingredients: [
          { text: "For the broth:" },
          { text: "2 cups moon water" },
          { text: "1 comet lime" },
        ],
      },
    });
  });

  it("knows a saved address before fetching it", async () => {
    const id = saveToast(db(), LINK);

    const state = await go(LINK);

    expect(state).toMatchObject({ view: "start", existingId: id });
    expect(state.values.link).toBe(LINK);
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("knows a saved address that the link redirects to", async () => {
    const id = saveToast(db(), "https://moonkitchen.example/moon-soup");
    serve(SOUP, "https://moonkitchen.example/moon-soup");

    expect(await go(LINK)).toMatchObject({ view: "start", existingId: id });
  });

  it("refuses the save when someone else got there first", async () => {
    serve(SOUP);
    const state = await go(LINK);
    const id = saveToast(db(), LINK);

    const saved = await send(state);

    expect(saved.state).toMatchObject({ view: "check", existingId: id });
    expect(listRecipes(db())).toHaveLength(1);
  });

  it("keeps every field when a save fails", async () => {
    serve(SOUP);
    const state = await go(LINK);

    const { state: refused } = await send(state, { servings: "lots" });

    expect(refused).toMatchObject({
      view: "check",
      values: { ...state.values, servings: "lots" },
      suggested: "soup",
    });
    expect(refused!.errors).toHaveProperty("servings");
  });

  it("flags a list the caps won't take, before it's saved", async () => {
    serve({ ...SOUP, recipeInstructions: Array(101).fill("Stir.") });

    const state = await go(LINK);

    expect(state.errors.steps).toBe("Keep it to 100 lines.");
    expect(state.values.steps.split("\n")).toHaveLength(101);
  });

  describe("trying again", () => {
    const failed = async () => {
      vi.mocked(fetchPage).mockResolvedValue({ ok: false, reason: "timeout" });
      return go(LINK);
    };
    const retry = (state: AddState, typed: Record<string, string>) =>
      send(state, { step: "read", tried: state.tried!, ...typed });

    it("keeps what was typed over what the page says", async () => {
      const state = await failed();
      serve(SOUP);

      const typed = { title: "Our Soup", makeFor: "2", "also-wok": "on" };
      const { state: read } = await retry(state, typed);

      expect(read).toMatchObject({
        view: "check",
        values: { ...typed, servings: "4", url: LINK },
      });
    });

    it("keeps what was typed when it fails again", async () => {
      const state = await failed();

      const { state: still } = await retry(state, {
        steps: "Boil it.",
        sourceKind: "book",
      });

      expect(still).toMatchObject({
        view: "typed",
        notice: { retry: true },
        values: { steps: "Boil it.", sourceKind: "book", url: LINK },
      });
    });

    it.each([
      ["no link", "moon soup"],
      ["a saved one", "https://moonkitchen.example/toast"],
    ])("stays on the form for %s", async (_, url) => {
      saveToast(db(), "https://moonkitchen.example/toast");
      const state = await failed();

      const { state: wrong } = await retry(state, { url, steps: "Boil it." });

      expect(wrong).toMatchObject({
        view: "typed",
        values: { url, steps: "Boil it." },
      });
      expect(wrong!.errors).toHaveProperty("url");
      expect(wrong).toMatchObject({ tried: LINK, notice: { retry: true } });
    });

    it("stays offered after a refused save", async () => {
      const state = await failed();

      const { state: refused } = await send(state, {
        tried: state.tried!,
        servings: "lots",
      });

      expect(refused).toMatchObject({ tried: LINK, notice: { retry: true } });
    });

    const TRUSTED = "https://recipetineats.com/soup";

    const BOOK = { bookName: "Comet Suppers", sourceDetail: "page 4" };
    const OTHERS = { ...BOOK, personName: "Nan" };

    it.each([
      ["website", "website", "moonkitchen.example", ""],
      ["book", "book", "Comet Suppers", "page 4"],
      ["person", "person", "Nan", ""],
      // The site's name stays in the box, unused
      ["ours", "none", "moonkitchen.example", ""],
    ])(
      "moves the answer %j to the check screen",
      async (answer, sourceKind, sourceName, sourceDetail) => {
        vi.mocked(fetchPage).mockResolvedValue({
          ok: false,
          reason: "timeout",
        });
        const state = await go(TRUSTED);
        serve(SOUP);

        const { state: read } = await retry(state, {
          ...OTHERS,
          sourceKind: answer,
          url: LINK,
        });

        expect(read).toMatchObject({
          view: "check",
          values: { sourceKind, sourceName, sourceDetail, url: LINK },
        });
      },
    );

    it("keeps the website answer when its address is wrong", async () => {
      const state = await failed();

      const { state: wrong } = await retry(state, {
        ...BOOK,
        sourceKind: "website",
        url: "oops",
      });

      expect(wrong).toMatchObject({
        values: { ...BOOK, sourceKind: "website", url: "oops" },
      });
      expect(wrong!.errors).toHaveProperty("url");
    });

    it("keeps the book when a bad address is hidden under it", async () => {
      const state = await failed();
      serve(SOUP);

      const { state: again } = await retry(state, {
        ...BOOK,
        sourceKind: "book",
        url: "oops",
      });

      expect(again).toMatchObject({
        view: "check",
        values: {
          sourceKind: "book",
          sourceName: BOOK.bookName,
          sourceDetail: BOOK.sourceDetail,
        },
        errors: {},
      });
    });
  });

  it("keeps a too-long list's note until the list has text", async () => {
    serve({ ...SOUP, recipeIngredient: ["x".repeat(600_000)] });
    const note = "That list was too long to read. Paste it here.";
    const state = await go(LINK);
    expect(state.tooLong).toEqual(["ingredients"]);

    // The list's name comes back from the form, and a made-up one is ignored.
    const resend = async (typed: Record<string, string>) => {
      const data = form({ ...state.values, servings: "lots", ...typed });
      for (const list of [...state.tooLong!, "title"]) {
        data.append("tooLong", list);
      }
      return (await run(addRecipe(state, data))).state!;
    };

    const empty = await resend({});
    expect(empty.tooLong).toEqual(["ingredients"]);
    expect(empty.hints).toEqual({ ingredients: note });

    const filled = await resend({ ingredients: "1 comet lime" });
    expect(filled.tooLong).toEqual([]);
    expect(filled.hints).toEqual({});
  });

  describe("typing it in instead", () => {
    const type = (link: string) =>
      run(addRecipe(START, form({ step: "read", from: "type", link })));

    it("keeps the link, and fetches nothing", async () => {
      const { state } = await type("try recipetineats.com/soup");

      expect(state).toMatchObject({
        view: "typed",
        asked: true,
        values: {
          sourceKind: "website",
          url: "https://recipetineats.com/soup",
        },
      });
      expect(fetchPage).not.toHaveBeenCalled();
    });

    it("opens the blank form with no link", async () => {
      expect((await type("soup")).to).toBe("/recipes/new?from=type");
    });
  });
});

describe("changing a recipe", () => {
  it("changes our version and leaves the Original", async () => {
    const id = saveToast(db());

    const { to } = await run(addRecipeChange(id, EMPTY, change(id, swapPear)));

    expect(to).toBe(`/recipes/${id}`);
    expect(ours(id)).toEqual(["2 slices bread", "1 sun pear"]);
    expect(recipe(id).original.ingredients[1].text).toBe("1 moon pear");
  });

  it("adds a change once when the form is sent twice", async () => {
    const id = saveToast(db());
    const data = change(id, { what: "remove-ingredient", line: "i1" });

    await run(addRecipeChange(id, EMPTY, data));
    const again = await run(addRecipeChange(id, EMPTY, data));

    expect(again.to).toBe(`/recipes/${id}`);
    expect(getChanges(db(), id)).toHaveLength(1);
  });

  it.each([
    ["is gone", { what: "remove-ingredient", line: "i9" }],
    ["was changed since", { ...swapPear, "was-i2": "1 green pear" }],
  ])("refuses a change to a line that %s", async (_, fields) => {
    const id = saveToast(db());

    const { state } = await run(addRecipeChange(id, EMPTY, change(id, fields)));

    expect(state!.errors).toHaveProperty("line");
    expect(getChanges(db(), id)).toEqual([]);
  });

  const add = { what: "add-ingredient", text: "1 cup jam" };
  const addedLine = (id: number) => getOurVersion(db(), id).body.ingredients[2];

  // The toast makes 2.
  it.each([
    ["keeps the size its amounts are for", "4", 4],
    ["keeps no size when it's what the recipe makes", "2", undefined],
  ])("%s", async (_, at, kept) => {
    const id = saveToast(db());

    await run(addRecipeChange(id, EMPTY, change(id, { ...add, at })));

    expect(addedLine(id).at).toBe(kept);
  });

  it.each(["0", "101", "2.5", "four"])(
    "saves nothing with a size of %s",
    async (at) => {
      const id = saveToast(db());

      const { state } = await run(
        addRecipeChange(id, EMPTY, change(id, { ...add, at })),
      );

      expect(state!.errors).toHaveProperty("at");
      expect(getChanges(db(), id)).toEqual([]);
    },
  );

  it.each([
    ["for=4", "?for=4"],
    ["", ""],
    ["for=99", ""],
    ["tab=original&for=x", ""],
  ])(
    "goes back to the recipe at the size picked: %j",
    async (picked, query) => {
      const id = saveToast(db());

      const { to } = await run(
        addRecipeChange(id, EMPTY, change(id, { ...add, picked })),
      );

      expect(to).toBe(`/recipes/${id}${query}`);
    },
  );

  it("saves once per size, however often it's sent", async () => {
    const id = saveToast(db());
    const data = change(id, { ...add, at: "4" });

    await run(addRecipeChange(id, EMPTY, data));
    await run(addRecipeChange(id, EMPTY, data));
    expect(getChanges(db(), id)).toHaveLength(1);

    data.set("at", "6");
    await run(addRecipeChange(id, EMPTY, data));
    expect(getChanges(db(), id)).toHaveLength(2);
  });

  it("keeps a new size of ours, leaving every line", async () => {
    const id = saveToast(db());

    await run(
      addRecipeChange(
        id,
        EMPTY,
        change(id, { what: "scale", value: "4", picked: "" }),
      ),
    );

    expect(getChanges(db(), id)).toMatchObject([
      { edit: { op: "scale", servings: 4 }, verdict: "keep" },
    ]);
    expect(ours(id)).toEqual(["2 slices bread", "1 moon pear"]);
  });

  it.each(["", "0", "25", "four"])(
    "saves no size of ours for %j",
    async (value) => {
      const id = saveToast(db());

      const { state } = await run(
        addRecipeChange(id, EMPTY, change(id, { what: "scale", value })),
      );

      expect(state!.errors).toHaveProperty("value");
      expect(getChanges(db(), id)).toEqual([]);
    },
  );

  it("saves no size for a recipe with no servings number", async () => {
    const { to } = await create({ title: "Moon Jam" });
    const id = Number(to!.split("/")[2]);

    const { state } = await run(
      addRecipeChange(id, EMPTY, change(id, { what: "scale", value: "4" })),
    );

    expect(state!.errors.value).toContain("doesn’t say how many it serves");
    expect(getChanges(db(), id)).toEqual([]);
  });

  it("goes back when switched to Not again", async () => {
    const id = saveToast(db());
    await run(addRecipeChange(id, EMPTY, change(id, swapPear)));
    const [{ id: changeId }] = getChanges(db(), id);

    await setChangeVerdict(
      id,
      changeId,
      form({ made: made(id), verdict: "not-again" }),
    );

    expect(ours(id)).toEqual(["2 slices bread", "1 moon pear"]);
  });

  it("won't switch another recipe's change", async () => {
    const id = saveToast(db());
    const other = saveToast(db());
    await run(addRecipeChange(other, EMPTY, change(other, swapPear)));
    const [{ id: changeId }] = getChanges(db(), other);

    await setChangeVerdict(
      id,
      changeId,
      form({ made: made(id), verdict: "not-again" }),
    );

    expect(getChanges(db(), other)[0].verdict).toBe("keep");
  });
});

describe("fixOriginal", () => {
  it("corrects, adds and removes lines and keeps kept changes", async () => {
    const id = saveToast(db());
    await run(addRecipeChange(id, EMPTY, change(id, swapPear)));

    const { to } = await run(
      fixOriginal(
        id,
        { errors: {} },
        fix(id, {
          // Line i1 cleared, i2 as it was, and one added below it
          ingredientId: ["i1", "i2", ""],
          ingredientText: ["", "1 moon pear", "1 comet lime"],
        }),
      ),
    );

    expect(to).toBe(`/recipes/${id}?tab=original`);
    expect(ours(id)).toEqual(["1 sun pear", "1 comet lime"]);
  });

  it("refuses a save over someone else's, keeping what was typed", async () => {
    const id = saveToast(db());
    const mine = fix(id, { title: "My Toast" });
    await run(fixOriginal(id, { errors: {} }, fix(id, { title: "Theirs" })));

    const { state } = await run(fixOriginal(id, { errors: {} }, mine));

    expect(state).toMatchObject({
      message: expect.stringContaining("Someone else"),
      draft: { values: { title: "My Toast" } },
    });
    expect(recipe(id).title).toBe("Theirs");
  });

  it("accepts the same fix sent twice", async () => {
    const id = saveToast(db());
    const data = fix(id, {
      ingredientId: ["i1", "i2", ""],
      ingredientText: ["2 slices bread", "1 moon pear", "jam"],
    });
    await run(fixOriginal(id, { errors: {} }, data));

    const again = await run(fixOriginal(id, { errors: {} }, data));

    expect(again.to).toBe(`/recipes/${id}?tab=original`);
    expect(recipe(id).original.ingredients).toHaveLength(3);
  });

  it("refuses a line id the recipe doesn't have", async () => {
    const id = saveToast(db());

    const { state } = await run(
      fixOriginal(
        id,
        { errors: {} },
        fix(id, { ingredientId: ["i9"], ingredientText: ["jam"] }),
      ),
    );

    expect(state!.message).toBeDefined();
    expect(recipe(id).original.ingredients).toHaveLength(2);
  });
});

describe("saveDetails", () => {
  it("changes the source and address, not the sticker or Original", async () => {
    const id = saveToast(db(), "https://moonkitchen.example/toast");
    const before = recipe(id);

    await run(
      saveDetails(
        id,
        EMPTY,
        details(id, {
          sourceKind: "book",
          sourceName: "Comet Suppers",
          sourceDetail: "page 4",
          // The same address to us, so not a duplicate of itself
          url: "http://www.moonkitchen.example/toast",
        }),
      ),
    );

    expect(recipe(id)).toMatchObject({
      source: { kind: "book", name: "Comet Suppers" },
      sourceDetail: "page 4",
      url: "http://www.moonkitchen.example/toast",
      sticker: "bread",
      title: before.title,
      original: before.original,
    });
  });

  it("won't take another recipe's address", async () => {
    const other = saveToast(db(), "https://moonkitchen.example/toast");
    const id = saveToast(db());

    const { state } = await run(
      saveDetails(
        id,
        EMPTY,
        details(id, { url: "http://moonkitchen.example/toast#top" }),
      ),
    );

    expect(state).toMatchObject({ existingId: other });
    expect(recipe(id).url).toBeNull();
  });

  it("refuses a save over someone else's", async () => {
    const id = saveToast(db());
    const mine = details(id, { sourceDetail: "page 9" });
    await run(saveDetails(id, EMPTY, details(id, { sourceDetail: "page 4" })));

    const { state } = await run(saveDetails(id, EMPTY, mine));

    expect(state).toMatchObject({ values: { sourceDetail: "page 9" } });
    expect(recipe(id).sourceDetail).toBe("page 4");
  });
});

describe("No source", () => {
  it("takes the source away though its name is still filled in", async () => {
    const id = saveToast(db());
    const book = { sourceKind: "book", sourceName: "Comet Suppers" };
    await run(saveDetails(id, EMPTY, details(id, book)));
    expect(recipe(id).source).toMatchObject({ kind: "book" });

    await run(
      saveDetails(
        id,
        EMPTY,
        details(id, {
          ...book,
          sourceKind: "none",
          url: "https://moonkitchen.example/other",
        }),
      ),
    );

    expect(recipe(id).source).toBeNull();
  });
});

describe("a deleted recipe", () => {
  // A deleted recipe's id can go to the next one saved.
  it("takes nothing from a form made for it", async () => {
    const id = saveToast(db());
    const old = {
      change: change(id, { what: "add-ingredient", text: "jam" }),
      fix: fix(id, { title: "Old Toast" }),
      details: details(id, { sourceDetail: "page 9" }),
      remove: form({ made: made(id) }),
    };
    await run(removeRecipe(id, form({ made: made(id) })));
    expect(getRecipe(db(), id)).toBeUndefined();

    const send = async () => [
      await run(addRecipeChange(id, EMPTY, old.change)),
      await run(fixOriginal(id, { errors: {} }, old.fix)),
      await run(saveDetails(id, EMPTY, old.details)),
    ];
    const gone = await send();
    await create({ title: "New Soup" });
    const reused = await send();
    await run(removeRecipe(id, old.remove));

    for (const { state } of [...gone, ...reused]) {
      expect(state!.message).toContain("deleted");
      expect(state!.gone).toBe(old.remove.get("made"));
    }
    expect(recipe(id)).toMatchObject({
      title: "New Soup",
      sourceDetail: null,
      original: { ingredients: [] },
    });
    expect(getChanges(db(), id)).toEqual([]);
  });
});

describe("a recipe with several categories", () => {
  // As Fix the Original and Change our version load it: the main one is hidden, so the
  // select holds the next, and the other shown ones are ticked.
  const ticks = { "also-slow-cooker": "on", "also-own-1": "on" };
  const asLoaded = { category: "one-pot", ...ticks };
  const setOf = (body: { category?: string; categories?: string[] }) => [
    body.category,
    body.categories,
  ];
  const all = [SEVERAL[0], SEVERAL];
  const ourSet = (id: number) => setOf(getOurVersion(db(), id).body);
  const pick = (id: number, fields: Record<string, string>) =>
    change(id, {
      what: "category",
      "was-categories": ourSet(id)[1]!.toString(),
      ...fields,
    });

  it("keeps them all through each form that leaves them alone", async () => {
    const id = saveSeveral(db());
    planNight(db(), "2027-01-02", { kind: "dinner", recipeId: id });
    cookedIt(db(), "2027-01-02", id);

    const fixed = fix(id, { ...asLoaded, title: "Moon Toast Two" });
    await run(fixOriginal(id, { errors: {} }, fixed));
    const again = await run(fixOriginal(id, { errors: {} }, fixed));
    await run(saveDetails(id, EMPTY, details(id, { sticker: "" })));
    await run(addRecipeChange(id, EMPTY, change(id, swapPear)));
    for (const [what, value] of [
      ["title", "Our Toast"],
      ["scale", "4"],
      ["servings", "6"],
    ]) {
      await run(addRecipeChange(id, EMPTY, change(id, { what, value })));
    }
    const unchanged = pick(id, { value: "one-pot", ...ticks });
    await run(addRecipeChange(id, EMPTY, unchanged));

    expect(again.to).toBe(`/recipes/${id}?tab=original`);
    expect(recipe(id).title).toBe("Moon Toast Two");
    expect(setOf(recipe(id).original)).toEqual(all);
    expect(ourSet(id)).toEqual(all);
    expect(setOf(getNight(db(), "2027-01-02")!.actualMeal!)).toEqual(all);
    // Saved as a change, as any other that says what's already so.
    expect(getChanges(db(), id).at(-1)!.edit).toMatchObject({ all: SEVERAL });
    // "Pick for me" went by the first that shows.
    expect(recipe(id).sticker).toBe("one-pot");
  });

  it("takes the set Change our version ticks, once, until Not again", async () => {
    const id = saveSeveral(db());
    const data = pick(id, { value: "oven", "also-one-pot": "on" });

    await run(addRecipeChange(id, EMPTY, data));
    await run(addRecipeChange(id, EMPTY, data));

    // The removed and the unknown one stay.
    const picked = ["oven", "one-pot", "own-2", "own-9"];
    expect(getChanges(db(), id)).toMatchObject([
      { edit: { op: "set", value: "oven", all: picked } },
    ]);
    expect(ourSet(id)).toEqual(["oven", picked]);

    cookedIt(db(), "2027-01-02", id);
    expect(setOf(getNight(db(), "2027-01-02")!.actualMeal!)).toEqual([
      "oven",
      picked,
    ]);

    const [{ id: changeId }] = getChanges(db(), id);
    const mark = (verdict: string) =>
      setChangeVerdict(id, changeId, form({ made: made(id), verdict }));
    await mark("not-again");
    expect(ourSet(id)).toEqual(all);
    await mark("keep");
    expect(ourSet(id)).toEqual(["oven", picked]);
    expect(setOf(recipe(id).original)).toEqual(all);
  });

  it("doesn't take a resend with another tick for a repeat", async () => {
    const id = saveToast(db());
    const fields = { token: randomUUID(), title: "Comet Jam", category: "wok" };
    const first = await create(fields);
    const ticked = await create({ ...fields, "also-oven": "on" });

    // Not again leaves our version as it was, so the form isn't out of date.
    const data = change(id, {
      what: "category",
      value: "wok",
      verdict: "not-again",
      "was-categories": "",
    });
    await run(addRecipeChange(id, EMPTY, data));
    data.set("also-oven", "on");
    await run(addRecipeChange(id, EMPTY, data));

    expect(ticked.to).not.toBe(first.to);
    expect(getChanges(db(), id)).toMatchObject([
      { edit: { value: "wok" } },
      { edit: { all: ["wok", "oven"] } },
    ]);
  });

  it("refuses a change over a set someone else changed", async () => {
    const id = saveToast(db());
    const stale = () =>
      change(id, {
        what: "category",
        value: "wok",
        "was-categories": "",
        "also-grill": "on",
      });
    const mine = stale();
    const theirs = { value: "oven", "also-one-pot": "on" };
    const other = change(id, {
      what: "category",
      "was-categories": "",
      ...theirs,
    });
    await run(addRecipeChange(id, EMPTY, other));

    const { state } = await run(addRecipeChange(id, EMPTY, mine));

    expect(state!.errors.value).toBe(
      "Someone changed how it’s cooked. It now says Oven, One pot.",
    );
    // Filled from the latest, not from what was sent.
    expect(state!.values).toEqual({ verdict: "keep", ...theirs });
    expect(getChanges(db(), id)).toHaveLength(1);
  });

  it("answers a Fix with no Original in `was` as a stale one", async () => {
    const id = saveToast(db());
    const data = fix(id, { title: "Comet Toast" });
    data.set("was", '{"original":null}');

    const { state } = await run(fixOriginal(id, { errors: {} }, data));

    expect(state!.message).toContain("Someone else");
    expect(recipe(id).title).toBe("Moon Toast");
  });

  it("offers an added one to a new recipe, with its sticker", async () => {
    saveSeveral(db());

    const removed = await create({ title: "Moon Jam", category: "own-2" });
    const { to } = await create({ title: "Moon Jam", category: "own-1" });

    expect(removed.state!.errors).toHaveProperty("category");
    expect(recipe(Number(to!.split("/")[2]))).toMatchObject({
      sticker: "kettle",
      original: { category: "own-1" },
    });
  });

  it("leaves a recipe with one stored as it always was", async () => {
    const id = saveToast(db());

    const oven = { category: "oven" };
    await run(fixOriginal(id, { errors: {} }, fix(id, oven)));
    const wok = { value: "wok", "was-categories": "oven" };
    await run(
      addRecipeChange(id, EMPTY, change(id, { what: "category", ...wok })),
    );

    const stored = (sql: string) => db().$client.prepare(sql).pluck().get();
    expect(stored("SELECT original FROM recipes")).toBe(
      '{"category":"oven","servings":2,"ingredients":[{"id":"i1","text":"2 slices bread"},{"id":"i2","text":"1 moon pear"}],"steps":[{"id":"s3","text":"Toast the bread."}]}',
    );
    expect(stored("SELECT edit FROM changes")).toBe(
      '{"op":"set","field":"category","value":"wok"}',
    );
  });
});

describe("answering Which pepper?", () => {
  const save = () =>
    saveRecipe(
      db(),
      {
        title: "Comet Hash",
        original: {
          servings: 4,
          ingredients: [{ text: "1 moon yam" }, { text: "1 pepper" }],
          steps: [],
        },
      },
      NOW,
    );
  const answer = (id: number, typed: Record<string, string> = {}) =>
    form({
      made: made(id),
      line: "i2",
      was: "1 pepper",
      choice: "black-pepper",
      tab: "",
      picked: "",
      ...typed,
    });
  const send = async (id: number, data: FormData) => {
    const { to } = await run(clarifyIngredient(id, data));
    const url = new URL(to!, "https://picnic.example");
    return {
      path: url.pathname,
      hash: url.hash,
      query: Object.fromEntries(url.searchParams),
    };
  };
  const original = (id: number) => recipe(id).original.ingredients[1].text;

  it.each(["", "original"])(
    "corrects the recipe and comes back to the line (tab %j)",
    async (tab) => {
      const id = save();

      const back = await send(id, answer(id, { tab, picked: "for=2" }));

      expect(original(id)).toBe("1 black pepper");
      expect(getChanges(db(), id)).toEqual([]);
      expect(back).toMatchObject({
        path: `/recipes/${id}`,
        hash: "#line-i2",
        query: {
          for: "2",
          did: "clarified",
          line: "i2",
          word: "pepper",
          choice: "black-pepper",
          ...(tab && { tab }),
        },
      });
    },
  );

  it("says the same to a double tap", async () => {
    const id = save();
    const data = answer(id);
    await send(id, data);

    expect((await send(id, data)).query.did).toBe("clarified");
    expect(original(id)).toBe("1 black pepper");
  });

  it.each([
    ["the line says something else now", { was: "1/2 pepper" }],
    ["the choice isn't one of ours", { choice: "moon-pepper" }],
    ["the line is gone", { line: "i9" }],
  ])("saves nothing and says so when %s", async (_, typed) => {
    const id = save();

    const back = await send(id, answer(id, typed));

    expect(back.query.did).toBe("unclarified");
    expect(original(id)).toBe("1 pepper");
  });

  it("takes nothing for a recipe that took a deleted one's id", async () => {
    const id = save();
    const data = answer(id, { made: "1" });

    expect((await send(id, data)).query.did).toBe("gone");
    expect(original(id)).toBe("1 pepper");
  });
});

describe("a first line that's the title", () => {
  const LINES = "Moon stew\n1 moon pear\n2 eggs";
  const typed = (fields: Record<string, string> = {}) => ({
    token: "one-token",
    title: "Moon Stew",
    ingredients: LINES,
    ...fields,
  });
  const saved = (to?: string) =>
    recipe(Number(to!.split("/")[2])).original.ingredients.map(
      (line) => line.text,
    );

  it.each([
    ["typed form", TYPED],
    ["check screen", { view: "check", errors: {}, values: {} } as AddState],
  ])("isn't saved unasked from the %s", async (_, view) => {
    const { state } = await run(addRecipe(view, form(typed())));

    expect(state).toMatchObject({
      titleLine: "Moon stew",
      values: { title: "Moon Stew", ingredients: LINES },
    });
    expect(listRecipes(db())).toHaveLength(0);
  });

  it.each([
    ["drop", ["1 moon pear", "2 eggs"]],
    ["keep", ["Moon stew", "1 moon pear", "2 eggs"]],
  ])("saves once on %s", async (titleAnswer, expected) => {
    const answered = typed({ titleLine: "Moon stew", titleAnswer });

    const first = await create(answered);
    const again = await create(answered);

    expect(saved(first.to)).toEqual(expected);
    expect(again.to).toBe(first.to);
    expect(listRecipes(db())).toHaveLength(1);
  });

  it("saves on the plain Save once the line no longer matches", async () => {
    const { to } = await create(
      typed({ ingredients: "Moon stew mix\n2 eggs", titleLine: "Moon stew" }),
    );

    expect(saved(to)).toEqual(["Moon stew mix", "2 eggs"]);
  });

  it("asks again on an answer about another line", async () => {
    const { state } = await create(
      typed({
        ingredients: "moon  stew!\n2 eggs",
        titleLine: "Moon stew",
        titleAnswer: "drop",
      }),
    );

    expect(state).toMatchObject({ titleLine: "moon  stew!" });
    expect(listRecipes(db())).toHaveLength(0);
  });

  it("can leave a recipe with no ingredients", async () => {
    const { to } = await create(
      typed({
        ingredients: "Moon stew",
        titleLine: "Moon stew",
        titleAnswer: "drop",
      }),
    );

    expect(saved(to)).toEqual([]);
  });

  it.each([
    ["a heading", "Moon stew:\n2 eggs"],
    ["not the first line", "2 eggs\nMoon stew"],
    ["only part of the title", "Moon\n2 eggs"],
  ])("isn't asked about when it's %s", async (_, ingredients) => {
    const { to } = await create(typed({ ingredients }));

    expect(saved(to)).toEqual(ingredients.split("\n"));
  });
});

describe("makeThisOriginal", () => {
  const withSunPear = async (url?: string) => {
    const id = saveToast(db(), url);
    await run(addRecipeChange(id, EMPTY, change(id, swapPear)));
    return id;
  };
  /** The confirm page's form, as it's shown now. */
  const confirm = (id: number) =>
    form({
      made: made(id),
      was: originalWas(recipe(id), getChanges(db(), id)),
    });
  const original = (id: number) =>
    recipe(id).original.ingredients.map((line) => line.text);
  const OURS = ["2 slices bread", "1 sun pear"];
  const AS_SAVED = ["2 slices bread", "1 moon pear"];

  it("saves once however often it's sent, and lands on the recipe", async () => {
    const id = await withSunPear();
    const data = confirm(id);

    const first = await run(makeThisOriginal(id, data));
    const again = await run(makeThisOriginal(id, data));

    expect([first.to, again.to]).toEqual([`/recipes/${id}`, `/recipes/${id}`]);
    expect(original(id)).toEqual(OURS);
    expect(getChanges(db(), id)).toEqual([]);
  });

  it("saves nothing from an out-of-date page, and says so", async () => {
    const id = await withSunPear();
    const data = confirm(id);
    const butter = { what: "add-ingredient", text: "butter" };
    await run(addRecipeChange(id, EMPTY, change(id, butter)));

    const { to } = await run(makeThisOriginal(id, data));

    expect(to).toContain(`/recipes/${id}/make-original?did=stale`);
    expect(original(id)).toEqual(AS_SAVED);
    expect(getChanges(db(), id)).toHaveLength(2);
  });

  it("refuses a recipe from a website", async () => {
    const id = await withSunPear("https://moonkitchen.example/toast");

    await run(makeThisOriginal(id, confirm(id)));

    expect(original(id)).toEqual(AS_SAVED);
    expect(getChanges(db(), id)).toHaveLength(1);
  });

  it("leaves alone a recipe that took a deleted one's id", async () => {
    const id = await withSunPear();
    const data = confirm(id);
    await run(removeRecipe(id, form({ made: made(id) })));
    const next = saveToast(db());
    data.set("made", "0");

    const { to } = await run(makeThisOriginal(next, data));

    expect(to).toContain(`/recipes/${next}?did=gone`);
    expect(original(next)).toEqual(AS_SAVED);
  });
});
