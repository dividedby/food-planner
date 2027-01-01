# Changelog

Tracked surfaces: the Picnic web app (`app/`, `components/`, `lib/`), its data files (`data/`, `public/`), deploy (`Dockerfile`, `compose.yaml`, `deploy/`, `.github/workflows/`), and docs (`CLAUDE.md`, `CONTEXT.md`, `docs/`, root markdown).

All notable changes to this project are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/).

## [Unreleased]

### Added

- The groundwork for adding a recipe from a link, with no screen using it yet (`lib/import`). It fetches one public web page, refusing private and local addresses (plus any in `IMPORT_BLOCKED_ADDRESSES`) on every redirect, with limits on time, size and fetches at once, and logs only the hostname and reason. It reads the recipe's title, ingredients, steps, servings and times from the page's schema.org data as plain text. New dependencies: `htmlparser2` and `entities`.
- Allergy and foods-to-avoid checks (`lib/allergy`), not yet used by any page. Every catalog food is tagged for the nine major US allergens, gluten, pork, beef, poultry, other meat and alcohol, and a food can't be added without deciding. A recipe's ingredient lines, title, steps and notes are checked, including names the catalog doesn't know, such as "groundnut" or "whey". A line Picnic doesn't fully understand is never passed. The tags come from general knowledge, not from product labels.
- More foods and phrasings in the ingredient reader: jasmine and arborio rice, low-fat milk, English muffins, Italian breadcrumbs, more peppers, onions, potatoes, peas, mushrooms and cheeses, dried cranberries, chili crisp and sweet chili sauce, and words such as slivered, salted, roasted and full-fat.
- Recipes: change, fix, edit and delete. "Change it" records one thing we did differently (an ingredient or step added, swapped or left out, the title, category, servings or times, or just a note), marked Keep it or Not again. A recipe's page lists our changes in plain words, each one switchable, and says when one no longer fits. "Fix a mistake" corrects the Original line by line. Edit details covers the source, page, web address and sticker. Deleting has its own page, and past dinners keep their record. A save over someone else's is refused with the typed text kept.
- A page to try again from when something goes wrong.
- Recipes: add one by typing it, with where it's from, facts, ingredients, steps and a sticker (picked for you, or chosen from all of them). Only the title is required, a web address saved before links to that recipe, and sending the same form twice saves once. The Recipes list is A to Z with search and filters by category, source and, once a dinner has been rated, rating. A recipe's page has Our version and Original tabs and marks ingredient lines Picnic doesn't know yet. All of it works before JavaScript loads. Web addresses that differ only by http or https, "www.", a trailing slash, a #fragment or tracking parameters count as the same recipe. A new source name asks what kind it is, unless there is a web address. A title with nothing to see in it counts as empty.
- A "Nothing here" page with the bottom nav, for pages that are gone or not built yet.
- Stickers picked for more dish names, such as cheeseburgers, pancake, chili dogs and enchilada. Eggplant parmesan gets the eggplant, and spaghetti squash isn't drawn as pasta.
- The trusted recipe sites in `data/recipe-sites.json`. Nothing reads them yet.
- More foods and phrasings in the ingredient reader: russet and Yukon Gold potatoes, flank steak, vegetable stock, Mexican cheese blend, thyme leaves, "undrained", "casings removed", "1-inch piece" of ginger, and a capital T for tablespoon with a small t for teaspoon. "Garlic and kosher salt" is no longer read as garlic salt.
- An ingredient reader (`lib/ingredients`) and a typed food catalog. It reads amounts, can sizes, preparation and choices such as "butter or margarine". A food is only recognised by its whole name or a listed alias, and anything it can't account for is reported, never guessed.
- Security headers on every page: HTTPS only, no embedding in other sites, no content-type guessing, and a short referrer.
- Deploy to the server: a multi-platform image, `compose.yaml`, a workflow that re-runs CI, then snapshots the database, migrates and goes back to the previous image if the health check fails, a health alert, a tunnel service and a `picnic-restore` command that swaps in a snapshot or backup and keeps the old database (`deploy/README.md`). CI builds and smoke-tests the image and checks the shell scripts, and Dependabot follows the base image.
- `/api/health`, which fails on a database that isn't migrated.
- In production the app checks the Cloudflare Access token on every request and only lets a signed-in person through (`ACCESS_TEAM`, `ACCESS_AUD`). The manifest link sends the sign-in cookie, so installing to the home screen works behind Access.
- The database: SQLite through Drizzle, with its first migration (`pnpm db:migrate`), for the household, recipes and our changes, the kitchen, nights, the List and Claude spending. A past night keeps its own copy of what was eaten, and an import mistake can be corrected in the original, which also renames the nights still to happen. Replacing a night's dinner takes its food off the List, and an allergy is never downgraded to a food to avoid.
- The rest of the v1 components, all on `/components`: NightCard, DropSlot, Basket, Tub, IceCube, KitchenDoor (swings open, or opens at once with reduced motion), KitchenInside, KitchenShelf, ShelfFood, DinnerPlate, BasketCount, SettingsTile, Podium and GearLink.
- Holiday farm scenes: FarmHeader shows Easter, July 4, Halloween, Thanksgiving or winter holiday stickers in their weeks.
- A Stats page that says what it will show, and installable app support: a web manifest and PNG icons.
- The Picnic look: the branding colors in light and dark, the three fonts, and the first components (FarmHeader, PicnicBlanket, MealSticker, DayTile, ChoiceTile, TapeLabel, StickyNote, FolderCard, FolderTabs, RuledRow, StateChip, PrimaryButton and BottomNav), each shown in both themes on `/components`. The home page has the FarmHeader and BottomNav.
- App scaffold: Next.js with TypeScript, showing a blank Picnic page, plus ESLint, Prettier and Vitest.
- CI (lint, typecheck, test, build, actionlint, gitleaks and the `ci-ok` gate), a format check, and Dependabot for actions and npm.
- The five sticker files and the app icon in `public/`.
- Repo docs: CLAUDE.md, CONTEXT.md, ADRs 0001-0009, the design and branding docs, and the v1 plan.
- Design for the remaining v1 screens: Recipes, List, First-time setup, Settings, and a Kitchen with doors that open. Food shows in its own packaging, a basket, a tub or an ice cube.
