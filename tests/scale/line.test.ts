import { describe, expect, it } from "vitest";
import { parseIngredient } from "@/lib/ingredients";
import { scaleLine } from "@/lib/scale/line";

const ids = (text: string) =>
  parseIngredient(text).foods.map((food) => food.foodId);

/** A factor such as "3/2" as servings to and from. */
function scale(line: string, factor: string) {
  const [to, from = "1"] = factor.split("/");
  return scaleLine(line, Number(to), Number(from));
}

describe("scaling a line", () => {
  it.each([
    ["2 cups flour", "2", "4 cups flour"],
    ["1 cup milk", "1/2", "1/2 cup milk"],
    ["2 tbsp butter", "2", "1/4 cup butter"],
    ["1/4 cup olive oil", "1/2", "2 tbsp olive oil"],
    ["1/3 cup sugar", "1/2", "2 tbsp plus 2 tsp sugar"],
    ["1/2 cup plus 2 tbsp cream", "2", "1 1/4 cups cream"],
    ["1 1/2 tsp salt", "2", "1 tbsp salt"],
    ["1/4 tsp cayenne", "1/2", "1/8 tsp cayenne"],
    ["1/8 tsp nutmeg", "1/2", "a pinch of nutmeg"],
    ["2/3 cup yogurt", "2", "1 1/3 cups yogurt"],
    ["1 tbsp soy sauce", "2/3", "2 tsp soy sauce"],
    ["1 tbsp olive oil", "5/4", "1 tbsp plus 3/4 tsp olive oil"],
    ["1 quart chicken stock", "1/2", "2 cups chicken stock"],
    ["1 T sesame oil", "2", "2 tbsp sesame oil"],
    ["½ tsp black pepper", "3", "1 1/2 tsp black pepper"],
    ["1 lb ground beef", "1/2", "1/2 lb ground beef"],
    ["8 oz cream cheese", "1/2", "4 oz cream cheese"],
    ["500 g pasta", "3/2", "750 g pasta"],
    ["250 ml milk", "2/3", "about 165 ml milk"],
    ["2 cups (480 ml) water", "2", "4 cups (960 ml) water"],
    ["1/2 cup (1 stick) butter", "2", "1 cup (2 sticks) butter"],
    ["1 lb (450 g) ground turkey", "2", "2 lb (900 g) ground turkey"],
    ["1 (14 oz) can coconut milk", "2", "2 (14 oz) cans coconut milk"],
    [
      "1 (14.5 oz) can diced tomatoes",
      "3/2",
      "1 1/2 (14.5 oz) cans diced tomatoes",
    ],
    [
      "2 cans (15 oz each) black beans",
      "1/2",
      "1 can (15 oz each) black beans",
    ],
    ["two 15-ounce cans kidney beans", "2", "4 (15-ounce) cans kidney beans"],
    ["2 eggs", "1/2", "1 egg"],
    ["a dozen eggs", "1/2", "6 eggs"],
    ["1 large onion, diced", "2", "2 large onions, diced"],
    ["3-4 cloves garlic, minced", "1/2", "2 cloves garlic, minced"],
    ["1 clove garlic", "1/2", "1 clove garlic"],
    ["2 to 3 tbsp lime juice", "2", "4 to 6 tbsp lime juice"],
    ["1-2 jalapeños", "2", "2-4 jalapeños"],
    ["Juice of 1 lime", "2", "Juice of 2 limes"],
    ["half a lemon", "4", "2 lemons"],
    ["a pinch of salt", "2", "2 pinches of salt"],
    ["a pinch of salt", "1/2", "a pinch of salt"],
    ["1 tsp salt, or to taste", "2", "2 tsp salt, or to taste"],
    ["1 cup 2% milk", "2", "2 cups 2% milk"],
    ["1 pound 80/20 ground beef", "2", "2 pounds 80/20 ground beef"],
    ["1 cup half-and-half", "2", "2 cups half-and-half"],
    ["1 tsp five-spice powder", "2", "2 tsp five-spice powder"],
    [
      "4 chicken thighs (about 6 oz each)",
      "1/2",
      "2 chicken thighs (about 6 oz each)",
    ],
    ["2 (6 oz) salmon fillets", "2", "4 (6 oz) salmon fillets"],
    [
      "2 cups flour, plus 2 tbsp for dusting",
      "2",
      "4 cups flour, plus 1/4 cup for dusting",
    ],
  ])("writes %s at %s as %s", (line, factor, expected) => {
    expect(scale(line, factor)).toEqual({
      text: expected,
      status: "scaled",
      halfEgg: false,
    });
    expect(ids(expected)).toEqual(ids(line));
  });

  it.each([
    "3 eggs",
    "3 free-range eggs",
    "3 eggs whisked with milk",
    "1 whole egg",
    "1 egg for egg wash",
  ])("says when %s comes to half an egg", (line) => {
    expect(scale(line, "1/2").halfEgg).toBe(true);
  });

  it.each(["1 egg roll wrapper", "3 oz egg noodles"])(
    "doesn't take %s for eggs",
    (line) => {
      expect(scale(line, "1/2").halfEgg).toBe(false);
    },
  );

  it.each([
    ["1/4 onion", "1/2"],
    ["1/4 oz yeast", "1/2"],
    ["0.5 g saffron", "1/2"],
    ["1/4 tsp flour", "3/4"],
  ])("won't round %s at %s so far", (line, factor) => {
    expect(scale(line, factor).status).toBe("not-changed");
  });

  it("refuses two measures that would read the same", () => {
    expect(scale("4 cups (1 quart) broth", "1/2").status).toBe("not-changed");
  });

  it.each([
    "salt and pepper to taste",
    "olive oil, for frying",
    "For the sauce:",
    "2% milk, for brushing",
    "cooking spray",
    "potatoes, cut into 1-inch cubes",
    "cooking spray, for a 9-inch pan",
    // Unit words that are part of a food or what is done with it.
    "cinnamon sticks, for garnish",
    "hearts of palm, sliced",
    "bread of your choice",
    "butter, for greasing a large pan",
    "cream of tartar",
    "New York strip steak, for serving",
  ])("has nothing to change in %s", (line) => {
    expect(scale(line, "2")).toEqual({
      text: line,
      status: "same",
      halfEgg: false,
    });
  });

  it.each([
    "4 chicken thighs (about 1 1/2 lb)",
    "a handful of basil leaves",
    "a few sprigs thyme",
    "1 inch piece ginger",
    "1 x 400g tin chopped tomatoes",
    "twenty wonton wrappers",
    "1 cup rice, cooked in 2 cups water",
    "1 sheet puff pastry (9x13)",
    // Other amounts that mustn't be half-scaled.
    "1 cup flour, plus another tablespoon",
    "1 tbsp fresh thyme or 1 tsp dried thyme",
    "1 tbsp butter for each sandwich",
    "2 large (6 oz) salmon fillets",
    "4 (about 2 lb) chicken thighs",
    "2 packets (4 1/2 tsp) active dry yeast",
    "2 sticks (4 oz) butter",
    "2 lb chicken thighs (6 oz)",
    "1 lemon, cut into 8 wedges",
    "1 tbsp ginger (from a 2-inch piece)",
    "2 heads (1 lb) broccoli",
    "Chicken thighs - 2 lbs",
    "2nd bag of spinach",
    "1/2 of an onion",
    "①  cup milk",
    "1/0 cup milk",
    "3-2 cups milk",
    // A second food counted by "a" or a unit word.
    "1 onion, carrot, and bunch of parsley",
    "1 cup sugar and a vanilla bean",
    // "a" is only harmless before a tool or a shape.
    "1 cup milk whisked into a beaten egg",
    "1 cup rice, cooked in a can of broth",
    "1 cup yogurt and a tomato paste",
    // An amount with no number.
    "butter, a stick",
    "Loaf of crusty bread, for serving",
    "drizzle of honey",
    // A count, then the size of each.
    "1-8 oz cream cheese, softened",
    "4-6 oz beef patties",
    "4-6 oz boneless, skinless chicken breasts",
    "1-2 lb loaf frozen bread dough",
    "2-3 lb whole chickens",
    // Only one whole container can be sized after the word.
    "1/2 can (7 oz) coconut milk",
    "1-14.5 oz diced tomatoes",
    "Hunk of cheese",
    "small bag rocket",
    "Fresh ginger (1-inch)",
    "Salmon fillets (6 oz each)",
    "2 packages (16 oz) frozen spinach",
    "2 cans (15 oz) black beans",
    "1 cup (2 cups) broth",
    "1 to 2 cups (240 ml) broth",
    "1 lb plus 2 oz ground pork",
    "1 cup milk, whisked in two eggs",
    "1 cup sugar minus a spoonful",
    "2 tbsp tomato paste (6 oz)",
    "1/2 an orange",
    "400 g tin chopped tomatoes",
    "1 egg, plus another for brushing",
    "1/2 cup sugar (1/4 cup + 1/4 cup for topping)",
  ])("leaves %s alone and says so", (line) => {
    expect(scale(line, "2")).toEqual({
      text: line,
      status: "not-changed",
      halfEgg: false,
    });
  });

  it.each([
    ["1 1/2 cups flour", "2", "3 cups flour"],
    ["1½ cups flour", "2", "3 cups flour"],
    ["1-1/2 cups flour", "1/2", "3/4 cup flour"],
    ["2 Tbsp. honey", "3/2", "3 Tbsp. honey"],
    ["1 Tbsp. honey", "2", "2 tbsp honey"],
    ["2 lbs potatoes", "1/2", "1 lb potatoes"],
    ["1 tablespoon honey", "2", "2 tablespoons honey"],
    ["2 teaspoons salt", "3", "2 tablespoons salt"],
    ["2 c. flour", "2", "4 cups flour"],
    ["8oz cream cheese", "1/2", "4oz cream cheese"],
    // Weights: whole ounces from 8, and thirds of a pound.
    ["1 lb ground beef", "2/3", "2/3 lb ground beef"],
    ["2 lbs baby potatoes", "2/3", "1 1/3 lbs baby potatoes"],
    ["1 lb baby potatoes", "5/6", "about 13 oz baby potatoes"],
    ["4-5 lb whole chicken", "2/3", "2 2/3-3 1/3 lb whole chicken"],
    ["2 to 3 lb pork shoulder", "7/10", "about 22 to 34 oz pork shoulder"],
    // Words that count things without being units.
    ["1 envelope onion soup mix", "2", "2 envelopes onion soup mix"],
    ["2 sleeves crackers", "1/2", "1 sleeve crackers"],
    [
      "2 envelopes (1/4 oz each) gelatin",
      "1/2",
      "1 envelope (1/4 oz each) gelatin",
    ],
    ["one 8-ounce block cream cheese", "2", "2 (8-ounce) blocks cream cheese"],
    ["2 ears corn", "1/2", "1 ear corn"],
    ["1 sheet puff pastry", "2", "2 sheets puff pastry"],
    ["1 loaf crusty Italian bread", "2", "2 loaves crusty Italian bread"],
    ["1 egg for egg wash", "2", "2 eggs for egg wash"],
    // A word that names something else stays.
    ["1 strip steak", "2", "2 strip steak"],
    ["1 pack egg noodles", "2", "2 packs egg noodles"],
    ["1 egg roll wrapper", "2", "2 egg roll wrapper"],
    // One measure when it is within 5%.
    ["1 3/4 cups milk", "7/10", "about 1 1/4 cups milk"],
    ["1 kg potatoes", "2/3", "about 0.67 kg potatoes"],
    ["1 egg", "2/5", "about 1/3 egg"],
    ["2 eggs", "3/5", "about 1 1/4 eggs"],
    ["0.33 cup sugar", "2", "about 2/3 cup sugar"],
    ["1/3 cup milk", "2/3", "about 3 1/2 tbsp milk"],
    [
      "2 (16 oz) packages frozen spinach",
      "2",
      "4 (16 oz) packages frozen spinach",
    ],
    ["1 to 2 cups broth", "1/2", "1/2 to 1 cup broth"],
    ["2 to 3 cloves garlic", "1/4", "1 clove garlic"],
    ["2 heaping tbsp sugar", "2", "4 heaping tbsp sugar"],
    ["Half a lemon", "1/2", "1/4 lemon"],
    ["Two eggs", "2", "4 eggs"],
    ["2 garlic cloves", "1/2", "1 garlic clove"],
    ["1 bay leaf", "2", "2 bay leaves"],
    ["1 red or green bell pepper", "2", "2 red or green bell peppers"],
    ["a large pinch of salt", "3", "3 large pinches of salt"],
    ["pinch of salt", "2", "2 pinches of salt"],
    ["1 can (14 oz) coconut milk", "2", "2 cans (14 oz) coconut milk"],
    ["1 cup warm water (110°F)", "2", "2 cups warm water (110°F)"],
    ["1 tsp salt (see Note 1)", "2", "2 tsp salt (see Note 1)"],
    [
      "2 potatoes, cut into 1-inch cubes",
      "2",
      "4 potatoes, cut into 1-inch cubes",
    ],
    ["1 onion, cut in half", "2", "2 onions, cut in half"],
    ["2 3-inch cinnamon sticks", "2", "4 (3-inch) cinnamon sticks"],
    ["2 9-inch pie crust", "1/2", "1 (9-inch) pie crust"],
    ["2 cinnamon sticks", "2", "4 cinnamon sticks"],
    [
      "1 can beans, drained, can reserved",
      "2",
      "2 cans beans, drained, can reserved",
    ],
    ["4-5 lb whole chicken", "2", "8-10 lb whole chicken"],
    ["2-3 lb boneless chicken thighs", "2", "4-6 lb boneless chicken thighs"],
    [
      "6-8 oz mushrooms, cut into strips",
      "2",
      "12-16 oz mushrooms, cut into strips",
    ],
    [
      "1 cup cheddar, grated on the large holes of a box grater",
      "2",
      "2 cups cheddar, grated on the large holes of a box grater",
    ],
    [
      "3 garlic cloves, smashed to a paste",
      "2",
      "6 garlic cloves, smashed to a paste",
    ],
    [
      "8 oz (225 g) block cream cheese",
      "2",
      "16 oz (450 g) block cream cheese",
    ],
    ["1 T. butter", "2", "2 tbsp butter"],
    ["300-400 ml chicken stock", "2", "600-800 ml chicken stock"],
    ["1/2 (8 oz) package cream cheese", "2", "1 (8 oz) package cream cheese"],
    // "about" stays when rounding lands back on the number written.
    ["1/2 onion", "5/6", "about 1/2 onion"],
    ["1 clove garlic", "1/3", "1 clove garlic"],
    // From 2 lb, pounds don't turn into ounces.
    ["1 kg (2.2 lb) potatoes", "2", "2 kg (about 4 1/3 lb) potatoes"],
    // Capitals are the author's.
    ["1 ONION", "2", "2 ONIONS"],
    ["2 CUPS FLOUR", "1/2", "1 CUP FLOUR"],
    ["8 oz (225 g) cheddar", "1/2", "4 oz (about 115 g) cheddar"],
    ["▢ 1 tsp cumin", "2", "▢ 2 tsp cumin"],
    ["1 tsp each salt and pepper", "2", "2 tsp each salt and pepper"],
    [
      "1 boneless, skinless chicken breast",
      "2",
      "2 boneless, skinless chicken breasts",
    ],
    [
      "2 tbsp oil, plus extra for frying",
      "2",
      "1/4 cup oil, plus extra for frying",
    ],
    ["1-1/2 to 2 cups broth", "2", "3 to 4 cups broth"],
    ["1 to 1-1/2 cups broth", "2", "2 to 3 cups broth"],
    ["1–2 tbsp honey", "2", "2–4 tbsp honey"],
    ["1 extra-large egg", "2", "2 extra-large eggs"],
    ["half a 15-oz can black beans", "2", "1 (15-oz) can black beans"],
  ])("writes %s at %s as %s", (line, factor, expected) => {
    expect(scale(line, factor)).toMatchObject({
      text: expected,
      status: "scaled",
    });
  });

  // One amount in two units: both change, and the slash stays as typed.
  it.each([
    ["500g / 1 lb beef mince", "1/2", "250g / 1/2 lb beef mince"],
    ["500g/1lb ground beef", "2", "1000g/2lb ground beef"],
    // Spaced out when there's a fraction beside the slash
    ["500g/1lb ground beef", "1/2", "250g / 1/2 lb ground beef"],
    ["500 g / 1 lb ground beef", "3/2", "750 g / 1 1/2 lb ground beef"],
    ["1 lb / 500g ground beef", "2", "2 lb / 1000g ground beef"],
    ["500g | 1 lb ground beef", "2", "1000g | 2 lb ground beef"],
    ["250ml / 1 cup milk", "2", "500ml / 2 cups milk"],
    ["1 cup / 250 ml chicken stock", "1/2", "1/2 cup / 125 ml chicken stock"],
    ["60g / 1/4 cup butter", "2", "120g / 1/2 cup butter"],
    ["2 tbsp / 30g butter, melted", "2", "1/4 cup / 60g butter, melted"],
    ["1 stick / 113g butter", "2", "2 sticks / about 225g butter"],
    ["1 1/2 cups / 375 ml chicken broth", "2", "3 cups / 750 ml chicken broth"],
    [
      "600 - 800g / 1.2 - 1.6 lb baby potatoes",
      "2",
      "1200 - 1600g / about 2 1/3 - 3 1/4 lb baby potatoes",
    ],
    ["about 500g / 1 lb beef mince", "1/2", "about 250g / 1/2 lb beef mince"],
    ["500g / about 1 lb beef mince", "2", "1000g / about 2 lb beef mince"],
    ["▢ 500g / 1 lb beef mince", "2", "▢ 1000g / 2 lb beef mince"],
    [
      "500g / 1lb ground beef or ground pork, divided",
      "2",
      "1000g / 2lb ground beef or ground pork, divided",
    ],
  ])("writes %s at %s as %s", (line, factor, expected) => {
    expect(scale(line, factor)).toEqual({
      text: expected,
      status: "scaled",
      halfEgg: false,
    });
    expect(ids(expected)).toEqual(ids(line));
    expect(parseIngredient(expected).size).not.toBeNull();
  });

  it.each([
    // The size of a can doesn't change, and how many cans isn't said.
    ["400g / 14oz can diced tomatoes", "2"],
    ["400g/14 oz cans diced tomatoes", "1/2"],
    // Not the same amount.
    ["500g / 2 lb beef mince", "2"],
    ["1 cup/2 cups milk", "2"],
    ["500g / 2 onions", "2"],
    ["250ml / 1 cup plus 2 tbsp milk", "2"],
    // "1 1/2 cups" would become "2/3 cup plus 6 1/2 tbsp".
    ["500g / 1 1/2 cups milk", "5/7"],
    // Too far apart to be sure of.
    ["550g / 1 lb beef mince", "2"],
    // "2 tbsp plus 2 tsp / 40 ml" wouldn't read as one amount again.
    ["1/3 cup / 80 ml sugar", "1/2"],
    ["1 tbsp / 3 tsp olive oil", "1/2"],
    ["1/4 tsp / 1.25 ml cayenne", "1/4"],
    // "600 - 800g chicken thighs" could be a count and a size, slash or not.
    ["600 - 800g / 1.2 - 1.6 lb chicken thighs", "2"],
  ])("leaves %s alone at %s and says so", (line, factor) => {
    expect(scale(line, factor)).toEqual({
      text: line,
      status: "not-changed",
      halfEgg: false,
    });
  });

  it("returns two amounts untouched for the same number of servings", () => {
    const line = "500g/1lb beef mince";
    expect(scaleLine(line, 4, 4)).toEqual({
      text: line,
      status: "same",
      halfEgg: false,
    });
  });

  it.each(["constructor", "toString", "__proto__"])(
    "takes %s for a word like any other",
    (word) => {
      expect(scale(`2 cups ${word} milk`, "2").text).toContain(word);
    },
  );

  it("returns the line untouched for the same number of servings", () => {
    const line = "a handful of basil leaves";
    expect(scaleLine(line, 4, 4)).toEqual({
      text: line,
      status: "same",
      halfEgg: false,
    });
  });

  it.each([
    [0, 4],
    [4, 0],
    [-2, 4],
    [1.5, 4],
    [101, 4],
    [4, Number.NaN],
    [Number.POSITIVE_INFINITY, 4],
  ])("refuses %s servings from %s", (to, from) => {
    expect(scaleLine("2 cups flour", to, from)).toEqual({
      text: "2 cups flour",
      status: "not-changed",
      halfEgg: false,
    });
  });

  it("stays quick on long hostile lines", () => {
    const lines = [
      "1 ".repeat(250),
      "(".repeat(500),
      "plus 1 cup ".repeat(45),
      "1/".repeat(250),
      "a ".repeat(250),
      `1 cup ${"large ".repeat(80)}`,
      "1".repeat(500),
      "x".repeat(20_000),
    ];
    const started = performance.now();

    for (const line of lines) scale(line, "2");

    expect(performance.now() - started).toBeLessThan(2000);
  });
});
