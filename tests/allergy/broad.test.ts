// The names Claude is asked to name the kind of.

import { describe, expect, it } from "vitest";
import { BROAD, isBroad, isKind } from "@/lib/allergy/broad";
import { isForm } from "@/lib/allergy/families";
import { screen } from "@/lib/allergy/screen";

const maybes = (name: string) =>
  screen(name).flatMap(({ tags }) => [...tags.may]);
const all = (name: string) =>
  screen(name).flatMap(({ tags }) => [...tags.has, ...tags.may]);

describe("broad names", () => {
  it.each([...BROAD])(
    "%s has a kind that settles a may, and only its own",
    (name, kinds) => {
      const words = name.replaceAll("-", " ");
      const settles = kinds.filter((kind) =>
        maybes(words).some(
          (tag) => !all(kind.replaceAll("-", " ")).includes(tag),
        ),
      );

      expect(settles).not.toEqual([]);
      // Bouillon is no food of its own in the catalog.
      if (name !== "bouillon") {
        expect(kinds.filter((kind) => !isForm(name as never, kind))).toEqual(
          [],
        );
      }
    },
  );

  it.each([
    ["2 tbsp oil", true],
    ["1 tbsp cooking oil", true],
    ["1 cup low sodium broth", true],
    ["8 tortillas", true],
    ["2 bouillon cubes", true],
    ["2 tbsp olive oil", false],
    ["8 flour tortillas", false],
    ["4 cups chicken broth", false],
    ["For the oil:", false],
  ])("finds one on %j: %j", (line, broad) => {
    expect(isBroad(line)).toBe(broad);
  });

  it("knows a kind by its whole name", () => {
    expect(isKind("tortillas", "corn tortillas")).toBe(true);
    expect(isKind("tortillas", "tortilla chips")).toBe(false);
    expect(isKind("olive oil", "canola oil")).toBe(false);
  });
});
