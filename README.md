# Picnic

A household dinner planner: keep recipes, track the kitchen, plan easy weekly dinners that use up what's there, and remember what was good.

Status: early build. Tooling, CI, the artwork and the components are in place (all shown at `/components`), and the app can be added to a home screen. Recipes can be added from a pasted link or typed in, then browsed, searched, filtered, read, changed (with the original kept), corrected and deleted. A recipe typed in by hand can also take our version as its original, once confirmed. With an API key set, Claude checks a recipe's wording and asks before anything changes. A recipe can have several categories, and is found under each. A recipe's ingredient amounts can be shown for another number of servings, and our version can keep a size of its own. A dinner that needs no recipe can be saved as a simple meal, with what you need and extras, and given steps later to become a recipe. Planning one asks how many are eating and which extras, and only what's needed and ticked goes on the List. Allergies and foods to avoid are entered on their own page (linked from Recipes), and each recipe, and its row in the list, says what was found. The Kitchen keeps what's in the fridge and pantry as have, low or out, with use-by days and a Use soon list, and what's in the freezer with amounts and the day each was frozen. Kitchen gear, linked from the Kitchen, says how much each appliance and pan gets used. A recipe marks each ingredient Have, Low or Buy from what's in the kitchen, and the Recipes list groups recipes by how much there is to get. The Week, where the app opens, plans dinners by hand: a saved recipe, leftovers or eating out for each night. Nights can be moved or swapped (by dragging too), locked and marked as special, and a long dinner says when to start, counted back from the household's dinner time. A Month view, a tab away from the Week, shows what's planned each day and which nights are special. After dinner, one tap says how a night went, or "Cooked it" on a recipe does. A couple of taps then say what's left of the food it used, the meal can be rated, what we did differently can be noted on the night, a dinner that wasn't made is offered another night, and a mis-tap can be undone. The shopping List shows what the dinners planned to the end of next week still need, less what's frozen, with Extras added by hand. Tapping a food there checks it off into a basket and the kitchen. The day before a dinner that uses the freezer, the Week says what to thaw. It runs at picnic.dvdby.cc behind a sign-in, and each merge to `main` deploys. So far Stats only says what it will show. [docs/plans/v1.md](docs/plans/v1.md) is the approved v1 plan.

## v1

- **Recipes:** import from a website, photo, PDF, typing or chat. Changes worth keeping become "our version"; the original stays, unless we make ours the original for a recipe we typed in
- **Kitchen:** fridge and pantry as have, low or out, with use-by days, plus a freezer with amounts
- **Plan:** a week drafted by Claude on request, a month calendar, and moving dinners around
- **After dinner:** one shared rating, what changed, and how long it really took
- **List:** what the week needs, with totals and the dinners they're for
- **Ask Claude:** find a recipe by what we feel like, add one from memory, or ask for a feature or sticker
- **Setup:** allergies, foods to avoid, kitchen gear and more. All of it can be skipped

## Develop

Needs Node 24 or newer and pnpm.

```sh
pnpm install
pnpm db:migrate
pnpm dev
```

Then open <http://localhost:3000>. The database is `data/picnic.db` unless `DATABASE_PATH` says otherwise. The other commands are in [CLAUDE.md](CLAUDE.md#commands).

## Deploy

A merge to `main` is deployed by GitHub Actions. The app only answers people signed in through Cloudflare Access; `pnpm dev` isn't checked. Setup and operations: [deploy/README.md](deploy/README.md).

## Docs

- [CONTEXT.md](CONTEXT.md): glossary
- [docs/design.md](docs/design.md): goals, screens, rules, architecture
- [docs/branding.md](docs/branding.md): name, icon, stickers, palette, type, voice
- [docs/adr/](docs/adr/): decisions
- [docs/plans/v1.md](docs/plans/v1.md): v1 plan, step by step
- [deploy/README.md](deploy/README.md): hosting runbook
- [Design reference](https://claude.ai/artifact/7SASJVYMD8t3jxK9tj6TBA): the visual source of truth (private link)

## License

[MIT](LICENSE)
