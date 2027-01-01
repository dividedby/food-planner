import { describe, expect, it } from "vitest";
import { GEAR_KEYS, gearUse, isUse } from "@/lib/gear";

const BASIC = ["oven", "stovetop", "sheet-pan"];

describe("how much a piece of gear is used", () => {
  it.each(GEAR_KEYS)("has an answer for %s before anyone gives one", (key) => {
    expect(gearUse({}, key)).toBe(BASIC.includes(key) ? "a-lot" : "ask-first");
  });

  it.each([
    ["oven", "dont-have"],
    ["wok", "a-lot"],
    ["sheet-pan", "sometimes"],
    ["grill", "ask-first"],
  ] as const)("takes the stored answer for %s, %s", (key, use) => {
    expect(gearUse({ [key]: use }, key)).toBe(use);
  });

  it("doesn't take another piece's answer", () => {
    expect(gearUse({ wok: "a-lot" }, "grill")).toBe("ask-first");
  });
});

describe("an answer from a form", () => {
  it.each(["a-lot", "sometimes", "ask-first", "dont-have"])(
    "knows %s",
    (value) => {
      expect(isUse(value)).toBe(true);
    },
  );

  it.each(["", "often", "A lot", "constructor", null, undefined, 1])(
    "doesn't take %j",
    (value) => {
      expect(isUse(value)).toBe(false);
    },
  );
});
