import { describe, expect, it } from "vitest";
import { cleanName, identity } from "@/lib/kitchen/items";

describe("cleanName", () => {
  it.each([
    ["  Moon   pear ", "Moon pear"],
    ["moon\r\npear\tjam", "moon pear jam"],
    ["x".repeat(80), "x".repeat(80)],
    [`  ${"x".repeat(80)}  `, "x".repeat(80)],
  ])("tidies %j", (typed, name) => {
    expect(cleanName(typed)).toBe(name);
  });

  it.each(["", "   ", "\n\t", "\u200b\u3164", "\u2800", "x".repeat(81)])(
    "refuses %j",
    (typed) => {
      expect(cleanName(typed)).toBeNull();
    },
  );
});

describe("identity", () => {
  it.each([
    ["egg", "Eggs"],
    ["scallion", "green onions"],
    ["chickpeas", "garbanzo beans"],
    ["Moon Pear", "moon  pear"],
  ])("takes %s and %s as one food", (one, other) => {
    expect(identity(one)).toBe(identity(other));
  });

  it.each([
    ["milk", "whole milk"],
    ["moon pear", "moon plum"],
    ["moon egg", "egg"],
    ["®", "™"],
  ])("keeps %s apart from %s", (one, other) => {
    expect(identity(one)).not.toBe(identity(other));
  });
});
