// Looks for food in text the ingredient reader can't vouch for: unknown lines,
// titles, steps and notes. It matches whole words only, so "nut" isn't found in
// "nutmeg", and the longest name wins, so "peanut butter" isn't butter. Names
// come from the catalog, then from the word list below, for what isn't in it.

import type { FoodId } from "../ingredients/foods";
import { FOODS } from "../ingredients";
import { normalise } from "../ingredients/match";
import { expand, tagsOf, type Contents, type Tags } from "./tags";

// Each row is what the words mean: a catalog food, or tags, where {} is a name
// that only looks like an allergen. Plurals ending in s, es or ies are implied.
// prettier-ignore
const WORDS: [FoodId | Tags, string][] = [
  // Milk
  [{ has: ["milk"] }, "dairy, lactose, casein, caseinate, whey, curd, paneer, queso, queso fresco, queso oaxaca, cotija, mascarpone, neufchatel, velveeta, brie, camembert, gouda, havarti, muenster, manchego, emmental, emmentaler, gorgonzola, roquefort, stilton, asiago, fontina, colby, colby jack, pepper jack, jack cheese, burrata, bocconcini, halloumi, stracciatella, raclette, taleggio, boursin, port salut, kefir, labneh, labne, quark, swiss, marscapone, tzatziki, raita, lassi, crema, creme, leche, dulce de leche, khoya, malai, buttercream, butterscotch, milkshake, milk shake, latte, alfredo, mornay, yogourt, yoghourt, half n half, goat milk, goat yogurt"],
  [{ may: ["milk"] }, "caramel, buttery, cheesy, creamer, creamed, sherbet, frosting, icing, ganache, fudge, pistou, buffalo sauce, pizza sauce"],
  [{ has: ["milk"], may: ["egg", "tree-nut", "peanut"] }, "gelato"],
  [{ has: ["milk"], may: ["gluten"] }, "blue cheese"],
  [{ has: ["milk", "egg"] }, "custard, creme brulee, creme anglaise, creme caramel, flan, eggnog, hollandaise, bearnaise, lemon curd"],
  [{ has: ["milk", "egg"], may: ["wheat"] }, "cheesecake, tres leches"],
  [{ has: ["milk", "wheat"] }, "bechamel, white sauce"],
  [{ may: ["milk", "wheat"] }, "gratin, au gratin, cobbler, pot pie, wafer"],
  [{ may: ["milk", "egg"] }, "ranch, pudding, mousse, coleslaw"],
  [{ may: ["egg"] }, "potato salad, macaroni salad"],
  [{ has: ["milk", "wheat"], may: ["soy", "egg"] }, "cream of celery, cream of potato, cream of broccoli, cream of cheddar, cream of onion"],
  [{ may: ["milk", "wheat", "soy"] }, "condensed soup, canned soup"],
  [{ may: ["milk", "wheat"] }, "stroganoff"],
  ["parmesan", "parm, parmigiano, parmigiana, parmesean, parmasan"],
  ["mozzarella", "mozz, mozarella, mozzerella"],
  ["yogurt", "froyo, fro yo"],
  [{ has: ["milk", "beef"], may: ["wheat", "sesame"] }, "cheeseburger, cheesesteak"],

  // Egg
  [{ has: ["egg"] }, "albumen, albumin, aioli, mayonaise, meringue, remoulade, kewpie, pavlova, zabaglione, sabayon, egg wash, eggwhite, eggyolk, egg beater, marshmallow fluff"],
  [{ has: ["egg"], may: ["soy"] }, "miracle whip"],
  [{ has: ["egg"], may: ["milk", "fish"] }, "thousand island"],
  [{ has: ["egg", "wheat"], may: ["milk"] }, "ladyfinger, lady finger, swiss roll"],
  [{ has: ["egg"], may: ["milk"] }, "frittata, omelet, omelette, souffle"],
  [{ has: ["egg", "milk"], may: ["pork"] }, "carbonara"],
  [{ has: ["egg", "milk"], may: ["wheat", "pork"] }, "quiche, benedict"],
  [{ has: ["egg", "milk", "wheat"], may: ["alcohol"] }, "tiramisu"],
  [{ has: ["egg", "milk", "wheat"] }, "brioche"],
  [{ has: ["egg", "wheat"] }, "challah"],
  [{ has: ["wheat"], may: ["egg", "milk", "soy"] }, "french toast, pancake, waffle, crepe, flapjack, blintz, bisquick, donut, doughnut, churro"],
  [{ may: ["egg", "fish", "milk", "wheat"] }, "caesar, ceasar"],

  // Fish
  [{ has: ["fish"] }, "bonito, katsuobushi, halibut, haddock, pollock, pollack, flounder, sole, snapper, grouper, mahi, mahi mahi, trout, mackerel, herring, swordfish, catfish, bass, perch, walleye, whiting, hake, monkfish, branzino, barramundi, arctic char, whitefish, rockfish, sablefish, bluefish, milkfish, butterfish, redfish, kingfish, lingcod, mullet, pomfret, sturgeon, turbot, tilefish, orange roughy, escolar, opah, wahoo, amberjack, pompano, shark, marlin, yellowtail, hamachi, ahi, unagi, eel, smelt, sprat, pilchard, kipper, lox, gravlax, roe, caviar, tobiko, masago, ikura, bottarga, nam pla, nuoc mam, nuoc cham, fumet"],
  // So that "steak" isn't read as beef.
  [{ has: ["fish"] }, "fish steak, halibut steak, swordfish steak, marlin steak, shark steak, mahi steak, trout steak, cod steak, ahi steak"],
  ["salmon", "salmon steak"],
  ["worcestershire", "worchestershire"],
  [{ has: ["fish"], may: ["wheat"] }, "fish cake, fishcake"],
  [{ has: ["fish"], may: ["soy"] }, "dashi"],
  [{ has: ["fish"], may: ["wheat", "shellfish", "egg"] }, "krab"],
  [{ has: ["sesame"], may: ["fish", "shellfish", "egg", "soy"] }, "furikake"],

  // Shellfish
  [{ has: ["shellfish"] }, "shellfish, krill, crayfish, crawfish, crawdad, crawfish meat, langoustine, langostino, cockle, whelk, periwinkle, abalone, squid, calamari, octopus, cuttlefish, escargot, snail, conch, clamato, prawn cracker, shrimp cracker, belacan, terasi"],
  ["lobster", "lobster meat"],
  ["imitation-crab", "crab stick, crabstick"],
  [{ has: ["shellfish"], may: ["wheat", "egg"] }, "crabcake"],
  ["clam", "clam meat"],
  [{ has: ["shellfish"], may: ["fish"] }, "xo sauce"],
  [{ has: ["fish", "shellfish"] }, "seafood"],
  [{ may: ["shellfish"] }, "scampi"],
  [{ may: ["shellfish", "fish", "pork", "poultry", "wheat"] }, "gumbo, jambalaya, paella, cioppino, bouillabaisse"],
  [{ may: ["fish", "shellfish", "soy", "sesame"] }, "sushi, poke bowl, ceviche"],
  [{ may: ["shellfish", "fish", "wheat", "milk", "pork"] }, "chowder, bisque"],

  // Tree nuts
  ["hazelnut", "filbert"],
  ["soy-milk", "soya milk"],
  ["almond-milk", "almondmilk"],
  ["oat-milk", "oatmilk"],
  ["pine-nut", "pinenut"],
  ["oats", "oatmeal"],
  [{ has: ["tree-nut"] }, "praline, pignoli, pignolia, amaretti, orgeat, chestnut, beechnut, almondine, amandine, nut milk, nut meal, nut meat, nut oil, walnut milk, macadamia milk, hazelnut milk, pistachio milk, pecan milk"],
  [{ has: ["tree-nut"], may: ["peanut"] }, "nut butter"],
  [{ has: ["tree-nut"], may: ["milk"] }, "gianduja"],
  [{ has: ["tree-nut"], may: ["egg"] }, "marzipan"],
  [{ has: ["tree-nut", "egg"], may: ["milk", "wheat"] }, "frangipane, macaron"],
  [{ has: ["egg"], may: ["tree-nut", "peanut"] }, "nougat"],
  [{ has: ["egg"], may: ["tree-nut"] }, "macaroon"],
  [{ has: ["tree-nut", "wheat"], may: ["milk"] }, "baklava, romesco"],
  [{ has: ["tree-nut", "sesame"] }, "dukkah"],
  [{ may: ["tree-nut", "peanut", "milk", "soy"] }, "trail mix"],
  [{ may: ["tree-nut", "peanut", "wheat", "gluten", "milk"] }, "muesli"],
  [{ may: ["tree-nut", "peanut", "milk"] }, "korma"],
  [{ may: ["tree-nut", "peanut", "sesame", "wheat"] }, "mole"],
  [{ may: ["tree-nut", "egg"] }, "waldorf"],

  // Peanuts
  ["peanut", "groundnut, goober, goober pea, monkey nut, beer nut, arachis, peanutbutter, pb, pbj, pb2"],
  [{ has: ["peanut", "tree-nut"] }, "ground nut"],
  [{ has: ["peanut"], may: ["soy", "wheat"] }, "satay, kung pao"],
  [{ has: ["peanut"], may: ["soy", "egg"] }, "gado gado"],
  [{ may: ["peanut", "fish", "shellfish", "egg", "soy"] }, "pad thai"],

  // Wheat, and so gluten
  [{ has: ["wheat"] }, "semolina, durum, farro, spelt, einkorn, emmer, kamut, khorasan, freekeh, triticale, farina, cream of wheat, wheat germ, wheat bran, wheatberry, vital wheat gluten, seitan, matzo, matzah, matzoh, udon, lo mein, chow mein, yakisoba, soba, somen, vermicelli, linguine, linguini, rigatoni, fusilli, farfalle, rotini, tagliatelle, pappardelle, angel hair, capellini, bucatini, orecchiette, cavatappi, cavatelli, campanelle, gemelli, paccheri, ziti, manicotti, cannelloni, ditalini, conchiglie, pasta shell, jumbo shell, lasagna, lasagne, baguette, ciabatta, focaccia, sourdough, pretzel, phyllo, filo, graham, breading, breaded, empanada, calzone, stromboli, oyster cracker"],
  [{ has: ["wheat"], may: ["milk", "egg", "soy"] }, "pastry, puff pastry, tart shell, tart crust, pie shell, bun, bread roll, crescent roll, sandwich roll, hoagie, hoagie roll, sub roll, slider roll, slider bun, kaiser roll, flatbread, paratha, roti, chapati, chapatti, bao, biscuit, scone, croissant, gingerbread, shortbread, breadstick, bread stick, strudel, texas toast, slice toast, buttered toast, toast point, cake mix, ice cream cone, sugar cone, waffle cone"],
  [{ has: ["wheat"], may: ["milk", "soy"] }, "oreo, biscoff, speculoos, ritz, gingersnap"],
  [{ has: ["wheat", "sesame"] }, "everything bagel"],
  [{ has: ["wheat"], may: ["milk"] }, "pizza, pizza crust"],
  [{ has: ["wheat"], may: ["egg", "milk"] }, "tortellini, tortelloni, pierogi, pierogies"],
  [{ has: ["wheat"], may: ["egg", "soy", "pork", "shellfish"] }, "dumpling, wonton, gyoza, potsticker, pot sticker, egg roll, eggroll"],
  [{ has: ["wheat"], may: ["egg", "shellfish"] }, "tempura, katsu, schnitzel"],
  [{ has: ["milk"], may: ["wheat"] }, "shells and cheese, quesadilla"],
  [{ may: ["wheat"] }, "dough, crumb, sandwich, burrito, wraps, spring roll"],
  [{ may: ["wheat", "egg"] }, "batter, battered, fritter"],
  [{ may: ["wheat", "egg", "milk", "soy"] }, "cake, cupcake, muffin, english muffin, rolls, cornbread, corn bread, stuffing"],
  [{ may: ["wheat", "egg", "milk", "soy", "tree-nut", "peanut"] }, "cookie, brownie"],
  [{ may: ["wheat", "milk", "tree-nut"] }, "streusel"],
  [{ may: ["wheat", "milk"] }, "roux, gravy"],
  [{ may: ["wheat", "beef"] }, "burger"],
  [{ may: ["wheat", "soy", "egg", "milk"] }, "veggie burger, bean burger"],

  // Soy
  [{ has: ["soy"] }, "soy, soya, soya bean, soy protein, soy flour, soy yogurt, soy nut butter, bean curd, tofu steak, natto, yuba, okara, tvp, textured vegetable protein, liquid amino"],
  [{ has: ["soy", "wheat"] }, "shoyu, kecap manis, teriyaki"],
  [{ has: ["soy"], may: ["wheat", "gluten"] }, "doenjang, doubanjiang, black bean sauce"],
  [{ has: ["soy", "wheat"], may: ["fish"] }, "ponzu, tsuyu"],
  [{ may: ["soy", "wheat", "gluten"] }, "maggi"],
  [{ may: ["soy", "egg"] }, "lecithin"],

  // Soy, peanut and sesame by brand or style
  [{ may: ["soy", "peanut", "sesame"] }, "chili crisp, chili oil"],

  // Sesame
  [{ has: ["sesame"] }, "sesame, tahina, halva, halvah, benne, gomashio, gomasio, zaatar, za'atar, simit, baba ganoush, baba ghanoush, baba ghanouj"],
  [{ may: ["sesame", "wheat"] }, "falafel"],

  // Gluten without wheat
  [{ has: ["gluten"] }, "rye, rye flour, barley flour, malt, malted, malt vinegar"],
  [{ has: ["gluten"], may: ["wheat"] }, "gluten, pumpernickel"],
  [{ has: ["gluten", "milk"] }, "ovaltine"],
  [{ has: ["alcohol", "gluten"], may: ["wheat"] }, "ale, lager, stout, kvass"],
  [{ may: ["gluten", "wheat"] }, "oat flour"],

  // Pork
  [{ has: ["pork"] }, "guanciale, capicola, capocollo, coppa, gabagool, sopressata, soppressata, speck, jamon, chicharron, carnitas, porchetta, pernil, lechon, al pastor, fatback, crackling, andouille, liverwurst, spam, nduja, tasso, linguica, trotter, hamhock, tonkotsu, wild boar, pork steak, ham steak, back rib, baby back rib, spare rib, sparerib"],
  [{ has: ["pork"], may: ["tree-nut"] }, "mortadella"],
  [{ has: ["pork"], may: ["beef", "wheat", "milk"] }, "bratwurst, brat, scrapple, boudin"],
  [{ has: ["pork"], may: ["soy", "wheat"] }, "char siu"],
  ["gelatin", "gelatine, jello, jell o"],

  // Beef
  [{ has: ["beef"] }, "hamburger, pastrami, veal, oxtail, short rib, ribeye, rib eye, rib roast, prime rib, filet mignon, porterhouse, t bone, tri tip, london broil, bresaola, carne asada, chuck, ground chuck, ground round, ground sirloin, suet, tallow, bone marrow, marrow bone"],
  [{ has: ["beef"], may: ["wheat"] }, "demi glace"],
  [{ may: ["beef"] }, "au jus"],

  // Poultry
  [{ has: ["poultry"] }, "schmaltz, quail, goose, cornish hen, cornish game hen, game hen, hen, capon, pheasant, guinea fowl, foie gras, pollo, squab, turkey steak"],

  // Other meat, and meat that could be several
  [{ has: ["meat"] }, "meat, carne, venison, venison steak, bison, elk, rabbit, mutton, goat, lamb steak, tripe, sweetbread"],
  [{ has: ["meat"], may: ["pork", "beef", "poultry"] }, "ground meat, liver, bbq rib, barbecue rib, country style rib, st louis rib, rack of rib, lb rib, pound rib, sirloin, tenderloin, wiener, weiner, little smokie, hot link, bologna, baloney, barbacoa, birria"],
  [{ has: ["meat"], may: ["pork", "beef", "poultry", "milk", "wheat", "soy"] }, "deli meat, lunch meat, luncheon meat, cold cut, jerky"],
  [{ has: ["meat"], may: ["pork", "beef", "poultry", "egg", "wheat", "milk"] }, "meatball, meatloaf, meat loaf"],
  [{ has: ["meat"], may: ["pork", "beef", "milk"] }, "bolognese"],
  [{ may: ["meat", "beef", "wheat"] }, "gyro, shawarma, kebab, kabob"],
  [{ may: ["pork", "poultry"] }, "pate"],
  [{ may: ["meat", "alcohol"] }, "mincemeat"],
  [{ may: ["pork", "beef", "poultry"] }, "drippings"],
  [{ may: ["beef", "poultry", "fish"] }, "consomme, pho"],
  [{ may: ["beef", "poultry", "wheat", "gluten", "soy", "milk"] }, "bouillon"],

  // Alcohol
  [{ has: ["alcohol"] }, "wine, rice wine, cooking wine, port wine, cream sherry, madeira, marsala, vermouth, champagne, prosecco, sangria, sake, shaoxing, rum, vodka, gin, tequila, mezcal, whiskey, whisky, bourbon, scotch, brandy, cognac, armagnac, calvados, liqueur, liquor, hard cider, kirsch, absinthe, schnapps, triple sec, cointreau, grand marnier, campari, aperol, kahlua, limoncello, sambuca, ouzo, pernod, grappa"],
  [{ has: ["alcohol"], may: ["tree-nut"] }, "amaretto"],
  [{ has: ["alcohol", "milk"] }, "baileys, irish cream"],
  [{ may: ["alcohol"] }, "rum extract"],
  [{ may: ["alcohol", "milk"] }, "vodka sauce"],

  // Names that only look like something above
  ["vanilla", "bourbon vanilla"],
  ["french-fries", "waffle fries"],
  ["hot-dog", "hotdog"],
  // Kitchen things that steps name
  [{}, "meat thermometer, meat mallet, meat tenderizer, fish spatula, butter knife, bread knife, egg timer, cookie sheet, cookie cutter, cake pan, muffin tin, muffin pan, muffin cup, pizza pan, pizza stone, pizza cutter, pastry brush, pastry bag, dough hook"],
  [{}, "water chestnut, tiger nut, cocoa butter, apple butter, shea butter, butter bean, pumpkin butter, sunflower butter, sunflower seed butter, sun butter, creme of tartar, crab apple, rice milk, hemp milk, pea milk, flax milk, rice vermicelli, glass noodle, cellophane noodle, bean thread noodle, mung bean noodle, shirataki noodle, konjac noodle, kelp noodle, zucchini noodle, sweet potato noodle, rice cake, rice paper, lettuce wrap, corn flour, masa flour, chickpea flour, gram flour, potato flour, tapioca flour, cassava flour, sorghum flour, buckwheat flour, millet flour, teff flour, root beer, ginger beer, ginger ale, sherry vinegar, champagne vinegar, white wine vinegar, wine vinegar, scotch bonnet, cauliflower steak, portobello steak, steak seasoning, seafood seasoning, burger seasoning, pizza seasoning, coleslaw mix, sushi rice, sushi grade, rice paper roll, swiss chard"],
  [{ may: ["tree-nut"] }, "coconut flour, coconut meat, coconut butter"],
  [{ may: ["wheat", "soy", "fish"] }, "steak sauce"],
];

export type Find = {
  /** The name as it is listed. */
  name: string;
  food?: FoodId;
  tags: Contents;
};

/** The words of a name or a text, spelled the same way for both. */
export const wordsOf = (text: string) =>
  (normalise(text).match(/[\p{L}\p{N}%']+/gu) ?? [])
    .map((word) => word.replace(/^'+|'+$/g, "").replace(/'s$/, ""))
    .filter(Boolean);

const spell = (name: string) => wordsOf(name).join(" ");
const catalog = (id: FoodId) => ({ food: id, tags: tagsOf(id) });

// The catalog comes last, so it has the final say on its own names.
const NAMES = new Map<string, Omit<Find, "name">>([
  ...WORDS.flatMap(([meaning, names]) => {
    const entry =
      typeof meaning === "string"
        ? catalog(meaning)
        : { tags: expand(meaning) };
    return names.split(", ").map((name) => [spell(name), entry] as const);
  }),
  ...FOODS.flatMap((food) =>
    [food.name, food.plural, ...food.aliases]
      .filter((name) => name !== undefined)
      .map((name) => [spell(name), catalog(food.id as FoodId)] as const),
  ),
]);

const LONGEST = Math.max(...[...NAMES.keys()].map((n) => n.split(" ").length));

function lookUp(phrase: string): Find | undefined {
  for (const name of [
    phrase,
    phrase.replace(/s$/, ""),
    phrase.replace(/es$/, ""),
    phrase.replace(/ies$/, "y"),
  ]) {
    const entry = NAMES.get(name);
    if (entry) return { name, ...entry };
  }
}

/**
 * Every name in the text, except one wholly inside another. Two that only
 * overlap both count: "green bean curd" has green beans and bean curd.
 */
export function screen(text: string): Find[] {
  const words = wordsOf(text);
  const finds: Find[] = [];
  let covered = 0;
  for (let at = 0; at < words.length; at += 1) {
    const furthest = Math.min(words.length, at + LONGEST);
    for (let end = furthest; end > Math.max(at, covered); end -= 1) {
      const find = lookUp(words.slice(at, end).join(" "));
      if (find) {
        finds.push(find);
        covered = end;
        break;
      }
    }
  }
  return finds;
}
