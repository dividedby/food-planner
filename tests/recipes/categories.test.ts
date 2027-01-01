import { describe, expect, it } from "vitest";
import { categoryIds } from "@/lib/recipes/categories";

describe("categoryIds", () => {
  it.each([
    ["none", {}, []],
    ["the one", { category: "oven" }, ["oven"]],
    [
      "the main one first, then built-ins as listed and added ones by number",
      {
        category: "own-10",
        categories: ["own-10", "own-9", "one-pot", "one-pan", "one-pot"],
      },
      ["own-10", "one-pan", "one-pot", "own-9"],
    ],
    [
      "the main one alone once an older release has changed it",
      { category: "oven", categories: ["slow-cooker", "one-pot"] },
      ["oven"],
    ],
    [
      "none once an older release has taken the main one away",
      { categories: ["slow-cooker", "one-pot"] },
      [],
    ],
  ])("reads %s", (_, body, ids) => {
    expect(categoryIds(body)).toEqual(ids);
  });
});
