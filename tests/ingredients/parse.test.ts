import { describe, expect, it } from "vitest";
import { tagsOf } from "@/lib/allergy/tags";
import { parseIngredient, type ParsedLine } from "@/lib/ingredients";
import { FOODS, type FoodId } from "@/lib/ingredients/foods";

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
    [
      "4 boneless, skinless chicken breasts",
      quantity(4, null),
      "chicken-breast",
    ],
    ["two eggs", quantity(2, null), "egg"],
    ["two large eggs", quantity(2, null), "egg"],
    ["three tomatoes", quantity(3, null), "tomato"],
    ["two or three carrots", quantity(2, null, 3), "carrot"],
    ["1-2 cans black beans", quantity(1, "can", 2), "black-beans"],
    ["1 to 2 cups flour", quantity(1, "cup", 2), "flour"],
    ["2-3 oz cheese", quantity(2, "oz", 3), "cheese"],
    ["1,000 g flour", quantity(1000, "g"), "flour"],
    ["2 chicken breast", quantity(2, null), "chicken-breast"],
    ["1/2 cup salted butter", quantity(0.5, "cup"), "salted-butter"],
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

  it.each([
    ["2-15 oz cans black beans", 2, "can", 15, "black-beans"],
    ["2-14.5 oz cans diced tomatoes", 2, "can", 14.5, "diced-tomatoes"],
    ["2-8 oz packages cream cheese", 2, "package", 8, "cream-cheese"],
    ["1 - 15 oz can black beans", 1, "can", 15, "black-beans"],
    ["2-15oz cans black beans", 2, "can", 15, "black-beans"],
  ])("reads a count, then a size, in %s", (line, count, unit, ounces, food) => {
    const parsed = parseIngredient(line);

    expect(parsed.quantity).toEqual(quantity(count, unit));
    expect(parsed.size).toEqual(quantity(ounces, "oz"));
    expect(ids(parsed)).toEqual([food]);
    expect(parsed.recognised).toBe(true);
  });

  it("reads a range of sizes on one can", () => {
    const parsed = parseIngredient("14-15 oz can black beans");

    expect(parsed.quantity).toEqual(quantity(1, "can"));
    expect(parsed.size).toEqual(quantity(14, "oz", 15));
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
    [
      "4 boneless, skinless chicken breasts",
      "chicken-breast",
      ["boneless", "skinless"],
    ],
    ["2 large, ripe avocados", "avocado", ["large", "ripe"]],
    ["1 cup cooked and shredded chicken", "chicken", ["cooked", "shredded"]],
    ["1 potato, cut into 1-inch cubes", "potato", ["cut into 1 inch cubes"]],
    ["olive oil, for greasing", "olive-oil", ["for greasing"]],
    ["1 lemon, juiced", "lemon", ["juiced"]],
    ["juice of 1 lemon", "lemon", ["juice of"]],
    ["zest and juice of 1 lime", "lime", ["zest and juice of"]],
    ["1 large head cauliflower", "cauliflower", ["large"]],
    ["salt - to taste", "salt", ["to taste"]],
    ["1 cup milk, warmed", "milk", ["warmed"]],
    ["2 cans (15 oz each) black beans", "black-beans", ["each"]],
    ["black beans (15 oz total)", "black-beans", ["total"]],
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
    [
      "Kosher salt and freshly ground black pepper",
      "and",
      ["kosher-salt", "black-pepper"],
    ],
    ["black pepper and sea salt", "and", ["black-pepper", "sea-salt"]],
    ["salt or garlic salt", "or", ["salt", "garlic-salt"]],
    ["soy sauce or tamari", "or", ["soy-sauce", "tamari"]],
    ["chicken stock or broth", "or", ["chicken-stock", "broth"]],
    ["white wine or chicken broth", "or", ["white-wine", "chicken-broth"]],
    ["lemon juice or vinegar", "or", ["lemon-juice", "vinegar"]],
    ["butter, or margarine", "or", ["butter", "margarine"]],
    ["grape or cherry tomatoes", "or", ["grape-tomato", "cherry-tomato"]],
    ["banana or bell peppers", "or", ["banana-pepper", "bell-pepper"]],
    ["butter or green beans", "or", ["butter", "green-bean"]],
    ["olive oil or butter", "or", ["olive-oil", "butter"]],
    ["chicken broth or water", "or", ["chicken-broth", "water"]],
    ["vegetable broth or water", "or", ["vegetable-broth", "water"]],
    ["water or chicken broth", "or", ["water", "chicken-broth"]],
    ["black pepper and salt", "and", ["black-pepper", "salt"]],
    ["soy sauce or fish sauce", "or", ["soy-sauce", "fish-sauce"]],
    [
      "peanut butter or almond butter",
      "or",
      ["peanut-butter", "almond-butter"],
    ],
    ["olive oil or vegetable oil", "or", ["olive-oil", "vegetable-oil"]],
    ["black beans or kidney beans", "or", ["black-beans", "kidney-beans"]],
    ["6 hot dog or hamburger buns", "or", ["hot-dog-bun", "hamburger-bun"]],
    [
      "ranch dressing and pancake mix",
      "and",
      ["ranch-dressing", "pancake-mix"],
    ],
    ["rice noodles or egg", "or", ["rice-noodle", "egg-noodle"]],
    ["rice noodles, or egg", "or", ["rice-noodle", "egg-noodle"]],
    ["rice noodles (or egg)", "or", ["rice-noodle", "egg-noodle"]],
    ["pita bread (or naan)", "or", ["pita", "naan"]],
    ["butter or softened margarine", "or", ["butter", "margarine"]],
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
    ["2 tbsp pepper", [null]],
    ["1 tsp chopped pepper", [null]],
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
    ["turkey or pork bacon", ["turkey-bacon", null]],
    ["butter or saltine crackers", [null, "saltine"]],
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
    ["italian sausage, or turkey", ["italian-sausage", null]],
    ["italian sausage or turkey", ["italian-sausage", null]],
    ["soy milk or nut", ["soy-milk", null]],
    ["coconut milk or cream", ["coconut-milk", null]],
    ["black bean or chili garlic sauce", [null, "chili-garlic-sauce"]],
    ["black bean and chili garlic sauce", [null, "chili-garlic-sauce"]],
    ["1/4 cup black bean, or hot sauce", [null, "hot-sauce"]],
    ["black bean or oyster sauce", [null, "oyster-sauce"]],
    ["2 tbsp black bean or hoisin sauce", [null, "hoisin-sauce"]],
    ["1/4 cup black bean or teriyaki sauce", [null, "teriyaki-sauce"]],
    ["white wine or tomato sauce", [null, "tomato-sauce"]],
    ["hot sauce or black bean", ["hot-sauce", null]],
    ["potato chips or tortilla", ["potato-chips", null]],
    ["hot sauce (or black bean)", ["hot-sauce", null]],
    ["tomato sauce, or black bean", ["tomato-sauce", null]],
    ["4 cheese", ["cheese"]],
    ["pasta and tomato sauce", [null, "tomato-sauce"]],
    ["spaghetti or marinara sauce", [null, "marinara"]],
    ["oyster or button mushrooms", [null, "button-mushroom"]],
    ["butter or romaine lettuce", [null, "romaine-lettuce"]],
    ["shredded coconut and soy milk", [null, "soy-milk"]],
    ["minced beef or chicken broth", [null, "chicken-broth"]],
    ["5 cheese", ["cheese"]],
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
    ["flour, sugar, and salt", ["flour"]],
    ["2 eggs plus 1 egg yolk", ["egg"]],
    ["1 cup milk plus a splash of cream", ["milk"]],
    ["pasta, tossed with moon sauce", ["pasta"]],
    ["chicken broth (or moon stock)", ["chicken-broth"]],
    ["moon butter (or margarine)", [null, null]],
    ["tomato sauce (or cream)", ["tomato-sauce", null]],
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

describe("common lines", () => {
  it.each([
    ["2 russet potatoes", "russet-potato"],
    ["1 lb Yukon Gold potatoes", "yukon-gold-potato"],
    ["1 cup old-fashioned rolled oats", "rolled-oats"],
    ["1 1/2 lbs flank steak", "flank-steak"],
    ["4 cups vegetable stock", "vegetable-stock"],
    ["1 cup shredded Mexican cheese blend", "mexican-cheese-blend"],
    ["2 tsp fresh thyme leaves", "thyme"],
    ["1 (14.5 oz) can diced tomatoes, undrained", "diced-tomatoes"],
    ["1 lb Italian sausage, casings removed", "italian-sausage"],
    ["1-inch piece fresh ginger", "ginger"],
    ["2 T olive oil", "olive-oil"],
    ["2T. olive oil", "olive-oil"],
  ])("reads %s", (line, food) => {
    const parsed = parseIngredient(line);

    expect(ids(parsed)).toEqual([food]);
    expect(parsed.recognised).toBe(true);
  });

  it.each([
    ["2 T olive oil", "tbsp"],
    ["2 t olive oil", "tsp"],
    ["1½ T olive oil", "tbsp"],
  ])("tells a tablespoon from a teaspoon in %s", (line, unit) => {
    expect(parseIngredient(line).quantity?.unit).toBe(unit);
  });

  it.each([
    "1-inch piece fresh ginger",
    "1 inch piece of ginger",
    "1/2-inch knob ginger",
  ])("does not count the inches as ginger in %s", (line) => {
    const parsed = parseIngredient(line);

    expect(parsed.quantity).toBeNull();
    expect(parsed.preparation.join(" ")).toContain("inch");
    expect(ids(parsed)).toEqual(["ginger"]);
  });

  it("counts the pieces of ginger", () => {
    const parsed = parseIngredient("2 1-inch pieces ginger");

    expect(parsed.quantity).toEqual(quantity(2, null));
    expect(parsed.preparation).toEqual(["1 inch pieces"]);
    expect(parsed.recognised).toBe(true);
  });

  it.each(["garlic and kosher salt", "garlic and sea salt"])(
    "keeps both foods in %s, not garlic salt",
    (line) => {
      const parsed = parseIngredient(line);

      expect(ids(parsed)).toEqual([
        "garlic",
        line.includes("kosher") ? "kosher-salt" : "sea-salt",
      ]);
      expect(parsed.recognised).toBe(true);
    },
  );

  it.each([
    "1-inch piece salmon",
    "1 inch ginger",
    "milk, casings removed",
    "1 T-bone steak",
  ])("does not claim to know %s", (line) => {
    expect(parseIngredient(line).recognised).toBe(false);
  });
});

describe("everyday lines", () => {
  it.each([
    ["2 cups jasmine rice", "jasmine-rice"],
    ["1 cup low-fat milk", "low-fat-milk"],
    ["1 (14 oz) can full-fat coconut milk", "coconut-milk"],
    ["1/2 cup dry white wine", "white-wine"],
    ["1/2 cup slivered almonds", "almond"],
    ["1 cup roasted peanuts", "peanut"],
    ["1 cup salted roasted cashews", "cashew"],
    ["1/2 cup unsalted peanuts", "peanut"],
    ["1 lb raw shrimp", "shrimp"],
    ["1 lb baby potatoes", "baby-potato"],
    ["1 cup red lentils", "red-lentil"],
    ["1 cup dry breadcrumbs", "breadcrumbs"],
    ["1 cup Italian breadcrumbs", "italian-breadcrumbs"],
    ["1 cup bean sprouts", "bean-sprout"],
    ["4 English muffins", "english-muffin"],
    ["1 lb extra lean ground beef", "ground-beef"],
    ["1 lb sweet Italian sausage", "italian-sausage"],
    ["1 lb pork sausage", "pork-sausage"],
    ["1 cup unsweetened almond milk", "almond-milk"],
    ["1 white onion", "white-onion"],
    ["1 sweet onion", "sweet-onion"],
    ["1 yellow bell pepper", "yellow-bell-pepper"],
    ["1/4 cup dark brown sugar", "brown-sugar"],
    ["2 tbsp neutral oil", "oil"],
    ["1 can cannellini beans", "white-beans"],
    ["1 cup arborio rice", "arborio-rice"],
    ["1 cup quick oats", "rolled-oats"],
    ["French bread, sliced", "bread"],
    ["1 baguette", "baguette"],
    ["1 English cucumber", "cucumber"],
    ["1 lb red potatoes", "red-potato"],
    ["8 oz sugar snap peas", "snap-pea"],
    ["8 oz shiitake mushrooms", "shiitake-mushroom"],
    ["2 portobello mushrooms", "portobello-mushroom"],
    ["2 poblano peppers", "poblano-pepper"],
    ["1 serrano pepper", "serrano-pepper"],
    ["1 head napa cabbage", "napa-cabbage"],
    ["1 lb baby bok choy", "bok-choy"],
    ["1 spaghetti squash", "spaghetti-squash"],
    ["8 whole wheat tortillas", "whole-wheat-tortilla"],
    ["4 oz pepper jack cheese", "pepper-jack"],
    ["4 slices Swiss cheese", "swiss-cheese"],
    ["2 oz blue cheese", "blue-cheese"],
    ["1/2 cup walnut halves", "walnut"],
    ["1 tbsp black sesame seeds", "sesame-seed"],
    ["1/4 cup golden raisins", "raisin"],
    ["1/2 cup dried cranberries", "dried-cranberry"],
    ["3 garlic cloves, smashed", "garlic"],
    ["strawberries, hulled", "strawberry"],
    ["1 lb ground chicken", "ground-chicken"],
    ["6 soft-boiled eggs", "egg"],
    ["soft-boiled eggs", "egg"],
    ["4 eggs, hard boiled", "egg"],
    ["1 lb ground pork sausage", "pork-sausage"],
    ["1 lb lean ground chicken", "ground-chicken"],
    ["16 oz bag coleslaw mix", "coleslaw-mix"],
    ["1/2 tsp pepper", "black-pepper"],
    ["pinch of pepper", "black-pepper"],
    ["1 cup boiling water", "water"],
    ["1 tbsp chia seeds", "chia-seed"],
    ["1 cup mini chocolate chips", "chocolate-chips"],
    ["1 can fire-roasted diced tomatoes", "diced-tomatoes"],
    ["1 cup tomato puree", "tomato-puree"],
    ["1 lb large tail-on shrimp", "shrimp"],
    ["1 lime, cut into wedges", "lime"],
    ["1 lb 80/20 ground beef", "ground-beef"],
    ["8 oz sharp white cheddar, shredded", "sharp-cheddar"],
    ["1/4 cup sweet chili sauce", "sweet-chili-sauce"],
    ["1 tbsp chili crisp", "chili-crisp"],
    ["1 cup frozen broccoli", "frozen-broccoli"],
    ["1 can no salt added black beans", "black-beans"],
    ["1 cup brown lentils", "lentil"],
    ["1/2 cup queso fresco", "queso-fresco"],
    ["1/2 cup cotija cheese", "cotija"],
    ["1 large zucchini, sliced into half moons", "zucchini"],
    ["14 oz extra-firm tofu, pressed", "extra-firm-tofu"],
  ])("reads %s as %s", (line, food) => {
    const parsed = parseIngredient(line);

    expect(ids(parsed)).toEqual([food]);
    expect(parsed.recognised).toBe(true);
  });

  // A bought roast may be seasoned with anything, and raw sugar is its own.
  it.each([
    "2 cups roasted chicken",
    "1 lb roasted turkey",
    "1 cup dry roasted peanuts",
    "1 cup raw sugar",
    "1 cup reduced fat sour cream",
  ])("still does not claim to know %s", (line) => {
    expect(parseIngredient(line).recognised).toBe(false);
  });
});

describe("everyday wordings", () => {
  it.each([
    ["beans in chili sauce", "chili-beans"],
    ["1 (15 oz) can beans in chile sauce", "chili-beans"],
    ["2 cans chili beans", "chili-beans"],
    ["1 can diced tomatoes with green chile", "tomatoes-and-green-chiles"],
    ["diced tomatoes and green chile", "tomatoes-and-green-chiles"],
    ["diced tomatoes with green chilies", "tomatoes-and-green-chiles"],
    ["1 can diced tomatoes and green chili", "tomatoes-and-green-chiles"],
    ["1 cup shredded Monterey cheese", "monterey-jack"],
    ["2 chili peppers", "chili-pepper"],
    ["1 chile pepper, minced", "chili-pepper"],
    ["1 tsp lemon pepper", "lemon-pepper-seasoning"],
    ["lemon pepper seasoning", "lemon-pepper-seasoning"],
    ["lemon-pepper seasoning, to taste", "lemon-pepper-seasoning"],
    // How it's sold or made.
    ["Mac and cheese premade", "macaroni-and-cheese"],
    ["mac and cheese, store-bought", "macaroni-and-cheese"],
    ["1 pie crust (ready-made)", "pie-crust"],
    ["1 jar pesto, prepared", "pesto"],
    ["store-bought pesto", "pesto"],
    ["1 pre-made pie crust", "pie-crust"],
    // The word that makes it another food comes after the name.
    ["Paprika (smoked)", "smoked-paprika"],
    ["1 tsp paprika, smoked", "smoked-paprika"],
    ["1 tsp paprika (smoked), to taste", "smoked-paprika"],
    ["1/2 cup sugar (brown)", "brown-sugar"],
    ["1 onion, red, finely chopped", "red-onion"],
    ["1 cup milk (coconut)", "coconut-milk"],
    ["1 cup milk, evaporated", "evaporated-milk"],
    ["1 tsp oregano, fresh", "fresh-oregano"],
    ["pepper, ground", "black-pepper"],
    ["black pepper, freshly ground", "black-pepper"],
  ])("reads %s as %s", (line, food) => {
    const parsed = parseIngredient(line);

    expect(ids(parsed)).toEqual([food]);
    expect(parsed.recognised).toBe(true);
  });

  it.each([
    // Preparation that fits the food doesn't turn it into another.
    ["2 tomatoes, diced", "tomato"],
    ["1/2 cup butter, unsalted", "butter"],
    ["1 lemon", "lemon"],
    ["1 onion, chopped", "onion"],
  ])("still reads %s as %s", (line, food) => {
    const parsed = parseIngredient(line);

    expect(ids(parsed)).toEqual([food]);
    expect(parsed.recognised).toBe(true);
  });

  it.each([
    // A word nothing accounts for.
    "beans in chili sauce with pork rinds",
    "chili beans, moon style",
    "diced tomatoes with green chile and moonroot",
    "Monterey moon cheese",
    "mac and cheese premade lobster",
    "paprika (smoked moonwood)",
    "moon paprika, smoked",
    "paprika, smoked, mooned",
    "lemon pepper moon rub",
    // Bought meat and produce may be seasoned with anything.
    "1 premade chicken breast",
    "chicken breast, store-bought",
    "premade rice",
    "freshly prepared rice",
    "2 cups rice, freshly prepared",
    "1 cup couscous (well prepared)",
    "rice and prepared pesto, freshly prepared",
    "2 cups couscous, prepared",
    "mashed potatoes, premade",
    // Fresh ones, not a can.
    "3 tomatoes, whole",
    // Two foods, not one by another name.
    "salt, garlic",
    "salt, minced garlic",
    "lemon, pepper",
    "butter, peanut",
    // A blend or pepper that only a shared ending would name.
    "lemon and black pepper",
    "lemon or black pepper",
    "chili and black pepper",
    "chili and black beans",
    // Bare pepper.
    "pepper",
    "2 peppers",
    "pepper, to taste",
    "salt and peppers",
    "pepper (red)",
  ])("does not claim to know %s", (line) => {
    expect(parseIngredient(line).recognised).toBe(false);
  });

  // Ready-made, a plain food could hold anything.
  it.each(["premade", "freshly prepared", "chopped and store-bought"])(
    "only takes %s for foods that are always a made product",
    (sold) => {
      const known = FOODS.flatMap(({ id, name }) =>
        [`${sold} ${name}`, `${name}, ${sold}`, `${name} (${sold})`]
          .map((line) => parseIngredient(line))
          .filter(({ recognised }) => recognised)
          .map(() => id as FoodId),
      );

      expect(known).toContain("pesto");
      expect(known.filter((id) => !tagsOf(id).made)).toEqual([]);
    },
  );

  it.each([
    ["jalapeno or chili pepper", ["jalapeno", "chili-pepper"]],
    ["lemon and bell pepper", ["lemon", "bell-pepper"]],
    ["bell or chili pepper", ["bell-pepper", "chili-pepper"]],
    ["kidney or chili beans", ["kidney-beans", "chili-beans"]],
    ["salt and lemon pepper", ["salt", "lemon-pepper-seasoning"]],
    [
      "cajun or lemon pepper seasoning",
      ["cajun-seasoning", "lemon-pepper-seasoning"],
    ],
  ])("reads both foods in %s", (line, foods) => {
    const parsed = parseIngredient(line);

    expect(ids(parsed)).toEqual(foods);
    expect(parsed.recognised).toBe(true);
  });
});

describe("one amount in two units", () => {
  it.each([
    [
      "500g / 1 lb beef mince",
      quantity(500, "g"),
      quantity(1, "lb"),
      "ground-beef",
    ],
    [
      "500g/1lb ground beef",
      quantity(500, "g"),
      quantity(1, "lb"),
      "ground-beef",
    ],
    [
      "500 g / 1 lb ground beef",
      quantity(500, "g"),
      quantity(1, "lb"),
      "ground-beef",
    ],
    [
      "1 lb / 500g ground beef",
      quantity(1, "lb"),
      quantity(500, "g"),
      "ground-beef",
    ],
    [
      "500g | 1 lb ground beef",
      quantity(500, "g"),
      quantity(1, "lb"),
      "ground-beef",
    ],
    ["250ml / 1 cup milk", quantity(250, "ml"), quantity(1, "cup"), "milk"],
    [
      "1 cup / 250 ml chicken stock",
      quantity(1, "cup"),
      quantity(250, "ml"),
      "chicken-stock",
    ],
    [
      "8 fl. oz. / 240 ml milk",
      quantity(8, "fl-oz"),
      quantity(240, "ml"),
      "milk",
    ],
    [
      "60g / 1/4 cup butter",
      quantity(60, "g"),
      quantity(0.25, "cup"),
      "butter",
    ],
    ["60g / 4 tbsp butter", quantity(60, "g"), quantity(4, "tbsp"), "butter"],
    [
      "1 stick / 113g butter",
      quantity(1, "stick"),
      quantity(113, "g"),
      "butter",
    ],
    [
      "1 1/2 cups / 375 ml chicken broth",
      quantity(1.5, "cup"),
      quantity(375, "ml"),
      "chicken-broth",
    ],
    [
      "1½ cups/375ml chicken broth",
      quantity(1.5, "cup"),
      quantity(375, "ml"),
      "chicken-broth",
    ],
    [
      "1.5 kg / 3 lb chicken thighs",
      quantity(1.5, "kg"),
      quantity(3, "lb"),
      "chicken-thigh",
    ],
    [
      "1,000g / 2.2 lb ground beef",
      quantity(1000, "g"),
      quantity(2.2, "lb"),
      "ground-beef",
    ],
    [
      "600 - 800g / 1.2 - 1.6 lb chicken thighs",
      quantity(600, "g", 800),
      quantity(1.2, "lb", 1.6),
      "chicken-thigh",
    ],
    [
      "• about 500g / 1 lb beef mince",
      quantity(500, "g"),
      quantity(1, "lb"),
      "ground-beef",
    ],
    [
      "500g / about 1 lb beef mince",
      quantity(500, "g"),
      quantity(1, "lb"),
      "ground-beef",
    ],
  ])("reads both amounts in %s", (line, first, second, food) => {
    const parsed = parseIngredient(line);

    expect(parsed.raw).toBe(line);
    expect(parsed.quantity).toEqual(first);
    expect(parsed.size).toEqual(second);
    expect(ids(parsed)).toEqual([food]);
    expect(parsed.recognised).toBe(true);
  });

  it("reads the preparation after the food", () => {
    const parsed = parseIngredient("2 tbsp / 30g butter, melted");

    expect(parsed.preparation).toEqual(["melted"]);
    expect(parsed.recognised).toBe(true);
  });

  it("reads a choice of foods after the amounts", () => {
    const parsed = parseIngredient(
      "500g / 1lb ground beef or ground pork, browned",
    );

    expect(ids(parsed)).toEqual(["ground-beef", "ground-pork"]);
    expect(parsed.join).toBe("or");
    expect(parsed.size).toEqual(quantity(1, "lb"));
    // "browned" isn't a preparation word, with or without the slash.
    expect(parsed.unread).toEqual(["browned"]);
  });

  it.each([
    ["400g / 14oz can diced tomatoes", quantity(400, "g")],
    ["400g/14 oz cans diced tomatoes", quantity(400, "g")],
    ["14oz / 400g can diced tomatoes", quantity(14, "oz")],
    ["400g / 14 oz. pkg. diced tomatoes", quantity(400, "g")],
  ])("takes %s as a container of that size", (line, size) => {
    const parsed = parseIngredient(line);

    expect(parsed.quantity?.amount).toEqual(amount(1));
    expect(["can", "package"]).toContain(parsed.quantity?.unit);
    expect(parsed.size).toEqual(size);
    expect(ids(parsed)).toEqual(["diced-tomatoes"]);
    expect(parsed.recognised).toBe(true);
  });

  it.each([
    "1 cup/2 cups milk",
    "500g / 2 lb beef mince",
    "1 cup / 500 ml milk",
    "250g / 250g flour",
    "1 lb / 1 lbs ground beef",
    "1 stick / 1 cup butter",
    "600 - 800g / 1.5 lb chicken thighs",
    "400g / 28oz can diced tomatoes",
    "500g / 2 onions",
    "4 chicken thighs / 1 lb",
    "500g beef / 1 lb pork",
    "500g / 1 lb / 16 oz beef mince",
    "250ml / 1 cup plus 2 tbsp milk",
    "250ml / 1 cup (plus 2 tbsp) milk",
    "2 x 400g / 14oz cans diced tomatoes",
    "500g / 1 lb",
    "500g / 1 lb.",
    "salt / pepper",
    "1 tsp salt / pepper",
    "1 / 2 cup milk",
  ])("does not claim to know %s", (line) => {
    expect(parseIngredient(line).recognised).toBe(false);
  });

  it.each([
    ["1/2 cup milk", quantity(0.5, "cup"), "milk"],
    ["1 lb 80/20 ground beef", quantity(1, "lb"), "ground-beef"],
    ["80/20 ground beef", null, "ground-beef"],
  ])("leaves the slash in %s alone", (line, expected, food) => {
    const parsed = parseIngredient(line);

    expect(parsed.quantity).toEqual(expected);
    expect(parsed.size).toBeNull();
    expect(ids(parsed)).toEqual([food]);
  });

  it.each([
    ["500g beef mince", "ground-beef"],
    ["500g pork mince", "ground-pork"],
    ["500g chicken mince", "ground-chicken"],
    ["500g turkey mince", "ground-turkey"],
    ["500g lamb mince", "ground-lamb"],
    ["500g mince", null],
  ])("reads the food in %s", (line, food) => {
    expect(ids(parseIngredient(line))).toEqual([food]);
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

it.each([
  ["1 handful basil leaves", "basil"],
  ["a handful of parsley leaves", "parsley"],
  ["1 tbsp rosemary leaves", "rosemary"],
  ["1 glug oil", "oil"],
  ["1 can green curry paste", "green-curry-paste"],
  ["3 tbsp Thai yellow curry paste", "yellow-curry-paste"],
  ["1/2 cup Caesar dressing", "caesar-dressing"],
  ["1/4 cup Italian dressing", "italian-dressing"],
  ["2 tbsp blue cheese dressing", "blue-cheese-dressing"],
])("knows %j", (line, id) => {
  expect(parseIngredient(line)).toMatchObject({
    recognised: true,
    foods: [{ foodId: id }],
  });
});
