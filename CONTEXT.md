# CONTEXT.md (glossary)

Use these terms in code, issues, tests and docs. Component names (FarmHeader, NightCard, DinnerPlate…) are in docs/design.md and docs/branding.md.

## Household

- **Household**: the one shared group with one kitchen, one plan and one set of ratings.
- **Allergy**: a food that must never be drafted. A hard block: drafts can't include it, and adding a recipe with it by hand shows a warning.
- **Food to avoid**: a food left out of drafts that can still be planned by hand. A food that's an Allergy stays one. Avoid "dislike".
- **Gear**: an appliance or pan, marked A lot, Sometimes, Ask first or Don't have.

## Recipes

- **Recipe**: one dinner we can cook, with its original and, once we keep a change, our version. A simple meal is a recipe too, with one version only.
- **Simple meal**: a dinner that needs no recipe: a name, what you need, its extras and a sticker, with amounts for one person. No steps, times, source or category. "Edit this meal" changes it directly, and **Add steps** turns it into a recipe, with no way back.
- **Extra, of a simple meal**: a food it can go without, picked when wanted. Not the List's Extras.
- **Picks**: how many are eating a simple meal on a night, which can be skipped, and the extras ticked for it. With the number skipped, amounts are **each**: for one person, and never added to other amounts.
- **Original**: the recipe as its source has it. Only a Correction changes it, or Make this the original.
- **Correction**: a fix to an import mistake, or a clarification of what a line means, such as which pepper, made in the Original. It isn't a Change.
- **Check the wording**: Claude looks at a recipe's ingredient lines and suggests clearer words for the vague ones. Code checks each suggestion, and nothing is written until we pick it. What's picked is a Correction. One run is a **look**. A **broad name**, such as "oil" or "broth", covers kinds with different things in them, so naming the kind can clear a "may have".
- **Make this the original**: for a recipe typed in by hand, never one from a website, putting our version's title and lines in the Original's place, once confirmed. The old Original is gone. The changes written into it are **folded**: listed only on the night they were noted on.
- **As written**: a recipe's amounts as they are, worked out for no other size.
- **Our size**: how many we make a recipe for, kept as a change. Our version opens at that size, and the recipe still says what it makes.
- **Change**: something we did differently, marked Keep it or Not again.
- **Our version**: the original plus the changes marked Keep it. It's what we see next time. Changing it leaves the Original alone.
- **Source**: where a recipe is from: a website link, book, person or other site.
- **Trusted site**: a recipe site searched first.
- **Linked recipe**: title, link, category and a quick ingredient list only; the full recipe stays on its site.
- **Category**: how it's cooked, such as one pan, one pot or slow cooker. A recipe can have up to five. The first is its **main category**, which helps pick the sticker.
- **Hands-on time**: the minutes someone is actually working. Avoid "active time" and "prep time".
- **Total time**: start to finish, including waiting.
- **Easy**: 2-4 servings, 45 minutes or less of hands-on time, about 10 ingredients not counting staples, one or two pans. Total time doesn't count.
- **Took us**: the real total time a meal took.
- **Another way**: cooking a recipe with different gear than it calls for.
- **Sticker**: the drawing that stands for a recipe or a food.
- **Missing sticker**: a food or dish with no good match, using the closest one for now.

## Kitchen

- **Kitchen**: everything we have, in the Fridge, Pantry or Freezer.
- **Item**: one food in one of those three places. The same food can be in two of them.
- **Level**: have, low or out, for Fridge and Pantry items. Never an amount.
- **Frozen amount**: how much of a Freezer item there is, such as "4 thighs", with the day it was frozen. The only amount the kitchen tracks.
- **Use-by**: the day a perishable item should be used. A guess from typical shelf life until someone changes it. Freezer items don't have one.
- **Staple**: a basic that doesn't count toward a recipe's ingredient total. The kitchen takes it to be there until it says low or out.
- **Stand-in**: a food we have that does for the one a recipe asks for. It never counts for allergies or foods to avoid.

## Plan

- **Week**: seven nights, Monday to Sunday.
- **Night**: one evening, with what was planned and what really happened. It's planned as a dinner, leftovers or eating out, or left open.
- **Draft**: the week Claude proposes when asked. Nothing is planned until it's accepted.
- **Swap**: exchange the dinners of two nights, or replace one night's dinner.
- **Lock**: keep a night as it is. A locked night can't be redrafted or swapped until it's unlocked.
- **Special night**: a night marked with one badge, such as date night or birthday. The badge stays with the date and changes nothing else.
- **Ask Claude**: the button on every page for adding a recipe from memory, finding one, updating the kitchen, or making a request.
- **Request**: a feature or sticker someone asked for, kept on a private list in the app until the owner decides.
- **Cooked it**: records tonight with a recipe or a simple meal, then asks What's left and opens Rate a meal. "Made it" is the same action, worded as an answer to "How did tonight go?".
- **What's left**: the page after cooking that guesses the new levels and frozen amounts of the food a meal used. Nothing changes until it's saved.
- **Displaced dinner**: a planned dinner we didn't make because we made something else. We're offered the next open night for it, or to drop it.
- **Rating**: one shared score per meal: Not again, Okay, Good or Loved it.
- **Start by**: when to begin a long recipe, counted back from the household's dinner time.
- **Thaw note**: a sticky note on the Week page the day before a night that uses the freezer.
- **Busy night** (v1.1): a night that only gets quick or slow cooker meals.
- **Pinned** (v1.1): a favorite that comes back on a schedule.

## Shopping

- **Buy**: an ingredient a planned recipe needs that is low or out, isn't in the kitchen, or is short in the freezer. On a recipe's lines, Low marks one that's low and Buy the rest; "Buy:" in the Recipes list names both. On the List, a food checked off for a dinner isn't a Buy for it again while it's only low.
- **List**: the in-app shopping list: every Buy of the dinners planned from today to the end of next week, with its total and the dinners it's for, plus anything added by hand.
- **Check off**: mark a food on the List bought, by tapping it or with Add all for a whole dinner. It goes in the basket and the kitchen, and for food worth freezing offers to freeze the extra.
- **Basket**: what's been checked off today (US Central), each food once. **Put back** takes a food out of it. The Basket that holds loose pantry food is a component, not this.
- **Extras**: what's been added to the List by hand, not for a dinner.
- **Drop**: take a dinner off its night, and its food off the List. Can be undone.
- **Passed dinner**: a dinner on the List whose night is over. It shrinks to one line until it's cleared, for up to seven days.
- **Store plug-in**: sends the List to a store. Never checks out.
