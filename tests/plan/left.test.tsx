// Cooking one of our recipes, what's left afterwards and what we changed, as the
// pages send it and the forms post it, on a temporary database.

import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Left from "@/app/plan/[date]/left/page";
import Night from "@/app/plan/[date]/page";
import Rate from "@/app/plan/[date]/rate/page";
import { cookTonight, recordMeal, saveWhatsLeft } from "@/app/plan/actions";
import { addRecipeChange, setChangeVerdict } from "@/app/recipes/actions";
import Change from "@/app/recipes/[id]/change/page";
import RecipePage from "@/app/recipes/[id]/page";
import {
  changeFrozen,
  changeItem,
  freezeNew,
  listFrozen,
  listItems,
  removeItem,
  stockItem,
} from "@/lib/db/kitchen";
import {
  cookedIt,
  getNight,
  planNight,
  planWas,
  recordActual,
  undoRecord,
  undoWas,
} from "@/lib/db/nights";
import {
  addChange,
  correctOriginal,
  deleteRecipe,
  getChanges,
  getOurVersion,
  getRecipe,
  saveRecipe,
} from "@/lib/db/recipes";
import type { Level } from "@/lib/kitchen/items";
import { NOW, testDb } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
  vi.useFakeTimers({ toFake: ["Date"] });
  // A Wednesday.
  vi.setSystemTime(new Date("2027-01-06T18:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const OLD = "2027-01-04";
const PAST = "2027-01-05";
const TODAY = "2027-01-06";
const LATER = "2027-01-07";

function save(
  title: string,
  ingredients = ["1 cup milk", "2 chicken thighs", "1 cup rice"],
  { servings, linked }: { servings?: number; linked?: boolean } = {},
) {
  return saveRecipe(
    db(),
    {
      title,
      ...(linked && { kind: "linked" as const }),
      sticker: "bread",
      original: {
        ...(servings && { servings }),
        ingredients: ingredients.map((text) => ({ text })),
        steps: linked ? [] : [{ text: "Stir it." }],
      },
    },
    NOW,
  );
}

function stockKitchen() {
  stockItem(db(), { place: "fridge", name: "Milk" }, TODAY);
  stockItem(db(), { place: "pantry", name: "Rice" }, TODAY);
  const frozen = { quantity: 4, unit: null, frozenOn: "2027-01-01" };
  freezeNew(db(), { name: "Chicken thighs", ...frozen }, TODAY);
}

const milk = () => listItems(db(), "fridge")[0];
const rice = () => listItems(db(), "pantry")[0];
const thighs = () => listFrozen(db()).map((row) => row.quantity);
const setLevel = (item: ReturnType<typeof milk>, level: Level) =>
  changeItem(db(), item.id, item, { level }, TODAY);

const button = (id: number) =>
  `${id} ${getRecipe(db(), id)!.createdAt.getTime()}`;

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

/** Where an action sends the browser, without the time that makes it new. */
const sentTo = (action: Promise<unknown>) =>
  action.then(
    () => "",
    (error: { digest?: string }) => {
      if (!error.digest) throw error;
      return error.digest.split(";")[2].replace(/[?&]at=\d+/, "");
    },
  );
const redirected = (path: string) => ({
  digest: `NEXT_REDIRECT;replace;${path};307;`,
});

/** "Cooked it" as a recipe's page sends it. */
const cooked = (id: number, fields: Record<string, string> = {}) =>
  sentTo(
    cookTonight(
      form({
        recipe: button(id),
        was: planWas(db(), fields.date ?? TODAY),
        date: TODAY,
        picked: "",
        ...fields,
      }),
    ),
  );

type Query = Record<string, string>;
const query = (path: string) =>
  Object.fromEntries(new URL(path, "http://x").searchParams);
const props = (date: string, search: Query = {}) => ({
  params: Promise.resolve({ date }),
  searchParams: Promise.resolve(search),
});
const left = async (date = TODAY, search: Query = { new: "1" }) =>
  renderToStaticMarkup(await Left(props(date, search)));
const night = async (date = TODAY, search: Query = {}) =>
  renderToStaticMarkup(await Night(props(date, search)));
const rate = async (date = TODAY, search: Query = {}) =>
  renderToStaticMarkup(await Rate(props(date, search)));
const recipeProps = (id: number, search: Query) => ({
  params: Promise.resolve({ id: String(id) }),
  searchParams: Promise.resolve(search),
});
const recipePage = async (id: number, search: Query = {}) =>
  renderToStaticMarkup(await RecipePage(recipeProps(id, search)));
const changePage = async (id: number, search: Query) =>
  renderToStaticMarkup(await Change(recipeProps(id, search)));

const decode = (html: string) =>
  html
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&");
const text = (html: string) =>
  decode(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

/** What a page's form would send as it stands. */
function formOf(html: string) {
  const data = new FormData();
  for (const [input] of html.matchAll(/<input[^>]*>/g)) {
    const get = (name: string) =>
      decode(new RegExp(` ${name}="([^"]*)"`).exec(input)?.[1] ?? "");
    if (get("type") === "radio" && !input.includes(" checked")) continue;
    data.set(get("name"), get("value"));
  }
  return data;
}

/** Each food asked about, with what starts picked. */
function picked(html: string) {
  const data = formOf(html);
  return [...html.matchAll(/<b>([^<]*)<\/b>.*?name="(row-\d+)"/g)].map(
    ([, name, field]) => [name, data.get(field)],
  );
}
/** The same form with one food's answer changed. */
function answer(
  html: string,
  food: string,
  value: string,
  data = formOf(html),
) {
  const [, field] = new RegExp(`<b>${food}</b>.*?name="(row-\\d+)"`).exec(
    html,
  )!;
  data.set(field, value);
  return data;
}
const send = (data: FormData, date = TODAY) =>
  sentTo(saveWhatsLeft(date, data));

describe("Cooked it", () => {
  it.each([
    ["this", (id: number) => id, "made-it"],
    ["something else", () => save("Moon Toast"), "something-else"],
    ["nothing", () => undefined, "made-it"],
  ])("records tonight, planned as %s", async (_, planned, kind) => {
    const id = save("Comet Stew");
    const plan = planned(id);
    if (plan) planNight(db(), TODAY, { kind: "dinner", recipeId: plan });

    expect(await cooked(id)).toBe(`/plan/${TODAY}/rate`);
    expect(getNight(db(), TODAY)).toMatchObject({
      actualKind: kind,
      actualRecipeId: id,
    });
  });

  it("cooks a linked recipe too", async () => {
    const id = save("Comet Stew", ["1 cup milk"], { linked: true });

    await cooked(id);

    expect(getNight(db(), TODAY)!.actualRecipeId).toBe(id);
  });

  it("is on Our version only", async () => {
    const id = save("Comet Stew");

    const ours = await recipePage(id);
    const original = await recipePage(id, { tab: "original" });

    expect(text(ours)).toContain("Cooked it");
    expect(ours).toContain(`value="${button(id)}"`);
    expect(ours).toContain(`href="/recipes/${id}/change"`);
    expect(text(original)).not.toContain("Cooked it");
    expect(original).not.toContain(`href="/recipes/${id}/change"`);
  });

  it.each([
    ["this recipe", "You cooked this tonight.", true],
    ["something else", "Tonight is already recorded as Ate out.", false],
  ])("says tonight is recorded as %s", async (_, words, same) => {
    const id = save("Comet Stew");
    if (same) cookedIt(db(), TODAY, id);
    else recordActual(db(), TODAY, { kind: "ate-out" });

    const html = await recipePage(id);

    expect(text(html)).toContain(words);
    expect(text(html)).not.toContain("Cooked it");
    expect(html).toContain(`href="/plan/${TODAY}"`);
    expect(html).toContain(`href="/recipes/${id}/change"`);
  });

  it("goes on when tonight is already this, and not when it's other", async () => {
    const id = save("Comet Stew");
    const was = planWas(db(), TODAY);
    await cooked(id);

    expect(await cooked(id, { was })).toBe(`/plan/${TODAY}/rate`);
    expect(await cooked(save("Moon Toast"), { was })).toBe(
      `/plan/${TODAY}?did=stale`,
    );
    expect(getNight(db(), TODAY)!.actualRecipeId).toBe(id);
  });

  it("records yesterday from a page left open past midnight", async () => {
    const id = save("Comet Stew");

    await cooked(id, { date: PAST });

    expect(getNight(db(), PAST)!.actualRecipeId).toBe(id);
    expect(getNight(db(), TODAY)).toBeUndefined();
  });

  it.each([
    ["more than a day old", OLD, "?did=old"],
    ["for a day to come", LATER, ""],
  ])("refuses a page %s", async (_, date, said) => {
    const id = save("Comet Stew");

    expect(await cooked(id, { date })).toBe(`/recipes/${id}${said}`);
    expect(getNight(db(), date)).toBeUndefined();
    expect(text(await recipePage(id, { did: "old" }))).toContain(
      "more than a day old",
    );
  });

  it("refuses a page for a recipe whose id went to another", async () => {
    const id = save("Comet Stew");
    const recipe = button(id);
    deleteRecipe(db(), id, TODAY);
    vi.advanceTimersByTime(1000);
    const other = saveRecipe(
      db(),
      { title: "Moon Toast", original: { ingredients: [], steps: [] } },
      new Date(),
    );
    expect(other).toBe(id);

    expect(await cooked(id, { recipe })).toBe(`/plan/${TODAY}?did=gone`);
    expect(getNight(db(), TODAY)).toBeUndefined();
  });

  it("writes nothing for a form that isn't ours", async () => {
    const id = save("Comet Stew");

    const wrong: Record<string, string>[] = [
      { was: "{}" },
      { date: "soon" },
      { recipe: "1" },
    ];
    for (const fields of wrong) {
      expect(await cooked(id, fields)).toBe("/recipes");
    }
    expect(getNight(db(), TODAY)).toBeUndefined();
  });
});

type Way = (id: number, date: string) => Promise<string>;
const madeIt: Way = (id, date) => {
  planNight(db(), date, { kind: "dinner", recipeId: id });
  const data = { was: planWas(db(), date), made: button(id) };
  return sentTo(recordMeal(date, form(data)));
};
const pickedIt: Way = (id, date) =>
  sentTo(recordMeal(date, form({ was: "open", recipe: button(id) })));
const cookedHere: Way = (id, date) => cooked(id, { date });

describe("what follows recording one of our recipes", () => {
  it.each([
    ["Made it", madeIt],
    ["a picked recipe", pickedIt],
    ["Cooked it", cookedHere],
  ])("after %s", async (_, way) => {
    const id = save("Comet Stew");

    expect(await way(id, PAST)).toBe(`/plan/${PAST}/rate`);

    stockKitchen();
    expect(await way(id, TODAY)).toBe(`/plan/${TODAY}/left?new=1`);
  });

  it("asks nothing for an older night", async () => {
    stockKitchen();

    expect(await pickedIt(save("Comet Stew"), OLD)).toBe(`/plan/${OLD}/rate`);
    await expect(left(OLD)).rejects.toMatchObject(redirected(`/plan/${OLD}`));
  });

  it("carries the size picked on the recipe", async () => {
    stockKitchen();
    const id = save("Comet Stew", ["2 chicken thighs"], { servings: 2 });

    const to = await cooked(id, { picked: "for=4" });

    expect(to).toBe(`/plan/${TODAY}/left?new=1&for=4`);
    expect(picked(await left(TODAY, query(to)))).toEqual([
      ["Chicken thighs", "used"],
    ]);
    expect(picked(await left())).toEqual([["Chicken thighs", "2"]]);
  });
});

describe("What’s left", () => {
  const cook = async (ingredients?: string[]) => {
    stockKitchen();
    return cooked(save("Comet Stew", ingredients));
  };

  it("picks our guess on the way from recording", async () => {
    await cook();

    const html = await left();

    expect(text(html)).toContain("Our guess. Change what’s wrong.");
    expect(picked(html)).toEqual([
      ["Milk", "low"],
      ["Chicken thighs", "2"],
      ["Rice", "have"],
    ]);
    expect(text(html)).toContain("2 left");
    expect(text(html)).toContain("Anything else running low?");
    expect(html).not.toContain("<details open");
    expect(html).toContain(`href="/plan/${TODAY}/rate"`);
    // Nothing is written until Save.
    expect(milk().level).toBe("have");
  });

  it("starts every row as it is on a later visit", async () => {
    await cook();

    const html = await left(TODAY, {});

    expect(picked(html)).toEqual([
      ["Milk", "have"],
      ["Rice", "have"],
      ["Chicken thighs", "leave"],
    ]);
    expect(text(html)).not.toContain("Our guess.");
    expect(text(html)).not.toContain("2 left");
    expect(html).toContain("<details open");
  });

  it("saves the rows that changed, then goes to Rate a meal", async () => {
    await cook();

    const to = await send(answer(await left(), "Rice", "low"));

    expect(to).toBe(`/plan/${TODAY}/rate?kitchen=updated`);
    expect([milk().level, rice().level, thighs()]).toEqual(["low", "low", [2]]);
    expect(text(await rate(TODAY, query(to)))).toContain("Kitchen updated.");
  });

  it("never takes the same food twice", async () => {
    await cook();
    const html = await left();
    const data = formOf(html);
    const saved = `/plan/${TODAY}/rate?kitchen=updated`;

    expect(await send(data)).toBe(saved);
    // A double tap.
    expect(await send(data)).toBe(saved);
    // A refresh, and Cooked it tapped again from the page before.
    expect(picked(await left())).toEqual([
      ["Milk", "low"],
      ["Rice", "have"],
      ["Chicken thighs", "leave"],
    ]);
    const id = getNight(db(), TODAY)!.actualRecipeId!;
    expect(await cooked(id, { was: "open" })).toBe(`/plan/${TODAY}/rate`);
    // Back, after someone bought more.
    setLevel(milk(), "have");
    expect(await send(data)).toBe(`${saved}&kept=Milk`);
    expect([milk().level, thighs()]).toEqual(["have", [2]]);
  });

  it("guesses nothing when a night is undone and recorded again", async () => {
    await cook();
    await send(formOf(await left()));
    const id = getNight(db(), TODAY)!.actualRecipeId!;
    undoRecord(db(), TODAY, undoWas(getNight(db(), TODAY)), TODAY);

    expect(await cooked(id)).toBe(`/plan/${TODAY}/rate`);
    expect(thighs()).toEqual([2]);
  });

  it("leaves rows changed or removed since, and saves the rest", async () => {
    await cook();
    const data = answer(await left(), "Rice", "out");
    setLevel(milk(), "out");
    removeItem(db(), rice().id, rice());

    const to = await send(data);

    expect(to).toBe(`/plan/${TODAY}/rate?kitchen=updated&kept=Milk&kept=Rice`);
    expect([milk().level, thighs()]).toEqual(["out", [2]]);
  });

  it("names the foods left alone", async () => {
    cookedIt(db(), TODAY, save("Comet Stew"));
    const search = { kitchen: "updated", kept: "Milk" };

    expect(text(await rate(TODAY, search))).toContain(
      "Kitchen updated. Milk changed since, so it was left as it is.",
    );
    expect(text(await night(TODAY, { kept: "Onions" }))).toContain(
      "Onions changed since, so they were left as they are.",
    );
    expect(text(await night(TODAY, { kept: "Call us" }))).not.toContain(
      "Call us",
    );
  });

  it.each(["3", "1"])("refuses an amount left of %s", async (amount) => {
    await cook(["2 chicken thighs"]);

    const to = await send(answer(await left(), "Chicken thighs", amount));

    expect(to).toBe(`/plan/${TODAY}/rate?unchecked=Chicken+thighs`);
    expect(thighs()).toEqual([4]);
  });

  const freeze = (name: string, quantity: number, unit: string) =>
    freezeNew(db(), { name, quantity, unit, frozenOn: "2027-01-01" }, TODAY);
  const addOil = (level: Level) => {
    stockItem(db(), { place: "pantry", name: "Olive oil" }, TODAY);
    setLevel(listItems(db(), "pantry")[0], level);
  };
  const butter = () =>
    listFrozen(db()).find((row) => row.name === "Butter")!.quantity;
  /** A meal that had frozen butter where a staple would also have done. */
  const cookWithButter = async () => {
    freeze("Butter", 2, "lb");
    await cooked(save("Comet Stew", ["8 oz butter or olive oil"]));
    return formOf(await left());
  };

  it.each([
    ["low", () => addOil("low")],
    ["out", () => addOil("out")],
    ["in the freezer", () => freeze("Olive oil", 1, "cup")],
  ])("saves the guess with the other choice, a staple, %s", async (_, oil) => {
    oil();
    const data = await cookWithButter();

    expect(await send(data)).toBe(`/plan/${TODAY}/rate?kitchen=updated`);
    expect(butter()).toBe(1.5);
  });

  it.each<[Level, Level]>([
    ["low", "have"],
    ["low", "out"],
  ])("saves the guess when a staple goes %s to %s", async (was, now) => {
    addOil(was);
    const data = await cookWithButter();
    setLevel(listItems(db(), "pantry")[0], now);

    expect(await send(data)).toBe(`/plan/${TODAY}/rate?kitchen=updated`);
    expect(butter()).toBe(1.5);
  });

  it("names a freezing changed since, and saves the rest", async () => {
    await cook(["1 cup milk", "2 chicken thighs"]);
    const data = formOf(await left());
    const [row] = listFrozen(db());
    changeFrozen(db(), row.id, row, { ...row, quantity: 3 }, TODAY);

    expect(await send(data)).toBe(
      `/plan/${TODAY}/rate?kitchen=updated&kept=Chicken+thighs`,
    );
    expect([milk().level, thighs()]).toEqual(["low", [3]]);
  });

  it("can't check a guess shown before a restart", async () => {
    await cook(["1 cup milk", "2 chicken thighs"]);
    const data = formOf(await left());
    Object.assign(globalThis, { picnicSaved: undefined });

    const to = await send(data);

    expect(to).toBe(
      `/plan/${TODAY}/rate?kitchen=updated&unchecked=Chicken+thighs`,
    );
    expect([milk().level, thighs()]).toEqual(["low", [4]]);
    expect(text(await rate(TODAY, query(to)))).toContain(
      "Chicken thighs couldn’t be checked, so they were left as they are.",
    );
    expect(text(await night(TODAY, { unchecked: "Milk" }))).toContain(
      "Milk couldn’t be checked, so it was left as it is.",
    );
  });

  it("takes a freezing out, and one tap twice is fine", async () => {
    await cook(["2 chicken thighs"]);
    const data = answer(await left(TODAY, {}), "Chicken thighs", "used");

    const saved = `/plan/${TODAY}?kitchen=updated`;
    expect(await send(data)).toBe(saved);
    expect(await send(data)).toBe(saved);
    expect(thighs()).toEqual([]);
  });

  it("saves nothing for a night undone since", async () => {
    await cook();
    const data = formOf(await left());
    undoRecord(db(), TODAY, undoWas(getNight(db(), TODAY)), TODAY);

    expect(await send(data)).toBe(`/plan/${TODAY}?did=stale`);
    expect(milk().level).toBe("have");
  });

  it("writes nothing for a level or amount that isn't one", async () => {
    await cook();
    const html = await left();

    for (const [food, value] of [
      ["Milk", "plenty"],
      ["Chicken thighs", "-1"],
    ]) {
      expect(await send(answer(html, food, value))).toBe("/plan");
    }
    expect([milk().level, thighs()]).toEqual(["have", [4]]);
  });

  it("is reached from the night today and yesterday", async () => {
    stockKitchen();
    const id = save("Comet Stew");
    cookedIt(db(), PAST, id);
    cookedIt(db(), OLD, id);

    expect(text(await night(PAST))).toContain("Update the kitchen");
    expect(text(await night(PAST))).toContain("The kitchen stays as it is.");
    expect(text(await night(OLD))).not.toContain("Update the kitchen");
  });

  it("isn't offered for a night we didn't cook", async () => {
    stockKitchen();
    recordActual(db(), TODAY, { kind: "ate-out" });

    expect(text(await night())).not.toContain("Update the kitchen");
    expect(text(await night())).not.toContain("What did we change?");
    expect(text(await night())).not.toContain("The kitchen stays");
    await expect(left()).rejects.toMatchObject(redirected(`/plan/${TODAY}`));
  });
});

describe("what did we change?", () => {
  const change = (id: number, fields: Record<string, string>) =>
    addRecipeChange(
      id,
      { errors: {}, values: {} },
      form({
        made: String(getRecipe(db(), id)!.createdAt.getTime()),
        token: randomUUID(),
        verdict: "keep",
        night: TODAY,
        "was-i1": "1 cup milk",
        ...fields,
      }),
    );
  const swap = { what: "replace-ingredient", line: "i1", text: "1 cup cream" };
  const meal = () =>
    getNight(db(), TODAY)!.actualMeal!.ingredients.map((line) => line.text);
  /** A recipe corrected since the night, which loses its first line. */
  const drop = (id: number) => {
    const { title, original } = getRecipe(db(), id)!;
    correctOriginal(db(), id, {
      title,
      original: { ...original, ingredients: original.ingredients.slice(1) },
    });
  };

  it("lists the night's own lines, and only changes about a night", async () => {
    const id = save("Comet Stew");
    cookedIt(db(), TODAY, id);
    drop(id);

    const list = await changePage(id, { night: TODAY });
    const lines = await changePage(id, {
      night: TODAY,
      what: "replace-ingredient",
    });

    expect(text(list)).toContain("Just write a note");
    expect(text(list)).toContain("Total minutes");
    for (const words of ["Rename it", "How it’s cooked", "Servings"]) {
      expect(text(list)).not.toContain(words);
    }
    expect(list).toContain(`what=add-step&amp;night=${TODAY}`);
    expect(list).toContain(`href="/plan/${TODAY}"`);
    expect(text(lines)).toContain("1 cup milk");
    expect(lines).toContain(`name="night" value="${TODAY}"`);
  });

  it("saves to the night, its meal and, when kept, our version", async () => {
    const id = save("Comet Stew");
    cookedIt(db(), TODAY, id);

    expect(await sentTo(change(id, swap))).toBe(`/plan/${TODAY}?did=noted`);

    expect(getChanges(db(), id)).toMatchObject([{ nightDate: TODAY }]);
    expect(meal()[0]).toBe("1 cup cream");
    expect(getOurVersion(db(), id).body.ingredients[0].text).toBe(
      "1 cup cream",
    );
    const html = await night();
    expect(text(html)).toContain("What did we change?");
    expect(text(html)).toContain("Swapped “1 cup milk” for “1 cup cream”");
    expect(html).toContain(`href="/recipes/${id}/change?night=${TODAY}"`);

    const [{ id: changeId }] = getChanges(db(), id);
    const made = String(NOW.getTime());
    await setChangeVerdict(id, changeId, form({ made, verdict: "not-again" }));
    expect(getChanges(db(), id)[0].verdict).toBe("not-again");
  });

  it("keeps a change whose line the recipe no longer has", async () => {
    const id = save("Comet Stew");
    cookedIt(db(), TODAY, id);
    drop(id);

    await sentTo(change(id, swap));

    expect(meal()[0]).toBe("1 cup cream");
    expect(text(await night())).toContain("This change no longer fits");
  });

  it.each([
    [
      "undone",
      () => undoRecord(db(), TODAY, undoWas(getNight(db(), TODAY)), TODAY),
    ],
    [
      "recorded as something else",
      () => {
        undoRecord(db(), TODAY, undoWas(getNight(db(), TODAY)), TODAY);
        recordActual(db(), TODAY, { kind: "ate-out" });
      },
    ],
  ])("saves nothing once the night is %s", async (_, undo) => {
    const id = save("Comet Stew");
    cookedIt(db(), TODAY, id);
    undo();

    const state = await change(id, swap);

    expect(state!.message).toContain("nothing was saved");
    expect(getChanges(db(), id)).toEqual([]);
    expect(text(await changePage(id, { night: TODAY }))).toContain(
      "nothing can be added to it",
    );
  });

  it("refuses a line that changed in the night's meal", async () => {
    const id = save("Comet Stew");
    cookedIt(db(), TODAY, id);
    await sentTo(change(id, { ...swap, verdict: "not-again" }));

    const state = await change(id, { ...swap, text: "1 cup oat milk" });

    expect(state!.errors.line).toContain("It now says “1 cup cream”.");
    expect(getChanges(db(), id)).toHaveLength(1);
  });

  it("doesn't rename from a night", async () => {
    const id = save("Comet Stew");
    cookedIt(db(), TODAY, id);

    const state = await change(id, { what: "title", value: "Moon Stew" });

    expect(state!.message).toBeTruthy();
    expect(getChanges(db(), id)).toEqual([]);
  });

  it("names a change left out, and only that night's", async () => {
    const id = save("Comet Stew");
    const edit = { op: "replace-ingredient" as const, line: "i1" };
    const add = (nightDate: string, words: string) =>
      addChange(
        db(),
        { recipeId: id, nightDate, edit: { ...edit, text: words } },
        NOW,
      );
    const tonight = add(TODAY, "1 cup cream");
    const other = add(OLD, "1 cup water");
    drop(id);

    const to = await cooked(id);

    expect(to).toBe(`/plan/${TODAY}/rate?out=${tonight}`);
    const words = text(await rate(TODAY, { out: `${tonight},${other}` }));
    expect(words).toContain(
      "Left out, because the recipe changed since: Swapped an ingredient for “1 cup cream”.",
    );
    expect(words).not.toContain("water");
  });

  it("names nothing left out when the night was already recorded", async () => {
    const id = save("Comet Stew");
    planNight(db(), TODAY, { kind: "dinner", recipeId: id });
    const data = { was: planWas(db(), TODAY), made: button(id) };
    await sentTo(recordMeal(TODAY, form(data)));
    await sentTo(change(id, swap));
    drop(id);

    expect(await sentTo(recordMeal(TODAY, form(data)))).toBe(
      `/plan/${TODAY}/rate`,
    );
    expect(meal()[0]).toBe("1 cup cream");
  });

  it("names what was left out on What’s left", async () => {
    stockKitchen();
    const id = save("Comet Stew");
    const edit = { op: "remove-ingredient" as const, line: "i1" };
    addChange(db(), { recipeId: id, nightDate: TODAY, edit }, NOW);
    drop(id);

    const to = await cooked(id);

    expect(text(await left(TODAY, query(to)))).toContain(
      "Left out, because the recipe changed since: Left out an ingredient.",
    );
  });
});

it("refuses an undo from before the planned recipe was deleted", () => {
  const id = save("Comet Stew");
  planNight(db(), TODAY, { kind: "dinner", recipeId: id });
  recordActual(db(), TODAY, { kind: "ate-out" });
  const was = undoWas(getNight(db(), TODAY));
  deleteRecipe(db(), id, TODAY);

  expect(undoRecord(db(), TODAY, was, TODAY)).toBe("stale");
  expect(getNight(db(), TODAY)!.actualKind).toBe("ate-out");
});
