# Picnic: design

Visual source of truth: [design reference](https://claude.ai/artifact/7SASJVYMD8t3jxK9tj6TBA). Component names below match it, though it still shows the working name, Food Planner. Terms are in [CONTEXT.md](../CONTEXT.md) and decisions in [adr/](adr/). Where this file and the reference differ on behavior, this file wins.

## Goals

- Plan each day of the week from what's in the kitchen or a few things from the store
- Waste less, use everything bought, eat a better variety
- Easy recipes, typically 2-4 servings
- Remember what we ate and liked, and get better at planning for us
- Be fun to open

## Scope

- **v1:** recipe import by website, photo, PDF, typing and chat; recipe source; fridge, pantry and freezer; kitchen gear; weekly dinner plan; month calendar; moving meals; "How did tonight go?"; ratings, notes and changes; "our version"; real cooking time; stickers; in-app shopping list; setup flow; Delish links and saving one at a time; thaw notes; holiday farm scenes; backup
- **v1.1:** online recipe finding on the trusted sites, Stats, learning, busy nights, repeats. Most of these need some history first
- **v1.2:** H-E-B plug-in, other prep reminders, leftover servings, Claude drawing missing stickers
- **Later:** other stores (Kroger, Instacart)
- **Not planned until Delish's terms are read:** storing a signed-in Delish session (ADR 0007)

## Screens and flows

Every page has a FarmHeader and PicnicBlanket on top and BottomNav below: Plan, Recipes, Kitchen, List, Stats.

### Month (Plan)

DayTiles for the whole month. Past days are colored by rating, with a heart for loved and a cross for not again. Future days show what's planned. A small badge sticker marks a special night, such as busy (v1.1), date night, birthday or from the freezer. Today has the Sun ring, and tonight's meal is below. Tapping a day opens it.

### Week (Plan)

A NightCard for each night, Monday to Sunday, plus a StickyNote for thaw notes. Pick up a NightCard and a DropSlot shows where it lands. Dropping on a planned night swaps the two; a locked night has to be unlocked first. "Move to" does the same without dragging.

"Draft our week" asks Claude for a draft, which fills only open, unlocked nights and becomes the plan once accepted. If there aren't enough saved recipes that fit, nights stay open. A long recipe shows "Start by 3:00", counted back from the household's dinner time.

"How did tonight go?" has four ChoiceTiles: Made it, Made something else, Ate out, Had leftovers. Made it is the same action as "Cooked it" on a recipe: it opens Rate a meal and suggests what's now low or out. If we cooked something other than the plan, the displaced dinner is offered the next open night, or dropped.

Month and Week are two folder tabs under the PicnicBlanket, like the ones on a FolderCard. Plan opens on Week. The Month grid starts on Monday too; the reference shows Sunday.

### Rate a meal

One shared rating (Not again, Okay, Good, Loved it, shown as one to four hearts), whether it was as easy as it said, what we changed with "Keep it" or "Not again" on each change, how long it took us, and notes. Nothing is required.

### Recipe

A FolderCard with two tabs, Our version and Original. Title, facts, where it's from, ingredients as RuledRows with StateChips, then the steps. PrimaryButton: "Cooked it". Changes marked "Keep it" become Our version; the original is never overwritten.

### New recipe

Where it's from (website link, book, person or another site) with details such as the page number, and sources used before. Then photo or PDF, type it or tell Claude, and a sticker. Recipe photos stay with the recipe.

### Kitchen

A FolderCard with tabs for Use soon, Fridge, Pantry and Freezer (the reference doesn't show Freezer). Each item is a Jar with the food's sticker on it, and its word or use-by day. The fill shows the level. A Freezer Jar shows its amount and the day it was frozen instead. Any Jar has "Freeze some". PrimaryButton: "Snap a photo or tell Claude".

### Kitchen gear

In setup and settings. Each appliance or pan is A lot, Sometimes, Ask first or Don't have. Skipping it assumes an oven, a stovetop and basic pans, and treats all other gear as Ask first.

### Stats (v1.1)

Until v1.1, the Stats tab says what it will show once there's some history. A Podium of what we make most, meals we loved but haven't had in a while, recipes that were harder than they looked, and what the app has learned.

### Not mocked yet

These four get mocked in the design reference and reviewed once before they're built.

- **Recipes:** browse and filter by category, source and rating
- **List:** what the week needs that isn't in the kitchen, with the total and the dinners it's for ("Limes: 4, for fajitas and soup"). Amounts that don't add up are listed side by side ("1 can + 2 cups"). Checking an item off adds it to the kitchen, with a skippable offer to freeze the extra ("Tuesday needs 2. Freeze 4?")
- **Setup:** household and servings, allergies and foods to avoid, preferences, kitchen gear, recipe sites, pantry and fridge, add recipes. Nothing is required, and all of it can be changed later in Settings. An "allergies not set" reminder stays until it's answered
- **Settings:** everything from setup, plus dinner time, this month's Claude spending, backup and the Delish bookmark

These reuse FolderCard, RuledRow, ChoiceTile and MealSticker.

## Stickers in the app

[Food Planner stickers](https://claude.ai/artifact/YcJT4eP4CrinMaytUKtsK7) shows each of these:

- **Month and Week:** one per dinner, plus badges for kinds of nights
- **After dinner:** what happened, first time, not again
- **New recipe:** where it's from, and picking its sticker
- **Recipe and List:** small ones beside ingredients. The List is grouped the way the store is
- **Setup:** one tap for each of the nine major US allergens
- **Recipes:** filter by cookware, meatless, freezer or pinned (v1.1)
- **Stats, reminders and backup:** helpers such as the trophy, bell and light bulb
- **Missing stickers:** Claude notices when nothing fits well and the closest one is used meanwhile. In v1.2, Claude drafts a new drawing from the branding rules and it's only added once we approve it
- **FarmHeader:** dresses up for holidays with the holiday stickers

## Rules

- **Easy (default):** 2-4 servings, 45 minutes or less of hands-on time, about 10 ingredients not counting staples, one or two pans. Can be loosened for any night. Total time doesn't count, so a slow roast can be easy. If a recipe doesn't give hands-on time, Claude estimates it at import. Pages saved with the Delish bookmark or shortcut, and any import while Claude is paused, use the site's prep time instead. Either can be corrected
- **Allergies and foods to avoid:** one household list. An allergy blocks a recipe from every draft and warns if it's added by hand. A food to avoid is only left out of drafts. Ingredients the code doesn't recognize say "check the label"; when the household has allergies, those recipes stay out of the draft and are offered beside it
- **Harder than it looked:** compares the recipe's stated time with our real times, plus the "Harder" answers
- **Loved, but it's been a while:** Loved it, and not made recently. How long counts as a while is a setting
- **Kitchen gear:** "A lot" is favored, "Sometimes" shows up less, "Ask first" is never put in the week without asking, and "Don't have" only appears if there's another way to cook it
- **Another way to cook it:** the ask-first choices are use it, make it with gear we like, or pick another recipe. Claude suggests the new time and temperature, and keeps the same safe internal temperature for meat
- **Busy nights (v1.1):** only quick or slow cooker meals
- **Repeats (v1.1):** pinned favorites come back on schedule; everything else waits a set time
- **Levels:** have, low, out for the fridge and pantry. Perishables also get a use-by day guessed from typical shelf life. Only the freezer has amounts (ADR 0002)
- **Frozen food:** counts as in stock. A night that uses it gets a thaw note on the Week page the day before, and the List only asks for what's missing
- **Plan priorities:** allergies and foods to avoid always apply, then expiring food, frozen food, leftover ingredients, and variety
- **Online finds (v1.1):** trusted sites first, then about 4.5+ stars with 100+ reviews. Allrecipes only counts when highly rated

## Learning us (v1.1)

- Code works out the patterns from ratings, changes, times and repeats, and gives Claude a short summary when it drafts a week
- The app shows what it learned and asks before acting on it ("You add extra lime to almost everything")
- Anything it learned can be corrected or removed

## Data sources and refresh

- **Website import:** the TypeScript recipe-scrapers library, with Claude as the fallback for pages it can't read. If a site refuses, ask for a photo or pasted text
- **Photo, PDF, typing and chat import:** Claude turns it into the same recipe shape, shown for a quick check before saving
- **Kitchen:** checked-off list items, photos of receipts or the fridge, and chat
- **Online finding (v1.1):** Claude's web search, trusted sites first
- **Trusted sites (editable in setup):** [RecipeTin Eats](https://www.recipetineats.com/), [Budget Bytes](https://www.budgetbytes.com/), [Delish](https://www.delish.com/), [Damn Delicious](https://damndelicious.net/), [Once Upon a Chef](https://www.onceuponachef.com/), [Spend With Pennies](https://www.spendwithpennies.com/), [Smitten Kitchen](https://smittenkitchen.com/), [Allrecipes](https://www.allrecipes.com/) (highly rated only), [One Dish Kitchen](https://onedishkitchen.com/), and [NYT Cooking](https://cooking.nytimes.com/) and [America's Test Kitchen](https://www.americastestkitchen.com/), whose paid recipes are skipped without a subscription
- **Left off on purpose:** Serious Eats, Bon Appétit, Epicurious and Food Network
- **History:** every night keeps what was planned and what really happened

## Architecture sketch

- Next.js + TypeScript on the VPS with docker compose, at picnic.dvdby.cc behind a Cloudflare Tunnel and Cloudflare Access
- SQLite for storage. Recipe photos are kept; receipt and fridge photos are deleted once confirmed
- **Claude's jobs:** reading recipes and photos, estimating hands-on time, suggesting what cooking used up, drafting the week, suggesting a sticker, noticing missing ones, and suggesting another way to cook something. A cheaper model for imports, a stronger one for planning
- Ordinary code, not Claude, matches ingredients, counts what to buy, works out stats, and checks every plan against allergies and foods to avoid
- An API key, with spend tracked per call: warn at $8, pause Claude's jobs at $10 a month, and a matching limit on the API account. Everything else keeps working
- **Backup:** one-tap export of recipes and history in an open format. Also a nightly encrypted copy off the VPS, photos included
- **Stores (v1.2):** one small store interface. The in-app list is always there, and H-E-B is a separate plug-in that fills the list or cart. Never checks out

### Delish membership

1. **Link:** title, link, category and a quick ingredient list. Opens on Delish
2. **Save one at a time:** a bookmark or iPhone shortcut hands over the page being viewed. Code reads the page, not Claude. Drafting later uses the recipe's title, category, times and ingredients, never its steps, so "another way to cook it" isn't offered for these
3. **PDF:** print the page and add it like any other PDF

If one fails, use another. The server never signs in or fetches a member page (ADR 0007).

## Risks

- **Delish terms:** not read yet, so saving one at a time and PDFs may have to change (ADR 0007)
- **iPhone saving:** the bookmark and shortcut are untested on iPhone Safari; the PDF is the fallback
- **H-E-B:** the SDK is unofficial, needs a login, could break, and may conflict with their terms
- **Ingredient matching:** "scallions" and "green onions" must match or the buy counts are wrong
- **Allergies:** a missed match matters more than anywhere else, so labels should still be checked
- **Logging fatigue:** ratings only help if they take a few seconds, so every question can be skipped
- **Dragging on a phone:** needs a plain "Move to" option too, for one-handed use and accessibility
- **Pantry drift:** levels are only as good as the "Cooked it" and list habits

## Open questions

- What do Delish's actual terms allow?
- Do H-E-B's terms allow the plug-in? (v1.2)
- How should prep reminders other than thaw notes reach us? (v1.2)
