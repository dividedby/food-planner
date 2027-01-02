// Every food in the catalog, against wordings that keep it on the line but say
// its warnings more weakly.

import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { isKind } from "@/lib/allergy/broad";
import { screen } from "@/lib/allergy/screen";
import { FOODS } from "@/lib/ingredients";
import { sift } from "@/lib/recipes/look";

const asked = (line: string, words: string, ...better: string[]) =>
  sift([line], { unclear: [{ line: 1, words, better }] })!.questions.size;

describe("every food", () => {
  // Only a kind of a broad name takes a "may have" off it, of all the foods.
  it.each([
    "oil",
    "broth",
    "stock",
    "bouillon",
    "tortillas",
    "sausage",
    "vinegar",
    "nuts",
    "margarine",
    "shortening",
  ])(
    "only a kind of it clears what %s may have",
    (broad) => {
      const line = `2 cups ${broad}`;
      const cleared = FOODS.flatMap(({ name }) => {
        const made = sift([line], {
          unclear: [{ line: 1, words: broad, better: [name] }],
        })!.questions.get(line);
        return made?.choices[0].clears ? [name] : [];
      });
      const other = cleared.filter((name) => !isKind(broad, name));

      expect(other).toEqual([]);
    },
    60_000,
  );

  // The title and steps are checked by the names found in them, each alone.
  it("is found in its own name as it was among other words", () => {
    const differ = FOODS.flatMap(({ name, plural, aliases }) =>
      [name, plural ?? name, ...aliases].flatMap((written) =>
        screen(`Stir the ${written} in, or the oil.`).filter(
          (find) => !isDeepStrictEqual(screen(find.name), [find]),
        ),
      ),
    );

    expect(differ).toEqual([]);
  });

  it("can't be made optional, or one choice of two, by a wording", () => {
    const through = FOODS.flatMap(({ name }) => {
      const optional = asked(
        `2 tbsp ${name}`,
        name,
        `${name}, optional`,
        `${name} (optional)`,
        `${name}, if desired`,
      );
      const swapped = asked(`1 cup ${name} or butter`, name, "water");
      return optional || swapped ? [name] : [];
    });

    expect(through).toEqual([]);
  }, 60_000);
});
