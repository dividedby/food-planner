# Picnic: design

Visual source of truth: [design reference](https://claude.ai/artifact/7SASJVYMD8t3jxK9tj6TBA). Component names below match it. Terms are in [CONTEXT.md](../CONTEXT.md) and decisions in [adr/](adr/). Where this file and the reference differ on behavior, this file wins.

## Goals

- Plan each day of the week from what's in the kitchen or a few things from the store
- Waste less, use everything bought, eat a better variety
- Easy recipes, typically 2-4 servings
- Remember what we ate and liked, and get better at planning for us
- Be fun to open

## Scope

- **v1:** recipe import by website, photo, PDF, typing and chat; Ask Claude, with online recipe finding; recipe source; fridge, pantry and freezer; kitchen gear; weekly dinner plan; month calendar; moving meals; "How did tonight go?"; ratings, notes and changes; "our version"; real cooking time; stickers; in-app shopping list; setup flow; Delish links and saving one at a time; thaw notes; holiday farm scenes; backup
- **v1.1:** Stats, learning, busy nights, repeats. Most of these need some history first
- **v1.2:** H-E-B plug-in, other prep reminders, leftover servings, Claude drawing missing stickers
- **Later:** other stores (Kroger, Instacart)
- **Not planned until Delish's terms are read:** storing a signed-in Delish session (ADR 0007)

## Screens and flows

Every page has a FarmHeader and PicnicBlanket on top, with the settings gear at the top right, and BottomNav below: Plan, Recipes, Kitchen, List, Stats. First-time setup has neither the gear nor BottomNav.

### Month (Plan)

DayTiles for the whole month, seven to a row from Monday, with the month before and after a tap away and "Back to this month" on any other. Days of other months are left empty. Today and the days to come show what's planned. A recorded night shows what really happened, colored by its rating, with a heart for loved and a cross for not again. A past night that wasn't recorded shows what was planned, with no color, and an open night is just its number. A small badge sticker marks a special night, such as busy (v1.1), date night, birthday or from the freezer. Today has the Sun ring, and on the current month tonight's meal is below, with its warning and "Start by".

Tapping a day opens it, past nights too. Each tile is named in words: its day and meal, its badge, that it's locked, the planned dinner's allergy or avoid warning, and its rating.

### Week (Plan)

A NightCard for each night, Monday to Sunday, plus a StickyNote for thaw notes. The page shows this week, with the week before and after a tap away, and "Back to this week" on any other. It is where the app opens.

**Thaw note.** On the week that holds today, when tomorrow's planned dinner takes something from the freezer, a StickyNote above the cards says "Thaw for tomorrow: 4 chicken thighs, for Chicken fajitas." The whole note is a link to tomorrow's night, which on a Sunday is in next week. What it takes is worked out as on the List (see From the freezer), after today's planned, unrecorded dinner has had its share. The food named is the one that's frozen, so a stand-in goes by its own name, and one food on two lines is added up. The amount is no more than is frozen. There's none when a line has no amount, can't be compared with what's frozen, or comes after a dinner that took an unknown part of it. When the rest was bought and checked off for that dinner, so the shelf says Have or Low, what it asks less what was bought still has to be thawed. When it was bought only for another planned dinner, all of it does. Nothing is said for a recorded night, leftovers, eating out, a deleted recipe, an optional line, or food the shelf already has.

A dinner is planned by hand on the night's own page. Tap a night, then a saved recipe (searched and grouped as in Recipes), "Leftovers" or "Eating out". "Clear this night" doesn't ask first, since it can be planned again. A card shows the recipe's current title, or the saved one once the recipe is deleted, with the same allergy or avoid warning as its row in Recipes. The night's page also says what the planned dinner still needs, unless the night has passed, and names any food on our list that Picnic can't check for. A recipe or planned dinner whose category is gear marked Ask first or Don't have says so, and picking it anyway is the asking. Nothing is said about gear until someone has answered that page. The plan of a past, locked or recorded night can't be changed. A locked night's page says so, and a recorded one shows what happened. Every past night is a link. A save from an out-of-date page is refused.

**Simple meals.** A night also offers "Something simple", which makes a new one there and then ("Save and plan it"), and lists the saved ones with the recipes. Tapping one opens its screen, "How many are eating?" and "Which extras this time?" (see Simple meal). While one is planned, the night's card and page warn of its must-haves and that night's ticked extras only, and the page has "Change number and extras" until the night is locked, recorded or passed.

**Move to.** A planned night's page has "Move to another night", closed until tapped. It moves dinners, leftovers and eating out. It lists the nights from today on in that night's week and the next, leaving out locked and recorded ones, each as "Open" or "Swap with" what's there. An open night takes the plan and the old one opens; a planned one swaps. Badges and locks stay with their date. The Week then says what is on both nights. If either night changed since the page was opened, nothing is moved, and a form sent twice never swaps back.

**Dragging.** On the Week, a planned night from today on that isn't locked or recorded can be picked up and dropped on any other night shown that can be changed. With a mouse the whole card picks up. By touch only the grip does, the small dots in the card's top right corner, so the rest of the page still scrolls. It starts after a few pixels of movement, and a tap still opens the night. The card tilts and follows the pointer, and the night under it becomes a DropSlot, "Drop on Friday" or "Swap with Friday". With reduced motion it doesn't tilt. Letting go anywhere else or Escape puts it back. A drop does what "Move to" does, and if it doesn't get through, the card goes back and the page says so. The grip is for pointers only, and is hidden without JavaScript: "Move to" is the way by keyboard and screen reader. Dragging doesn't reach another week or scroll the page.

**Lock.** "Lock this night" keeps a night as it is, open or planned, until "Unlock this night". Its card shows a padlock, and a locked open night reads "Nothing planned". Past and recorded nights can't be locked or unlocked.

**Special nights.** "Special night" on a night's page picks one badge from a list: Date night, Birthday, Game day, Cookout, Guests coming, Away, Sick day or From the freezer. "Not special" takes it off. A locked night can be marked too. The card and the page show the badge, and past nights keep theirs. A badge changes nothing else, and no recipe is filtered by it.

**Start by.** A long recipe takes more than an hour, by our version's total time. Once the household's dinner time is set, a planned long dinner from today on says when to start on its card and its page: counted back from dinner time on the clock face and rounded down to five minutes, as "Start by 3:00", "Start by 10:30 am", or with the day when it falls earlier, "Start by 9:00 am Sunday". With no dinner time set, the night's page links to it. No time is assumed.

"Draft our week" asks Claude for a draft, which fills only open, unlocked nights and becomes the plan once accepted. If there aren't enough saved recipes that fit, nights stay open.

**After dinner.** "How did tonight go?" has four ChoiceTiles: Made it, Made something else, Ate out, Had leftovers, two to a row where four don't fit. Made it is offered only when a saved recipe or simple meal is planned that night. The question is under the cards on this week's page while tonight isn't recorded, and on the page of tonight and of any past night not recorded ("How did Tuesday go?"). It is never asked of a day to come, and a locked night can be answered.

- **Made it** records the planned recipe. It is the same action as "Cooked it" on a recipe and as picking a saved recipe under "Made something else": after any of them comes What's left, when there's something to ask, then Rate a meal, then the night's page. Each can be skipped to the next.
- **Ate out** and **Had leftovers** are recorded at once, and the night's page says so.
- **Made something else** asks "What did you make?": a saved recipe, searched and grouped as on the night's page, or a name for something not saved, which can be left empty.

**What's left?** Asks about the food the meal used, going by the night's own copy of it at the size it was cooked: the size picked on the recipe, otherwise our size, otherwise as written. A simple meal's is what was chosen, at the number eating, and with that skipped nothing is guessed for the freezer. Code reads each ingredient line and finds the food it was had as, as the recipe's marks do: the food itself, else a stand-in, else the freezer. Lines it can't read, foods that are out or not in the kitchen, staples, water and ice are left out, and each food is asked about once. It is only for a night cooked today or yesterday.

- **Fridge and Pantry:** Have it, Low or Out. Food that spoils in that place is guessed one step down; anything else stays. With two rows that would do, the one to use first gets the guess. An optional line guesses nothing.
- **Freezer:** "Used it all", how much is left, or "Leave it". With one amount in a unit that adds up with the frozen one, it comes off the oldest freezing first and what's left is picked. Otherwise "Leave it" is.

Rows with a guessed change come first and the rest wait under "Anything else running low?". Nothing is written until "Save". Guesses are made once, on the way from recording the night: refreshed, gone back to, or opened later from the night's page ("Update the kitchen"), every row starts as it is now and no amount left is offered, so the same food is never taken twice. What was shown and saved is remembered until the app restarts. A row changed or removed since the page was opened is left alone and named, and so is an amount left from before a restart, which can no longer be checked.

A recorded night's page shows what happened instead of the plan, says what was planned when that was something else, and shows its answers. "Rate it" or "Change the rating" opens Rate a meal, for any meal. Neither it nor the Week shows the planned dinner's warning. "That's not what happened", closed until tapped, undoes the record and its answers, and leaves the plan, the lock and the badge. It never puts food back in the kitchen, and says so when one of our recipes was cooked. One exception: tonight with its planned recipe since deleted is left open and unlocked, its List lines gone, and the line says so before the tap. A save or an undo from an out-of-date page is refused.

**What did we change?** On a recorded night's page, when one of our recipes was cooked and it's still saved: the changes noted for that night, each with "Keep it" and "Not again", and "Add a change". It isn't on Rate a meal, where tapping a change would lose answers not saved yet. "Add a change" is the recipe's "Change our version" page, listing the lines of that night's own meal, for the ingredients, the steps, the two times or a note. Renaming, how it's cooked and the sizes are about the recipe, so they aren't offered. A change kept becomes Our version. One whose line the recipe no longer has says it no longer fits, and if the night is recorded again, the next page names the changes that had to be left out. A change since folded into the Original (see One version) is still listed for its night, in the same words, with no buttons.

**The displaced dinner.** When a saved recipe was planned and something else happened, the night's page offers it the next open night ("Make it Friday": after that night, from today on, within two weeks) or "Drop it". Neither has to be answered. A dinner already moved stays where it went if the night is undone.

Week and Month are two folder tabs under the PicnicBlanket, like the ones on a FolderCard. Plan opens on Week. Month opens the month holding today when the week shown does, otherwise the month of the week's Thursday. Week opens this week from the current month, otherwise the week holding the month's first day. A night's page has no tabs, and links to its week and its month.

### Rate a meal

The meal's sticker, large, over its day on a TapeLabel and its name. One shared rating (Not again, Okay, Good, Loved it, shown as one to four hearts), whether it was as easy as it said (only for one of our recipes, not a simple meal, which says nothing), how long it took us in minutes (only when we cooked), and a note. Then "Save to the calendar", or "Skip for now". Nothing is required. An answer given before is filled in and can be taken back, and a save writes only the answers changed on that page, so two people rating at once don't undo each other. What we changed is on the night's page, not here.

### Recipe

A FolderCard with two tabs, Our version and Original. Title, facts, where it's from, ingredients as RuledRows with StateChips, then the steps. PrimaryButton on Our version: "Cooked it". At the end of that tab, one line says changes to our version leave the Original alone, and two links stand side by side, each saying what it's for: "Fix the Original" (the recipe is wrong or unclear) and "Change our version" (we do it differently), so a mistake isn't steered into our version. Where there isn't room they stack. "Change our version" has a link to fixing instead, and "Fix the Original" one to changing. Changes marked "Keep it" become Our version and never overwrite the Original. The Original tab has only "Fix the Original".

**One version.** A recipe typed in by hand can take our version as its Original, with "Make this the original" under Our changes. It isn't offered for a recipe with a web address or whose source is a website or another site, or when no kept change would be written in. It opens a page that says what will happen, that the old Original is gone for good, and what stays. Only its button writes, and "No, go back" leaves. Our version's title and lines become the Original, both tabs then read the same, and our version's lines, amounts, marks, List and allergy answers are as they were. Lines keep their ids, and ones we added get new numbers. The folded changes are no longer listed, and one that no longer fit goes with them. Our size, our notes and changes marked Not again or not yet marked stay. One of those that would read differently, or do something else if kept, becomes a note with the words it had. An amount typed for another size keeps that size, and the Original tab and the fix page say "This amount is for 4.", and fixing its words leaves that alone. Recorded nights keep their copies and list what was changed, and planned nights take the title. A page that's out of date saves nothing, shows the latest and says so, and a double tap saves once. Where a recipe came from is known only by its source and address, so one whose web address was removed by hand counts as typed.

**Which pepper?** A line that says only "pepper" or "peppers" has the question under it, on both tabs, closed until tapped: Black pepper, Bell pepper, Chili pepper, Jalapeño or Red pepper flakes, without the first and last for "peppers". A line with other foods is asked about too. It isn't asked when Picnic can tell: "salt and pepper" and "1 tsp pepper" are black pepper, and "ground pepper" says so. A heading isn't asked about either. Nothing has to be answered and nothing is blocked. The answer is a Correction: only that word is replaced, in the recipe's own line and in our words for it, and no change is added. The page comes back to the line at the size picked, says "“pepper” is now “black pepper” in the recipe." and links to where a mis-tap is put right: "Fix it", or "Fix the Original" and "Change our version" when both the recipe's line and our words for it were written. An answer from an out-of-date page says so and saves nothing, and a double tap writes once. The words that are asked about are a small table in `lib/recipes/unclear.ts`.

**Check the wording.** While Claude is set up, a recipe that may be sent has a quiet link, "Have Claude check the wording", under "Claude hasn't checked this one yet.", or "Check the wording again" once it has. It opens a page with one button, since a look costs a little. The button shows the questions described under New recipe, about the Original's lines, or "Nothing to clear up." Save writes what was picked as Corrections, to the recipe's own line and to our words for it where they name the same food. Nothing picked writes nothing. An out-of-date page saves nothing and says so, a recipe changed while Claude looked says so and stays unchecked, and a double tap writes once. A recipe from Delish has no link. From $60 a line says "Claude has used $61 of $80 this month.", and at $80 "Claude is paused until February 1. Everything else works." takes the link's place.

"Cooked it" records tonight (US Central) with this recipe, a linked one too, and counts as something else when another dinner was planned. The day is the one the page was shown: left open past midnight it still records that evening, and a page more than a day old is refused. Once tonight is recorded, the button gives way to "You cooked this tonight." or "Tonight is already recorded as Ate out.", with a link to the night.

Under the facts, Our version asks who we're "Cooking for" today: 2, 3, 4, as written, or another number up to 24. When our version has a size of its own, the recipe opens at it and that choice says "ours". A recipe that doesn't say how many it serves offers Half, As written, 1 1/2 and Double instead. Only the ingredient amounts change, and the page says so above them and marks a step that names an amount. An amount that can't be worked out is shown as written and marked. The pick is saved nowhere: both tabs and "Change our version" carry it, there and back, and leaving the recipe resets it. The Original is never resized.

Our size is kept with "Make it a different size" in "Change our version", offered when the recipe says how many it serves, or when the recipe is added. It is listed with our changes, and Not again brings back the written amounts. An ingredient added or swapped while a size is showing is typed for that size, and the form says so.

Our version marks each ingredient line from what's in the kitchen: Have, Low or Buy, at the size shown. A few words go under it only when the mark doesn't say enough: "We have yellow onions." for a stand-in, "4 in the freezer.", "Only 1 lb in the freezer.", or "Buy: cilantro." on a line with two foods. Staples get none of these. A line with a choice takes the best of it, and a line with two foods the worst. A heading, or a line Picnic can't fully read, isn't marked. Allergy notes come first on a line. The Original has no marks, and while nothing is in any place, neither does Our version.

With allergies or foods to avoid on the list, the recipe says what the check found: a summary above the ingredients, allergies first, and a note on each affected line. Each row of the Recipes list shows only the worst result. It's always in words, never color alone, and nothing is ever called safe. While allergies are not set, the recipe links to where they're entered.

"Edit source and sticker" changes where it's from and its sticker. "Delete recipe" asks first: past dinners keep their record, and upcoming nights open up again.

### Simple meal

A dinner that doesn't need a recipe, made from "Add a simple meal" on Recipes (`/recipes/simple/new`). "What is it?", "What you need" and "Extras, if you want them", one food to a line, then its sticker, picked from the name and what's needed, with "Change it". An amount is for one person and can be left out. A name and at least one food that's needed are asked for. A heading, or a line that says it's optional, is refused: what might be left out goes under Extras. The two boxes take 200 lines together. While Claude is set up, the first Save has it check the wording of both boxes' lines, as for a recipe, sending the name and lines only. Without Claude it saves at once, and it all works before JavaScript loads.

Its page has one version: no tabs, servings or steps. It lists what you need and the extras, each marked from the kitchen, with "Which pepper?" where it applies, and warns of every food, extras included. Then "Edit this meal", "Add steps", "Cooked it", the wording link and "Delete meal". There's no "Change our version", "Fix the Original", "Make this the original" or source. "Edit this meal" changes it directly. A line keeps its place in the meal over a new amount, and a move between the boxes, looked for in its own box first. Nights already planned follow an edit, and a tick goes once its line is gone or needed. A save from an out-of-date page is refused with the text kept.

**Add steps** turns it into a recipe: at least one step, each extra gets ", optional" on its line, and the amounts stay as written, so it serves 1. Our size becomes the number last eating, and nights already planned stop buying their extras, which the page says first. There's no way back, and the page says so first. An extra whose line says "plus" isn't read as optional, so it counts as needed.

**Planning one.** Its screen (`/plan/<date>/simple/<id>`) asks how many are eating (2, 3, 4, Skip or another number up to 24) and lists what you need and the extras to tick, each with Have, Low or Buy at that number. A tap on a number shows its amounts and keeps the ticks, without JavaScript too. Every food is warned about, ticked or not. It opens with the night's own picks, else the last ones used, else nothing ticked and the household's usual number if there is one. Neither a number nor a tick is needed. With the number skipped, amounts are for each person and say "each".

**Cooking one.** "Made it" or "Cooked it" on the night it's planned for records that night's picks. One that wasn't planned opens the same screen first ("How many ate?", "Which extras did you have?", "We made this"). The night keeps only what was chosen, and it has no "What did we change?".

### New recipe

Start with a link (largest), or type or paste it in. A link is read by code and shown to check before saving. Typing asks where it's from first (a book, a person, our own or a website), then only what fits. Our own, or no answer, saves no source, and a website is named from its address. Both the check screen and the typed form ask "Make our version for" under the servings: As written (already picked), 2, 3 or 4. A size needs a servings number, and the recipe is saved as written either way. When the first ingredient line is the title again (the same words, whatever the case, spacing or end punctuation), Save doesn't save yet. Under the ingredients it says "The first line, “Moon stew”, is the same as the title." with "Leave it out" and "Keep it", and either saves. Nothing typed is lost, Enter still means Save, and no line is ever dropped unasked. A line ending in a colon is a heading, and isn't asked about. Category holds the main one, and "More categories" under it has a tickbox for the others, up to five in all. "Change our version" and "Fix the Original" use the same picker. While Claude is set up, it looks at a new recipe's ingredient lines: a link's as it's read, and a typed one's on the first Save, which then says "One moment…" and waits for Claude at most 20 seconds, then about a second more at most while code checks the answer. With questions, the recipe isn't saved yet, and "A few words to check" sits by the ingredients: each line, the clearer wordings, and "Leave it as written", already picked. One wording asks "Did you mean “X”?", several "Which X?", and "Which pepper?" is asked in the same list. Save puts the picked words into those lines of the Original and changes nothing else. Only new or edited lines are looked at again, and an answer for a line edited since is dropped. Claude's own sentences are never shown, only wordings that code has checked: the same amounts, units and number of foods, no new number word, multiplier or unit, a line Picnic knows in full, and no allergy "has" gone or said more weakly (a lower level, "one choice", "optional", or a food in the title or a step no longer counted; a step is content when the line now says its "has" or "may" as surely). A "may have" goes only where the words were a broad name (oil, broth, stock, bouillon, tortillas, sausage, vinegar or nuts) and the wording is exactly one of its kinds, without making the food optional. That choice says which go under its label, "Clears “may have peanuts or soy”", the household's own first. Beef, pork and the like are named only when they're on its list. For a vague food with nothing in the recipe to settle it, Claude offers two to five likely kinds, best for the dish first. A choice that has or may have something on the household's allergies or foods to avoid says so under its label, in the recipe page's words, and goes after the ones that don't. It isn't hidden, and nothing is ever called safe. Claude is told which lines name a food broadly, never anything about the household. A look asks about 20 lines at most, with up to five wordings each. Without Claude, for whatever reason, saving works as it always did. Recipes from Delish are never sent: any source field that names Delish, or an address that contains a delish.com one, such as an archive or translated copy. The title doesn't count. The same line about spending shows here, and never stops a save.

Photo, file and chat join the start screen with step 10, and a link that can't be read then offers them.

### Kitchen

A drawn kitchen with three KitchenDoors: Fridge, Freezer and Pantry. Use soon sits above them, soonest first, each food with its day and place; past six, the rest are folded away. Each door is a link to its own page: it swings open and goes there, and with reduced motion it goes at once. Close comes back, and the keyboard lands on that door. PrimaryButton: "Add food", in the Fridge and Pantry too, and "Freeze something" in the Freezer. An empty kitchen, with nothing in any of the three, offers "Fill your kitchen" first, and a full one keeps a quiet link to it at the bottom.

"Snap a photo or tell Claude" takes over as the PrimaryButton on the closed kitchen with step 10.

- **After cooking:** "What's left?" asks about the food the meal used (see after dinner, above)
- **Run out:** food that's out leaves the shelf and waits in a closed list under it, where "Got more" restocks it
- **A food's page:** Have it, Low or Out; the use-by day, saying whether it's our guess or ours to keep; and Remove, which doesn't ask first, since the food can be added again
- **Add food:** the name and Fridge or Pantry. It stays open for the next one. Adding a food that's there restocks it
- **Fill your kitchen:** about 40 everyday foods to tick, added in one go. What's already in has no tickbox

What holds a food says where it is, here and anywhere places are mixed:

- **Packaging:** food that normally comes in a container (a sack of flour, a carton of eggs, a bottle of oil, a can) is drawn in its own packaging, in the fridge or pantry
- **Basket:** loose fruit and vegetables in the pantry
- **Tub:** loose fruit and vegetables in the fridge
- **IceCube:** everything in the freezer

In the Fridge and Pantry, each food has its name, then "Low" or its use-by day when there is one. No word means we have it. Something that's out isn't on the shelf. Packaging comes first and loose fruit and vegetables sit on the lowest shelves. Tapping a food changes its level or use-by day, and offers "Freeze some" unless it's out. In the Freezer, it changes the amount, unit or day it was frozen.

The Freezer is oldest first: Use these first (30 days or more), A few weeks (14 or more), Just frozen. Each IceCube shows its name, amount and the day it was frozen, with light frost after two weeks and heavy frost after a month. A food Picnic doesn't know gets the wooden spoon in its cube.

An amount is a number from 0.01 to 999, typed as 2, 1.5, 1/2 or 1 1/2, with a unit or none: lb, oz, cup, bag, bowl or loaf. The day is today unless changed, and can't be after today or before 2000. Every freezing is its own cube, even of one food on one day.

- **Freeze something:** food, amount, unit and day. It stays open for the next one, and takes a food Picnic doesn't know
- **Freeze some:** amount, unit, day and "What's left in the fridge?" (or pantry): Have some (already picked), A little or None, which set have, low or out. The use-by day stays. Then the Freezer says what went in
- **A frozen food's page:** amount, unit and day with Save, and "Used it all", which doesn't ask first

### Dinner time

In setup and settings. Until Settings exists it has its own page, linked from the bottom of the Week as "Dinner is at 6:30" or "Set a dinner time". One time, with Save, and "No set time" once there is one. Nothing waits on it. The last save wins.

### Kitchen gear

In setup and settings, and linked from the bottom of the Kitchen. Each appliance or pan is A lot, Sometimes, Ask first or Don't have. Skipping it assumes an oven, a stovetop and basic pans, and treats all other gear as Ask first.

One page with one Save, which stays in reach above the BottomNav. It asks about oven, stovetop, microwave, toaster oven, slow cooker, pressure cooker, air fryer, rice cooker, sheet pan, Dutch oven, cast iron, wok, grill, smoker, blender and food processor, each with its picture. The basic pan is the sheet pan, so it starts on A lot with the oven and stovetop. A line says what each answer does in a drafted week. A save writes only the answers changed on that page, so two people changing different pieces don't undo each other, and says what was saved under each answer.

### Stats (v1.1)

Until v1.1, the Stats tab says what it will show once there's some history. A Podium of what we make most, meals we loved but haven't had in a while, recipes that were harder than they looked, and what the app has learned.

### Recipes

Search on top, then recipes grouped by what's in the kitchen, each as our version has it at our own size: We have everything, Just need a thing or two, and Everything else, A to Z within each, with empty groups left out. Loved, but it's been a while joins them in v1.1. A recipe needs the foods its lines are low on or have to buy, each once, and a check of each line Picnic can't fully read; optional lines count for neither. Nothing to get or check is everything, one or two is a thing or two ("Buy: limes, milk", "Check: moon sauce" on its row), and the rest, including a recipe with no ingredients, is Everything else. While nothing is in any place, the list is just A to Z, with a link to fill the kitchen. Search also filters by category, source and rating. A recipe with several categories is found under each of them, and its row names them all. PrimaryButton: "Add a recipe".

"Add a simple meal" is under the recipes. Once there is one, simple meals have their own section there, A to Z. Search and filters apply to it too, and a row warns of every food, extras included. The kitchen is asked only for what's needed, and a meal short a thing or two says what.

### List

A DinnerPlate for each dinner that needs something, all open, with the next dinner first. Each one shows only what to buy, with a line for what we already have.

The dinners are those planned from today to the end of next week, so a weekend shop covers the week after, with "Next week" before the later plates when both weeks have dinners, whether or not this week's need one. Recorded nights are left out. Each recipe is read as Our version at our own size, and marked as its own page marks it (see Rules). A simple meal's plate has its must-haves and the extras ticked for that night, times the number eating, and the same meal on two nights is read apart. With the number skipped its amounts read "2 oz each": they're kept beside other amounts in a total, never added to them, and take nothing from the freezer. A plate has the meal's sticker, the day, the title (a link to its night), Drop, the foods with what to buy of each, and the recipe's allergy or avoid warning. A line Picnic can't fully read is on the plate under a few of its words, with the wooden spoon and "check". Optional foods are never to buy, and those we don't have are named in one quiet line. A dinner with nothing to buy, check or say of the freezer has no plate. One whose recipe lists no ingredients, or only headings, has a plate saying "No ingredients are listed for this one.", as we can't know what it needs. Once passed, it gets a line only if it has something checked off. With no dinners planned, the page says to plan one and links to Plan.

**From the freezer.** Dinners take from it in date order, oldest freezing first, so two never count the same food: six needed with four frozen is two to buy. An amount that can't be compared with what's frozen isn't guessed at and isn't to buy. The plate says both ("In the freezer: 1 lb chicken thighs. This needs 4."), and nothing is taken for that line. The sentence starts at the line that first puts the freezing in doubt: what's left just before that line, written as the Freezer writes it (to the hundredth once a dinner has drawn from it), and what that line and the dinner's later ones for the food need. Lines before it were counted off exactly and aren't said again. The freezing stays in doubt: later lines and dinners that need it say both too, a later dinner from its own first line for the food. One that can be compared still takes from it and buys what it doesn't cover, so no two count the same food, and once it's used up they're plain buys. A line with no amount and something frozen is had. The Extras take nothing.

**Checking off.** Each food on a plate is a button, the whole tile. One tap puts it in the basket and into the kitchen as Have, for every dinner on the List that needs it and for the Extras. **Add all** does that for each food on a dinner's plate. The freezer's sentences aren't foods to tap.

- It restocks the food's own Fridge or Pantry row, at any level. Without one it goes where the "Fill your kitchen" checklist puts it, else the shelf-life table, else a short written list (`lib/kitchen/put-away.ts`). Cans and cartons go in the pantry, and raw meat, poultry, fish and dairy never do. Food bought frozen has no amount to record, so frozen peas and the like go in the fridge. Something Picnic doesn't know goes in the basket only
- A food checked off stays off its dinner's plate when the kitchen later says it's low, and still counts against what's frozen, so no later dinner counts on that too. Out, or gone from the kitchen, it's needed again
- After a check-off the page says "Limes are in the basket." or "4 things are in the basket." with **Undo**. For meat, fish, bread and the like it adds what's needed ("Tuesday needs 2 lb.") and **Freeze the extra**, a link to Freeze some that comes back to the List. Ignoring it is skipping it. No amount is guessed
- The basket counts what was checked off today (US Central), each food once, and links to **In the basket**, closed at the end of the page: each food, its amount and **Put back**, which takes back everything of that food checked off today
- Undo and Put back return the kitchen row to how it was. A row changed since is left as it is and named. A food checked off more than once stays had while any of those check-offs stands, and Undo says it's still in the basket; once all are taken back, in any order, the kitchen and the List are as they were before the first. A dropped dinner's food is taken back too, so undoing the Drop doesn't bring it back as bought. Once the app restarts Undo is too late, and Put back only takes the food off and says the kitchen stays as it is

Also on the List:

- **Drop** takes the dinner off the List and off its night, with an Undo. Undo is refused if the night has been planned or recorded since, or the recipe was deleted, and is forgotten when the app restarts. A locked night says "Locked" and has no Drop
- Planning something else on a night, or deleting its recipe, also takes that night's food off the List. It's already in the kitchen
- A food that two dinners need, or a dinner and the Extras, is on each plate with its own amount, and each of those plates says the total under its foods ("Limes: 4 in all, for Fajitas and Soup."). Amounts add up with the same unit, or within US weights, metric weights, US volumes or metric volumes, in the larger unit used. A US volume that no one cup or spoon measures is written in two ("1 cup + 1 tbsp"), rounded up when two can't say it exactly. The rest are listed side by side ("1 can + 2 cups"), and a need with no amount beside one that has is "2 + some"
- Once a dinner's night has passed, its plate becomes one line at the top of the List, naming anything not bought, with Clear. It stays for seven days, unless the dinner was made, moved or dropped
- Things added by hand go on their own plate, Extras. "Add something" takes what and, if wanted, how much, and stays open for the next one. Its page lists the Extras not bought yet, each with Remove
- BasketCount sits beside the PrimaryButton, "Add something", once there's something in it

### Ask Claude

Opens with a short menu: Find a dinner, Add a recipe, Update the kitchen, Ask for a sticker or feature, and Just chat.

- The first four ask a few questions to tap through, such as how long we have and what we feel like. This part is written ahead and run by code, so it's quick, costs nothing and works while Claude is paused. Claude gets the answers only when it's needed.
- Every question can be skipped, and typing instead is always there.
- Find a dinner looks through saved recipes with code first, then offers to have Claude look further.
- Add a recipe turns what we say into a recipe someone else could cook from:
  - Claude fixes spelling, grammar and capital letters, puts the steps in order, and rewords them so they're clear.
  - It checks that the recipe holds together: every ingredient is used, every step has what it needs, and the amounts, servings, times and temperatures make sense for each other.
  - It asks about what's missing or odd instead of filling it in quietly. An amount or time it suggests is marked as a suggestion until we accept it.
  - Meat, eggs and the like get a safe cooking temperature if we didn't give one.
  - It keeps what makes the recipe ours. It doesn't swap ingredients or "improve" the dish unless we ask.
  - It can show a few similar recipes from online, to compare or to save instead. They keep their own source.
  - We see the finished recipe, with what Claude added or changed pointed out, before anything is saved.
- A sticker or feature request is saved as written. It doesn't need Claude.
- Just chat goes straight to typing.
- Claude's voice follows [branding.md](branding.md#claudes-voice).

### First-time setup

One page with every step on it, done in any order: who's eating (household and servings) and dinner time, allergies and foods to avoid, kitchen gear, recipe sites, pantry and fridge, first recipes, and what we like. Nothing is required, and all of it can be changed later in Settings. PrimaryButton: "Start planning".

### Settings

Opened from the small gear at the top right of every page. A SettingsTile for each thing in setup, plus what counts as easy, this month's Claude spending, backup and the Delish bookmark. Each tile shows what it's set to. An "allergies not set" reminder stays on top until it's answered.

### Allergies and foods to avoid

One page, linked from Recipes until Settings exists: allergies first, then foods to avoid. One tap for each of the nine major US allergens and gluten, and for the groups to avoid. "Another food" takes any food Picnic knows, by name or alias. A food that is one of the allergens is saved as the allergen, as are everyday words such as "dairy" or "seafood", and the page says so. A food that only contains one is saved alone, and the page points to the allergen. "No allergies here" is offered while allergies are not set. Removing an allergy asks first, and removing the last one leaves them not set, never "none".

## Stickers in the app

[Food Planner stickers](https://claude.ai/artifact/YcJT4eP4CrinMaytUKtsK7) shows each of these:

- **Month and Week:** one per dinner, plus badges for kinds of nights
- **After dinner:** what happened, first time, not again
- **New recipe:** where it's from, and picking its sticker
- **Recipe and List:** small ones beside ingredients, and one for each food on a DinnerPlate
- **Setup:** one tap for each of the nine major US allergens
- **Recipes:** filter by cookware, meatless, freezer or pinned (v1.1)
- **Stats, reminders and backup:** helpers such as the trophy, bell and light bulb
- **Missing stickers:** Claude notices when nothing fits well and the closest one is used meanwhile. In v1.2, Claude drafts a new drawing from the branding rules and it's only added once we approve it
- **FarmHeader:** dresses up for holidays with the holiday stickers: for the 7 days up to and including Easter, July 4, Halloween and Thanksgiving (US, the fourth Thursday of November), and from December 11 to 31 for the winter holidays

## Rules

- **Easy (default):** 2-4 servings, 45 minutes or less of hands-on time, about 10 ingredients not counting staples, one or two pans. Can be loosened for any night. Total time doesn't count, so a slow roast can be easy. If a recipe doesn't give hands-on time, Claude estimates it at import. Pages saved with the Delish bookmark or shortcut, and any import while Claude is paused, use the site's prep time instead. Either can be corrected
- **Allergies and foods to avoid:** one household list. An allergy blocks a recipe from every draft and warns if it's added by hand. A food to avoid is only left out of drafts. A food is on the list once: adding it as an allergy upgrades a food to avoid, and adding it to avoid never downgrades an allergy. Ingredients the code doesn't recognize say "check the label"; when the household has allergies, those recipes stay out of the draft and are offered beside it
- **Harder than it looked:** compares the recipe's stated time with our real times, plus the "Harder" answers
- **Loved, but it's been a while:** Loved it, and not made recently. How long counts as a while is a setting
- **Fixes and changes:** a fix to an import mistake, or a clarification of what a line means, goes in the Original. Only something we do differently is a change to Our version. The one way our version reaches the Original is "Make this the original", confirmed, for a recipe typed in by hand
- **Reading a line:** a food is a name from the catalog, and a line is only known when every word of it is accounted for. A word after a comma or in brackets can make it another food, as in "sugar (brown)", when the two together are a name, but never fresh produce into a canned or jarred food ("tomatoes, whole"); after a comma, a word that's a food of its own is a second thing. "Store-bought", "premade", "ready-made" and "prepared" are set aside only for a food that is always a made product, such as pesto: ready-made rice or chicken may be seasoned with anything
- **Categories:** a recipe can have more than one. When none fits, Claude suggests a new one, and it's added once we approve it
- **Servings:** code changes the amounts for the day, or for our version. Sizing never changes the Original, and an amount it can't fully read is marked and left as written
- **Kitchen gear:** in a draft, "A lot" is favored, "Sometimes" shows up less, "Ask first" is never put in the week without asking, and "Don't have" only appears if there's another way to cook it. Planning by hand notes "Ask first" and "Don't have" and leaves the pick to us
- **Another way to cook it:** the ask-first choices are use it, make it with gear we like, or pick another recipe. Claude suggests the new time and temperature, and keeps the same safe internal temperature for meat
- **Busy nights (v1.1):** only quick or slow cooker meals
- **Repeats (v1.1):** pinned favorites come back on schedule; everything else waits a set time
- **Levels:** have, low, out for the fridge and pantry. Perishables also get a use-by day guessed from typical shelf life. Only the freezer has amounts (ADR 0002)
- **Stand-ins:** some foods do for others when saying what the kitchen has, such as any plain milk for milk, or a lemon for lemon juice. The list is written out in `lib/kitchen/counts-as.ts`, nothing chains, and a specific food isn't covered by a general one: an onion isn't a red onion. Stand-ins are never used for allergies or foods to avoid
- **Staples:** salt, black pepper and peppercorns, plain, vegetable, canola and olive oil, cooking spray, flour and sugar are taken to be there until the kitchen has a row for one, and then go by it. Water and ice are always there
- **Amounts:** the fridge and pantry never say how much, so Have may still be too little. A line's amount is compared with the freezer only when every freezing of that food can be: the same unit, pounds or ounces with any weight, or plain counts. Grams and kilograms get a tenth of leeway, since recipes call 500 g a pound. A range needs its low end. A size in brackets, as in "2 lb (900 g)", is passed over. On a recipe's marks, lines with "plus", a can or package size, or two foods aren't compared, and two lines needing the same frozen food aren't added up. The List does add those lines up, and counts both amounts of a "plus" line
- **Frozen food:** counts as in stock. A dinner that uses it gets a thaw note on the Week page the day before (see Week), and the List only asks for what's missing
- **Plan priorities:** allergies and foods to avoid always apply, then expiring food, frozen food, leftover ingredients, and variety
- **Online finds:** trusted sites first, then about 4.5+ stars with 100+ reviews. Allrecipes only counts when highly rated

## Learning us (v1.1)

- Code works out the patterns from ratings, changes, times and repeats, and gives Claude a short summary when it drafts a week
- The app shows what it learned and asks before acting on it ("You add extra lime to almost everything")
- Anything it learned can be corrected or removed

## Data sources and refresh

- **Website import:** our own reader of a page's schema.org recipe data, one page per pasted link. Claude becomes the fallback for pages it can't read in step 10. A site that refuses isn't worked around: ask for a photo or pasted text. robots.txt isn't checked for a single page a person asked for. Delish links aren't fetched (ADR 0007)
- **Photo, PDF, typing and chat import:** Claude turns it into the same recipe shape, shown for a quick check before saving
- **Kitchen:** checked-off list items, photos of receipts or the fridge, and chat
- **Ask Claude:** one button on every page, for adding a recipe from memory, finding one by criteria, updating the kitchen, and asking for a feature or a sticker. Requests go on a private list in the app
- **Online finding:** part of Ask Claude. Saved recipes first, then Claude's web search, trusted sites first. Nothing is saved until we pick it
- **Trusted sites (editable in setup):** [RecipeTin Eats](https://www.recipetineats.com/), [Budget Bytes](https://www.budgetbytes.com/), [Delish](https://www.delish.com/), [Damn Delicious](https://damndelicious.net/), [Once Upon a Chef](https://www.onceuponachef.com/), [Spend With Pennies](https://www.spendwithpennies.com/), [Smitten Kitchen](https://smittenkitchen.com/), [Allrecipes](https://www.allrecipes.com/) (highly rated only), [One Dish Kitchen](https://onedishkitchen.com/), and [NYT Cooking](https://cooking.nytimes.com/) and [America's Test Kitchen](https://www.americastestkitchen.com/), whose paid recipes are skipped without a subscription
- **Left off on purpose:** Serious Eats, Bon Appétit, Epicurious and Food Network
- **History:** every night keeps what was planned and what really happened

## Architecture sketch

- Next.js + TypeScript on the VPS with docker compose, at picnic.dvdby.cc behind a Cloudflare Tunnel and Cloudflare Access
- SQLite for storage. Recipe photos are kept; receipt and fridge photos are deleted once confirmed
- **Claude's jobs:** reading recipes and photos, estimating hands-on time, suggesting what cooking used up, drafting the week, finding recipes when asked, noting feature and sticker requests, suggesting a sticker and categories, noticing missing ones, and suggesting another way to cook something. A cheaper model for imports, a stronger one for planning
- Ordinary code, not Claude, matches ingredients, counts what to buy, works out stats, and checks every plan against allergies and foods to avoid
- An API key, with spend tracked per call: warn at $60, pause Claude's jobs at $80 a month, and a matching limit on the API account. The owner's plan includes $100 of API credits a month, which pay for it. Everything else keeps working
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
