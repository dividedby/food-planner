import { describe, expect, it } from "vitest";
import { ALLERGENS, GROUPS, TAGS, tagsOf, type Tag } from "@/lib/allergy/tags";
import { addFoodRule, getAllergies } from "@/lib/db/household";
import { FOODS } from "@/lib/ingredients";
import type { FoodId } from "@/lib/ingredients/foods";
import { testDb } from "../db/helpers";

const db = testDb();
const ids = FOODS.map((food) => food.id as FoodId);

describe("tags", () => {
  it("has decided about every food in the catalog", () => {
    expect(Object.keys(TAGS).sort()).toEqual([...ids].sort());
  });

  it.each<[Tag, Tag]>([
    ["wheat", "gluten"],
    ["pork", "meat"],
    ["beef", "meat"],
    ["poultry", "meat"],
  ])("counts %s as %s, just as surely", (tag, also) => {
    for (const id of ids) {
      const { has, may } = tagsOf(id);
      if (has.has(tag)) expect([id, has.has(also)]).toEqual([id, true]);
      if (may.has(tag)) {
        expect([id, has.has(also) || may.has(also)]).toEqual([id, true]);
      }
    }
  });

  it("stores every rule key unchanged", () => {
    const keys = [
      ...ALLERGENS.map((name) => `allergen:${name}`),
      ...GROUPS.map((name) => `group:${name}`),
      ...ids.map((id) => `food:${id}`),
    ];

    for (const key of keys) addFoodRule(db(), "allergy", key, new Date(0));

    expect([...getAllergies(db())!].sort()).toEqual([...keys].sort());
  });
});

it.each([
  ["caesar-dressing", "has", ["fish", "egg", "milk"]],
  ["green-curry-paste", "may", ["shellfish", "fish"]],
  ["yellow-curry-paste", "may", ["shellfish", "fish"]],
  ["blue-cheese-dressing", "has", ["milk"]],
] as const)("%s %s %j", (id, how, tags) => {
  expect([...tagsOf(id)[how]]).toEqual(expect.arrayContaining([...tags]));
});
