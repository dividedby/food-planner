// What code does with Claude's suggestions before anyone sees one.

import { describe, expect, it } from "vitest";
import type { Rules } from "@/lib/allergy/check";
import { mayBeSent, readAsked, sift, writeFor } from "@/lib/recipes/look";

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

  // The food stays on the line, but its warning is said more weakly.
  it.each([
    ["1 cup whole milk or butter", "whole milk", "water"],
    ["2 tbsp butter", "butter", "butter, optional"],
    ["2 tbsp butter", "butter", "butter (optional)"],
    ["2 tbsp butter", "butter", "butter, if desired"],
    ["1 cup water or butter", "water", "whole milk or oil"],
  ])("never weakens one: %s, %s to %s", (line, words, wording) => {
    expect(choices(line, words, wording)).toEqual([]);
  });

  // Naming "oat milk" would make the step's "milk" read as that, and go quiet.
  it("never quiets a warning the steps give", () => {
    const answer = {
      unclear: [{ line: 1, words: "moon drink", better: ["oat milk"] }],
    };
    const context = { title: "Moon pudding", steps: ["Pour in the milk."] };

    expect(sift(["1 cup moon drink"], answer)!.questions.size).toBe(1);
    expect(sift(["1 cup moon drink"], answer, context)!.questions.size).toBe(0);
  });

  // Beside "coconut milk" the step's "milk" already reads as that.
  it("minds only what the other lines leave the steps saying", () => {
    const lines = ["1 cup coconut milk", "1 cup moon drink"];
    const answer = {
      unclear: [{ line: 2, words: "moon drink", better: ["oat milk"] }],
    };
    const context = { title: "Moon pudding", steps: ["Pour in the milk."] };

    expect(sift(lines, answer, context)!.questions.size).toBe(1);
  });

  it.each([
    "milk, three cups",
    "milk, doubled",
    "milk twice",
    "a dozen milk",
    "milk, cups",
    "milk by the handful",
  ])("never brings in an amount: %s", (wording) => {
    expect(choices("2 cups moon milk", "moon milk", wording)).toEqual([]);
    expect(choices("2 cups milk", "milk", wording)).toEqual([]);
  });

  it("knows a food's name isn't an amount", () => {
    expect(choices("1 tsp moon spice", "moon spice", "five spice")).toEqual([
      "five spice",
    ]);
  });

  it("never leaves a line less known than it was", () => {
    expect(choices("1 cup milk", "milk", "milk, moonwise")).toEqual([]);
  });

  it("asks about 20 lines at most, and says which it left", () => {
    const lines = Array.from(
      { length: 25 },
      (_, i) => `${i + 1} cups moon milk`,
    );
    const unclear = lines.map((_, i) => ({
      line: i + 1,
      words: "moon milk",
      better: ["whole milk"],
    }));

    const result = sift(lines, { unclear })!;

    expect(result.questions.size).toBe(20);
    expect(result.dropped).toHaveLength(5);
    expect(result.dropped[0].why).toContain("20 lines");
  });

  it("tries each wording once, and five at most", () => {
    const copies = Array<string>(500).fill("sun milk");

    expect(
      suggest("2 cups moon milk", "moon milk", ...copies).dropped,
    ).toHaveLength(1);
    expect(
      choices("2 cups moon milk", "moon milk", ...copies, "whole milk"),
    ).toEqual(["whole milk"]);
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

const one = (line: string, words: string, ...better: string[]) =>
  suggest(line, words, ...better).questions.get(line)?.choices ?? [];

describe("a broad name", () => {
  it.each([
    ["2 tbsp oil", "oil", "olive oil", "peanuts or soy"],
    ["1 glug oil", "oil", "olive oil", "peanuts or soy"],
    ["2 tbsp butter or oil", "oil", "olive oil", "peanuts or soy"],
    ["8 tortillas", "tortillas", "corn tortillas", "milk or soy"],
    ["1 cup bouillon", "bouillon", "chicken broth", "milk"],
    ["1/2 cup nuts", "nuts", "walnuts", "peanuts"],
  ])("says what a kind clears: %s", (line, words, wording, cleared) => {
    expect(one(line, words, wording)).toMatchObject([
      { words: wording, clears: `Clears “may have ${cleared}”` },
    ]);
  });

  it.each([
    ["another food", "2 tbsp oil", "oil", "water"],
    ["a food that warns of its own", "2 tbsp oil", "oil", "butter"],
    ["not a kind of it", "8 tortillas", "tortillas", "tortilla chips"],
    ["a food nobody knows", "2 tbsp oil", "oil", "moon oil"],
    ["made optional", "2 tbsp oil", "oil", "olive oil, optional"],
    ["a name that isn't broad", "1 stick margarine", "margarine", "butter"],
    ["only a label", "1 cup vegetable oil", "vegetable oil", "olive oil"],
    ["a sure warning lost", "1/2 cup nuts", "nuts", "peanuts"],
    [
      "a sure warning lost",
      "8 flour tortillas",
      "flour tortillas",
      "corn tortillas",
    ],
  ])("clears nothing by %s: %s", (_, line, words, wording) => {
    expect(one(line, words, wording)).toEqual([]);
  });

  // What the step said, the line now says as surely.
  it.each([
    ["2 tbsp soy", "soy", "soy sauce", "Season with soy sauce."],
    ["1 stick marg", "marg", "margarine", "Rub in the margarine."],
    ["1 cup crunchy bits", "crunchy bits", "croutons", "Top with croutons."],
    ["2 tbsp butter or oil", "oil", "olive oil", "Heat the oil."],
    ["1 glug oil", "oil", "olive oil", "Fry in the oil."],
    ["8 tortillas", "tortillas", "corn tortillas", "Warm the corn tortillas."],
  ])("a step doesn't block %s to %s", (line, words, wording, step) => {
    const unclear = [{ line: 1, words, better: [wording] }];
    const context = { title: "Moon supper", steps: [step] };

    expect(sift([line], { unclear }, context)!.questions.size).toBe(1);
  });
});

describe("the household's own list", () => {
  const OILS = ["peanut oil", "olive oil", "canola oil"];
  const asked = (rules: Rules, line = "2 tbsp oil", words = "oil") =>
    sift(
      [line],
      { unclear: [{ line: 1, words, better: OILS }] },
      undefined,
      rules,
    )!.questions.get(line)!.choices;

  it("says what a choice warns of, and puts those last", () => {
    const choices = asked({ allergies: ["allergen:peanut"], avoid: [] });

    expect(choices.map((choice) => choice.words)).toEqual([
      "olive oil",
      "canola oil",
      "peanut oil",
    ]);
    expect(choices.map((choice) => choice.warns)).toEqual([
      undefined,
      undefined,
      [{ text: "Has peanuts. That’s on your allergy list.", allergy: true }],
    ]);
  });

  it("changes nothing with nothing listed", () => {
    const choices = asked({ allergies: null, avoid: [] });

    expect(choices.map((choice) => choice.words)).toEqual(OILS);
    expect(choices.filter((choice) => choice.warns)).toEqual([]);
  });

  it.each([
    [["allergen:soy"], [], "soy or peanuts"],
    [[], ["allergen:soy"], "soy or peanuts"],
    [["food:sunflower-seed"], [], "sunflower seeds, peanuts, or soy"],
    // Avoiding a food never said "may have" it.
    [[], ["food:sunflower-seed"], "peanuts or soy"],
  ])("lists theirs first: %j, %j", (allergies, avoid, cleared) => {
    const olive = asked({ allergies, avoid }).find(
      (choice) => choice.words === "olive oil",
    );

    expect(olive!.clears).toBe(`Clears “may have ${cleared}”`);
  });

  it("names beef and the like only when they're listed", () => {
    const clears = (avoid: Rules["avoid"]) =>
      sift(
        ["4 cups broth"],
        { unclear: [{ line: 1, words: "broth", better: ["chicken broth"] }] },
        undefined,
        { allergies: [], avoid },
      )!.questions.get("4 cups broth")!.choices[0].clears;

    expect(clears([])).toBeUndefined();
    expect(clears(["group:beef"])).toBe("Clears “may have beef”");
  });

  it("is worked out again from a posted form, for the code's questions too", () => {
    const data = new FormData();
    data.set("ask0line", "1 cup pepper");
    data.set("ask0word", "pepper");
    data.set("ask0clears", "Clears everything");
    data.set("ask1line", "2 tbsp oil");
    data.set("ask1word", "oil");
    for (const oil of OILS) data.append("ask1option", oil);

    const [pepper, oil] = readAsked(data, {
      allergies: ["allergen:peanut"],
      avoid: ["food:jalapeno"],
    });

    expect(pepper.question.choices.at(-1)).toMatchObject({
      words: "jalapeño",
      warns: [
        { text: "Has jalapenos, which you’d rather skip.", allergy: false },
      ],
    });
    expect(oil.question.choices.at(-1)!.words).toBe("peanut oil");
    expect(JSON.stringify([pepper, oil])).not.toContain("everything");
  });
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
  const form = (name: string, value: string) => {
    const data = new FormData();
    data.set(name, value);
    return data;
  };

  it.each([
    ["url", "https://www.delish.com/a"],
    ["url", "delish.com/a"],
    ["link", "https://DELISH.com./a"],
    ["tried", "https://web.archive.org/web/2026/https://www.delish.com/a"],
    ["url", "https://example.com/copy?of=https%3A%2F%2Fdelish.com%2Fa"],
    ["sourceName", "Delish"],
    ["bookName", "Delish"],
    ["personName", "delish kitchen"],
    ["sourceDetail", "from delish.com"],
    ["url", "https://www-delish-com.translate.goog/a"],
    ["url", "https://example.com/%E0%A4%A?of=https%3A%2F%2Fdelish.com%2Fa"],
  ])("never sends a form with %s %s", (name, value) => {
    expect(mayBeSent(form(name, value))).toBe(false);
    expect(mayBeSent({ [name]: value })).toBe(false);
  });

  it.each([
    ["url", "https://example.com/delish"],
    ["url", "https://notdelish.com/a"],
    ["sourceName", "Moon Kitchen"],
    ["title", "Delish moon stew"],
  ])("sends one with %s %s", (name, value) => {
    expect(mayBeSent(form(name, value))).toBe(true);
  });

  it("reads a saved recipe's source, page and address", () => {
    const saved = { url: null, source: null, sourceDetail: null };

    expect(mayBeSent(saved)).toBe(true);
    expect(mayBeSent({ ...saved, source: { name: "Delish" } })).toBe(false);
    expect(mayBeSent({ ...saved, sourceDetail: "delish.com" })).toBe(false);
  });
});
