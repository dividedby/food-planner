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

  it.each([
    ["a line comment", "//<![CDATA[\n", "\n//]]>"],
    ["a block comment", "/* <![CDATA[ */", "/* ]]> */"],
    ["nothing", "<![CDATA[", "]]>"],
  ])("is read from CDATA wrapped in %s", (_name, before, after) => {
    const got = readRecipe(script(before + JSON.stringify(soup()) + after));

    expect(got.title).toBe("Moon Soup");
  });

  it.each([
    ["an HTML comment", "<!--\n", "\n-->"],
    ["a closing semicolon", "", ";"],
  ])("is read from a script with %s", (_name, before, after) => {
    const got = readRecipe(script(before + JSON.stringify(soup()) + after));

    expect(got.title).toBe("Moon Soup");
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
    [
      "the older name when the newer is empty",
      { recipeIngredient: [], ingredients: ["egg"] },
      ["egg"],
    ],
    [
      "one string of lines",
      { recipeIngredient: "salt\r\noil" },
      ["salt", "oil"],
    ],
    [
      "one string of HTML",
      { recipeIngredient: "<ul><li>salt</li><li>oil</li></ul>" },
      ["salt", "oil"],
    ],
    [
      "encoded HTML",
      { recipeIngredient: "&lt;ul&gt;&lt;li&gt;salt&lt;/li&gt;&lt;li&gt;oil" },
      ["salt", "oil"],
    ],
    [
      "rows and term pairs",
      {
        recipeIngredient: [
          "<table><tr><td>200g</td><td>butter</td></tr></table>",
          "<dl><dt>2</dt><dd>eggs</dd><dt>1</dt><dd>pear</dd></dl>",
        ],
      },
      ["200g butter", "2 eggs", "1 pear"],
    ],
    [
      "tags as spaces, but not against punctuation",
      {
        recipeIngredient: [
          '<b>200g</b><a title="a > b">flour</a>, (<i>sifted</i>).',
        ],
      },
      ["200g flour, (sifted)."],
    ],
    [
      "lists within lists, and lists keyed by number",
      { recipeIngredient: { "0": ["salt", "oil"], "2": "egg" } },
      ["salt", "oil", "egg"],
    ],
    [
      "repeats, all kept",
      {
        recipeIngredient: [
          "2 tbsp butter",
          "2 tbsp butter",
          "",
          ":",
          null,
          "▢",
        ],
      },
      ["2 tbsp butter", "2 tbsp butter"],
    ],
    [
      "a heading the page ends in a colon",
      { recipeIngredient: ["For the sauce:", "salt"] },
      ["For the sauce:", "salt"],
    ],
    [
      "a heading tag over a list, in one string",
      { recipeIngredient: "<h4>Sauce</h4><ul><li>salt</li></ul>" },
      ["Sauce:", "salt"],
    ],
    [
      "a heading tag in one item of several",
      {
        recipeIngredient: [
          "<h4>Sauce</h4><ul><li>salt</li></ul>",
          "<b>Top</b>",
        ],
      },
      ["Sauce", "salt", "Top"],
    ],
    [
      "a food or a number as an ingredient, whatever its colon",
      {
        recipeIngredient:
          "<h4>Butter</h4><ul><li>Peanuts:</li><li>Layer 1:</li></ul>",
      },
      ["Butter", "Peanuts", "Layer 1"],
    ],
    [
      "objects",
      {
        recipeIngredient: [
          {
            "@type": "PropertyValue",
            value: "2",
            unitText: "cups",
            name: "oats",
          },
          {
            name: "milk",
            requiredQuantity: { value: 2, unitText: "cups", unitCode: "CUP" },
          },
          { name: "eggs", amount: { minValue: 2, maxValue: 3 } },
          { quantity: "2", unit: "tbsp", name: "Tahini:" },
          { name: "flour", amount: "2 cups" },
          { value: "2 cups", text: "2 cups rice" },
          { text: "1 cup oats", name: "oats", note: "(contains wheat)" },
          { text: "", name: "jam" },
          { ingredient: "peanuts" },
          { "@type": "ListItem", position: 1, item: { name: "salt" } },
        ],
      },
      [
        "2 cups oats",
        "2 cups milk",
        "2-3 eggs",
        "2 tbsp Tahini",
        "2 cups flour",
        "2 cups rice",
        "1 cup oats (contains wheat)",
        "jam",
        "peanuts",
        "salt",
      ],
    ],
    [
      "groups as a line and their items",
      {
        recipeIngredient: [
          { "@type": "ItemList", name: "Dough", itemListElement: ["flour"] },
        ],
      },
      ["Dough", "flour"],
    ],
    [
      "a line too long for the form",
      { recipeIngredient: ["a".repeat(600)] },
      ["a".repeat(600)],
    ],
    [
      "a unit's code when its text says nothing",
      {
        recipeIngredient: [
          { value: 2, unitText: " ", unitCode: "cups", name: "milk" },
        ],
      },
      ["2 cups milk"],
    ],
    [
      "every kind of line break as the end of a line",
      { recipeIngredient: "1 egg\u20282 cups milk\u2029salt\u0085oil" },
      ["1 egg", "2 cups milk", "salt", "oil"],
    ],
    [
      "a fraction written with tags",
      {
        recipeIngredient: [
          "<sup>1</sup>/<sub>2</sub> cup milk",
          "1<sup>1</sup>&frasl;<sub>2</sub> cups oats",
        ],
      },
      ["1/2 cup milk", "1 1⁄2 cups oats"],
    ],
  ])("reads %s", (_name, fields, ingredients) => {
    expect(read(fields).ingredients).toEqual(ingredients);
  });

  it.each([
    ["For the sauce:", "For the sauce:"],
    ["Topping (optional):", "Topping (optional):"],
    ["½ cup moon dust:", "½ cup moon dust"],
    ["One cup moon dust:", "One cup moon dust"],
    ["Moon dust (one cup):", "Moon dust (one cup)"],
    ["Moon dust, plus one cup:", "Moon dust, plus one cup"],
    ["Moon dust, two:", "Moon dust, two"],
    ["For the chicken:", "For the chicken:"],
    ["Cheese sauce:", "Cheese sauce:"],
    ["Peanut butter:", "Peanut butter"],
    ["[Peanut butter]:", "[Peanut butter]"],
    ["Sauce (peanut butter):", "Sauce (peanut butter)"],
    ["Peanut butter：:", "Peanut butter："],
    ["One cup moon dust:,:", "One cup moon dust:,"],
  ])("keeps the colon of %j only on a heading: %j", (line, kept) => {
    expect(read({ recipeIngredient: [line] }).ingredients).toEqual([kept]);
  });
});

describe("steps", () => {
  it.each([
    ["one string of lines", "Chop.\r\n\r\nStir.", ["Chop.", "Stir."]],
    [
      "one string of HTML",
      "<ol><li>Chop <b>well</b>.</li><li>Stir.<br>Serve.</li></ol><p>Eat.</p>",
      ["Chop well.", "Stir.", "Serve.", "Eat."],
    ],
    [
      "numbered strings, leaving other numbers",
      ["1. Chop.", "2) Stir.", "Step 3: Rest.", "350. Bake.", "2 eggs go in."],
      ["Chop.", "Stir.", "Rest.", "350. Bake.", "2 eggs go in."],
    ],
    [
      "a name that starts the text",
      [{ name: "Chop the...", text: "Chop the pears." }],
      ["Chop the pears."],
    ],
    [
      "a name of its own",
      [{ name: "Glaze", text: "Brush it on." }],
      ["Glaze: Brush it on."],
    ],
    ["a numbered name", [{ name: "Step 1", text: "Chop." }], ["Chop."]],
    [
      "a name that only starts like the text",
      [{ name: "Egg", text: "Eggplant goes in." }],
      ["Egg: Eggplant goes in."],
    ],
    [
      "a name that isn't a plain string",
      [
        { name: { "@value": "Glaze" }, text: "Brush it on." },
        { name: ["Top", "Nuts"], text: "Chop." },
      ],
      ["Glaze: Brush it on.", "Top Nuts: Chop."],
    ],
    ["a name and empty text", [{ name: "Add nuts", text: "" }], ["Add nuts"]],
    [
      "sections",
      [
        {
          "@type": "HowToSection",
          name: "Sauce",
          description: "Make ahead.",
          itemListElement: [{ text: "Melt." }, { text: "Whisk." }],
        },
        { name: "Pie:", steps: [{ text: "Bake." }] },
      ],
      ["Sauce: Make ahead.", "Melt.", "Whisk.", "Pie: Bake."],
    ],
    [
      "an item list, and text with tips",
      {
        "@type": "ItemList",
        itemListElement: [
          { "@type": "ListItem", item: { text: "Chop." } },
          { text: "Mix.", itemListElement: [{ text: "Use a fork." }] },
        ],
      },
      ["Chop.", "Mix.", "Use a fork."],
    ],
    [
      "sentences said twice",
      [{ text: "Chill.", description: "Chill." }],
      ["Chill.", "Chill."],
    ],
  ])("reads %s", (_name, recipeInstructions, steps) => {
    expect(read({ recipeInstructions }).steps).toEqual(steps);
  });
});

describe("a page with several recipes", () => {
  const address = "https://www.moonkitchen.example/soup/?utm_source=x";
  const url = "https://moonkitchen.example/soup";
  const one = (name: string, ingredients: number, steps = 0) => ({
    "@type": "Recipe",
    name,
    recipeIngredient: Array(ingredients).fill("salt"),
    recipeInstructions: Array(steps).fill("Stir."),
  });

  it.each([
    ["the most ingredients", [{ ...one("A", 1, 5), url }, one("B", 2)], "B"],
    ["then the most steps", [{ ...one("A", 2), url }, one("B", 2, 1)], "B"],
    ["then the url", [one("A", 2, 1), { ...one("B", 2, 1), url }], "B"],
    [
      "then the @id",
      [one("A", 2), { ...one("B", 2), "@id": `${url}#recipe` }],
      "B",
    ],
    [
      "a list too long to take as the most",
      [one("A", 2), one("B", 30_000)],
      "B",
    ],
  ])("takes %s", (_rule, recipes, title) => {
    expect(readRecipe(ld(recipes), address).title).toBe(title);
  });

  it("reads microdata when the JSON-LD recipe is only a stub", () => {
    const page =
      ld(soup()) +
      `<div itemscope itemtype="https://schema.org/Recipe">
        <span itemprop="recipeIngredient">egg</span></div>`;

    expect(readRecipe(page).ingredients).toEqual(["egg"]);
  });

  it("is paid when the page's own stub says so", () => {
    const stub = soup({ url, isAccessibleForFree: false });

    expect(readRecipe(ld([stub, one("Other", 2)]), address)).toEqual({
      ...NOTHING,
      title: "Moon Soup",
      paid: true,
    });
  });
});

describe("microdata", () => {
  const recipe = (inside: string) =>
    `<div itemscope itemtype="https://schema.org/Recipe">${inside}</div>`;

  it("is read when there's no JSON-LD recipe", () => {
    const got = readRecipe(
      ld({ "@type": "WebPage" }) +
        recipe(`
          <div itemprop="author" itemscope itemtype="https://schema.org/Person">
            <span itemprop="name">A Cook</span>
          </div>
          <span itemprop="review"><span itemprop="name">Great</span></span>
          <ul>
            <li itemprop="recipeIngredient"><span itemprop="name">pear</span></li>
          </ul>
          <h1 itemprop="name">Moon &amp; Star Soup</h1>
          <meta itemprop="recipeYield" content="4 servings">
          <time itemprop="prepTime" datetime="PT15M">a while</time>
          <h2>Method</h2>
          <ol itemprop="recipeInstructions">
            <li>Chop.</li><li>Simmer.<script>ignored()</script></li>
          </ol>
        `),
    );

    expect(got).toMatchObject({
      title: "Moon & Star Soup",
      ingredients: ["pear"],
      steps: ["Chop.", "Simmer."],
      servings: 4,
      handsOnMinutes: 15,
    });
  });

  it.each([
    [
      "each item's whole visible text",
      `<ul><li itemprop="ingredients"><span itemprop="amount">1 cup</span><span itemprop="name">cream</span>
        (contains <a>wheat</a>)</li>
        <li itemprop="recipeIngredient"><figure>200g</figure><section>butter</section></li></ul>`,
      ["1 cup cream (contains wheat)", "200g butter"],
    ],
    [
      "one element holding a list",
      `<div itemprop="ingredients"><p><strong>Sauce:</strong></p>
        <ul><li>1 egg</li></ul>salt<br>oil</div>`,
      ["Sauce:", "1 egg", "salt", "oil"],
    ],
    [
      "no group headings",
      `<h4>For the top</h4><h4><span itemprop="recipeIngredient">milk</span></h4>`,
      ["milk"],
    ],
    [
      "a marked list of marked items, one line each",
      `<ul itemprop="recipeIngredient">
        <li itemprop="recipeIngredient">egg</li>
        <li itemprop="recipeIngredient">egg</li></ul>
       <div itemprop="ingredients"><span itemprop="ingredients">1 egg</span><span
        itemprop="ingredients">2 cups milk</span></div>
       <div itemprop="recipeIngredient" itemscope><span itemprop="itemListElement">salt</span><span
        itemprop="itemListElement">oil</span></div>`,
      ["egg", "egg", "1 egg", "2 cups milk", "salt", "oil"],
    ],
    [
      "the text around a mark inside a mark",
      `<ul><li itemprop="recipeIngredient">2 tbsp peanut butter, mixed with
        <ul><li itemprop="recipeIngredient">1 cup milk</li></ul></li></ul>
       <li itemprop="ingredients"><span>1 cup</span>
        <a itemprop="ingredients">cream</a> (contains nuts)</li>`,
      [
        "2 tbsp peanut butter, mixed with",
        "1 cup milk",
        "1 cup",
        "cream",
        "(contains nuts)",
      ],
    ],
    [
      "a mark left open around the next",
      `<span itemprop="recipeIngredient">1 cup peanuts<br>
        <span itemprop="recipeIngredient">2 eggs</span>`,
      ["1 cup peanuts", "2 eggs"],
    ],
    [
      "content on a mark inside a mark, as its own line",
      `<div itemprop="recipeIngredient"><meta itemprop="recipeIngredient" content="1 egg"><meta
        itemprop="recipeIngredient" content="2 cups milk"></div>`,
      ["1 egg", "2 cups milk"],
    ],
    [
      "content the text doesn't show",
      `<li itemprop="recipeIngredient" itemscope>
        <meta itemprop="name" content="peanut butter"><meta itemprop="position" content="7">
        <span itemprop="value">2</span> <span>tbsp</span></li>
       <meta itemprop="recipeIngredient" content="milk &amp; cream">
       <li itemprop="recipeIngredient" content="eggs">2 eggs, beaten</li>`,
      ["2 tbsp peanut butter", "milk & cream", "2 eggs, beaten"],
    ],
    [
      "hidden content on its own line, though the list says the words",
      `<ul itemprop="recipeIngredient">
        <li itemprop="recipeIngredient">1 cup peanut oil</li>
        <li itemprop="recipeIngredient">2 tbsp butter</li>
        <li itemprop="recipeIngredient">2 cups
          <meta itemprop="name" content="peanut butter"></li>
        <li><meta itemprop="name" content="peanut oil">3 tbsp</li>
        <li>salt</li></ul>`,
      [
        "1 cup peanut oil",
        "2 tbsp butter",
        "2 cups peanut butter",
        "3 tbsp peanut oil",
        "salt",
      ],
    ],
    [
      "hidden content ahead of the paragraph it belongs with",
      `<ul itemprop="recipeIngredient">
        <li><meta itemprop="name" content="moon milk"><p>2 cups</p></li>
        <li><meta itemprop="name" content="egg"></li>
        <li>2 eggs</li></ul>`,
      ["2 cups moon milk", "egg", "2 eggs"],
    ],
    [
      "a recipe inside it as another recipe",
      `<li itemprop="recipeIngredient">egg</li><li itemprop="recipeIngredient">ham</li>
        <aside itemscope itemtype="https://schema.org/Recipe">
          <li itemprop="recipeIngredient">nuts</li></aside>`,
      ["egg", "ham"],
    ],
  ])("reads %s", (_name, inside, ingredients) => {
    expect(readRecipe(recipe(inside)).ingredients).toEqual(ingredients);
  });

  it.each([
    [
      "all that a step shows",
      `<ol><li itemprop="recipeInstructions" itemscope>
        <h4 itemprop="name">Step 1</h4><p itemprop="text">Add nuts.</p>
        <em>Add nuts.</em></li></ol>`,
      ["Add nuts.", "Add nuts."],
    ],
    [
      "a section's name and steps",
      `<div itemprop="recipeInstructions" itemscope><h3 itemprop="name">Sauce</h3>
        <ol><li itemprop="itemListElement">Boil.</li></ol></div>`,
      ["Sauce", "Boil."],
    ],
    [
      "a list marked twice, once",
      `<ol itemprop="recipeInstructions">
        <li itemprop="recipeInstructions">Mix.</li><li>Bake.</li></ol>`,
      ["Mix.", "Bake."],
    ],
    [
      "marked steps and list items side by side, one line each",
      `<div itemprop="recipeInstructions"><span itemprop="recipeInstructions">Mix.</span><span
        itemprop="recipeInstructions">Bake.</span><span itemprop="itemListElement">Cool.</span><span
        itemprop="itemListElement">Eat.</span></div>`,
      ["Mix.", "Bake.", "Cool.", "Eat."],
    ],
    [
      "a step as one line around an ingredient it marks",
      `<p itemprop="recipeInstructions">Add the
        <span itemprop="recipeIngredient">milk</span> and stir.</p>`,
      ["Add the milk and stir."],
    ],
  ])("reads %s", (_name, inside, steps) => {
    expect(readRecipe(recipe(inside)).steps).toEqual(steps);
  });

  it("isn't used beside a JSON-LD recipe", () => {
    const page =
      recipe(`<span itemprop="name">Other</span>`) +
      ld(soup({ recipeIngredient: ["salt"] }));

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

  it("counts the names of steps", () => {
    const got = read({
      recipeInstructions: [
        { name: "a".repeat(60_000), text: "Stir." },
        { name: "b".repeat(60_000), text: "Bake." },
      ],
    });

    expect(got).toMatchObject({ steps: [], leftOut: ["steps"] });
  });

  it("says so for one enormous string", () => {
    const got = read({ recipeInstructions: "<b></b>".repeat(80_000) });

    expect(got.leftOut).toEqual(["steps"]);
  });

  const both = ["ingredients", "steps"];
  const micro = (inside: string) =>
    `<div itemscope itemtype="https://schema.org/Recipe">
      <span itemprop="name">Moon Soup</span>${inside}`;
  const item = '<i itemprop="recipeIngredient">salt</i>';

  it.each([
    ["nested too deep", "<div>".repeat(2000) + ld(soup())],
    [
      "microdata nested too deep",
      micro(`${item}${"<div>".repeat(2000)}${item}`),
    ],
    ["too many microdata items", micro(item.repeat(6000))],
    ["too many tags", "<p></p>".repeat(210_000) + ld(soup())],
    [
      "too many attributes on one tag",
      `<p ${Array.from({ length: 600 }, (_, i) => `a${i}`).join(" ")}>` +
        ld(soup()),
    ],
    [
      "too many attributes in all",
      "<p a b c d e f g h i j>".repeat(16_000) + ld(soup()),
    ],
    ["too many closing tags", "</i>".repeat(100_001) + ld(soup())],
    [
      "too much microdata text",
      micro(
        `${item}<div itemprop="recipeInstructions">${"a ".repeat(400_000)}`,
      ),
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
    [
      "an ingredient of many fields",
      ld(
        soup({
          recipeIngredient: [
            {
              value: "É".repeat(450_000),
              ...Object.fromEntries(
                Array.from({ length: 80_000 }, (_, i) => [`k${i}`, 1]),
              ),
            },
          ],
        }),
      ),
    ],
  ])("stays quick on %s, keeping what came first", (_name, rest) => {
    const started = Date.now();

    const got = readRecipe(ld(soup()) + rest);

    expect(got.title).toBe("Moon Soup");
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
