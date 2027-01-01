import { describe, expect, it } from "vitest";
import { screen } from "@/lib/allergy/screen";
import type { Allergen, Group } from "@/lib/allergy/tags";

const found = (text: string) =>
  new Set(screen(text).flatMap(({ tags }) => [...tags.has, ...tags.may]));

describe("screen", () => {
  it.each<[Allergen | Group, string]>([
    ["milk", "whey, casein, ghee, custard, paneer, queso, buttercream"],
    ["egg", "aioli, meringue, albumen, frittata, brioche, custard"],
    ["fish", "anchovies, surimi, roe, dashi, bonito, halibut, furikake"],
    ["shellfish", "prawns, krill, crawfish, calamari, octopus, langoustines"],
    ["tree-nut", "filberts, praline, marzipan, nougat, frangipane, gianduja"],
    ["peanut", "groundnuts, goobers, satay, peanutbutter, monkey nuts"],
    ["wheat", "seitan, semolina, farro, spelt, couscous, tempura, udon"],
    ["soy", "edamame, tofu, bean curd, natto, shoyu, soya"],
    ["sesame", "tahini, halva, zaatar, za'atar, baba ganoush, furikake"],
    ["gluten", "rye, barley, malt, malted, pumpernickel, seitan, farro, ale"],
    ["pork", "guanciale, capicola, mortadella, carnitas, andouille, spam"],
    ["beef", "pastrami, veal, oxtail, short ribs, tallow"],
    ["poultry", "schmaltz, quail, goose, cornish hen"],
    ["meat", "venison, bison, rabbit, meatballs, mutton"],
    ["alcohol", "rum, vodka, bourbon, marsala, sake, liqueur, stout, brandy"],
    [
      "milk",
      "buttered, milkfat, butterfat, romano, skyr, chevre, grilled cheese",
    ],
    [
      "milk",
      "nachos, scalloped potatoes, mac n cheese, beurre blanc, kraft singles",
    ],
    [
      "milk",
      "creamcheese, cream chese, icecream, chedder, cheder, yogert, yougurt",
    ],
    ["milk", "parmesian, mozzarela, ricota, buter, fetta, provalone"],
    [
      "egg",
      "eggwash, shakshuka, huevos, strata, hellmann's, mayonise, holandaise",
    ],
    [
      "fish",
      "codfish, saltfish, swai, basa, anchovie, anchovey, samon, nicoise",
    ],
    ["fish", "worstershire, worcester sauce, worchester sauce, lea & perrins"],
    ["shellfish", "shirmp, shimp, scollops, scalops, mussles, crab rangoon"],
    ["tree-nut", "amonds, allmonds, cashues, pistachos, pistacios, wallnuts"],
    ["tree-nut", "hazlenuts, pecons, macademia, almondy, rocky road"],
    ["peanut", "penuts, peanutts, reese's, reeses, snickers, nutter butters"],
    [
      "wheat",
      "floured, toast, wholewheat, shortcake, lavash, crostini, bruschetta",
    ],
    ["wheat", "panini, shake 'n bake, kit kats, twix, cheez-its, tabbouleh"],
    ["wheat", "cous cous, spagetti, fettucine, breadcrums, croisant, gnochi"],
    ["soy", "soysauce, beancurd, toufu, kikkoman, general tso"],
    ["sesame", "houmous, seasame, bibimbap, tahinni"],
    [
      "gluten",
      "cornflakes, corn flakes, rice krispies, guinness, marmite, ipa",
    ],
    [
      "milk",
      "mac 'n' cheese, jalape\u00f1o poppers, enchiladas, doritos, cheetos",
    ],
    ["wheat", "mac n cheese, crusty loaf, the crust, sliders, pb&j"],
    ["egg", "ceaser dressing"],
    ["milk", "mexican blend"],
  ])("knows other names for %s", (tag, names) => {
    for (const name of names.split(", ")) {
      expect([name, [...found(name)]]).toEqual([
        name,
        expect.arrayContaining([tag]),
      ]);
    }
  });

  it.each([
    "nutmeg and butternut squash",
    "eggplant, water chestnuts, buckwheat",
    "oyster mushrooms and butter lettuce",
    "cocoa butter, apple butter, butter beans",
    "rice milk, hemp milk",
    "ginger beer, root beer, ginger ale",
    "sherry vinegar, champagne vinegar",
    "glass noodles, zucchini noodles, rice vermicelli, corn flour",
    "Toast the seeds, roll it out and season to taste",
    "Check with a meat thermometer and lift with a fish spatula",
    "Spread on a cookie sheet with a butter knife",
    "sushi rice and swiss chard",
    "corn nuts, cream of rice, milk thistle, sunflower butter",
    "hen of the woods, chicken of the woods, beef tomatoes",
    "egg plant, nut meg",
    "fry the onions until crisp and fried",
    "wrap in foil, then wrap it tightly",
    "divide 1 1/2 and 1/2 teaspoons of salt",
    "an American classic",
  ])("finds nothing in %j", (text) => {
    expect([...found(text)]).toEqual([]);
  });

  it.each([
    ["PEANUTS!", "peanut"],
    ["Pea\u00adnut butter", "peanut"],
    ["'walnuts'", "tree-nut"],
    ["soy-sauce", "soy"],
    ["2eggs", "egg"],
    ["crème brûlée", "milk"],
    ["Worcestershire sauces", "fish"],
    ["green bean curd", "soy"],
    ["pb&j", "peanut"],
    ["shredded swiss", "milk"],
    ["chicken parm", "milk"],
    ["oatmeal", "gluten"],
    ["Miracle Whip", "egg"],
    ["ladyfingers", "wheat"],
    ["pinenuts", "tree-nut"],
    ["a slice of American", "milk"],
    ["2 American slices", "milk"],
    ["Hershey's bars", "milk"],
    ["Hershey Kisses", "milk"],
    ["Reddi-wip", "milk"],
    ["Redi Whip", "milk"],
    ["1/2 and 1/2", "milk"],
    ["½ & ½", "milk"],
    ["Into the wraps", "wheat"],
    ["in a wrap", "wheat"],
    ["dredged", "wheat"],
    ["cocktail sauce", "wheat"],
    ["a la mode", "milk"],
    ["ala mode", "milk"],
    ["Hersheys bars", "milk"],
    ["French-fried onions", "wheat"],
    ["crunchy onions", "wheat"],
    ["crispy fried shallots", "wheat"],
    ["onion straws", "wheat"],
    ["Soy.", "wheat"],
    ["cream of celery soup", "wheat"],
    ["potato salad", "egg"],
  ])("reads %j", (text, tag) => {
    expect(found(text)).toContain(tag);
  });

  it.each([
    ["one long word", "a".repeat(50_000)],
    ["spaces", `and${" ".repeat(50_000)}x`],
    ["hyphens", "a-".repeat(25_000)],
  ])("returns quickly for a lot of %s", (_, text) => {
    const started = performance.now();

    screen(text);

    expect(performance.now() - started).toBeLessThan(500);
  });

  it("takes the longest name, not the words inside it", () => {
    expect(found("peanut butter")).not.toContain("milk");
    expect(found("soya milk")).not.toContain("milk");
    expect(found("oyster crackers")).not.toContain("shellfish");
    expect(found("sweet cream butter")).toContain("milk");
  });
});
