import { describe, expect, it } from "vitest";
import { readRecipe } from "@/lib/import/recipe";

const script = (body: string) =>
  `<script type="application/ld+json">${body}</script>`;
const ld = (data: unknown) => script(JSON.stringify(data));
const soup = (fields: object = {}) => ({
  "@type": "Recipe",
  name: "Moon Soup",
  ...fields,
});
const read = (fields: object) => readRecipe(ld(soup(fields)));

const NOTHING = { ingredients: [], steps: [], tooLong: [], paid: false };

describe("a JSON-LD recipe", () => {
  it("is read in full", () => {
    const got = read({
      recipeIngredient: ["2  moon pears", "▢ 1 cup&nbsp;star milk"],
      recipeInstructions: [
        { "@type": "HowToStep", text: "1. Chop." },
        { "@type": "HowToStep", text: "2. Simmer." },
      ],
      recipeYield: ["4", "4 servings"],
      prepTime: "PT10M",
      cookTime: "PT20M",
    });

    expect(got).toEqual({
      title: "Moon Soup",
      ingredients: ["2 moon pears", "1 cup star milk"],
      steps: ["Chop.", "Simmer."],
      servings: 4,
      yieldText: "4 servings",
      handsOnMinutes: 10,
      totalMinutes: 30,
      tooLong: [],
      paid: false,
    });
  });

  it.each([
    ["totalTime", { totalTime: "PT1H", prepTime: "PT5M" }, 60],
    ["prep plus cook", { totalTime: "PT0M", prepTime: "PT5M" }, undefined],
    ["only cook", { cookTime: "PT5M" }, undefined],
    ["a sum over a week", { prepTime: "P6D", cookTime: "P6D" }, undefined],
  ])("takes the total time from %s", (_name, fields, total) => {
    expect(read(fields).totalMinutes).toBe(total);
  });

  it.each([
    ["at the top", soup()],
    ["in a list", [{ "@type": "WebSite" }, soup()]],
    ["in an @graph list", { "@graph": [soup()] }],
    ["as an @graph object", { "@graph": soup() }],
    ["as the main entity", { "@type": "WebPage", mainEntity: soup() }],
    ["of several types", soup({ "@type": ["Article", "Recipe"] })],
  ])("is found %s", (_where, data) => {
    expect(readRecipe(ld(data)).title).toBe("Moon Soup");
  });

  it.each([
    ["raw line breaks in a string", '"name":"Moon\nSoup"'],
    ["a trailing comma in a list", '"name":"Moon Soup","x":[1,2, ]'],
    ["a trailing comma in an object", '"name":"Moon Soup",\n'],
  ])("is repaired from %s", (_name, body) => {
    const got = readRecipe(script(`{"@type":"Recipe",${body}}`));

    expect(got.title).toBe("Moon Soup");
  });

  it("leaves commas and brackets inside strings alone", () => {
    const got = readRecipe(script('{"@type":"Recipe","name":"a \\" ,] b,}",}'));

    expect(got.title).toBe('a " ,] b,}');
  });

  it("is found past blocks that can't be read", () => {
    const page =
      script("{ nope") +
      script("[".repeat(100_000)) +
      ld({ "@type": "Organization" }) +
      ld(soup());

    expect(readRecipe(page).title).toBe("Moon Soup");
  });

  it("cuts a very long title", () => {
    expect(read({ name: "a".repeat(900) }).title).toHaveLength(200);
  });
});

describe("ingredients", () => {
  it.each([
    ["the older name", { ingredients: ["salt", "oil"] }, ["salt", "oil"]],
    ["one string of lines", { recipeIngredient: "salt\noil" }, ["salt", "oil"]],
    [
      "one string of HTML",
      { recipeIngredient: "<ul><li>salt</li><li>oil</li></ul>" },
      ["salt", "oil"],
    ],
    [
      "repeats, all kept",
      { recipeIngredient: ["2 tbsp butter", "2 tbsp butter"] },
      ["2 tbsp butter", "2 tbsp butter"],
    ],
    [
      "headings, kept as they are",
      { recipeIngredient: ["For the sauce:", "salt"] },
      ["For the sauce:", "salt"],
    ],
    [
      "a heading tag",
      { recipeIngredient: "<h4>Sauce</h4><ul><li>salt</li></ul>" },
      ["Sauce:", "salt"],
    ],
    [
      "named groups",
      {
        recipeIngredient: [
          {
            "@type": "ItemList",
            name: "Dough",
            itemListElement: ["flour", { "@type": "ListItem", name: "salt" }],
          },
          { name: "Filling:", itemListElement: [{ item: "jam" }] },
        ],
      },
      ["Dough:", "flour", "salt", "Filling:", "jam"],
    ],
    [
      "objects",
      {
        recipeIngredient: [
          { "@type": "PropertyValue", value: 2, unitText: "cup", name: "oats" },
          { text: "salt" },
        ],
      },
      ["2 cup oats", "salt"],
    ],
    [
      "blank lines",
      { recipeIngredient: ["", " ", "▢", "salt", null] },
      ["salt"],
    ],
    [
      "a line too long for the form",
      { recipeIngredient: ["a".repeat(600)] },
      ["a".repeat(600)],
    ],
  ])("reads %s", (_name, fields, ingredients) => {
    expect(read(fields).ingredients).toEqual(ingredients);
  });
});

describe("steps", () => {
  it.each([
    ["one string of lines", "Chop.\r\n\r\nStir.", ["Chop.", "Stir."]],
    [
      "one string of HTML",
      "<ol><li>Chop.</li><li>Stir.<br>Serve.</li></ol><p>Eat.</p>",
      ["Chop.", "Stir.", "Serve.", "Eat."],
    ],
    ["encoded HTML", "&lt;p&gt;Chop.&lt;/p&gt;Stir.", ["Chop.", "Stir."]],
    ["a list of strings", ["1. Chop.", "2) Stir."], ["Chop.", "Stir."]],
    [
      "a name that repeats the text",
      [{ name: "Chop the...", text: "Chop the pears." }],
      ["Chop the pears."],
    ],
    [
      "a name of its own",
      [{ name: "Glaze", text: "Brush it on." }],
      ["Glaze: Brush it on."],
    ],
    ["a numbered name", [{ name: "Step 1", text: "Chop." }], ["Chop."]],
    ["a name and no text", [{ name: "Chop." }], ["Chop."]],
    [
      "sections",
      [
        {
          "@type": "HowToSection",
          name: "Sauce",
          itemListElement: [{ text: "Melt." }, { text: "Whisk." }],
        },
        {
          "@type": "HowToSection",
          name: "Pie:",
          itemListElement: { itemListElement: [{ text: "Bake." }] },
        },
      ],
      ["Sauce: Melt.", "Whisk.", "Pie: Bake."],
    ],
    [
      "an item list",
      {
        "@type": "ItemList",
        itemListElement: [{ "@type": "ListItem", item: { text: "Chop." } }],
      },
      ["Chop."],
    ],
  ])("reads %s", (_name, recipeInstructions, steps) => {
    expect(read({ recipeInstructions }).steps).toEqual(steps);
  });
});

describe("a page that lists several recipes", () => {
  const address = "https://www.moonkitchen.example/soup/?utm_source=x";
  const own = { name: "Own", recipeIngredient: ["a"] };
  const other = {
    "@type": "Recipe",
    name: "Other",
    recipeIngredient: ["a", "b", "c"],
    recipeInstructions: "d",
  };

  it.each([
    ["url", { url: "https://moonkitchen.example/soup" }],
    ["@id", { "@id": "http://moonkitchen.example/soup#recipe" }],
    ["mainEntityOfPage", { mainEntityOfPage: { "@id": "#page" } }],
  ])("takes the one marked by its %s", (_mark, mark) => {
    const page = ld([other, soup({ ...own, ...mark })]);

    expect(readRecipe(page, address).title).toBe("Own");
  });

  it("prefers the matching address to mainEntityOfPage", () => {
    const page = ld([
      { ...other, mainEntityOfPage: "https://moonkitchen.example/stew" },
      soup({ ...own, url: "https://moonkitchen.example/soup" }),
    ]);

    expect(readRecipe(page, address).title).toBe("Own");
  });

  it("otherwise takes the fullest, over several blocks", () => {
    expect(readRecipe(ld(soup(own)) + ld(other), address).title).toBe("Other");
  });

  it("passes over a bare reference, whatever its address", () => {
    const stub = {
      "@type": "Recipe",
      "@id": "https://moonkitchen.example/soup#recipe",
    };

    expect(readRecipe(ld([stub, other]), address).title).toBe("Other");
  });
});

describe("microdata", () => {
  const recipe = (inside: string) =>
    `<div itemscope itemtype="https://schema.org/Recipe">${inside}</div>`;

  it("is read when there's no JSON-LD recipe", () => {
    const got = readRecipe(
      ld({ "@type": "WebPage" }) +
        recipe(`
          <h1 itemprop="name">Moon &amp; Star Soup</h1>
          <div itemprop="author" itemscope itemtype="https://schema.org/Person">
            <span itemprop="name">A Cook</span>
          </div>
          <meta itemprop="recipeYield" content="4 servings">
          <time itemprop="prepTime" datetime="PT15M">a while</time>
          <h2>Ingredients</h2>
          <ul>
            <li itemprop="recipeIngredient"><span>2</span>
              <span>moon pears</span></li>
            <li itemprop="recipeIngredient">salt &amp; &lt; 1 tsp pepper</li>
          </ul>
          <h3>For the top</h3>
          <ul><li itemprop="recipeIngredient">star anise</li></ul>
          <h2>Method</h2>
          <ol itemprop="recipeInstructions">
            <li>Chop.</li><li>Simmer.<script>ignored()</script></li>
          </ol>
        `),
    );

    expect(got).toMatchObject({
      title: "Moon & Star Soup",
      ingredients: [
        "2 moon pears",
        "salt & < 1 tsp pepper",
        "For the top:",
        "star anise",
      ],
      steps: ["Chop.", "Simmer."],
      servings: 4,
      handsOnMinutes: 15,
    });
  });

  it("reads a whole list given as one property", () => {
    const got = readRecipe(
      recipe(`<div itemprop="ingredients">
        <h4>Sauce</h4><div>salt</div><div>oil</div></div>`),
    );

    expect(got.ingredients).toEqual(["Sauce:", "salt", "oil"]);
  });

  it("reads steps and sections that are items of their own", () => {
    const step = (inside: string) =>
      `<li itemprop="itemListElement" itemscope itemtype="https://schema.org/HowToStep">${inside}</li>`;
    const got = readRecipe(
      recipe(`
        <div itemprop="recipeInstructions" itemscope
             itemtype="https://schema.org/HowToSection">
          <h3 itemprop="name">Sauce</h3>
          <ol>
            ${step(`<b itemprop="name">Melt</b><p itemprop="text">Melt it.</p>`)}
            ${step("Whisk it.")}
          </ol>
        </div>`),
    );

    expect(got.steps).toEqual(["Sauce: Melt it.", "Whisk it."]);
  });

  it("isn't used beside a JSON-LD recipe", () => {
    const page = recipe(`<span itemprop="name">Other</span>`) + ld(soup());

    expect(readRecipe(page).title).toBe("Moon Soup");
  });
});

describe("a page for paying readers", () => {
  const full = { recipeIngredient: ["salt"], recipeInstructions: "Stir." };

  it.each([
    ["the recipe", ld(soup({ ...full, isAccessibleForFree: false }))],
    [
      "the article",
      ld([{ "@type": "Article", isAccessibleForFree: "False" }, soup(full)]),
    ],
    [
      "microdata",
      `<div itemscope itemtype="http://schema.org/Recipe">
        <span itemprop="name">Moon Soup</span>
        <meta itemprop="isAccessibleForFree" content="https://schema.org/False">
        <span itemprop="recipeIngredient">salt</span></div>`,
    ],
  ])("keeps only the title, marked on %s", (_where, page) => {
    expect(readRecipe(page)).toEqual({
      ...NOTHING,
      title: "Moon Soup",
      paid: true,
    });
  });
});

describe("a page too big or odd to take", () => {
  const many = (line: string, count: number) => Array<string>(count).fill(line);

  it("leaves out a list over 100,000 characters and says so", () => {
    const got = read({
      recipeIngredient: many("a".repeat(400), 300),
      recipeInstructions: "Stir.",
    });

    expect(got).toMatchObject({
      ingredients: [],
      steps: ["Stir."],
      tooLong: ["ingredients"],
    });
  });

  it("counts the two lists together", () => {
    const got = read({
      recipeIngredient: many("a".repeat(400), 200),
      recipeInstructions: many("b".repeat(400), 60),
    });

    expect(got.ingredients).toHaveLength(200);
    expect(got.tooLong).toEqual(["steps"]);
  });

  it("says so for one enormous string", () => {
    const got = read({ recipeInstructions: "<b></b>".repeat(100_000) });

    expect(got.tooLong).toEqual(["steps"]);
  });

  it.each([
    ["nothing", ""],
    ["plain words", "Moon soup is nice."],
    ["a cut-off script", '<script type="application/ld+json">{"@type":'],
    ["odd values", ld([null, 1, "x", { "@type": 5 }])],
  ])("finds no recipe in %s", (_name, page) => {
    expect(readRecipe(page)).toEqual(NOTHING);
  });

  it("never throws on odd fields", () => {
    const got = read({
      name: { x: 1 },
      recipeIngredient: 7,
      recipeInstructions: true,
      recipeYield: { x: 1 },
      prepTime: {},
    });

    expect(got).toMatchObject({ ingredients: ["7"], steps: [] });
  });

  it.each([
    ["deep nesting", "<div>".repeat(500_000)],
    ["unmatched closing tags", "<div>".repeat(900) + "</p x>".repeat(500_000)],
    ["unclosed tags and comments", "<!-- <a ".repeat(200_000)],
    ["a deeply nested script", script("[".repeat(500_000))],
    ["hostile strings", ld(soup({ recipeInstructions: "<a".repeat(200_000) }))],
    ["a broken script", script(`{"a":"${'\\"'.repeat(500_000)}`)],
  ])("stays quick on %s, keeping what came first", (_name, rest) => {
    const started = Date.now();

    const got = readRecipe(ld(soup()) + rest);

    expect(got.title).toBe("Moon Soup");
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
