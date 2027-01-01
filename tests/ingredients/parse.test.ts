import { describe, expect, it } from "vitest";
import { parseIngredient, type ParsedLine } from "@/lib/ingredients";

const ids = (parsed: ParsedLine) => parsed.foods.map((food) => food.foodId);
const amount = (min: number, max = min) => ({ min, max });
const quantity = (min: number, unit: string | null, max = min) => ({
  amount: amount(min, max),
  unit,
});

describe("amounts and units", () => {
  it.each([
    ["1 1/2 cups flour", quantity(1.5, "cup"), "flour"],
    ["1½ cups flour", quantity(1.5, "cup"), "flour"],
    ["1-1/2 cups flour", quantity(1.5, "cup"), "flour"],
    ["1 and 1/2 cups flour", quantity(1.5, "cup"), "flour"],
    ["1.5 c. flour", quantity(1.5, "cup"), "flour"],
    ["1-2 cloves garlic", quantity(1, "clove", 2), "garlic"],
    ["1–2 cloves garlic", quantity(1, "clove", 2), "garlic"],
    ["1 to 2 cloves garlic", quantity(1, "clove", 2), "garlic"],
    ["2 garlic cloves", quantity(2, "clove"), "garlic"],
    ["3/4 cup milk", quantity(0.75, "cup"), "milk"],
    ["8oz cream cheese", quantity(8, "oz"), "cream-cheese"],
    ["2 fl. oz. heavy cream", quantity(2, "fl-oz"), "heavy-cream"],
    ["1 lb. ground beef", quantity(1, "lb"), "ground-beef"],
    ["a pinch of salt", quantity(1, "pinch"), "salt"],
    ["pinch of salt", quantity(1, "pinch"), "salt"],
    ["half a lemon", quantity(0.5, null), "lemon"],
    ["a dozen eggs", quantity(12, null), "egg"],
    ["1 tsp five-spice powder", quantity(1, "tsp"), "five-spice-powder"],
    ["- 2 cups of milk", quantity(2, "cup"), "milk"],
    ["1 cup 2% milk", quantity(1, "cup"), "two-percent-milk"],
    ["1 head garlic", quantity(1, "head"), "garlic"],
    ["1 head of lettuce", quantity(1, "head"), "lettuce"],
    ["2 heads broccoli", quantity(2, "head"), "broccoli"],
    ["one egg", quantity(1, null), "egg"],
    ["two eggs", quantity(2, null), "egg"],
    ["two large eggs", quantity(2, null), "egg"],
    ["three tomatoes", quantity(3, null), "tomato"],
    ["two or three carrots", quantity(2, null, 3), "carrot"],
  ])("reads %s", (line, expected, food) => {
    const parsed = parseIngredient(line);

    expect(parsed.quantity).toEqual(expected);
    expect(ids(parsed)).toEqual([food]);
    expect(parsed.recognised).toBe(true);
  });

  it.each([
    ["1 (14.5 oz) can diced tomatoes", 1, 14.5, "diced-tomatoes"],
    ["1 14.5-ounce can diced tomatoes", 1, 14.5, "diced-tomatoes"],
    ["14.5 oz can diced tomatoes", 1, 14.5, "diced-tomatoes"],
    ["2 cans (15 oz each) black beans", 2, 15, "black-beans"],
    ["two 15-ounce cans black beans", 2, 15, "black-beans"],
  ])("reads the size of the can in %s", (line, cans, ounces, food) => {
    const parsed = parseIngredient(line);

    expect(parsed.quantity).toEqual(quantity(cans, "can"));
    expect(parsed.size).toEqual(quantity(ounces, "oz"));
    expect(ids(parsed)).toEqual([food]);
    expect(parsed.recognised).toBe(true);
  });

  it("keeps a second measure in brackets", () => {
    const parsed = parseIngredient("3/4 cup (180 ml) milk");

    expect(parsed.quantity).toEqual(quantity(0.75, "cup"));
    expect(parsed.size).toEqual(quantity(180, "ml"));
    expect(ids(parsed)).toEqual(["milk"]);
    expect(parsed.recognised).toBe(true);
  });

  it.each([
    "1 cup plus 2 tbsp flour",
    "1 cup + 2 tbsp flour",
    "1 cup flour plus 2 tbsp",
    "1 cup flour, plus 2 tbsp",
  ])("adds up both parts of %s", (line) => {
    const parsed = parseIngredient(line);

    expect(parsed.quantity).toEqual(quantity(1, "cup"));
    expect(parsed.extra).toEqual([quantity(2, "tbsp")]);
    expect(ids(parsed)).toEqual(["flour"]);
    expect(parsed.recognised).toBe(true);
  });
});

describe("preparation", () => {
  it.each([
    ["salt to taste", "salt", ["to taste"]],
    ["2 large eggs", "egg", ["large"]],
    ["1 onion, finely chopped", "onion", ["finely chopped"]],
    ["1 onion chopped", "onion", ["chopped"]],
    ["1 cup chopped fresh parsley", "parsley", ["chopped", "fresh"]],
    ["1/2 cup butter, softened", "butter", ["softened"]],
    ["1/2 cup walnuts (optional)", "walnut", ["optional"]],
    ["Optional: 1/2 cup walnuts", "walnut", ["optional"]],
    [
      "2 lbs boneless, skinless chicken thighs",
      "chicken-thigh",
      ["boneless", "skinless"],
    ],
    ["1 cup cooked and shredded chicken", "chicken", ["cooked", "shredded"]],
    ["1 potato, cut into 1-inch cubes", "potato", ["cut into 1 inch cubes"]],
    ["olive oil, for greasing", "olive-oil", ["for greasing"]],
    ["1 lemon, juiced", "lemon", ["juiced"]],
    ["juice of 1 lemon", "lemon", ["juice of"]],
    ["zest and juice of 1 lime", "lime", ["zest and juice of"]],
    ["1 large head cauliflower", "cauliflower", ["large"]],
    ["salt - to taste", "salt", ["to taste"]],
  ])("sets aside the preparation in %s", (line, food, preparation) => {
    const parsed = parseIngredient(line);

    expect(ids(parsed)).toEqual([food]);
    expect(parsed.preparation).toEqual(preparation);
    expect(parsed.unread).toEqual([]);
    expect(parsed.recognised).toBe(true);
  });

  it("counts the lemon in juice of 1 lemon", () => {
    expect(parseIngredient("juice of 1 lemon").quantity).toEqual(
      quantity(1, null),
    );
  });

  it("has no quantity for salt to taste", () => {
    expect(parseIngredient("salt to taste").quantity).toBeNull();
  });
});

describe("which food it is", () => {
  it.each([
    ["lemon juice", "lemon-juice"],
    ["half and half", "half-and-half"],
    ["1 cup half-and-half", "half-and-half"],
    ["1 box macaroni and cheese", "macaroni-and-cheese"],
    ["3 tomatoes", "tomato"],
    ["2 potatoes", "potato"],
    ["scallions", "scallion"],
    ["green onions", "scallion"],
    ["peanut butter", "peanut-butter"],
    ["coconut milk", "coconut-milk"],
    ["almond flour", "almond-flour"],
    ["eggplant", "eggplant"],
    ["buttermilk", "buttermilk"],
    ["garlic powder", "garlic-powder"],
    ["tamari", "tamari"],
    ["1 can Ro-Tel", "tomatoes-and-green-chiles"],
    ["fresh pasta", "fresh-pasta"],
    ["fresh mozzarella", "fresh-mozzarella"],
    ["imitation crab", "imitation-crab"],
    ["fish sauce", "fish-sauce"],
    ["Worcestershire sauce", "worcestershire"],
    ["crushed red pepper", "red-pepper-flakes"],
    ["freshly ground black pepper", "black-pepper"],
    ["2 jalapeños", "jalapeno"],
    ["1 cinnamon stick", "cinnamon-stick"],
  ])("reads %s as %s", (line, food) => {
    const parsed = parseIngredient(line);

    expect(ids(parsed)).toEqual([food]);
    expect(parsed.join).toBe("single");
    expect(parsed.recognised).toBe(true);
  });

  it.each([
    ["salt and pepper", "and", ["salt", "black-pepper"]],
    ["salt & freshly cracked pepper", "and", ["salt", "black-pepper"]],
    ["kosher salt and pepper to taste", "and", ["kosher-salt", "black-pepper"]],
    ["butter or olive oil", "or", ["butter", "olive-oil"]],
    ["butter or margarine", "or", ["butter", "margarine"]],
    ["butter (or margarine)", "or", ["butter", "margarine"]],
    ["1 cup milk, or heavy cream", "or", ["milk", "heavy-cream"]],
    ["butter, or olive oil", "or", ["butter", "olive-oil"]],
    [
      "vegetable broth (or chicken)",
      "or",
      ["vegetable-broth", "chicken-broth"],
    ],
    ["chicken or vegetable broth", "or", ["chicken-broth", "vegetable-broth"]],
    ["peanut or vegetable oil", "or", ["peanut-oil", "vegetable-oil"]],
    ["lemon or lime juice", "or", ["lemon-juice", "lime-juice"]],
    ["soy or almond milk", "or", ["soy-milk", "almond-milk"]],
    ["fresh or dried basil", "or", ["basil", "dried-basil"]],
    ["milk or heavy cream", "or", ["milk", "heavy-cream"]],
    ["chicken or ground beef", "or", ["chicken", "ground-beef"]],
    ["salt and black pepper", "and", ["salt", "black-pepper"]],
    ["salt and garlic powder", "and", ["salt", "garlic-powder"]],
    ["butter, or margarine", "or", ["butter", "margarine"]],
    ["grape or cherry tomatoes", "or", ["grape-tomato", "cherry-tomato"]],
    [
      "oyster or button mushrooms",
      "or",
      ["oyster-mushroom", "button-mushroom"],
    ],
    ["butter or romaine lettuce", "or", ["butter-lettuce", "romaine-lettuce"]],
    ["banana or bell peppers", "or", ["banana-pepper", "bell-pepper"]],
    ["butter or green beans", "or", ["butter", "green-bean"]],
  ])("reads both foods in %s", (line, join, foods) => {
    const parsed = parseIngredient(line);

    expect(ids(parsed)).toEqual(foods);
    expect(parsed.join).toBe(join);
    expect(parsed.recognised).toBe(true);
  });
});

describe("lines it must not claim to know", () => {
  // [line, foods it may still name]
  it.each([
    ["1 pepper, diced", [null]],
    ["1 red pepper", [null]],
    ["vegan butter", [null]],
    ["gluten-free soy sauce", [null]],
    ["soy sauce (gluten-free)", ["soy-sauce"]],
    ["soy sauce, gluten-free", ["soy-sauce"]],
    ["dairy-free milk", [null]],
    ["non-dairy creamer", [null]],
    ["egg-free mayonnaise", [null]],
    ["egg substitute", [null]],
    ["butter substitute", [null]],
    ["imitation cheese", [null]],
    ["smoked tofu", [null]],
    ["sweet soy sauce", [null]],
    ["almond butter milk", [null]],
    ["peanut free butter", [null]],
    ["nut butter", [null]],
    ["breaded chicken", [null]],
    ["mashed potatoes", [null]],
    ["seeded bread", [null]],
    ["fresh fettuccine", [null]],
    ["1 pound cake", [null]],
    ["mozzarella sticks", [null]],
    ["cheese sticks", [null]],
    ["ranch", [null]],
    ["chocolate milk shake", [null]],
    ["1 packet Moonco seasoning", [null]],
    ["Moonco peanut butter", [null]],
    ["peanut butter cups", [null]],
    ["butter lettuce salad kit", [null]],
    ["milk*", [null]],
    ["butter/margarine", [null]],
    ["salt and pepper or lemon", [null]],
    ["cream or tomato sauce", [null, "tomato-sauce"]],
    ["cream and mushroom gravy", [null, null]],
    ["gluten-free chicken or vegetable broth", [null, "vegetable-broth"]],
    ["butter or vegan butter", [null, null]],
    ["butter or moon oil", ["butter", null]],
    ["milk or 1 egg", [null, null]],
    ["1 onion and 2 carrots", [null, null]],
    ["garlic or pita bread", [null, "pita"]],
    ["garlic (or pita bread)", [null, "pita"]],
    ["nut, or soy milk", [null, "soy-milk"]],
    ["1 cup milk, or soy milk", [null, "soy-milk"]],
    ["turkey, or italian sausage", [null, "italian-sausage"]],
    ["nut or soy milk", [null, "soy-milk"]],
    ["turkey or italian sausage", [null, "italian-sausage"]],
    ["turkey or deli ham", [null, "deli-ham"]],
    ["turkey or pork bacon", [null, null]],
    ["butter or saltine crackers", [null, "saltine"]],
    ["water or chicken broth", [null, "chicken-broth"]],
    ["milk or coconut milk", [null, "coconut-milk"]],
    ["cream or whole milk", [null, "whole-milk"]],
    ["honey or maple syrup", [null, "maple-syrup"]],
    ["butter or lemon juice", [null, "lemon-juice"]],
    ["pineapple or lime juice", [null, "lime-juice"]],
    ["walnut or olive oil", [null, "olive-oil"]],
    ["almond or vegetable oil", [null, "vegetable-oil"]],
    ["fish or olive oil", [null, "olive-oil"]],
    ["butter or sour cream", [null, "sour-cream"]],
    ["celery or onion salt", [null, null]],
    ["salt and vinegar chips", [null, null]],
    ["pita bread (or naan)", ["pita"]],
    ["italian sausage, or turkey", ["italian-sausage"]],
    ["1 head cheese", ["cheese"]],
    ["a head of cheese", ["cheese"]],
    ["2 heads cream cheese", ["cream-cheese"]],
    ["four cheese", ["cheese"]],
    ["three cheese ravioli", [null]],
    ["three milk", ["milk"]],
    ["three bean", ["bean"]],
    ["two to three cheese", ["cheese"]],
    ["peanut, butter", ["peanut"]],
    ["vegan, butter", [null]],
    ["butter, vegan", ["butter"]],
    ["milk, evaporated", ["milk"]],
    ["flour, sugar, and salt", ["flour"]],
    ["2 eggs plus 1 egg yolk", ["egg"]],
    ["1 cup milk plus a splash of cream", ["milk"]],
    ["pasta, tossed with moon sauce", ["pasta"]],
    ["chicken broth (or moon stock)", ["chicken-broth"]],
    ["moon butter (or margarine)", [null]],
    ["tomato sauce (or cream)", ["tomato-sauce"]],
    ["chicken broth (or chopped)", ["chicken-broth"]],
    ["flour (see note", ["flour"]],
    ["flour) sifted", [null]],
    ["milk ((2%))", ["milk"]],
    ["sugar (15 oz) (2 moons)", ["sugar"]],
    ["For the sauce:", []],
    ["Peanut butter:", []],
    ["", []],
    ["   ", []],
    ["2 cups", []],
    ["1/0 cups flour", [null]],
    ["3-2 cups flour", [null]],
    ["a few sprigs thyme", [null]],
    ["1 cup / 240 ml milk", [null]],
  ])("does not recognise %j", (line, foods) => {
    const parsed = parseIngredient(line);

    expect(parsed.recognised).toBe(false);
    expect(ids(parsed)).toEqual(foods);
  });

  it("gives no amount for the number in four cheese", () => {
    const parsed = parseIngredient("four cheese");

    expect(parsed.quantity).toBeNull();
    expect(parsed.unread).toEqual(["four"]);
  });

  it("keeps what it could not read", () => {
    expect(parseIngredient("pasta, tossed with moon sauce").unread).toEqual([
      "tossed with moon sauce",
    ]);
  });

  it.each([
    "pasta, tossed with moon sauce",
    "2 large blorp (moon kind), wibbled",
    "1 cup milk plus a splash of cream",
    "about 2 heaping cups of flour (see note), sifted - twice",
    "1 (14.5 oz) can diced tomatoes with juices",
    "salt and pepper to taste, if you dare",
    "a few sprigs thyme",
  ])("accounts for every word of %s", (line) => {
    const parsed = parseIngredient(line);
    const kept = JSON.stringify([
      parsed.foods.map((food) => food.text),
      parsed.preparation,
      parsed.unread,
    ]);
    // Amounts, units and joining words are held as numbers and enums.
    const words = (line.match(/[a-z]+/g) ?? []).filter(
      (word) => !/^(a|of|and|or|plus|oz|can|cups?)$/.test(word),
    );

    expect(words.filter((word) => !kept.includes(word))).toEqual([]);
  });
});

describe("long and hostile lines", () => {
  it.each([
    ["words", "flour ".repeat(2000)],
    ["preparation words", "chopped ".repeat(1500)],
    ["numbers", "1 ".repeat(5000)],
    ["open brackets", "(".repeat(10000)],
    ["spaces", `salt${" ".repeat(10000)}x`],
    ["commas", "a,".repeat(5000)],
    ["joins", "salt or ".repeat(1500)],
    ["hyphens", "a-".repeat(5000)],
    ["one long word", "a".repeat(10000)],
    ["digits", "1".repeat(10000)],
    ["characters that expand", "\uFDFA".repeat(10000)],
  ])("returns quickly for 10,000 characters of %s", (_, line) => {
    const started = performance.now();
    const parsed = parseIngredient(line);

    expect(performance.now() - started).toBeLessThan(500);
    expect(parsed.recognised).toBe(false);
    expect(parsed.raw).toBe(line);
  });

  it("reports what is past the length limit as unread", () => {
    const parsed = parseIngredient(`milk ${" ".repeat(600)}substitute`);

    expect(parsed.unread.join(" ")).toContain("substitute");
    expect(parsed.recognised).toBe(false);
  });
});
