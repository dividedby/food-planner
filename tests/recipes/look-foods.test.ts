// Every food in the catalog, against wordings that keep it on the line but say
// its warnings more weakly.

import { describe, expect, it } from "vitest";
import { FOODS } from "@/lib/ingredients";
import { sift } from "@/lib/recipes/look";

const asked = (line: string, words: string, ...better: string[]) =>
  sift([line], { unclear: [{ line: 1, words, better }] })!.questions.size;

describe("every food", () => {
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
