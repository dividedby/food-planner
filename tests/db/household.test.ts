import { describe, expect, it } from "vitest";
import {
  addFoodRule,
  getAllergies,
  getFoodsToAvoid,
  getGear,
  getHousehold,
  markAllergiesAnswered,
  setGear,
  setHousehold,
} from "@/lib/db/household";
import { NOW, testDb } from "./helpers";

const db = testDb();

describe("household", () => {
  it("starts with nothing set", () => {
    expect(getHousehold(db())).toEqual({ servings: null, dinnerTime: null });
    expect(getAllergies(db())).toBeNull();
    expect(getFoodsToAvoid(db())).toEqual([]);
    expect(getGear(db())).toEqual({});
  });

  it("keeps servings and dinner time", () => {
    setHousehold(db(), { servings: 2 });
    setHousehold(db(), { dinnerTime: "18:30" });

    expect(getHousehold(db())).toEqual({ servings: 2, dinnerTime: "18:30" });
  });

  it("tells allergies answered with none from not set", () => {
    markAllergiesAnswered(db(), NOW);

    expect(getAllergies(db())).toEqual([]);
  });

  it("marks allergies answered when one is added", () => {
    addFoodRule(db(), "allergy", "Moon Pear", NOW);

    expect(getAllergies(db())).toEqual(["moon pear"]);
  });

  it("leaves allergies not set when a food to avoid is added", () => {
    addFoodRule(db(), "avoid", "star fig", NOW);

    expect(getFoodsToAvoid(db())).toEqual(["star fig"]);
    expect(getAllergies(db())).toBeNull();
  });

  it("upgrades a food to avoid when it's added as an allergy", () => {
    addFoodRule(db(), "avoid", "moon pear", NOW);

    addFoodRule(db(), "allergy", "  Moon   PEAR ", NOW);

    expect(getAllergies(db())).toEqual(["moon pear"]);
    expect(getFoodsToAvoid(db())).toEqual([]);
  });

  it("never downgrades an allergy to a food to avoid", () => {
    addFoodRule(db(), "allergy", "moon pear", NOW);

    addFoodRule(db(), "avoid", "  Moon   PEAR ", NOW);

    expect(getAllergies(db())).toEqual(["moon pear"]);
    expect(getFoodsToAvoid(db())).toEqual([]);
  });

  it.each(["allergy", "avoid"] as const)(
    "does nothing when the same %s is added twice",
    (kind) => {
      addFoodRule(db(), kind, "moon pear", NOW);
      const rules = () => [getAllergies(db()), getFoodsToAvoid(db())];
      const before = rules();

      addFoodRule(db(), kind, " Moon Pear", NOW);

      expect(rules()).toEqual(before);
    },
  );

  it("treats both ways of writing an accented letter as one food", () => {
    addFoodRule(db(), "avoid", "jalape\u00f1o", NOW);

    addFoodRule(db(), "allergy", "Jalapen\u0303o", NOW);

    expect(getAllergies(db())).toEqual(["jalape\u00f1o"]);
    expect(getFoodsToAvoid(db())).toEqual([]);
  });

  it.each(["", " \t ", " \u200b "])("refuses a blank food %j", (food) => {
    expect(() => addFoodRule(db(), "allergy", food, NOW)).toThrow("blank");
    expect(getAllergies(db())).toBeNull();
  });

  it("keeps the latest answer for each piece of gear", () => {
    setGear(db(), "wok", "ask-first");
    setGear(db(), "wok", "a-lot");
    setGear(db(), "grill", "dont-have");

    expect(getGear(db())).toEqual({ wok: "a-lot", grill: "dont-have" });
  });
});
