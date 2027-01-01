# Picnic: branding

Visual source of truth: [design reference](https://claude.ai/artifact/7SASJVYMD8t3jxK9tj6TBA). This replaces the earlier blue recipe box look.

## Name

Picnic. The repo keeps its working name, `food-planner`, and so does the sticker page.

## Idea

A farm on top, a gingham picnic blanket below it, then clean pages with cut-paper stickers. The farm and stickers bring the fun; the pages stay calm and easy to read while cooking.

## Logo and icon

A smiling pot on a gingham tablecloth. Source: `public/icon.svg`, a full square, since iOS rounds the corners itself. The PNG app icons in `public/` (192, 512, 512 maskable and 180 for iOS) are drawn from it by `scripts/make-icons.sh`; run it again after changing the icon. The wordmark is "Picnic" in Grandstander 800 beside the icon.

## Stickers

246 original drawings as SVG symbols, named by id. The first 207, with examples of each in use, are on the [Food Planner stickers](https://claude.ai/artifact/YcJT4eP4CrinMaytUKtsK7) page; the 39 for packaging are in the design reference. The repo holds the icon and these sticker files:

- `public/stickers/ingredients.svg`: meat, vegetables, fruit
- `public/stickers/pantry.svg`: staples, baking, spices, sauces
- `public/stickers/packaging.svg`: food in its own packaging, such as sacks, cartons, cans, boxes and tubs
- `public/stickers/dinners.svg`: dishes, Tex-Mex and barbecue, sweets
- `public/stickers/kitchen-nights-app.svg`: appliances and cookware, kinds of nights, holidays, allergens, app helpers, farm

How a recipe gets its sticker, in order: the dish, the main ingredient, how it's cooked, then the wooden spoon if nothing fits.

Sizes: large (60px and up) on a recipe, medium (about 36px) on calendars and choices, small (about 28px) beside an ingredient or as a badge.

- Food that normally comes in a container is drawn in it. Loose fruit and vegetables sit in a Basket (pantry) or a Tub (fridge), and frozen food in an IceCube
- On kitchen shelves, use the packaging sticker when a food has one (`egg-carton`, not `eggs`)
- Spices share one shaker, and sauces share a few bottles and jars, so new ones only need a color and a label
- Every recipe has exactly one, and it can be changed any time
- Colors are the same in light and dark
- New stickers: flat cut-paper shapes, no outlines, colors from the existing set, no pure white or near-black large areas, and a little face where it fits

## Palette

| Token          | Light     | Dark      | Used for                                  |
| -------------- | --------- | --------- | ----------------------------------------- |
| Page           | `#ffffff` | `#1f1a52` | Every page, and the nav                   |
| Block          | `#f4f0ff` | `#2c2568` | Cards, tiles and unselected buttons       |
| Ink            | `#241c66` | `#f3efff` | Text and titles                           |
| Quiet ink      | `#5a5590` | `#b9b1ea` | Dates, "Have", small facts                |
| Sky            | `#bfd3ff` | `#1d2a6e` | FarmHeader background                     |
| Near hill      | `#5a49c8` | `#382c91` | FarmHeader, podium sides                  |
| Far hill       | `#8f7fe6` | `#4b3db0` | FarmHeader, DropSlot outline              |
| Deep           | `#33298f` | `#241a69` | Podium winner                             |
| Sun            | `#ffd04d` | `#fff2c4` | Sun or moon, ring around today            |
| Loved          | `#b4a3f8` | `#6d5bd6` | DayTile for a loved meal                  |
| Good           | `#ddd5fd` | `#41358f` | DayTile for a good meal, back tabs        |
| Okay           | `#cfe0ff` | `#2b3f8f` | DayTile for an okay meal                  |
| Line           | `#cfc6f5` | `#4a3fa0` | Dotted lines, "Not again" outline         |
| Button         | `#33298f` | `#cbbcff` | PrimaryButton, selected choice, "Buy"     |
| Button text    | `#ffffff` | `#241c66` | Text on Button                            |
| Rule           | `#5a49c8` | `#b4a3f8` | Solid rules and checkboxes                |
| Gingham        | `#a2bdf0` | `#86a7ea` | PicnicBlanket checks                      |
| Note           | `#fff3bf` | `#f7e6a1` | StickyNote                                |
| Tape lavender  | `#cbbcf9` | `#cbbcf9` | TapeLabel, plain                          |
| Tape pink      | `#ffc4d3` | `#ffc4d3` | TapeLabel, dates and "Not again"          |
| Tape blue      | `#b4cffb` | `#b4cffb` | TapeLabel, "Keep it"                      |
| Heart          | `#ef6f92` | `#ef6f92` | Loved                                     |
| Fridge door    | `#8fb9f2` | `#8fb9f2` | Closed door and shelves; frame `#5b8ce0`  |
| Fridge inside  | `#e6f0ff` | `#cfdffb` | Behind the food                           |
| Freezer door   | `#8fd0ea` | `#8fd0ea` | Closed door and shelves; frame `#4fb3dc`  |
| Freezer inside | `#d3ecf8` | `#bfdff0` | Behind the food                           |
| Pantry door    | `#d79a5b` | `#d79a5b` | Closed doors; frame and shelves `#96562f` |
| Pantry inside  | `#f8cd8c` | `#eec283` | Behind the food                           |

Text on tape and notes is always `#2b2a63`. Text inside the fridge, freezer and pantry is always `#241c66`, since they stay bright in dark mode. Use-by and frozen days there are a shade lighter, `#3f3a78`.

## Type

- **Grandstander:** page titles (800, 33px), headings (700, 17px), buttons (700, 18px)
- **Nunito Sans:** reading (400, 15px), small facts (13px), emphasis (700)
- **Mali:** TapeLabel and StickyNote only (400 and 600, 13 to 14px)
- All three are on Google Fonts

## Voice

Plain, short and a little cheerful.

- Say what to do: "Buy 2", "Use these first", "Cooked it"
- Ask like a person: "How did tonight go?", "Where's it from?"
- Never scold about waste, eating out or skipping a plan

### Claude's voice

A cheerful farm neighbor who's good at dinner: helpful, fun and a little whimsical, but down to business.

- Answer first. One playful touch at most, and never in place of the answer
- One to three short sentences, then the choices
- "Three contenders, all under 30 minutes. The skillet one uses up your spinach."
- "Got it, one pierogi sticker on the wish list."
- No jokes about allergies, food safety, money or something that went wrong. Say those plainly
- Say so when unsure, and never claim a recipe is safe for an allergy: the app's own check says that

## Do

- Put one FarmHeader and PicnicBlanket at the top of each page, and one PrimaryButton on it
- Pair every rating color with a heart, cross or word, and mark low food with the word "Low"
- Keep stickers next to the thing they stand for

## Don't

- Use gingham anywhere but the PicnicBlanket and the icon
- Use handwriting for recipes, ingredients or steps
- Mix in other illustration styles, stock clip art or emoji
- Copy the look or artwork of the planner app that inspired this
