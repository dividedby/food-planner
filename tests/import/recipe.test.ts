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

const NOTHING = { ingredients: [], steps: [], leftOut: [], paid: false };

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
      leftOut: [],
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
    expect(read({ name: `${"a".repeat(199)}🥕` }).title).toBe("a".repeat(199));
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
    [
      "newlines and breaks inside items",
      { recipeIngredient: ["1 cup flour\n2 eggs", "salt<br>oil<p>jam</p>"] },
      ["1 cup flour", "2 eggs", "salt", "oil", "jam"],
    ],
    [
      "a heading tag on an item as text",
      { recipeIngredient: ["<h4>Butter</h4>", "<h4>Salt</h4>"] },
      ["Butter", "Salt"],
    ],
    [
      "bold text as text",
      { recipeIngredient: ["<strong>For the sauce</strong>", "1 egg"] },
      ["For the sauce", "1 egg"],
    ],
    [
      "a heading tag inside one item of a list",
      {
        recipeIngredient:
          "<ul><li><h5>Peanut butter</h5><ul><li>2 tbsp</li></ul></li></ul>",
      },
      ["Peanut butter", "2 tbsp"],
    ],
    [
      "a numbered heading over a list",
      { recipeIngredient: "<h4>Layer 1</h4><ul><li>jam</li></ul>" },
      ["Layer 1:", "jam"],
    ],
    [
      "a colon part way through one item",
      { recipeIngredient: ["Peanut butter:\n2 tbsp", "Salt:"] },
      ["Peanut butter: 2 tbsp", "Salt:"],
    ],
    [
      "objects of unknown shapes",
      {
        recipeIngredient: [
          { name: "flour", amount: "2 cups" },
          {
            name: "milk",
            requiredQuantity: { unitText: "cups", value: 2 },
          },
          { ingredient: "peanuts" },
          { text: "", name: "eggs" },
          { text: "1 cup oats", name: "oats", note: "(contains wheat)" },
          { "@type": "ListItem", position: 1, item: { name: "jam" } },
          { "@value": "salt" },
          { value: "2 cups", text: "2 cups rice" },
          { amount: 1, name: "can 1 lb tomatoes" },
        ],
      },
      [
        "2 cups flour",
        "2 cups milk",
        "peanuts",
        "eggs",
        "1 cup oats (contains wheat)",
        "jam",
        "salt",
        "2 cups rice",
        "1 can 1 lb tomatoes",
      ],
    ],
    [
      "a group with nothing in it",
      { recipeIngredient: [{ name: "2 eggs", itemListElement: [] }] },
      ["2 eggs"],
    ],
    [
      "the older name when the newer is empty",
      { recipeIngredient: [], ingredients: ["egg"] },
      ["egg"],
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
    ["encoded angle brackets", "Use a &lt;big&gt; pot.", ["Use a <big> pot."]],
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
    ["a name and empty text", [{ name: "Add nuts", text: "" }], ["Add nuts"]],
    ["text and an empty list", [{ text: "Mix", itemListElement: [] }], ["Mix"]],
    [
      "text and then tips",
      [{ text: "Mix well.", itemListElement: [{ text: "Use a fork." }] }],
      ["Mix well.", "Use a fork."],
    ],
    [
      "a name that only starts the same word",
      [{ name: "Mix", text: "Mixing is fun." }],
      ["Mix: Mixing is fun."],
    ],
    [
      "a section under another key",
      [{ name: "Sauce", steps: [{ text: "Melt." }] }],
      ["Sauce: Melt."],
    ],
    [
      "unknown shapes",
      [
        { "@type": "HowToStep", description: "Boil.", position: 1 },
        { instruction: { wording: "Serve." }, image: "pear.png" },
        { text: "Chill.", description: "Chill.", video: { name: "Clip" } },
      ],
      ["Boil.", "Serve.", "Chill."],
    ],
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

  it.each([
    ["url", { url: "https://moonkitchen.example/soup" }],
    ["mainEntityOfPage", { mainEntityOfPage: address }],
  ])("passes over a stub with a name and matching %s", (_mark, mark) => {
    const stub = soup({ name: "Stub", image: "pear.png", ...mark });

    expect(readRecipe(ld(stub) + ld(other), address)).toMatchObject({
      title: "Other",
      ingredients: ["a", "b", "c"],
    });
  });

  it("is paid when the page's own stub says so", () => {
    const stub = soup({
      url: "https://moonkitchen.example/soup",
      isAccessibleForFree: false,
    });

    expect(readRecipe(ld([stub, other]), address)).toEqual({
      ...NOTHING,
      title: "Moon Soup",
      paid: true,
    });
  });

  it("reads microdata when the JSON-LD recipe is only a stub", () => {
    const page =
      ld(soup()) +
      `<div itemscope itemtype="https://schema.org/Recipe">
        <span itemprop="recipeIngredient">egg</span></div>`;

    expect(readRecipe(page).ingredients).toEqual(["egg"]);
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

  it.each([
    [
      "a whole list given as one property",
      `<div itemprop="ingredients">
        <h4>Sauce</h4><ul><li>salt</li><li>oil</li></ul></div>`,
      ["Sauce:", "salt", "oil"],
    ],
    [
      "headings inside each item as text",
      `<ul><li itemprop="recipeIngredient"><h5>Peanut butter</h5><p>2 tbsp</p></li>
        <li itemprop="recipeIngredient"><h5>Milk</h5><p>1 cup</p></li></ul>`,
      ["Peanut butter", "2 tbsp", "Milk", "1 cup"],
    ],
    [
      "a heading inside the only item as text",
      `<ul><li itemprop="recipeIngredient"><h5>Milk</h5><ul><li>1 cup</li></ul></li></ul>`,
      ["Milk", "1 cup"],
    ],
    [
      "a heading beside one item as text",
      `<ul><li><h5>Milk</h5><span itemprop="recipeIngredient">1 cup</span></li></ul>`,
      ["Milk", "1 cup"],
    ],
    [
      "numbered headings, and one over a nested list",
      `<h3>Ingredients</h3><h4>Layer 1</h4>
        <ul><li itemprop="recipeIngredient">jam</li></ul>
        <ul><li><h4>Dough</h4><ul>
          <li itemprop="recipeIngredient">milk</li>
          <li itemprop="recipeIngredient">milk</li></ul></li></ul>`,
      ["Layer 1:", "jam", "Dough:", "milk", "milk"],
    ],
    [
      "all of an item made of parts",
      `<ul><li itemprop="ingredients" itemscope>
        <span itemprop="amount">1 cup</span> <span itemprop="name">cream</span>
        (contains wheat)</li>
        <li itemprop="ingredients" itemscope><span itemprop="amount">2</span><span itemprop="name">eggs</span></li></ul>`,
      ["1 cup cream (contains wheat)", "2 eggs"],
    ],
    [
      "spans set apart only by their classes",
      `<li itemprop="recipeIngredient"><span class="a">1</span><span class="u">cup</span><span class="n">milk</span></li>`,
      ["1 cup milk"],
    ],
    [
      "spans side by side",
      `<li itemprop="recipeIngredient"><span>1</span><span>cup</span><span>milk</span></li>`,
      ["1 cup milk"],
    ],
    [
      "the visible text over a content attribute",
      `<li itemprop="recipeIngredient" content="eggs">2 eggs, beaten</li>`,
      ["2 eggs, beaten"],
    ],
    [
      "the inner items when the list is marked too",
      `<ul itemprop="recipeIngredient">
        <li itemprop="recipeIngredient">egg</li>
        <li itemprop="recipeIngredient">egg</li></ul>`,
      ["egg", "egg"],
    ],
    [
      "the whole list when only some inner items are marked",
      `<h3>Sauce</h3><ul itemprop="recipeIngredient">
        <li itemprop="recipeIngredient">egg</li><li>egg</li></ul>`,
      ["Sauce:", "egg", "egg"],
    ],
    [
      "both names for ingredients, in order",
      `<li itemprop="ingredients">egg</li><li itemprop="recipeIngredient">milk</li>`,
      ["egg", "milk"],
    ],
  ])("reads %s", (_name, inside, ingredients) => {
    expect(readRecipe(recipe(inside)).ingredients).toEqual(ingredients);
  });

  it("keeps a step's words that no property holds", () => {
    const got = readRecipe(
      recipe(`<ol><li itemprop="recipeInstructions" itemscope>
        <span itemprop="text">Mix.</span> <em>Then chill.</em></li></ol>`),
    );

    expect(got.steps).toEqual(["Mix. Then chill."]);
  });

  it("doesn't double steps when the list is marked too", () => {
    const got = readRecipe(
      recipe(`<ol itemprop="recipeInstructions">
        <li itemprop="recipeInstructions">Mix.</li></ol>`),
    );

    expect(got.steps).toEqual(["Mix."]);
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
      leftOut: ["ingredients"],
    });
  });

  it("counts the two lists together", () => {
    const got = read({
      recipeIngredient: many("a".repeat(400), 200),
      recipeInstructions: many("b".repeat(400), 60),
    });

    expect(got.ingredients).toHaveLength(200);
    expect(got.leftOut).toEqual(["steps"]);
  });

  it("says so for one enormous string", () => {
    const got = read({ recipeInstructions: "<b></b>".repeat(100_000) });

    expect(got.leftOut).toEqual(["steps"]);
  });

  const both = ["ingredients", "steps"];
  const micro = (inside: string) =>
    `<div itemscope itemtype="https://schema.org/Recipe">
      <span itemprop="name">Moon Soup</span>${inside}`;
  const item = '<i itemprop="recipeIngredient">salt</i>';

  it.each([
    ["nested too deep", "<div>".repeat(2000) + ld(soup({ x: 1 }))],
    [
      "microdata nested too deep",
      micro(`${item}${"<div>".repeat(2000)}${item}`),
    ],
    ["too many microdata items", micro(item.repeat(6000))],
    [
      "too much microdata text",
      micro(
        `${item}<div itemprop="recipeInstructions">${"a ".repeat(400_000)}`,
      ),
    ],
    [
      "too many pieces of microdata",
      micro(`<div itemprop="recipeIngredient">${"<p>a".repeat(60_000)}`),
    ],
    [
      "too much JSON-LD",
      ld(soup({ recipeIngredient: ["salt"], x: "a".repeat(2_100_000) })),
    ],
    [
      "too many JSON-LD values",
      ld(soup({ recipeIngredient: Array(150_000).fill("salt") })),
    ],
    [
      "steps nested too deep in JSON-LD",
      ld(
        soup({
          recipeIngredient: JSON.parse(
            `${"[".repeat(30)}"salt"${"]".repeat(30)}`,
          ),
          recipeInstructions: JSON.parse(
            `${"[".repeat(30)}"Stir."${"]".repeat(30)}`,
          ),
        }),
      ),
    ],
  ])("says what it left out when there's %s", (_name, page) => {
    const got = readRecipe(page);

    expect(got).toMatchObject({ ingredients: [], steps: [], leftOut: both });
  });

  it("keeps a recipe that ended before the page got too deep", () => {
    const page =
      micro(`${item}</div>`) + "<div>".repeat(2000) + ld({ "@type": "x" });

    expect(readRecipe(page)).toMatchObject({
      ingredients: ["salt"],
      leftOut: ["steps"],
    });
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
