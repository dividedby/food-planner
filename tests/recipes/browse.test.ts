import { describe, expect, it } from "vitest";
import { readFilters } from "@/lib/recipes/browse";

describe("readFilters", () => {
  it("reads the search and filters from the address", () => {
    expect(
      readFilters({
        q: " toast ",
        category: "one-pan",
        source: "3",
        rating: "loved",
      }),
    ).toEqual({
      q: "toast",
      category: "one-pan",
      sourceId: 3,
      rating: "loved",
    });
  });

  it("ignores what it doesn't know", () => {
    expect(
      readFilters({
        q: ["a", "b"],
        category: "campfire",
        source: "x",
        rating: "constructor",
      }),
    ).toEqual({ q: "a" });
  });
});
