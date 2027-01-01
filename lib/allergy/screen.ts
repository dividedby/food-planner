// Looks for food in words: ingredient lines, titles, steps and notes. It
// matches whole words only, so "nut" isn't found in "nutmeg", never runs a
// name past punctuation, and takes the longest name, so "peanut butter" isn't
// butter. Names come from the catalog, then from the word lists below, for what
// isn't in it.

import type { FoodId } from "../ingredients/foods";
import { FOODS } from "../ingredients";
import { normalise } from "../ingredients/match";
import { expand, tagsOf, type Contents, type Tags } from "./tags";

// Each row is what the words mean: a catalog food, or tags, where {} is a name
// that only looks like an allergen. Plurals ending in s, es or ies are implied.
// prettier-ignore
const WORDS: [FoodId | Tags, string][] = [
  // Other names and common misspellings of catalog foods
  ["butter", "buttered, buter, buttter"],
  ["buttermilk", "butter milk"],
  ["cheddar", "chedder, cheder, chedar"],
  ["cream-cheese", "creamcheese, cream chese"],
  ["feta", "fetta"],
  ["goat-cheese", "chevre"],
  ["ice-cream", "icecream"],
  ["mozzarella", "mozz, mozarella, mozzerella, mozzarela"],
  ["parmesan", "parm, parmigiano, parmigiana, parmesean, parmasan, parmisan, parmesian"],
  ["pecorino", "romano"],
  ["provolone", "provalone"],
  ["ricotta", "ricota, riccotta"],
  ["yogurt", "yogert, yougurt, yogourt, yoghourt, froyo, fro yo"],
  ["anchovy", "anchovie, anchovey, anchoive"],
  ["cod", "codfish, saltfish"],
  ["salmon", "salmon steak, samon, salomn"],
  ["worcestershire", "worchestershire, worstershire, worschestershire, worcester sauce, worchester sauce, lea and perrin"],
  ["clam", "clam meat"],
  ["lobster", "lobster meat, lobstar"],
  ["mussel", "mussle"],
  ["scallop", "scollop, scalop"],
  ["shrimp", "shirmp, shimp"],
  ["almond", "amond, allmond, almand"],
  ["almond-milk", "almondmilk"],
  ["cashew", "cashue, casew"],
  ["hazelnut", "filbert, hazlenut"],
  ["macadamia", "macademia, macadamian"],
  ["pecan", "pecon, peacan"],
  ["pine-nut", "pinenut"],
  ["pistachio", "pistacho, pistacio, pistaccio"],
  ["walnut", "wallnut, walnutt"],
  ["peanut", "groundnut, goober, goober pea, monkey nut, beer nut, arachis, penut, peanutt, peunut"],
  ["peanut-butter", "peanutbutter, penut butter, pb, pbj, pb2"],
  ["barley", "barley flour, malt, malted, malt vinegar"],
  ["breadcrumbs", "breadcrum, bread crum"],
  ["couscous", "cous cous"],
  ["fettuccine", "fettucine, fetuccine"],
  ["flour", "floured"],
  ["macaroni-and-cheese", "mac n cheese"],
  ["american-cheese", "slice of american, slices of american, slice american, slices american, american slice"],
  ["whipped-cream", "reddi wip, reddi whip, redi wip, redi whip, reddiwip, ready whip"],
  ["mexican-cheese-blend", "mexican blend"],
  ["gnocchi", "gnochi, nocchi"],
  ["oats", "oatmeal"],
  ["oat-milk", "oatmilk"],
  ["spaghetti", "spagetti, spagetthi"],
  ["soy-milk", "soya milk"],
  ["soy-sauce", "soysauce"],
  ["tofu", "toufu, beancurd"],
  ["hummus", "houmous"],
  ["sesame-seed", "seasame, sesamee"],
  ["tahini", "tahina, tahinni"],
  ["gelatin", "gelatine, jello, jell o"],

  // Plain foods that aren't in the catalog
  [{ has: ["milk"] }, "lactose, casein, caseinate, whey, curd, paneer, queso oaxaca, mascarpone, marscapone, neufchatel, brie, camembert, gouda, havarti, muenster, manchego, emmental, emmentaler, gorgonzola, roquefort, stilton, asiago, fontina, colby, jack cheese, burrata, bocconcini, halloumi, stracciatella, raclette, taleggio, port salut, swiss, kefir, labneh, labne, quark, skyr, crema, creme, leche, khoya, malai, beurre, milkfat, butterfat, goat milk, half n half"],
  [{ has: ["egg"] }, "albumen, albumin, eggwhite, eggyolk, egg wash, eggwash, egg beater, huevo"],
  [{ has: ["fish"] }, "halibut, haddock, pollock, pollack, flounder, sole, snapper, grouper, mahi, mahi mahi, trout, mackerel, herring, swordfish, catfish, bass, swai, basa, perch, walleye, whiting, hake, monkfish, branzino, barramundi, arctic char, whitefish, rockfish, sablefish, bluefish, milkfish, butterfish, redfish, kingfish, lingcod, mullet, pomfret, sturgeon, turbot, tilefish, orange roughy, escolar, opah, wahoo, amberjack, pompano, shark, marlin, yellowtail, hamachi, ahi, unagi, eel, smelt, sprat, pilchard, kipper, lox, gravlax, roe, caviar, tobiko, masago, ikura, bottarga, bonito, katsuobushi"],
  // So that "steak" isn't read as beef.
  [{ has: ["fish"] }, "fish steak, halibut steak, swordfish steak, marlin steak, shark steak, mahi steak, trout steak, cod steak, ahi steak"],
  [{ has: ["shellfish"] }, "shellfish, krill, crayfish, crawfish, crawdad, crawfish meat, langoustine, langostino, cockle, whelk, periwinkle, abalone, squid, calamari, calamri, octopus, cuttlefish, escargot, snail, conch, belacan, terasi"],
  [{ may: ["shellfish"] }, "muscles"],
  [{ has: ["tree-nut"] }, "pignoli, pignolia, chestnut, beechnut"],
  [{ has: ["peanut", "tree-nut"] }, "ground nut"],
  [{ has: ["wheat"] }, "semolina, durum, farro, spelt, einkorn, emmer, kamut, khorasan, freekeh, triticale, farina, wholewheat, cream of wheat, wheat germ, wheat bran, wheatberry, vital wheat gluten, matzo, matzah, matzoh, udon, soba, somen, vermicelli, linguine, linguini, rigatoni, fusilli, farfalle, rotini, tagliatelle, pappardelle, angel hair, capellini, bucatini, orecchiette, cavatappi, cavatelli, campanelle, gemelli, paccheri, ziti, manicotti, cannelloni, ditalini, conchiglie, pasta shell, jumbo shell, stuffed shell, bow tie, bowtie, elbows, lasagna sheet, lasagne sheet, spaetzle"],
  // On its own in a step, "soy" is soy sauce.
  [{ has: ["soy"], may: ["wheat"] }, "soy, soya"],
  [{ has: ["soy"] }, "soy bean, soya bean, soy protein, soy flour, soy lecithin, soy oil, soy nut, bean curd, natto, yuba, okara, tvp, textured vegetable protein"],
  [{ may: ["soy", "egg"] }, "lecithin"],
  [{ has: ["sesame"] }, "sesame, benne, gomasio"],
  [{ has: ["gluten"] }, "rye, rye flour"],
  [{ has: ["gluten"], may: ["wheat"] }, "gluten"],
  [{ may: ["gluten", "wheat"] }, "oat flour"],
  [{ has: ["pork"] }, "pork steak, ham steak, back rib, baby back rib, spare rib, sparerib, fatback, crackling, trotter, hamhock, wild boar"],
  [{ has: ["beef"] }, "veal, oxtail, short rib, ribeye, rib eye, rib roast, prime rib, filet mignon, porterhouse, t bone, tri tip, london broil, chuck, ground round, suet, tallow, bone marrow, marrow bone"],
  [{ has: ["poultry"] }, "schmaltz, quail, goose, cornish hen, cornish game hen, game hen, hen, capon, pheasant, guinea fowl, foie gras, pollo, squab, turkey steak"],
  [{ has: ["meat"] }, "venison, venison steak, bison, elk, rabbit, mutton, goat, lamb steak, tripe, sweetbread"],
  [{ has: ["meat"], may: ["pork", "beef", "poultry"] }, "liver, sirloin, tenderloin, bbq rib, barbecue rib, country style rib, louis rib, louis style rib, rack of rib, lb rib, pound rib"],
  [{ has: ["alcohol"] }, "wine, rice wine, cooking wine, port wine, cream sherry, madeira, marsala, vermouth, champagne, prosecco, sake, shaoxing, rum, vodka, gin, tequila, mezcal, whiskey, whisky, bourbon, scotch, brandy, cognac, armagnac, calvados, liquor, hard cider, kirsch, absinthe, schnapps, grappa, ouzo, pernod"],

  // Names that only look like something else
  ["vanilla", "bourbon vanilla"],
  ["french-fries", "waffle fries"],
  ["hot-dog", "hotdog"],
  ["nutmeg", "nut meg"],
  ["eggplant", "egg plant"],
  ["corn", "corn nut, popcorn"],
  ["cornmeal", "corn flour, masa, masa flour, masa harina, grits, polenta, hominy"],
  ["chickpea", "chickpea flour, gram flour, garbanzo flour"],
  ["mushroom", "hen of the woods, chicken of the woods"],
  ["tomato", "beef tomato, beefsteak tomato"],
  ["peach", "doughnut peach, donut peach"],
  ["pickle", "bread and butter pickle"],
  [{}, "water chestnut, tiger nut, cocoa butter, apple butter, shea butter, butter bean, pumpkin butter, sunflower butter, sunflower seed butter, sun butter, creme of tartar, cream of rice, crab apple, milk thistle, lady finger okra, rice milk, hemp milk, pea milk, flax milk, rice vermicelli, glass noodle, cellophane noodle, bean thread noodle, mung bean noodle, bean noodle, shirataki noodle, konjac noodle, kelp noodle, zucchini noodle, sweet potato noodle, rice cake, rice paper, rice paper roll, lettuce wrap, potato flour, tapioca flour, cassava flour, sorghum flour, buckwheat flour, millet flour, teff flour, root beer, ginger beer, ginger ale, sherry vinegar, champagne vinegar, white wine vinegar, wine vinegar, scotch bonnet, cauliflower steak, portobello steak, steak seasoning, seafood seasoning, burger seasoning, pizza seasoning, broccoli slaw, slaw mix, apple pie spice, sushi rice, sushi grade, swiss chard, cauliflower crust, speck of, chuck it, chocolate brown"],
  [{ may: ["tree-nut"] }, "coconut flour, coconut meat, coconut butter"],

  // Kitchen things that steps name
  [{}, "meat thermometer, meat mallet, meat tenderizer, meat grinder, meat fork, fish spatula, fish slice, fish tweezers, butter knife, butter dish, butter brush, butter paddle, bread knife, bread machine, bread maker, bread pan, bread box, bread board, pie server, pie tin, pie crimper, egg timer, egg cup, egg slicer, egg separator, nut milk bag, cheese grater, cheese knife, cheese cloth, waffle iron, waffle maker, pasta pot, pasta machine, pasta maker, pasta roller, pasta fork, pizza pan, pizza stone, pizza cutter, pizza peel, pizza oven, pie plate, pie pan, pie dish, pie weight, pastry brush, pastry bag, pastry cutter, pastry blender, dough hook, cookie sheet, cookie cutter, cookie scoop, cookie dough scoop, cookie press, cake pan, cake stand, cake tester, muffin tin, muffin pan, muffin cup, muffin liner, cupcake liner, ice cream scoop, ice cream maker, ice cream machine, ice cream spade, stock pot, steak knife, souffle dish, custard cup, gratin dish, crepe pan, omelette pan, omelet pan, sandwich press, burger press, wine glass, shot glass, tortilla press, tortilla warmer, garlic press, lemon squeezer, potato masher, potato ricer, dumpling press"],
];

// Dishes and products, which can hold more than their name says, so an allergy
// to any one food asks about them too.
// prettier-ignore
const DISHES: [Tags, string][] = [
  // Milk
  [{ has: ["milk"] }, "dairy, queso, cheez whiz, cheese whiz, artichoke dip, velveeta, boursin, colby jack, babybel, laughing cow, kraft single, philadelphia, tzatziki, raita, lassi, buttercream, butterscotch, milkshake, milk shake, root beer float, latte, alfredo, mornay, dulce de leche, goat yogurt, nachos, scalloped potato"],
  [{ may: ["milk"] }, "caramel, buttery, cheesy, creamer, creamed, sherbet, frosting, icing, ganache, fudge, pistou, buffalo sauce, pizza sauce, mashed potato, spinach dip, french onion dip, saag, tikka masala, shepherd pie"],
  [{ may: ["milk", "soy"] }, "cocoa mix"],
  [{ may: ["milk", "alcohol", "poultry"] }, "risotto"],
  [{ may: ["milk", "peanut", "tree-nut", "soy", "wheat"] }, "candy bar"],
  [{ has: ["milk"], may: ["egg", "tree-nut", "peanut"] }, "gelato"],
  [{ has: ["milk"] }, "blue cheese dressing"],
  [{ has: ["milk", "egg"] }, "custard, creme brulee, creme anglaise, creme caramel, flan, eggnog, hollandaise, holandaise, bearnaise, lemon curd"],
  [{ has: ["milk", "egg"], may: ["wheat"] }, "cheesecake, tres leches"],
  [{ has: ["milk", "wheat"] }, "bechamel, white sauce, grilled cheese"],
  [{ may: ["milk", "wheat"] }, "gratin, au gratin, cobbler, pot pie, wafer, stroganoff"],
  [{ may: ["milk", "egg"] }, "ranch, pudding, mousse, coleslaw, slaw, cole slaw"],
  [{ has: ["milk", "wheat"], may: ["soy", "egg"] }, "cream of celery, cream of potato, cream of broccoli, cream of cheddar, cream of onion"],
  [{ may: ["milk", "wheat", "soy"] }, "condensed soup, canned soup"],
  [{ has: ["milk", "beef"], may: ["wheat", "sesame"] }, "cheeseburger, cheesesteak"],
  [{ has: ["milk", "fish", "wheat"] }, "tuna melt"],
  [{ has: ["milk", "pork"], may: ["wheat", "egg"] }, "cordon bleu"],
  [{ has: ["milk", "wheat", "pork"], may: ["egg"] }, "croque monsieur, croque madame, monte cristo"],
  [{ has: ["milk"], may: ["wheat", "egg"] }, "key lime pie"],
  [{ has: ["milk"], may: ["wheat"] }, "shells and cheese, quesadilla"],
  [{ has: ["milk"], may: ["egg", "soy", "tree-nut", "peanut", "wheat"] }, "a la mode, ala mode, alamode"],
  [{ has: ["milk"], may: ["soy", "tree-nut", "peanut", "wheat"] }, "hershey bar, hersheys bar, hershey kiss, hersheys kiss, hershey miniature, hershey chocolate bar, hershey milk chocolate bar"],

  // Egg
  [{ has: ["egg"] }, "aioli, meringue, remoulade, pavlova, zabaglione, sabayon, marshmallow fluff, marshmallow creme, shakshuka"],
  [{ has: ["egg"], may: ["soy"] }, "mayonaise, mayonise, mayonase, kewpie, hellmann, miracle whip"],
  [{ has: ["egg"], may: ["milk", "fish"] }, "thousand island"],
  [{ has: ["egg"], may: ["fish", "soy"] }, "russian dressing, fry sauce, yum yum sauce"],
  [{ may: ["egg", "soy"] }, "honey mustard, special sauce, burger sauce, secret sauce, comeback sauce, white bbq sauce"],
  [{ may: ["egg", "soy", "wheat", "shellfish", "pork", "sesame"] }, "fried rice"],
  [{ has: ["egg", "wheat"], may: ["poultry"] }, "matzo ball, matzah ball, matzoh ball"],
  [{ may: ["egg"] }, "potato salad, macaroni salad"],
  [{ has: ["egg"], may: ["milk"] }, "frittata, omelet, omelette, souffle"],
  [{ has: ["egg", "milk"], may: ["pork"] }, "carbonara"],
  [{ has: ["egg", "milk"], may: ["wheat", "pork"] }, "quiche, benedict"],
  [{ has: ["egg", "milk", "wheat"] }, "brioche, strata, dutch baby, popover, yorkshire pudding"],
  [{ has: ["egg", "milk", "wheat"], may: ["alcohol"] }, "tiramisu"],
  [{ has: ["egg", "milk", "wheat", "pork"] }, "toad in the hole"],
  [{ has: ["egg", "wheat"] }, "challah"],
  [{ has: ["egg", "wheat", "pork"] }, "scotch egg"],
  [{ has: ["egg", "wheat"], may: ["milk"] }, "ladyfinger, lady finger, swiss roll"],
  [{ has: ["wheat"], may: ["egg", "milk", "soy"] }, "french toast, pancake, waffle, crepe, flapjack, blintz, bisquick, donut, doughnut, churro"],
  [{ may: ["egg", "fish", "milk", "wheat"] }, "caesar, ceasar, ceaser, green goddess"],

  // Fish and shellfish
  [{ has: ["fish"] }, "nam pla, nuoc mam, nuoc cham, fumet, nicoise"],
  [{ has: ["fish"], may: ["wheat"] }, "fish cake, fishcake, fish and chips"],
  [{ has: ["fish"], may: ["soy"] }, "dashi"],
  [{ has: ["fish"], may: ["wheat", "shellfish", "egg"] }, "krab, crab stick, crabstick"],
  [{ has: ["shellfish"] }, "clamato, prawn cracker, shrimp cracker, surf and turf"],
  [{ has: ["shellfish"], may: ["wheat", "egg"] }, "crabcake"],
  [{ has: ["shellfish", "wheat"], may: ["milk", "egg"] }, "crab rangoon"],
  [{ has: ["shellfish"], may: ["fish"] }, "xo sauce"],
  [{ has: ["fish", "shellfish"] }, "seafood, fruits de mer"],
  [{ may: ["shellfish"] }, "scampi"],
  [{ may: ["shellfish", "fish", "pork", "poultry", "wheat"] }, "gumbo, jambalaya, paella, cioppino, bouillabaisse"],
  [{ may: ["fish", "shellfish", "soy", "sesame"] }, "sushi, poke bowl, ceviche"],
  [{ may: ["shellfish", "fish", "wheat", "milk", "pork"] }, "chowder, bisque"],

  // Nuts
  [{ has: ["tree-nut"] }, "frangelico, praline, amaretti, orgeat, almondine, amandine, almondy, nut milk, nut meal, nut meat, nut oil, walnut milk, macadamia milk, hazelnut milk, pistachio milk, pecan milk"],
  [{ has: ["tree-nut"], may: ["peanut"] }, "nut butter"],
  [{ has: ["tree-nut"], may: ["milk"] }, "gianduja"],
  [{ has: ["tree-nut"], may: ["egg"] }, "marzipan"],
  [{ has: ["tree-nut"], may: ["milk", "peanut"] }, "rocky road, turtle bar"],
  [{ has: ["tree-nut", "egg"], may: ["milk", "wheat"] }, "frangipane, macaron"],
  [{ has: ["wheat"], may: ["tree-nut", "egg", "milk"] }, "biscotti, biscotto"],
  [{ has: ["tree-nut", "egg", "wheat"], may: ["milk"] }, "pecan pie"],
  [{ has: ["egg"], may: ["tree-nut", "peanut"] }, "nougat"],
  [{ has: ["egg"], may: ["tree-nut"] }, "macaroon"],
  [{ has: ["tree-nut", "wheat"], may: ["milk"] }, "baklava, romesco"],
  [{ has: ["tree-nut", "sesame"] }, "dukkah"],
  [{ may: ["tree-nut"] }, "cream of coconut"],
  [{ may: ["tree-nut", "milk"] }, "coconut yogurt, coconut ice cream"],
  [{ may: ["tree-nut", "peanut", "milk", "soy"] }, "trail mix"],
  [{ may: ["tree-nut", "peanut", "wheat", "gluten", "milk"] }, "muesli"],
  [{ may: ["tree-nut", "peanut", "milk"] }, "korma"],
  [{ may: ["tree-nut", "peanut", "sesame", "wheat"] }, "mole"],
  [{ may: ["tree-nut", "egg"] }, "waldorf"],
  [{ has: ["peanut"], may: ["soy", "wheat"] }, "satay, kung pao"],
  [{ has: ["peanut"], may: ["soy", "egg"] }, "gado gado"],
  [{ has: ["peanut"], may: ["milk", "soy", "wheat", "tree-nut"] }, "reese, snickers, nutter butter, butterfinger"],
  [{ has: ["milk"], may: ["peanut", "soy", "tree-nut"] }, "m and m"],
  [{ may: ["peanut", "fish", "shellfish", "egg", "soy"] }, "pad thai"],
  [{ may: ["peanut", "sesame", "soy", "wheat"] }, "dan dan"],

  // Wheat, and so gluten
  [{ has: ["wheat"] }, "seitan, lo mein, chow mein, yakisoba, ciabatta, focaccia, sourdough, pretzel, phyllo, filo, graham, breading, breaded, samosa, lumpia, empanada, calzone, stromboli, oyster cracker, lavash, crostini, bruschetta, panzanella, panini, tabbouleh, tabouli, po boy, poboy, shake n bake, triscuit, wheat thin"],
  [{ has: ["wheat"], may: ["milk", "egg", "soy", "sesame"] }, "toast, texas toast, slice toast, buttered toast, toast point, bun, bread roll, toasted roll, crusty roll, warm roll, soft roll, split roll, french roll, hawaiian roll, potato roll, onion roll, hero roll, dinner roll, sub sandwich, garlic knot, crescent roll, sandwich roll, hoagie, hoagie roll, sub roll, slider roll, slider bun, crescents, kaiser roll, flatbread, bagette"],
  [{ has: ["wheat"], may: ["milk", "egg", "soy"] }, "pastry, puff pastry, tart shell, tart crust, pie shell, paratha, roti, chapati, chapatti, bao, biscuit, scone, croissant, croisant, gingerbread, shortbread, shortcake, breadstick, bread stick, strudel, cake mix, ice cream cone, sugar cone, waffle cone, apple pie, pumpkin pie, wellington"],
  [{ has: ["wheat", "milk"], may: ["soy", "peanut", "egg"] }, "kit kat, twix, cheez it"],
  [{ has: ["wheat"], may: ["milk", "soy"] }, "oreo, biscoff, speculoos, ritz, gingersnap, ginger snap"],
  [{ has: ["wheat", "sesame"] }, "everything bagel"],
  [{ has: ["wheat"], may: ["milk"] }, "pizza, pizza crust"],
  [{ has: ["wheat"], may: ["egg", "milk", "soy"] }, "baking spray, hush puppy, hushpuppy"],
  [{ has: ["wheat"], may: ["egg", "milk", "pork", "beef"] }, "corn dog, corndog, pigs in a blanket, pigs in blankets"],
  [{ has: ["wheat"], may: ["milk", "egg", "pork", "beef"] }, "lasagna, lasagne"],
  [{ may: ["wheat", "milk"] }, "taquito, chimichanga"],
  [{ may: ["wheat", "egg", "milk"] }, "pie, a tart, each tart, tarts, turnover"],
  [{ has: ["wheat"], may: ["egg", "milk"] }, "tortellini, tortelloni, pierogi, pierogies"],
  [{ has: ["wheat"], may: ["egg", "soy", "pork", "shellfish"] }, "dumpling, wonton, gyoza, potsticker, pot sticker, egg roll, eggroll"],
  [{ has: ["wheat"], may: ["egg", "shellfish"] }, "tempura, katsu, schnitzel"],
  [{ has: ["wheat"], may: ["egg"] }, "mac salad"],
  [{ has: ["wheat", "meat"], may: ["beef", "pork", "milk"] }, "spag bol"],
  [{ has: ["meat"], may: ["wheat"] }, "sloppy joe"],
  [{ has: ["beef", "wheat"], may: ["egg", "milk"] }, "chicken fried steak"],
  [{ may: ["wheat"] }, "dough, crumb, sandwich, burrito, wraps, spring roll, rice pasta, chickpea pasta, lentil pasta, corn pasta"],
  [{ may: ["wheat", "soy", "sesame"] }, "rice cracker"],
  // "a wrap" and "a roll" are the food: "wrap in foil" is something to do.
  [{ may: ["wheat"] }, "a sub, the sub, the crumble, a wrap, the wrap, each wrap, dredge, dredged, dredging"],
  [{ may: ["wheat", "egg"] }, "batter, battered, fritter"],
  [{ may: ["wheat", "egg", "milk", "soy"] }, "cake, cupcake, muffin, rolls, a roll, the roll, each roll, cornbread, corn bread, stuffing, blondie, snickerdoodle"],
  [{ may: ["wheat", "egg", "milk", "soy", "tree-nut", "peanut"] }, "cookie, brownie"],
  [{ may: ["wheat", "milk", "tree-nut"] }, "streusel, apple crumble, fruit crumble, berry crumble, rhubarb crumble, crumble topping, apple crisp, fruit crisp"],
  [{ may: ["wheat", "milk"] }, "roux, gravy"],
  [{ may: ["wheat", "beef"] }, "burger"],
  [{ may: ["wheat", "soy", "egg", "milk"] }, "veggie burger, bean burger"],
  [{ may: ["wheat", "gluten"] }, "cornflake, corn flake, cheerio"],
  [{ may: ["gluten"] }, "rice krispie"],
  [{ has: ["gluten"], may: ["wheat"] }, "pumpernickel, marmite, vegemite"],
  [{ has: ["gluten", "milk"] }, "ovaltine"],

  // Soy and sesame
  [{ has: ["soy"] }, "soy yogurt, soy nut butter, soy butter, tofu steak, liquid amino, bragg"],
  [{ has: ["soy", "wheat"] }, "shoyu, kecap manis, teriyaki, kikkoman"],
  [{ has: ["soy"], may: ["wheat", "gluten"] }, "doenjang, doubanjiang, black bean sauce"],
  [{ has: ["soy", "wheat"], may: ["fish"] }, "ponzu, tsuyu"],
  [{ has: ["beef", "soy"], may: ["wheat", "sesame"] }, "bulgogi"],
  [{ has: ["soy"], may: ["wheat", "sesame", "fish", "shellfish"] }, "general tso, stir fry sauce, pad see ew"],
  [{ may: ["soy", "wheat", "gluten"] }, "maggi"],
  [{ may: ["wheat", "soy", "fish"] }, "steak sauce"],
  [{ may: ["wheat", "gluten", "soy", "fish"] }, "cocktail sauce"],
  [{ has: ["sesame"] }, "halva, halvah, gomashio, zaatar, za'atar, simit, baba ganoush, baba ghanoush, baba ghanouj"],
  [{ has: ["sesame"], may: ["soy", "egg"] }, "bibimbap"],
  [{ has: ["sesame"], may: ["fish", "shellfish", "egg", "soy"] }, "furikake"],
  [{ may: ["sesame", "wheat"] }, "falafel"],

  // Meat
  [{ has: ["pork"] }, "guanciale, capicola, capocollo, coppa, gabagool, sopressata, soppressata, speck, jamon, chicharron, carnitas, porchetta, pernil, lechon, al pastor, andouille, liverwurst, spam, nduja, tasso, linguica, tonkotsu"],
  [{ has: ["pork"], may: ["tree-nut"] }, "mortadella"],
  [{ has: ["pork"], may: ["beef", "wheat", "milk"] }, "bratwurst, brat, scrapple, boudin"],
  [{ has: ["pork"], may: ["soy", "wheat"] }, "char siu"],
  [{ has: ["beef"] }, "hamburger, pastrami, bresaola, carne asada, swiss steak"],
  [{ has: ["beef"], may: ["wheat"] }, "demi glace"],
  [{ may: ["beef"] }, "au jus"],
  [{ has: ["poultry"], may: ["milk"] }, "buffalo wing"],
  [{ has: ["meat"] }, "meat, carne"],
  [{ has: ["meat"], may: ["pork", "beef", "poultry"] }, "ground meat, wiener, weiner, little smokie, hot link, bologna, baloney, barbacoa, birria"],
  [{ has: ["meat"], may: ["pork", "beef", "poultry", "milk", "wheat", "soy"] }, "deli meat, lunch meat, luncheon meat, cold cut, jerky"],
  [{ has: ["meat"], may: ["pork", "beef", "poultry", "egg", "wheat", "milk"] }, "meatball, meatloaf, meat loaf"],
  [{ has: ["meat"], may: ["pork", "beef", "milk"] }, "bolognese"],
  [{ may: ["meat", "beef", "wheat"] }, "gyro, shawarma, kebab, kabob"],
  [{ may: ["pork", "poultry"] }, "pate"],
  [{ may: ["pork", "beef", "poultry"] }, "drippings"],
  [{ may: ["beef", "poultry", "fish"] }, "consomme, pho"],
  [{ may: ["beef", "poultry", "wheat", "gluten", "soy", "milk"] }, "bouillon"],

  // Bought French fried onions are floured. Home-fried ones may be.
  [{ has: ["wheat"], may: ["soy"] }, "french fried onion"],
  [{ may: ["wheat"] }, "fried onion, crispy onion, crunchy onion, onion straw"],
  [{ may: ["wheat"] }, "fried shallot, crispy shallot"],
  [{ has: ["peanut", "wheat"], may: ["soy", "milk", "tree-nut"] }, "pb and j"],
  [{ has: ["wheat"] }, "crusty loaf"],
  [{ may: ["wheat"] }, "crust"],
  [{ may: ["wheat", "beef"] }, "slider"],
  [{ has: ["milk"], may: ["wheat"] }, "jalapeno popper"],
  [{ may: ["milk", "wheat"] }, "enchilada"],
  [{ may: ["milk", "wheat"] }, "dorito, cheeto"],

  // Drinks
  [{ has: ["alcohol", "gluten"], may: ["wheat"] }, "ale, lager, stout, kvass, guinness, ipa, pilsner"],
  [{ has: ["alcohol"] }, "sangria, liqueur, triple sec, cointreau, grand marnier, campari, aperol, kahlua, limoncello, sambuca"],
  [{ has: ["alcohol"], may: ["tree-nut"] }, "amaretto"],
  [{ has: ["alcohol", "milk"] }, "baileys, irish cream"],
  [{ may: ["alcohol"] }, "rum extract"],
  [{ may: ["alcohol", "milk"] }, "vodka sauce"],
  [{ may: ["meat", "alcohol"] }, "mincemeat"],
];

// The food a dish's name gives away, so a rule for that food still finds it.
// prettier-ignore
const DISH_FOODS: [FoodId, string][] = [
  ["apple", "apple pie, apple crisp, apple crumble"],
  ["bean", "bean burger"],
  ["black-beans", "black bean sauce"],
  ["blue-cheese", "blue cheese dressing"],
  ["broccoli", "cream of broccoli"],
  ["celery", "cream of celery"],
  ["cabbage", "coleslaw, cole slaw"],
  ["cheddar", "cream of cheddar"],
  ["chickpea", "chickpea pasta"],
  ["coconut", "cream of coconut, coconut yogurt, coconut ice cream"],
  ["corn", "cornbread, corn bread, corn pasta, cornflake, corn flake, corn dog, corndog"],
  ["crab", "crab rangoon, crabcake"],
  ["garlic", "garlic knot"],
  ["hazelnut", "hazelnut milk"],
  ["honey", "honey mustard"],
  ["lemon", "lemon curd"],
  ["lentil", "lentil pasta"],
  ["lime", "key lime pie"],
  ["macadamia", "macadamia milk"],
  ["onion", "french onion dip, cream of onion, french fried onion, fried onion, crispy onion, crunchy onion, onion straw"],
  ["pecan", "pecan pie, pecan milk"],
  ["pistachio", "pistachio milk"],
  ["potato", "scalloped potato, mashed potato, potato salad, cream of potato"],
  ["pumpkin", "pumpkin pie"],
  ["rice", "rice pasta, rice cracker, fried rice"],
  ["shallot", "fried shallot, crispy shallot"],
  ["shrimp", "shrimp cracker, prawn cracker"],
  ["spinach", "spinach dip"],
  ["tofu", "tofu steak"],
  ["tuna", "tuna melt"],
  ["walnut", "walnut milk"],
];
const dishFood = new Map(
  DISH_FOODS.flatMap(([food, names]) =>
    names.split(", ").map((name) => [name, food] as const),
  ),
);

// A name never runs past these: "potato, flour" isn't potato flour. A hyphen
// breaks only with a space beside it.
const BREAK =
  /[,;:!?()[\]{}/|\n\r•·…，、。；：\u2012-\u2015]|\.(?!\d)|--|(?<=\s)-|-(?=\s)/u;

const REWRITES: [RegExp, string][] = [
  [/half\/half/gi, "half and half"],
  // Not "1 1/2 and 1/2 teaspoons", which are two amounts.
  [
    /(?<![\d/] ?)(?:1\/2|½)[- ]?(?:and|&|n)[- ]?(?:1\/2|½)(?![\d/])/gi,
    "half and half",
  ],
];

// A verb opens its clause, so "take the fish out" still has fish.
const VERB = String.raw`(^\s*|\b(?:and|then|to|lightly|briefly|gently)\s+)`;
const verb = (words: string) => new RegExp(VERB + words, "giu");

// Words that name a food, but here are a size or something to do. The first
// group is what comes before, and stays.
const NOT_FOOD = [
  // "egg-sized", and "walnut size balls"
  /(^|[^\p{L}])\p{L}+(?:[- ]sized\b|-size\b| size(?=\s+(?:balls?|pieces?|rounds?|mounds?|portions?|chunks?)\b|\s*$))/giu,
  /(\b(?:size of|as (?:big|large|small) as) )(?:an? )?(?:(?:small|medium|large|big|whole|english) ){0,2}\p{L}+/giu,
  verb(String.raw`fish(?=\s+out\b)`),
  verb(
    String.raw`cream(?=\s+(?:together|(?:the|your|softened)\s+(?:softened\s+)?(?:butter|sugar|shortening|margarine)|(?:butter|shortening)\s+(?:and|with)\s+(?:the\s+)?(?:\p{L}+\s+)?sugar)\b)`,
  ),
  verb(
    String.raw`toast(?=\s+(?:\d|(?:the|them|it|these|your|until|briefly|lightly|gently|in|cumin|sesame|spices|seeds|nuts|pine|pecans|walnuts|almonds|coconut|coriander|fennel|rice|quinoa|oats)\b|for\s+(?:\d|about|a\s+(?:few|minute)|one|two|three)))`,
  ),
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
  ...[
    ...WORDS,
    ...DISHES.map(([tags, names]) => [{ ...tags, made: true }, names] as const),
  ].flatMap(([meaning, names]) => {
    const entry =
      typeof meaning === "string"
        ? catalog(meaning)
        : { tags: expand(meaning) };
    return names
      .split(", ")
      .map(
        (name) =>
          [spell(name), { food: dishFood.get(name), ...entry }] as const,
      );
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
 * Every name in one clause, except one wholly inside another. Two that only
 * overlap both count: "green bean curd" has green beans and bean curd.
 */
function scan(words: string[]): Find[] {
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

export function screen(text: string): Find[] {
  const spelled = REWRITES.reduce(
    (result, [from, to]) => result.replace(from, to),
    text,
  );
  return spelled
    .split(BREAK)
    .flatMap((clause) =>
      scan(
        wordsOf(
          NOT_FOOD.reduce(
            (result, words) => result.replace(words, "$1"),
            clause,
          ),
        ),
      ),
    );
}
