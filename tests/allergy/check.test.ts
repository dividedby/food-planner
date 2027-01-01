import { describe, expect, it } from "vitest";
import { checkRecipe, draftStatus, type RuleKey } from "@/lib/allergy/check";
import type { ChangeEdit } from "@/lib/db/schema";
import { ourVersion } from "@/lib/recipes/our-version";

type Parts = {
  title?: string;
  lines?: string[];
  steps?: string[];
  notes?: string[];
};

const numbered = (prefix: string, texts: string[]) =>
  texts.map((text, index) => ({ id: `${prefix}${index + 1}`, text }));

const recipe = ({
  title = "Dinner",
  lines = [],
  steps = [],
  notes = [],
}: Parts) => ({
  title,
  body: {
    ingredients: numbered("i", lines),
    steps: numbered("s", steps),
  },
  notes: numbered("n", notes),
});

const allergic = (...allergies: RuleKey[]) => ({ allergies, avoid: [] });
const avoiding = (...avoid: RuleKey[]) => ({ allergies: [], avoid });

/** "rule level where", with the flags that are set. */
const summary = (result: ReturnType<typeof checkRecipe>) =>
  result.hits.map(({ rule, level, where, choiceOnly, optional }) =>
    [
      rule,
      level,
      where.id ?? where.type,
      choiceOnly && "choice",
      optional && "optional",
    ]
      .filter(Boolean)
      .join(" "),
  );

const check = (parts: Parts, rule: RuleKey) =>
  checkRecipe(recipe(parts), allergic(rule));

const status = (parts: Parts, rule: RuleKey) =>
  draftStatus(check(parts, rule), true);

describe("each allergen", () => {
  it.each([
    ["milk", "1 cup milk", "2 tbsp ghee", "2 tbsp margarine"],
    ["egg", "2 eggs", "2 tbsp mayonnaise", "1 cup pasta"],
    ["fish", "2 salmon fillets", "1 tsp worcestershire sauce", "1 cup kimchi"],
    ["shellfish", "1 lb shrimp", "2 tbsp oyster sauce", "1 tbsp fish sauce"],
    ["tree-nut", "1/2 cup walnuts", "2 tbsp pesto", "1 can coconut milk"],
    ["peanut", "1/2 cup peanuts", "2 tbsp peanut sauce", "1 tbsp oil"],
    ["wheat", "1 cup flour", "2 tbsp soy sauce", "1 cup oats"],
    ["soy", "1 block tofu", "1 tbsp miso", "1 cup chicken broth"],
    ["sesame", "1 tbsp sesame seeds", "1/2 cup hummus", "1/2 cup breadcrumbs"],
    ["gluten", "1 cup barley", "1 can beer", "1 cup rolled oats"],
  ] as const)(
    "%s: direct, hidden and may-contain sources",
    (allergen, direct, hidden, may) => {
      const rule = `allergen:${allergen}` as const;

      for (const line of [direct, hidden]) {
        expect(summary(check({ lines: [line] }, rule))).toEqual([
          `${rule} has i1`,
        ]);
      }
      expect(summary(check({ lines: [may] }, rule))).toEqual([
        `${rule} maybe i1`,
      ]);
    },
  );

  it.each([
    ["allergen:shellfish", "1 lb mussels"],
    ["allergen:shellfish", "12 sea scallops"],
    ["allergen:shellfish", "1 cup clam juice"],
    ["allergen:gluten", "2 cups couscous"],
    ["group:pork", "4 slices bacon"],
    ["group:pork", "2 tbsp lard"],
    ["group:meat", "4 chicken thighs"],
    ["group:meat", "1 lb ground lamb"],
    ["group:beef", "2 cups beef broth"],
    ["group:poultry", "2 cups chicken stock"],
    ["group:alcohol", "1/2 cup white wine"],
  ] as const)("%s is in %j", (rule, line) => {
    expect(check({ lines: [line] }, rule).hits[0]?.level).toBe("has");
  });
});

describe("near misses", () => {
  it.each([
    ["allergen:tree-nut", "1 tsp nutmeg"],
    ["allergen:tree-nut", "1 butternut squash"],
    ["allergen:tree-nut", "1 can water chestnuts"],
    ["allergen:peanut", "1 tsp nutmeg"],
    ["allergen:milk", "1 head butter lettuce"],
    ["allergen:milk", "2 tbsp peanut butter"],
    ["allergen:milk", "1 can coconut milk"],
    ["allergen:milk", "1 tsp cream of tartar"],
    ["allergen:shellfish", "8 oz oyster mushrooms"],
    ["allergen:egg", "1 eggplant"],
    ["allergen:wheat", "1 cup buckwheat"],
    ["allergen:wheat", "2 cups rice noodles"],
    ["group:alcohol", "2 tbsp red wine vinegar"],
    ["group:alcohol", "2 tbsp white wine vinegar"],
    ["group:beef", "4 salmon steaks"],
  ] as const)("%s isn't in %j", (rule, line) => {
    expect(check({ lines: [line] }, rule).hits).toEqual([]);
  });
});

describe("ingredient lines", () => {
  it.each([
    ["1 tbsp butter or margarine", "allergen:milk has i1 choice"],
    ["1 tbsp butter or olive oil", "allergen:milk has i1 choice"],
    ["1 tbsp butter or salted butter", "allergen:milk has i1"],
    ["1 cup milk and water", "allergen:milk has i1"],
    ["1/4 cup parmesan (optional)", "allergen:milk has i1 optional"],
    ["1/4 cup parmesan, if desired", "allergen:milk has i1 optional"],
  ])("reads %j", (line, hit) => {
    expect(summary(check({ lines: [line] }, "allergen:milk"))).toEqual([hit]);
  });

  it.each([
    "2 tbsp moon sauce",
    "1 tsp salt, plus a glug of something",
    "For the moon:  2 cups",
    "2 moons:",
  ])("never passes a line it doesn't know: %j", (line) => {
    const result = check({ lines: [line] }, "allergen:milk");

    expect(result.unknownLines).toEqual(["i1"]);
    expect(draftStatus(result, true)).toBe("check");
    expect(draftStatus(result, false)).toBe("ok");
  });

  it.each([
    ["1 cup moon butter", "allergen:milk"],
    ["a knob of whey", "allergen:milk"],
    ["1 cup flavoured peanut butter, crunchy style", "allergen:peanut"],
    ["2 cups gluten-free flour", "allergen:gluten"],
    ["2 eggs:", "allergen:egg"],
    [`${"very ".repeat(120)}walnuts`, "allergen:tree-nut"],
  ] as const)("still finds the food in %j", (line, rule) => {
    const result = check({ lines: [line] }, rule);

    expect(summary(result)).toEqual([`${rule} has i1`]);
    expect(result.unknownLines).toEqual(["i1"]);
  });

  it("screens a heading without calling it unknown", () => {
    const result = check(
      { lines: ["For the peanut sauce:", "1 tbsp lime juice"] },
      "allergen:peanut",
    );

    expect(summary(result)).toEqual(["allergen:peanut mention i1"]);
    expect(result.unknownLines).toEqual([]);
  });

  it.each([
    [[], true],
    [["For the sauce:"], true],
    [["  "], true],
    [["1 cup rice"], false],
  ])("knows whether %j lists no ingredients", (lines, noIngredients) => {
    const result = check({ lines }, "allergen:milk");

    expect(result.noIngredients).toBe(noIngredients);
    expect(result.unknownLines).toEqual([]);
    expect(draftStatus(result, true)).toBe(noIngredients ? "check" : "ok");
    expect(draftStatus(result, false)).toBe("ok");
  });
});

describe("titles, steps and notes", () => {
  it.each([
    [{ title: "Peanut noodles" }, "title"],
    [{ steps: ["Top with chopped peanuts."] }, "s1"],
    [{ steps: ["No peanuts this time."] }, "s1"],
    [{ notes: ["We threw in a handful of groundnuts"] }, "n1"],
  ])("mentions in %j count", (parts, where) => {
    const result = check(
      { lines: ["1 cup rice"], ...parts },
      "allergen:peanut",
    );

    expect(summary(result)).toEqual([`allergen:peanut mention ${where}`]);
    expect(draftStatus(result, true)).toBe("blocked");
  });

  it.each(["allergen:soy", "allergen:wheat", "allergen:gluten"] as const)(
    "a food the list forgot is checked for %s",
    (rule) => {
      const parts = {
        lines: ["1 cup rice"],
        steps: ["Stir in the soy sauce."],
      };

      expect(summary(check(parts, rule))).toEqual([`${rule} mention s1`]);
    },
  );

  it("says maybe for a named food that only may have it", () => {
    const parts = { lines: ["1 cup rice"], steps: ["Add the chocolate."] };

    expect(summary(check(parts, "allergen:peanut"))).toEqual([
      "allergen:peanut maybe s1",
    ]);
  });

  it.each([
    [["1 cup milk"], "Warm the milk."],
    [["1 cup whole milk"], "Warm the milk."],
    [["2 tbsp chocolate chips"], "Melt the chocolate."],
  ])("leaves out a mention the list %j already covers", (lines, step) => {
    const result = check({ lines, steps: [step] }, "allergen:milk");

    expect(result.hits.map((hit) => hit.where.id)).toEqual(["i1"]);
  });

  it("keeps a mention that is surer than the list", () => {
    const parts = {
      lines: ["cooking spray"],
      steps: ["Pour over the soy sauce."],
    };

    expect(summary(check(parts, "allergen:soy"))).toEqual([
      "allergen:soy maybe i1",
      "allergen:soy mention s1",
    ]);
    expect(status(parts, "allergen:soy")).toBe("blocked");
  });

  it.each([
    ["1 can coconut milk", "Pour in the milk.", "allergen:milk"],
    ["8 oz rice noodles", "Soak the noodles.", "allergen:wheat"],
    ["3 zucchini noodles", "Toss the noodles.", "allergen:wheat"],
    ["4 salmon steaks", "Sear the steaks.", "group:beef"],
  ] as const)(
    "a short name for %j only asks for a check",
    (line, step, rule) => {
      const parts = { lines: [line], steps: [step] };

      expect(summary(check(parts, rule))).toEqual([`${rule} maybe s1`]);
      expect(status(parts, rule)).toBe("check");
    },
  );

  it.each([
    ["1 tbsp olive oil", "Heat the oil.", "allergen:peanut"],
    ["8 corn tortillas", "Warm the tortillas.", "allergen:wheat"],
    ["4 cups chicken broth", "Pour in the stock.", "allergen:fish"],
  ] as const)(
    "doesn't guess what is in %j when a step shortens it",
    (line, step, rule) => {
      const parts = { lines: [line], steps: [step] };

      expect(check(parts, rule).hits).toEqual([]);
    },
  );

  it("finds nothing in words that only contain an allergen", () => {
    const parts = {
      title: "Nutmeg butternut eggplant",
      steps: ["Season, then toast the spices and roll up."],
    };

    for (const rule of [
      "allergen:tree-nut",
      "allergen:egg",
      "allergen:wheat",
      "allergen:milk",
    ] as const) {
      expect(check(parts, rule).hits).toEqual([]);
    }
  });
});

describe("our version", () => {
  const original = recipe({ lines: ["1 cup rice", "2 tbsp butter"] });
  const kept = (edit: ChangeEdit, verdict: "keep" | "not-again") =>
    ourVersion(original, [{ id: 1, edit, verdict }]);
  const add = {
    op: "add-ingredient",
    text: "1/2 cup peanuts",
  } as const;
  const swap = {
    op: "replace-ingredient",
    line: "i2",
    text: "2 tbsp peanut oil",
  } as const;

  it.each([
    [add, "allergen:peanut has c1"],
    [swap, "allergen:peanut has i2"],
  ])("checks what a kept change brought in: %o", (edit, hit) => {
    const result = checkRecipe(kept(edit, "keep"), allergic("allergen:peanut"));

    expect(summary(result)).toEqual([hit]);
  });

  it.each([add, swap])("ignores a change marked Not again: %o", (edit) => {
    const result = checkRecipe(
      kept(edit, "not-again"),
      allergic("allergen:peanut"),
    );

    expect(result.hits).toEqual([]);
  });
});

describe("rules for one food", () => {
  it.each([
    ["food:onion", "1 red onion", "has"],
    ["food:onion", "1 tsp onion powder", "has"],
    ["food:onion", "1 packet onion soup mix", "has"],
    ["food:onion", "2 green onions", "has"],
    ["food:tomato", "1 can diced tomatoes", "has"],
    ["food:red-onion", "1 onion", "maybe"],
    ["food:onion", "1 packet taco seasoning", "maybe"],
  ] as const)("%s and %j: %s", (rule, line, level) => {
    expect(summary(check({ lines: [line] }, rule))).toEqual([
      `${rule} ${level} i1`,
    ]);
  });

  it.each([
    ["food:onion", "1 leek"],
    ["food:red-onion", "1 yellow onion"],
    ["food:potato", "1 sweet potato"],
  ] as const)("%s leaves %j alone", (rule, line) => {
    expect(check({ lines: [line] }, rule).hits).toEqual([]);
  });

  it.each([
    ["food:milk", "2 tbsp butter"],
    ["food:egg", "2 egg whites"],
    ["food:peanut", "1/2 cup satay sauce"],
    ["food:peanut-butter", "1/2 cup peanuts"],
    ["food:nut", "1/2 cup pecans"],
    ["food:wheat", "1 cup couscous"],
    ["food:fish", "1 tsp worcestershire sauce"],
    ["food:soybean", "1 block tofu"],
    ["food:sesame-seed", "2 tbsp tahini"],
  ] as const)("an allergy to %s means all of it: %j", (rule, line) => {
    expect(check({ lines: [line] }, rule).hits[0]?.level).toBe("has");
  });

  it("keeps to the food itself when it is only one to avoid", () => {
    const result = checkRecipe(
      recipe({ lines: ["2 tbsp butter"] }),
      avoiding("food:milk"),
    );

    expect(result.hits).toEqual([]);
  });

  it.each([
    ["food:egg", "2 egg yolks"],
    ["food:nut", "2 tbsp almond butter"],
    ["food:pasta", "8 oz penne"],
    ["food:oyster", "1 tbsp oyster sauce"],
  ] as const)("avoiding %s covers %j", (rule, line) => {
    const result = checkRecipe(recipe({ lines: [line] }), avoiding(rule));

    expect(summary(result)).toEqual([`${rule} has i1`]);
  });

  it("only guesses at made foods for an allergy", () => {
    const result = checkRecipe(
      recipe({ lines: ["1 packet taco seasoning"] }),
      avoiding("food:onion"),
    );

    expect(result.hits).toEqual([]);
  });

  it("covers a food named in a step", () => {
    const parts = { steps: ["Scatter over the scallions."] };

    expect(summary(check(parts, "food:onion"))).toEqual([
      "food:onion mention s1",
    ]);
  });
});

describe("draftStatus", () => {
  it.each([
    [allergic("allergen:milk"), { lines: ["1 cup milk"] }, "blocked"],
    [allergic("allergen:milk"), { title: "Milk rice" }, "blocked"],
    [allergic("allergen:milk"), { lines: ["1 tbsp margarine"] }, "check"],
    [avoiding("allergen:milk"), { lines: ["1 cup milk"] }, "blocked"],
    [avoiding("allergen:milk"), { lines: ["1 tbsp margarine"] }, "check"],
    [
      avoiding("allergen:milk"),
      { lines: ["1 cup rice"], title: "Milk rice" },
      "check",
    ],
    [allergic("allergen:milk"), { lines: ["1 cup rice"] }, "ok"],
    [allergic(), { lines: ["1 cup milk"] }, "ok"],
  ])("%o with %o is %s", (rules, parts: Parts, expected) => {
    const result = checkRecipe(recipe(parts), rules);

    expect(draftStatus(result, rules.allergies.length > 0)).toBe(expected);
  });

  it("says whose rule each hit is", () => {
    const result = checkRecipe(recipe({ lines: ["1 cup milk", "2 eggs"] }), {
      allergies: ["allergen:egg"],
      avoid: ["allergen:milk"],
    });

    expect(result.hits.map(({ rule, kind }) => [rule, kind])).toEqual([
      ["allergen:egg", "allergy"],
      ["allergen:milk", "avoid"],
    ]);
  });

  it.each(["moon", "allergen:moon", "food:moon", "group:", "milk"])(
    "asks for a check on everything while %j is on a list",
    (key) => {
      const parts = recipe({ lines: ["1 cup rice"] });

      for (const rules of [
        { allergies: [key], avoid: [] },
        { allergies: null, avoid: [key] },
      ]) {
        const result = checkRecipe(parts, rules);

        expect(result.unknownRules).toEqual([key]);
        expect(draftStatus(result, false)).toBe("check");
      }
    },
  );
});
