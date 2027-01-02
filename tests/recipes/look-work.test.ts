// The work one look does at the form's limits, counted rather than timed.

import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRecipe } from "@/lib/allergy/check";
import { MAX } from "@/lib/recipes/categories";
import { lookOver, sift } from "@/lib/recipes/look";
import { testDb } from "../db/helpers";

vi.mock("@/lib/allergy/check", async (original) => {
  const real = await original<typeof import("@/lib/allergy/check")>();
  return { ...real, checkRecipe: vi.fn(real.checkRecipe) };
});

const db = testDb();
const check = vi.mocked(checkRecipe);
afterEach(() => {
  check.mockClear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const WORDINGS = [
  "whole milk",
  "skim milk",
  "oat milk",
  "soy milk",
  "buttermilk",
];
const lines = (count: number) =>
  Array.from({ length: count }, (_, i) => `${i + 1} cups moon milk`);
const STEPS = Array.from({ length: MAX.steps.lines }, () =>
  "Pour in the milk and the butter. ".repeat(60).slice(0, MAX.steps.length),
);
const answer = (count: number) => ({
  unclear: lines(count).map((_, i) => ({
    line: i + 1,
    words: "moon milk",
    // Many more than are ever shown, most of them the same
    better: [...Array<string[]>(100).fill(WORDINGS).flat(), "sun milk"],
  })),
});

describe("one look", () => {
  it("does a bounded amount of checking at the form's limits", () => {
    const all = MAX.ingredients.lines;

    const result = sift(lines(all), answer(all), {
      title: "Moon pudding",
      steps: STEPS,
    })!;

    expect(result.questions.size).toBe(20);
    // Once for the names and once a line before, then for 20 lines: once
    // alone, and twice a wording.
    expect(check.mock.calls.length).toBeLessThanOrEqual(
      1 + all + 20 * (1 + 5 * 2),
    );
    // Never the whole recipe in one go, and never the long steps.
    for (const [{ body }] of check.mock.calls) {
      expect(body.ingredients.length).toBeLessThanOrEqual(1);
      expect(body.steps.every((step) => step.text.length < 60)).toBe(true);
    }
  }, 30_000);

  it("lets other requests in between lines", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "not-a-key");
    vi.stubGlobal("fetch", async () =>
      Response.json({
        content: [{ type: "text", text: JSON.stringify(answer(8)) }],
        stop_reason: "end_turn",
        usage: { input_tokens: 500, output_tokens: 100 },
      }),
    );
    const real = await vi.importActual<typeof import("@/lib/allergy/check")>(
      "@/lib/allergy/check",
    );
    let turns = 0;
    let running = true;
    const turn = () => {
      turns += 1;
      if (running) setImmediate(turn);
    };
    setImmediate(turn);
    const during = new Set<number>();
    check.mockImplementation((...args) => {
      during.add(turns);
      return real.checkRecipe(...args);
    });

    const look = await lookOver(db(), {
      title: "Moon pudding",
      lines: lines(8),
      steps: ["Pour in the milk."],
    });
    running = false;

    expect(look.ok && look.questions.size).toBe(8);
    expect(during.size).toBeGreaterThanOrEqual(8);
    check.mockImplementation(real.checkRecipe);
  });
});
