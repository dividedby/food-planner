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

  it("checks a line with its amount in two units", () => {
    const known = check({ lines: ["250ml / 1 cup milk"] }, "allergen:milk");

    expect(summary(known)).toEqual(["allergen:milk has i1"]);
    expect(known.unknownLines).toEqual([]);

    const unknown = check(
      { lines: ["500g / 1 lb moon mince"] },
      "allergen:milk",
    );

    expect(unknown.unknownLines).toEqual(["i1"]);
    expect(draftStatus(unknown, true)).toBe("check");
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

      const { hits } = check(parts, rule);

      expect(hits.filter((hit) => hit.where.type === "step")).toEqual([]);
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

describe("names stop at punctuation", () => {
  it.each([
    ["Combine the potato, flour, and salt.", "allergen:wheat"],
    ["Add the rice, milk and sugar to a pan.", "allergen:milk"],
    ["Melt the cocoa, butter and sugar.", "allergen:milk"],
    ["Stir in the apple; butter the top.", "allergen:milk"],
    ["Mix the corn, flour and water.", "allergen:wheat"],
    ["Pour in the ginger, beer and broth.", "allergen:gluten"],
    ["Add the red wine, vinegar and sugar.", "group:alcohol"],
    ["Layer turkey, bacon and tomato.", "group:pork"],
    ["Add the butter. Lettuce goes on last.", "allergen:milk"],
    ["Rinse the rice! Milk comes later.", "allergen:milk"],
    ["Warm the coconut (milk goes in after)", "allergen:milk"],
    ["Soak the coconut/milk mixture.", "allergen:milk"],
    ["Potato - flour the board.", "allergen:wheat"],
    ["Potato\u2014flour, then water.", "allergen:wheat"],
    ["Potato\nflour", "allergen:wheat"],
    ["Top with half/half.", "allergen:milk"],
  ] as const)("in %j", (step, rule) => {
    expect(status({ lines: ["1 cup rice"], steps: [step] }, rule)).toBe(
      "blocked",
    );
  });

  it.each([
    ["1 cup coconut and milk", "allergen:milk"],
    ["2 tbsp almond and butter", "allergen:milk"],
    ["1 cup oat and milk", "allergen:milk"],
    ["1 cup rice and flour", "allergen:wheat"],
  ] as const)("and doesn't join the words in %j", (line, rule) => {
    expect(check({ lines: [line] }, rule).hits[0]?.level).toBe("has");
  });
});

describe("an allergy to one food, in words the catalog doesn't have", () => {
  it.each([
    ["food:shrimp", "Added mixed seafood"],
    ["food:cashew", "Stirred in some korma"],
    ["food:almond", "Topped with marzipan"],
    ["food:garlic", "Served with aioli"],
    ["food:beef", "We added more meat"],
    ["food:cashew", "Used nut butter"],
  ] as const)("%s may be in %j", (rule, note) => {
    const parts = { lines: ["1 cup rice"], notes: [note] };

    expect(summary(check(parts, rule))).toEqual([`${rule} maybe n1`]);
  });

  it.each([
    ["food:shrimp", "Added a trout."],
    ["food:shrimp", "Served with a rice cake."],
    ["food:garlic", "Fish out the bay leaf."],
  ] as const)("%s isn't in %j", (rule, step) => {
    const parts = { lines: ["1 cup rice"], steps: [step] };

    expect(check(parts, rule).hits).toEqual([]);
  });
});

describe("a mention beside an unsure ingredient line", () => {
  it.each([
    ["1/4 cup parmesan (optional)", "Stir in the cream and cheddar."],
    ["1 tbsp butter or olive oil", "Stir in the cream cheese."],
  ])("is kept beside %j", (line, step) => {
    const result = check({ lines: [line], steps: [step] }, "allergen:milk");

    expect(result.hits.map((hit) => hit.level)).toEqual(["has", "mention"]);
  });
});

describe("optional", () => {
  it.each([
    "1/2 cup walnuts (optional)",
    "1/2 cup walnuts, optional",
    "1/2 cup walnuts optional",
    "Optional: chopped walnuts",
    "walnuts, if you like",
  ])("is the whole of %j", (line) => {
    expect(
      check({ lines: [line] }, "allergen:tree-nut").hits[0]?.optional,
    ).toBe(true);
  });

  it.each([
    ["2 tbsp butter, plus more if desired", "allergen:milk"],
    ["1 cup milk, plus extra if you like", "allergen:milk"],
    ["1 cup milk, plus extra, if desired", "allergen:milk"],
    ["1 cup peanuts, salted if desired", "allergen:peanut"],
    ["1 cup milk, chives optional", "allergen:milk"],
    ["1 cup flour (optional: 1 tbsp sesame seeds)", "allergen:wheat"],
  ] as const)("is only part of %j", (line, rule) => {
    expect(check({ lines: [line] }, rule).hits[0]?.optional).toBeUndefined();
  });
});

describe("words that aren't food here", () => {
  it.each([
    "Form into walnut-sized balls.",
    "Cut into pea-size pieces.",
    "Shape into egg sized patties.",
    "Mash to the size of a walnut.",
    "Fish out the bay leaves.",
    "Cream together until fluffy.",
    "Toast the cumin seeds.",
    "Toast until golden, then cool.",
    "Add the spices and toast briefly.",
    "Use an ice cream scoop.",
    "Use a cheese grater and a waffle iron.",
    "Knead in a bread machine, then use a bread knife.",
    "Boil water in the pasta pot and set an egg timer.",
    "Spread with a butter knife.",
    "Strain through a nut milk bag.",
    "Add a speck of salt.",
    "Chuck it all in the pot.",
    "Cook until golden, not chocolate brown.",
  ])("%j", (step) => {
    const result = checkRecipe(
      recipe({ lines: ["1 cup rice"], steps: [step] }),
      allergic(
        "allergen:milk",
        "allergen:egg",
        "allergen:fish",
        "allergen:tree-nut",
        "allergen:wheat",
      ),
    );

    expect(result.hits).toEqual([]);
  });

  it.each([
    ["Cream the butter and sugar.", "allergen:milk"],
    ["Toast the bread.", "allergen:wheat"],
    ["Serve the French toast the next day.", "allergen:wheat"],
    ["Fish out the shrimp.", "allergen:shellfish"],
  ] as const)("but %j still counts", (step, rule) => {
    expect(status({ lines: ["1 cup rice"], steps: [step] }, rule)).toBe(
      "blocked",
    );
  });
});

describe("what is in the food", () => {
  it.each([
    ["8 corn tortillas", "allergen:wheat", "maybe"],
    ["1 tbsp vinegar", "allergen:gluten", "maybe"],
    ["1 cup mixed nuts", "allergen:peanut", "has"],
    ["1 tbsp fish sauce", "allergen:wheat", "maybe"],
    ["1 cup orzo", "allergen:egg", "maybe"],
    ["1 can canned tuna", "allergen:milk", "maybe"],
    ["6 chicken nuggets", "allergen:sesame", "maybe"],
    ["6 fish sticks", "allergen:sesame", "maybe"],
    ["8 oz imitation crab", "allergen:egg", "has"],
    ["2 tbsp hazelnut spread", "allergen:soy", "has"],
    ["2 tbsp hoisin sauce", "allergen:sesame", "has"],
    ["1 can chicken noodle soup", "allergen:egg", "has"],
    ["cooking spray", "allergen:soy", "maybe"],
    ["cooking spray", "allergen:wheat", "maybe"],
    ["cooking spray", "allergen:gluten", "maybe"],
    ["cooking spray", "allergen:milk", "maybe"],
    ["3 tbsp soy", "allergen:wheat", "maybe"],
    ["1 cup yogurt", "group:pork", "maybe"],
    ["1 cup yogurt", "group:beef", "maybe"],
    ["2 english muffins", "allergen:wheat", "has"],
    ["4 soft buns", "allergen:sesame", "maybe"],
  ] as const)("%j, for %s: %s", (line, rule, level) => {
    expect(check({ lines: [line] }, rule).hits[0]?.level).toBe(level);
  });

  it.each([
    ["1 tbsp mustard", "allergen:wheat"],
    ["1 cup frozen vegetables", "allergen:soy"],
    ["2 oz blue cheese", "allergen:gluten"],
  ] as const)("%j is clear for %s", (line, rule) => {
    expect(check({ lines: [line] }, rule).hits).toEqual([]);
  });
});

describe("food families", () => {
  it.each([
    ["grape", "1/4 cup raisins"],
    ["grape", "1 cup red wine"],
    ["grape", "1 cup white wine"],
    ["grape", "2 tbsp sherry"],
    ["grape", "2 tbsp red wine vinegar"],
    ["grape", "2 tbsp balsamic vinegar"],
    ["grape", "2 tbsp jelly"],
    ["grape", "2 tbsp jam"],
    ["corn", "1 cup powdered sugar"],
    ["corn", "2 tbsp cornstarch"],
    ["corn", "1/2 cup grits"],
    ["corn", "1 cup polenta"],
    ["barley", "1 bottle beer"],
    ["cilantro", "1 tsp ground coriander"],
    ["coriander", "1/4 cup cilantro"],
    ["bell-pepper", "1 tsp paprika"],
    ["bell-pepper", "1 tsp smoked paprika"],
    ["chickpea", "1 cup hummus"],
    ["avocado", "1 cup guacamole"],
    ["cucumber", "2 pickles"],
    ["cucumber", "1 tbsp pickle relish"],
    ["anchovy", "1 tbsp fish sauce"],
    ["gelatin", "1 cup marshmallows"],
    ["bean", "1 can chickpeas"],
    ["bean", "1 cup red lentils"],
  ])("avoiding %s covers %j", (food, line) => {
    const rule = `food:${food}` as RuleKey;

    const result = checkRecipe(recipe({ lines: [line] }), avoiding(rule));

    expect(summary(result)).toEqual([`${rule} has i1`]);
  });

  it.each([
    ["food:corn", "1 tsp baking powder"],
    ["food:olive", "2 tbsp olive oil"],
    ["food:red-wine", "2 tbsp red wine vinegar"],
    ["food:corn", "2 tbsp vegetable oil"],
    ["food:cheddar", "1 cup shredded cheese"],
    ["food:sunflower-seed", "2 tbsp vegetable oil"],
    ["food:chili-powder", "1 tsp cayenne"],
  ] as const)("an allergy to %s asks about %j", (rule, line) => {
    expect(summary(check({ lines: [line] }, rule))).toEqual([
      `${rule} maybe i1`,
    ]);
    expect(checkRecipe(recipe({ lines: [line] }), avoiding(rule)).hits).toEqual(
      [],
    );
  });
});

describe("a food allergy and made foods", () => {
  it.each([
    "2 tbsp butter",
    "1 cup milk",
    "1/2 cup heavy cream",
    "8 oz mozzarella",
    "2 tbsp olive oil",
    "1 tbsp white vinegar",
    "1 tsp vanilla",
    "8 oz spaghetti",
    "1 block firm tofu",
    "1 tbsp lard",
    "1 can diced tomatoes",
    "1 can canned corn",
  ])("doesn't guess at %j", (line) => {
    expect(check({ lines: [line] }, "food:garlic").hits).toEqual([]);
  });

  it.each([
    "1 jar pasta sauce",
    "1 can tomato soup",
    "1 packet taco seasoning",
    "1 lb sausage",
    "4 hamburger buns",
    "1 frozen pizza",
  ])("does guess at %j", (line) => {
    expect(summary(check({ lines: [line] }, "food:garlic"))).toEqual([
      "food:garlic maybe i1",
    ]);
  });
});

describe("dishes that name what is in them", () => {
  it.each([
    "Top with fried onions.",
    "Top with French-fried onions.",
    "Scatter over the crispy shallots.",
  ])("%j still counts as onion", (step) => {
    const result = checkRecipe(
      recipe({ lines: ["1 cup rice"], steps: [step] }),
      avoiding("food:onion"),
    );

    expect(summary(result)).toEqual(["food:onion mention s1"]);
  });

  it.each([
    ["Tuna melts", "food:tuna"],
    ["French onion dip", "food:onion"],
    ["Mashed potatoes", "food:potato"],
    ["Key lime pie", "food:lime"],
    ["Crab rangoon", "food:crab"],
    ["Cornbread", "food:corn"],
    ["Spinach dip", "food:spinach"],
    ["Cream of celery soup", "food:celery"],
    ["Apple pie", "food:apple"],
    ["Pumpkin pie", "food:pumpkin"],
    ["Bean burgers", "food:bean"],
  ] as const)("%j names %s", (title, rule) => {
    const result = checkRecipe(
      recipe({ title, lines: ["1 cup rice"] }),
      avoiding(rule),
    );

    expect(result.hits).toMatchObject([{ rule, level: "mention" }]);
  });

  it.each([
    ["Drizzle with soy and serve.", "allergen:wheat", "check"],
    ["Coat a pan with nonstick spray.", "allergen:soy", "check"],
    ["Mist with non-stick spray.", "allergen:milk", "check"],
    ["Coat a cake pan with baking spray.", "allergen:wheat", "blocked"],
    ["Serve on a toasted roll.", "allergen:wheat", "blocked"],
    ["Spray the pan with Pam.", "allergen:soy", "check"],
    ["Serve each one on a roll.", "allergen:gluten", "check"],
    ["Divide it among the rolls.", "allergen:milk", "check"],
    ["Fill the subs.", "allergen:wheat", "check"],
    ["Serve with biscotti.", "allergen:tree-nut", "check"],
    ["Toss with green goddess dressing.", "allergen:fish", "check"],
    ["Add the apple pie spice.", "allergen:wheat", "ok"],
    ["Roll the filling, then roll it again.", "allergen:wheat", "ok"],
    ["Pass the garlic knots.", "allergen:wheat", "blocked"],
    ["Serve with Russian dressing.", "allergen:egg", "blocked"],
    ["Top with slaw.", "allergen:egg", "check"],
    ["Top with broccoli slaw.", "allergen:egg", "ok"],
    ["Spoon over the risotto.", "allergen:milk", "check"],
    ["Slice the pie.", "allergen:wheat", "check"],
    ["Press into a pie plate.", "allergen:wheat", "ok"],
    ["Stir in the tart apples.", "allergen:wheat", "ok"],
    ["Drizzle with soy and serve.", "allergen:gluten", "check"],
    ["Toss with soy flour.", "allergen:wheat", "ok"],
    ["Serve over natto.", "allergen:wheat", "ok"],
    ["Top with French fried onions.", "allergen:wheat", "blocked"],
    ["Top with French's fried onions.", "allergen:gluten", "blocked"],
    ["Top with crispy onions.", "allergen:wheat", "check"],
    ["Fry the onions until crisp.", "allergen:wheat", "ok"],
    ["Serve warm à la mode.", "allergen:milk", "blocked"],
    ["Fill each one in a wrap.", "allergen:wheat", "check"],
    ["Wrap in foil and rest.", "allergen:wheat", "ok"],
    ["Remove the plastic wrap.", "allergen:wheat", "ok"],
    ["Dredge the cutlets.", "allergen:wheat", "check"],
    ["Serve with cocktail sauce.", "allergen:fish", "check"],
    ["Roll into balls the size of a small walnut.", "allergen:tree-nut", "ok"],
    ["Roll into walnut size balls.", "allergen:tree-nut", "ok"],
    ["Roll the size of a small English walnut.", "allergen:tree-nut", "ok"],
    ["Shape pieces as big as a walnut.", "allergen:tree-nut", "ok"],
    [
      "Make walnut size balls, then add walnuts.",
      "allergen:tree-nut",
      "blocked",
    ],
    [
      "Roll as big as a walnut in chopped walnuts.",
      "allergen:tree-nut",
      "blocked",
    ],
    ["Toss in bite size walnut pieces.", "allergen:tree-nut", "blocked"],
  ] as const)("%j, for %s: %s", (step, rule, expected) => {
    expect(status({ lines: ["1 cup rice"], steps: [step] }, rule)).toBe(
      expected,
    );
  });

  it.each(["allergen:soy", "allergen:wheat", "allergen:gluten"] as const)(
    "keeps %s on a soy sauce line with another choice in brackets",
    (rule) => {
      const line =
        "3 tbsp soy sauce (or coconut aminos for Whole30/gluten-free)";

      const result = check({ lines: [line] }, rule);

      expect(summary(result)).toEqual([`${rule} has i1 choice`]);
      expect(result.unknownLines).toEqual([]);
    },
  );
});

describe("a bare pepper", () => {
  it.each(["1 pepper", "2 peppers", "pepper, to taste", "onion and pepper"])(
    "leaves %j unknown for an allergy until it's answered",
    (line) => {
      const before = check({ lines: [line] }, "food:bell-pepper");

      expect(before.unknownLines).toEqual(["i1"]);
      expect(draftStatus(before, true)).toBe("check");
    },
  );

  it("is found once it says which", () => {
    const after = check({ lines: ["1 bell pepper"] }, "food:bell-pepper");

    expect(after.unknownLines).toEqual([]);
    expect(summary(after)).toEqual(["food:bell-pepper has i1"]);
  });
});

describe("foods and wordings added for everyday lines", () => {
  it.each([
    ["lemon pepper", "food:lemon"],
    ["1 tbsp lemon pepper seasoning", "food:lemon"],
    ["lemon pepper seasoning", "food:black-pepper"],
    ["1 can chili beans", "food:bean"],
    ["beans in chili sauce", "allergen:soy"],
    ["2 chili peppers", "food:green-chile"],
    ["1 jalapeno", "food:chili-pepper"],
    ["paprika (smoked)", "food:smoked-paprika"],
    ["milk (coconut)", "food:coconut"],
    ["mac and cheese premade", "allergen:wheat"],
    // Still found in the words, though the line now reads as another milk.
    ["1 cup milk, evaporated", "allergen:milk"],
    ["1 cup milk (oat)", "allergen:milk"],
  ] as const)("finds %j for %s, as an allergy or avoided", (line, rule) => {
    for (const rules of [allergic(rule), avoiding(rule)]) {
      const { hits } = checkRecipe(recipe({ lines: [line] }), rules);
      expect(hits.map((hit) => hit.rule)).toContain(rule);
    }
  });

  it("says a chili pepper may be the jalapeño we're allergic to", () => {
    const result = check({ lines: ["1 chili pepper"] }, "food:jalapeno");

    expect(summary(result)).toEqual(["food:jalapeno maybe i1"]);
  });

  it.each([
    "mac and cheese premade lobster",
    "paprika (smoked moonwood)",
    "premade chicken breast",
    "mashed potatoes, store-bought",
    "chili beans in moon sauce",
    "chili and black pepper",
  ])("keeps %j to be checked", (line) => {
    const result = check({ lines: [line] }, "allergen:peanut");

    expect(result.unknownLines).toEqual(["i1"]);
  });
});
