# 3. What Claude does, and what code does

Date: 2026-12-31
Status: Accepted.

## Context

Claude is good at reading messy recipes and photos and at putting together a varied week. It costs money per call, varies from run to run, and shouldn't be the last check on an allergy.

Anthropic's published guidance is that an app shouldn't route other people's requests through a plan login, so a household app needs an API key. Some plans include monthly API credits that a key can use. The owner's includes $100 a month, which is why the limits below were raised from $8 and $10 before anything was built.

## Decision

- **Claude** reads recipes from photos, PDFs, typing and chat, and from web pages the code can't parse; estimates hands-on time when a recipe doesn't give it (except pages saved with the Delish bookmark or shortcut, and imports while Claude is paused, which use the site's prep time); reads fridge and receipt photos; drafts the week when asked; finds recipes, saved or online, when asked; notes feature and sticker requests; and suggests stickers, what cooking used up, and another way to cook something.
- **Code** matches ingredients, adds up the List, works out stats, and checks every draft and every recipe against allergies, foods to avoid and gear.
- An ingredient the code doesn't recognize is flagged "check the label", never assumed safe. When the household has allergies, a recipe with one stays out of the draft and is offered beside it.
- A cheaper model imports and a stronger one drafts. Model ids live in config.
- Use an API key. Track the cost of each call, web search fees included, warn at $60 and pause Claude features at $80 a month, with a matching limit on the API account.

Built 2027-01-01, the first part: `lib/claude` is the one module that calls the API, and an eslint rule keeps the SDK out of everything else. Before a call it writes down the most the call could cost and refuses one that could pass $80, then puts the real cost in its place. A call whose answer never came keeps the most. The one job so far is the look at a recipe's wording, with Claude Haiku 5.5. Code throws away any suggestion that changes amounts or weakens an allergy warning, and words the questions itself.

Amended 2027-01-01, after the first real trial. Throwing away every suggestion that dropped a warning blocked the useful ones, since "oil" may have peanut or soy and "olive oil" doesn't. The owner: "it's good to avoid allergens but not at the expense of just blocking anything that is oil because it may be an allergen oil. If the code can't confirm can't Claude?" So:

- A "has" is never lost or softened.
- A "may have" that came from a broad name can go when a wording names one of its kinds. Code holds the list of broad names and their kinds (`lib/allergy/broad.ts`), and the choice says what it clears before it's picked.
- Claude is asked which kind is meant, or the likeliest ones. It never clears a warning by itself: we confirm each one, and a line left as written keeps its warning.
- Code checks each choice against the household's allergies and foods to avoid, flags it and puts it last. Claude is told nothing about the household.

## Consequences

- Website imports the code can read, moving dinners, the List and the kitchen all keep working at the cap.
- Every Claude call goes through one module, or the cap doesn't hold.
- Ingredient names need an alias table ("scallions" and "green onions"), and it will need tending.
