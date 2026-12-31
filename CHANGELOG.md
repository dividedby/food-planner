# Changelog

Tracked surfaces: the Picnic web app (`app/`, `components/`, `lib/`), its data files (`data/`, `public/`), deploy (`Dockerfile`, `compose.yaml`, `.github/workflows/`), and docs (`CLAUDE.md`, `CONTEXT.md`, `docs/`, root markdown).

All notable changes to this project are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/).

## [Unreleased]

### Added

- The database: SQLite through Drizzle, with its first migration (`pnpm db:migrate`), for the household, recipes and our changes, the kitchen, nights, the List and Claude spending. No page uses it yet. A past night keeps its own copy of what was eaten, and an import mistake can be corrected in the original, which also renames the nights still to happen. Replacing a night's dinner takes its food off the List, and an allergy is never downgraded to a food to avoid.
- The rest of the v1 components, all on `/components`: NightCard, DropSlot, Basket, Tub, IceCube, KitchenDoor (swings open, or opens at once with reduced motion), KitchenInside, KitchenShelf, ShelfFood, DinnerPlate, BasketCount, SettingsTile, Podium and GearLink.
- Holiday farm scenes: FarmHeader shows Easter, July 4, Halloween, Thanksgiving or winter holiday stickers in their weeks.
- A Stats page that says what it will show, and installable app support: a web manifest and PNG icons.
- The Picnic look: the branding colors in light and dark, the three fonts, and the first components (FarmHeader, PicnicBlanket, MealSticker, DayTile, ChoiceTile, TapeLabel, StickyNote, FolderCard, FolderTabs, RuledRow, StateChip, PrimaryButton and BottomNav), each shown in both themes on `/components`. The home page has the FarmHeader and BottomNav.
- App scaffold: Next.js with TypeScript, showing a blank Picnic page, plus ESLint, Prettier and Vitest.
- CI (lint, typecheck, test, build, actionlint, gitleaks and the `ci-ok` gate), a format check, and Dependabot for actions and npm.
- The five sticker files and the app icon in `public/`.
- Repo docs: CLAUDE.md, CONTEXT.md, ADRs 0001-0009, the design and branding docs, and the v1 plan.
- Design for the remaining v1 screens: Recipes, List, First-time setup, Settings, and a Kitchen with doors that open. Food shows in its own packaging, a basket, a tub or an ice cube.
