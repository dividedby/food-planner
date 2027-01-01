// The food rule actions as a form posts them, on a temporary database. Every
// rule is made up.

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addChosen,
  addTyped,
  answerNone,
  removeRule,
} from "@/app/settings/food-rules/actions";
import { whatHappened } from "@/app/settings/food-rules/said";
import { addFoodRule, getAllergies, getFoodsToAvoid } from "@/lib/db/household";
import { NOW, testDb } from "../db/helpers";

// Only works inside a request.
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
});

const EMPTY = { errors: {}, values: {} };
const saved = (name: string) => `Saved as ${name}, one of the allergens.`;

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

const rules = () => ({
  allergies: getAllergies(db()),
  avoid: getFoodsToAvoid(db()),
});

const type = (kind: "allergy" | "avoid", text: string) =>
  addTyped(kind, EMPTY, form({ [`${kind}Food`]: text }));

/** What the page says after a button or a removal, which redirect back to it. */
async function told(action: Promise<unknown>) {
  const digest = await action.then(
    () => undefined,
    (error: { digest?: string }) => error.digest,
  );
  const [, , url] = digest?.split(";") ?? [];
  if (!url) return;
  const params = Object.fromEntries(new URL(url, "http://x").searchParams);
  return whatHappened(params, rules().allergies, rules().avoid);
}
const tap = (kind: "allergy" | "avoid", key: string) =>
  told(addChosen(kind, form({ key })));
const remove = (kind: "allergy" | "avoid", key: string) =>
  told(removeRule(kind, key));

describe("the buttons", () => {
  it("adds an allergy and a food to avoid, and says so", async () => {
    expect(await tap("allergy", "allergen:sesame")).toBe("Added sesame.");
    expect(await tap("avoid", "group:beef")).toBe("Added beef.");
    await tap("avoid", "allergen:fish");

    expect(rules()).toEqual({
      allergies: ["allergen:sesame"],
      avoid: ["allergen:fish", "group:beef"],
    });
  });

  it.each([
    ["allergy", "moon pear"],
    ["allergy", "group:beef"],
    ["allergy", "food:mango"],
    ["avoid", "allergen:egg"],
    ["avoid", "food:moon-pear"],
    ["moon", "allergen:egg"],
  ])("refuses %s %s", async (kind, key) => {
    expect(await tap(kind as "allergy", key)).toBeUndefined();

    expect(rules()).toEqual({ allergies: null, avoid: [] });
  });

  it("upgrades a food to avoid, never the reverse", async () => {
    await tap("avoid", "allergen:fish");
    await tap("allergy", "allergen:fish");
    await tap("avoid", "allergen:fish");
    await tap("allergy", "allergen:fish");

    expect(rules()).toEqual({ allergies: ["allergen:fish"], avoid: [] });
  });
});

describe("another food", () => {
  it.each([
    ["allergy", "Mango", ["food:mango"], "Added mangoes."],
    ["allergy", "garbanzo beans", ["food:chickpea"], "Added chickpeas."],
    ["allergy", "Tree nuts", ["allergen:tree-nut"], "Added tree nuts."],
    [
      "allergy",
      "egg whites",
      ["allergen:egg"],
      "Saved as eggs, one of the allergens.",
    ],
    ["allergy", "Dairy", ["allergen:milk"], saved("milk")],
    ["allergy", "lactose", ["allergen:milk"], saved("milk")],
    ["allergy", "Cow’s milk", ["allergen:milk"], saved("milk")],
    ["allergy", "milk products", ["allergen:milk"], saved("milk")],
    ["allergy", "sesame allergy", ["allergen:sesame"], "Added sesame."],
    ["allergy", "whey", ["allergen:milk"], saved("milk")],
    ["allergy", "soya", ["allergen:soy"], saved("soy")],
    ["allergy", "groundnuts", ["allergen:peanut"], saved("peanuts")],
    ["allergy", "treenuts", ["allergen:tree-nut"], saved("tree nuts")],
    ["allergy", "Crustacean", ["allergen:shellfish"], saved("shellfish")],
    ["allergy", "coeliac", ["allergen:gluten"], saved("gluten")],
    [
      "allergy",
      "seafood",
      ["allergen:fish", "allergen:shellfish"],
      "Saved as fish and shellfish, two of the allergens.",
    ],
    ["avoid", "Cow’s milk", ["food:milk"], "Added milk."],
    ["avoid", "cow milk", ["food:milk"], "Added milk."],
    ["avoid", "dairy", ["allergen:milk"], saved("milk")],
    ["avoid", "gluten", ["allergen:gluten"], "Added gluten."],
    [
      "allergy",
      "shrimp",
      ["food:shrimp"],
      "Saved as shrimp only. For all shellfish, tap Shellfish.",
    ],
    [
      "allergy",
      "butter",
      ["food:butter"],
      "Saved as butter only. For all milk, tap Milk.",
    ],
    [
      "allergy",
      "pesto",
      ["food:pesto"],
      "Saved as pesto only. For all milk or all tree nuts, tap Milk or Tree nuts.",
    ],
    [
      "allergy",
      "nuts",
      ["allergen:peanut", "allergen:tree-nut"],
      "Saved as tree nuts and peanuts, since “nuts” could mean either.",
    ],
    [
      "allergy",
      "Nut allergy",
      ["allergen:peanut", "allergen:tree-nut"],
      "Saved as tree nuts and peanuts, since “nut” could mean either.",
    ],
    ["avoid", "egg whites", ["food:egg-white"], "Added egg whites."],
    ["allergy", "tree nut", ["allergen:tree-nut"], "Added tree nuts."],
    ["avoid", "Poultry", ["group:poultry"], "Added poultry."],
  ] as const)("adds %s %s", async (kind, text, keys, message) => {
    const state = await type(kind, text);

    expect(state).toEqual({ errors: {}, values: {}, message });
    expect(kind === "allergy" ? rules().allergies : rules().avoid).toEqual(
      keys,
    );
  });

  it.each([
    [
      "moon pear",
      "Picnic doesn’t know that food, so it can’t check for it yet.",
    ],
    ["  ", "Type a food first."],
  ])("keeps %j typed and saves nothing", async (text, error) => {
    const state = await type("allergy", text);

    expect(state).toEqual({
      errors: { allergyFood: error },
      values: { allergyFood: text },
    });
    expect(rules()).toEqual({ allergies: null, avoid: [] });
  });

  it("says a food is already there", async () => {
    await type("allergy", "mango");

    expect((await type("allergy", "mangoes")).message).toBe(
      "Already on the list: mangoes.",
    );
    expect((await type("avoid", "mango")).message).toBe(
      "Already on your allergy list: mangoes.",
    );
    expect(rules()).toEqual({ allergies: ["food:mango"], avoid: [] });
  });

  it("only points at allergens that aren't on the list", async () => {
    await tap("allergy", "allergen:milk");

    expect((await type("allergy", "pesto")).message).toBe(
      "Saved as pesto only. For all tree nuts, tap Tree nuts.",
    );
    expect((await type("allergy", "cheese")).message).toBe("Added cheese.");
  });

  it("says when a food to avoid moves to allergies", async () => {
    await type("avoid", "mango");

    expect((await type("allergy", "mango")).message).toBe("Added mangoes.");
    expect(rules()).toEqual({ allergies: ["food:mango"], avoid: [] });
  });
});

describe("one food, one list", () => {
  it("takes a food to avoid off when an allergy covers it", async () => {
    await type("avoid", "egg whites");

    await tap("allergy", "allergen:egg");

    expect(rules()).toEqual({ allergies: ["allergen:egg"], avoid: [] });
  });

  it("doesn't add a food to avoid that an allergy covers", async () => {
    await tap("allergy", "allergen:egg");

    expect((await type("avoid", "egg yolks")).message).toBe(
      "Already on your allergy list: eggs.",
    );
    expect(rules().avoid).toEqual([]);
  });

  it("keeps nuts to avoid while only tree nuts are an allergy", async () => {
    await type("avoid", "nuts");

    await tap("allergy", "allergen:tree-nut");
    expect(rules().avoid).toEqual(["food:nut"]);

    await tap("allergy", "allergen:peanut");
    expect(rules().avoid).toEqual([]);
  });
});

describe("what an allergy covers", () => {
  it.each([
    ["shrimp", "allergen:shellfish"],
    ["firm tofu", "allergen:soy"],
    ["bread", "allergen:wheat"],
    ["butter", "allergen:milk"],
  ])("takes %s to avoid off under %s", async (food, allergy) => {
    await type("avoid", food);

    await tap("allergy", allergy);

    expect(rules().avoid).toEqual([]);
  });

  // Basil to avoid also finds dried basil, which has no milk.
  it("keeps a food to avoid it only partly covers", async () => {
    await type("avoid", "basil");

    await tap("allergy", "allergen:milk");

    expect(rules().avoid).toEqual(["food:basil"]);
  });

  it("doesn't add shrimp to avoid under shellfish", async () => {
    await tap("allergy", "allergen:shellfish");

    expect((await type("avoid", "shrimp")).message).toBe(
      "Your allergies already cover shrimp, so it isn’t listed twice.",
    );
    expect(rules().avoid).toEqual([]);
  });
});

describe("an address nobody was sent to", () => {
  it("doesn't say a listed allergy is gone", () => {
    const params = {
      did: "removed",
      list: "allergy",
      key: "allergen:sesame:x",
    };

    expect(whatHappened(params, ["allergen:sesame"], [])).toBe("Removed it.");
  });

  it("says nothing about allergies under foods to avoid", () => {
    const params = { did: "none", list: "avoid", key: "" };

    expect(whatHappened(params, [], [])).toBeUndefined();
  });
});

describe("none and removing", () => {
  it("tells none from not set", async () => {
    expect(rules().allergies).toBeNull();

    expect(await told(answerNone())).toBe("Saved: no allergies here.");

    expect(rules().allergies).toEqual([]);
  });

  it("keeps the allergies when a stale page says there are none", async () => {
    addFoodRule(db(), "allergy", "food:mango", NOW);

    expect(await told(answerNone())).toBeUndefined();

    expect(rules().allergies).toEqual(["food:mango"]);
  });

  it("removes one allergy and leaves the rest", async () => {
    addFoodRule(db(), "allergy", "food:mango", NOW);
    addFoodRule(db(), "allergy", "food:celery", NOW);

    expect(await remove("allergy", "food:mango")).toBe("Removed mangoes.");

    expect(rules().allergies).toEqual(["food:celery"]);
  });

  it("leaves allergies not set, not none, after the last one", async () => {
    addFoodRule(db(), "allergy", "food:mango", NOW);

    expect(await remove("allergy", "food:mango")).toBe(
      "Removed mangoes. Allergies are not set now.",
    );

    expect(rules().allergies).toBeNull();
  });

  it("keeps none as none when an old page removes what's gone", async () => {
    await told(answerNone());

    await remove("allergy", "food:mango");

    expect(rules().allergies).toEqual([]);
  });

  it("doesn't let an old food to avoid take the allergy it became", async () => {
    addFoodRule(db(), "avoid", "food:mango", NOW);
    addFoodRule(db(), "allergy", "food:mango", NOW);

    expect(await remove("avoid", "food:mango")).toBe(
      "Mangoes is on the allergy list now, so it stays there.",
    );

    expect(rules().allergies).toEqual(["food:mango"]);
  });

  it("removes a food to avoid, and a rule Picnic doesn't know", async () => {
    addFoodRule(db(), "avoid", "food:mango", NOW);
    addFoodRule(db(), "allergy", "moon dust", NOW);

    await remove("avoid", "food:mango");
    await remove("allergy", "moon dust");

    expect(rules()).toEqual({ allergies: null, avoid: [] });
  });
});
