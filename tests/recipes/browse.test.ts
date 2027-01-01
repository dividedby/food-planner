import { describe, expect, it } from "vitest";
import { readFilters } from "@/lib/recipes/browse";
import { BUILT_IN } from "@/lib/recipes/categories";

describe("readFilters", () => {
  it("reads the search and filters from the address", () => {
    expect(
      readFilters(
        { q: " toast ", category: "one-pan", source: "3", rating: "loved" },
        BUILT_IN,
      ),
    ).toEqual({
      q: "toast",
      category: "one-pan",
      sourceId: 3,
      rating: "loved",
    });
  });

  it("ignores what it doesn't know", () => {
    expect(
      readFilters(
        {
          q: ["a", "b"],
          category: "campfire",
          source: "x",
          rating: "constructor",
        },
        BUILT_IN,
      ),
    ).toEqual({ q: "a" });
  });
});
