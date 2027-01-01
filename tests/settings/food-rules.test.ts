// The food rule actions as a form posts them, on a temporary database. Every
// rule is made up.

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addChosen,
  addTyped,
  answerNone,
  removeRule,
} from "@/app/settings/food-rules/actions";
import { addFoodRule, getAllergies, getFoodsToAvoid } from "@/lib/db/household";
import { NOW, testDb } from "../db/helpers";

// Only works inside a request.
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
});

const EMPTY = { errors: {}, values: {} };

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

/** Removing sends the person back to the list. */
async function remove(kind: "allergy" | "avoid", key: string) {
  await expect(removeRule(kind, key)).rejects.toThrow("NEXT_REDIRECT");
}

describe("the buttons", () => {
  it("adds an allergy and a food to avoid", async () => {
    await addChosen("allergy", form({ key: "allergen:sesame" }));
    await addChosen("avoid", form({ key: "group:beef" }));
    await addChosen("avoid", form({ key: "allergen:fish" }));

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
    await addChosen(kind as "allergy", form({ key }));

    expect(rules()).toEqual({ allergies: null, avoid: [] });
  });

  it("upgrades a food to avoid, never the reverse", async () => {
    await addChosen("avoid", form({ key: "allergen:fish" }));
    await addChosen("allergy", form({ key: "allergen:fish" }));
    await addChosen("avoid", form({ key: "allergen:fish" }));
    await addChosen("allergy", form({ key: "allergen:fish" }));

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
    [
      "allergy",
      "nuts",
      ["allergen:peanut", "allergen:tree-nut"],
      "Saved as tree nuts and peanuts, since “nuts” could mean either.",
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

  it("says when a food to avoid moves to allergies", async () => {
    await type("avoid", "mango");

    expect((await type("allergy", "mango")).message).toBe("Added mangoes.");
    expect(rules()).toEqual({ allergies: ["food:mango"], avoid: [] });
  });
});

describe("one food, one list", () => {
  it("takes a food to avoid off when an allergy covers it", async () => {
    await type("avoid", "egg whites");

    await addChosen("allergy", form({ key: "allergen:egg" }));

    expect(rules()).toEqual({ allergies: ["allergen:egg"], avoid: [] });
  });

  it("doesn't add a food to avoid that an allergy covers", async () => {
    await addChosen("allergy", form({ key: "allergen:egg" }));

    expect((await type("avoid", "egg yolks")).message).toBe(
      "Already on your allergy list: eggs.",
    );
    expect(rules().avoid).toEqual([]);
  });

  it("keeps nuts to avoid while only tree nuts are an allergy", async () => {
    await type("avoid", "nuts");

    await addChosen("allergy", form({ key: "allergen:tree-nut" }));
    expect(rules().avoid).toEqual(["food:nut"]);

    await addChosen("allergy", form({ key: "allergen:peanut" }));
    expect(rules().avoid).toEqual([]);
  });
});

describe("none and removing", () => {
  it("tells none from not set", async () => {
    expect(rules().allergies).toBeNull();

    await answerNone();

    expect(rules().allergies).toEqual([]);
  });

  it("keeps the allergies when a stale page says there are none", async () => {
    addFoodRule(db(), "allergy", "food:mango", NOW);

    await answerNone();

    expect(rules().allergies).toEqual(["food:mango"]);
  });

  it("removes one allergy and leaves the rest", async () => {
    addFoodRule(db(), "allergy", "food:mango", NOW);
    addFoodRule(db(), "allergy", "food:celery", NOW);

    await remove("allergy", "food:mango");

    expect(rules().allergies).toEqual(["food:celery"]);
  });

  it("leaves allergies not set, not none, after the last one", async () => {
    addFoodRule(db(), "allergy", "food:mango", NOW);

    await remove("allergy", "food:mango");

    expect(rules().allergies).toBeNull();
  });

  it("keeps none as none when an old page removes what's gone", async () => {
    await answerNone();

    await remove("allergy", "food:mango");

    expect(rules().allergies).toEqual([]);
  });

  it("doesn't let an old food to avoid take the allergy it became", async () => {
    addFoodRule(db(), "avoid", "food:mango", NOW);
    addFoodRule(db(), "allergy", "food:mango", NOW);

    await remove("avoid", "food:mango");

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
