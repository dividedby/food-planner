import { describe, expect, it } from "vitest";
import type { ChangeEdit } from "@/lib/db/schema";
import { describeChanges } from "@/lib/recipes/changes";
import { staleChanges } from "@/lib/recipes/our-version";

const original = {
  title: "Moon Toast",
  body: {
    ingredients: [{ id: "i1", text: "bread" }],
    steps: [{ id: "s2", text: "Toast it." }],
  },
};
const change = (
  id: number,
  edit: ChangeEdit,
  verdict: "keep" | "not-again" = "keep",
) => ({ id, edit, verdict, note: null });

describe("staleChanges", () => {
  it.each([
    [
      "a line a correction removed",
      [change(1, { op: "remove-ingredient", line: "i9" })],
      [1],
    ],
    [
      "a Not again change whose step is gone",
      [change(1, { op: "replace-step", step: "s9", text: "x" }, "not-again")],
      [1],
    ],
    [
      "a line an earlier kept change removed",
      [
        change(1, { op: "remove-ingredient", line: "i1" }),
        change(2, { op: "replace-ingredient", line: "i1", text: "rye" }),
      ],
      [2],
    ],
    [
      "nothing when the removal was Not again",
      [
        change(1, { op: "remove-ingredient", line: "i1" }, "not-again"),
        change(2, { op: "replace-ingredient", line: "i1", text: "rye" }),
      ],
      [],
    ],
    [
      "a change to a line that's no longer added",
      [
        change(1, { op: "add-ingredient", text: "jam" }, "not-again"),
        change(2, { op: "remove-ingredient", line: "c1" }),
      ],
      [2],
    ],
  ])("finds %s", (_, changes, stale) => {
    expect(staleChanges(original, changes)).toEqual(stale);
  });
});

describe("describeChanges", () => {
  it("names the line as it was before each change", () => {
    const described = describeChanges(original, [
      change(2, { op: "remove-ingredient", line: "i1" }),
      change(1, { op: "replace-ingredient", line: "i1", text: "rye" }),
    ]);

    expect(described.map((item) => item.words)).toEqual([
      "Swapped “bread” for “rye”",
      "Left out “rye”",
    ]);
  });
});
