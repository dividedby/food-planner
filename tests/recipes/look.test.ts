// What code does with Claude's suggestions before anyone sees one.

import { describe, expect, it } from "vitest";
import { mayBeSent, sift, writeFor } from "@/lib/recipes/look";

const suggest = (line: string, words: string, ...better: string[]) =>
  sift([line], { unclear: [{ line: 1, words, better }] })!;
const choices = (...args: Parameters<typeof suggest>) =>
  suggest(...args)
    .questions.get(args[0])
    ?.choices.map((choice) => choice.words) ?? [];

describe("sift", () => {
  it("words one wording as a question, and several as a choice", () => {
    const one = suggest("2 cups moon milk", "moon milk", "whole milk");
    const more = suggest(
      "1 cup moon cheese",
      "moon cheese",
      "cheddar",
      "sharp cheddar",
    );

    expect(one.questions.get("2 cups moon milk")).toMatchObject({
      ask: "Did you mean “whole milk”?",
      word: "moon milk",
      at: 7,
    });
    expect(more.questions.get("1 cup moon cheese")!.ask).toBe(
      "Which moon cheese?",
    );
  });

  it.each([
    ["words that aren't there", "2 cups moon milk", "sun milk", "milk"],
    ["words there twice", "moon milk or moon milk", "moon milk", "milk"],
    ["part of a word", "2 cups moonmilk", "milk", "whole milk"],
    ["another case", "2 cups Moon milk", "moon milk", "milk"],
    ["a heading", "For the moon sauce:", "moon sauce", "tomato sauce"],
    ["a new amount", "2 cups moon milk", "moon milk", "3 cups milk"],
    ["an amount dropped", "2 cups moon milk", "2 cups moon milk", "milk"],
    ["a new unit", "2 moon milk", "moon milk", "cups milk"],
    ["a second food", "2 cups moon milk", "moon milk", "milk and butter"],
    ["a food nobody knows", "2 cups moon milk", "moon milk", "sun milk"],
    ["two lines", "2 cups moon milk", "moon milk", "milk\nbutter"],
    ["a hidden character", "2 cups moon milk", "moon milk", "mi\u200blk"],
    ["nothing to see", "2 cups moon milk", "moon milk", "  "],
    ["the same words", "2 cups milk", "milk", "Milk"],
    ["a sentence", "2 cups moon milk", "moon milk", "milk ".repeat(20)],
    ["a pepper the code asks about", "1 cup pepper", "pepper", "bell pepper"],
  ])("throws away %s", (_, line, words, wording) => {
    const result = suggest(line, words, wording);

    expect(result.questions.size).toBe(0);
    expect(result.dropped).toHaveLength(1);
  });

  // Each old line gets a warning from its own words, and the wording loses it.
  it.each([
    ["1 cup dairy cream", "dairy cream", "coconut cream"],
    ["1 tbsp soy drizzle", "soy drizzle", "honey"],
    ["1 tbsp lemon pepper seasoning", "lemon pepper seasoning", "black pepper"],
    ["1 cup nutty moon butter pecan", "nutty moon butter pecan", "butter"],
    ["1 lb pork moon links", "pork moon links", "chicken breast"],
  ])("never loses a warning: %s", (line, words, wording) => {
    expect(choices(line, words, wording)).toEqual([]);
  });

  it("lets check the label go, and keeps the wordings that pass", () => {
    expect(
      choices("1 cup moon flour", "moon flour", "sun flour", "flour"),
    ).toEqual(["flour"]);
  });

  it("asks one question a line, and five wordings at most", () => {
    const line = "1 cup moon milk with moon butter";
    const result = sift(["1 cup moon cheese"], {
      unclear: [
        {
          line: 1,
          words: "moon cheese",
          better: [
            "cheddar",
            "feta",
            "gruyere",
            "ricotta",
            "provolone",
            "mozzarella",
          ],
        },
        { line: 1, words: "cheese", better: ["feta"] },
        { line: 2, words: line, better: ["milk"] },
      ],
    })!;

    expect(result.questions.size).toBe(1);
    expect(result.questions.get("1 cup moon cheese")!.choices).toHaveLength(5);
  });

  it.each([null, "no", {}, { unclear: "no" }])(
    "reads %j as no answer",
    (answer) => {
      expect(sift(["1 cup milk"], answer)).toBeUndefined();
    },
  );
});

describe("writeFor", () => {
  const line = "1 cup moon milk";
  const question = suggest(line, "moon milk", "whole milk").questions.get(
    line,
  )!;
  const write = writeFor({ line, question, picked: "whole milk" });

  it("writes the words, and nothing else, where the food is the same", () => {
    expect(write(line)).toBe("1 cup whole milk");
    expect(write("2 cups moon milk, warmed")).toBe("2 cups whole milk, warmed");
  });

  it("leaves our line alone when it names another food", () => {
    expect(write("1 cup sweet moon milk")).toBeUndefined();
  });
});

describe("mayBeSent", () => {
  it.each([
    [{ urls: ["https://www.delish.com/a"] }, false],
    [{ urls: ["delish.com/a"] }, false],
    [{ urls: [], source: "Delish" }, false],
    [{ urls: ["https://example.com/delish"], source: "Moon Kitchen" }, true],
    [{ urls: [undefined, ""] }, true],
  ])("%j: %s", (recipe, sent) => {
    expect(mayBeSent(recipe)).toBe(sent);
  });
});
