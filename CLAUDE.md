# CLAUDE.md

Picnic (repo `food-planner`): a household web app at picnic.dvdby.cc that stores recipes, tracks the kitchen, plans easy weekly dinners that use up what we have, and remembers what we ate and liked. Read CONTEXT.md and docs/adr/ before changing behavior; they beat memory. Screens and components follow the [design reference](https://claude.ai/artifact/7SASJVYMD8t3jxK9tj6TBA), the visual source of truth; docs/design.md and docs/branding.md are its written form.

## Commands

pnpm only, Node 24 or newer.

- `pnpm dev`, `pnpm build`, `pnpm start`
- `pnpm test`: Vitest, at most 2 workers locally. Run single files (`pnpm test tests/stickers.test.ts`) and let CI run the whole suite
- `pnpm lint`
- `pnpm typecheck`: `next typegen`, then `tsc --noEmit`
- `pnpm format`, `pnpm format:check`
- `pnpm db:generate`: write a migration after changing `lib/db/schema.ts`
- `pnpm db:migrate`: apply migrations to `DATABASE_PATH` (default `data/picnic.db`)
- `shellcheck deploy/*.sh scripts/*.sh`, `shfmt -d -i 2 deploy/*.sh scripts/*.sh`

## Rules

- pnpm only, never npm or yarn. Next.js + TypeScript, Vitest, SQLite with Drizzle (ADR 0004).
- Style with CSS Modules, one `components/Name.tsx` and `Name.module.css` pair each, using the color tokens in `app/globals.css`. No Tailwind or UI library. Hex colors stay in `globals.css`, apart from illustration paths and the browser colors in `app/layout.tsx` and `app/manifest.webmanifest/route.ts`.
- Claude reads and drafts. Code matches ingredients, adds up the list, and checks allergies (ADR 0003). Those three are test-first.
- An ingredient the code doesn't recognize is never treated as safe for an allergy. Flag it "check the label".
- Every Claude call goes through `lib/claude`, so the monthly cap holds.
- Never overwrite an original recipe with our changes; kept changes go to Our version. Only two things update a saved Original (ADR 0009): `correctOriginal`, for a fix or a clarification we confirm, and `makeOriginal`, for "Make this the original" on a recipe typed in by hand, never one from a website, once confirmed.
- Only the Freezer has amounts. Fridge and Pantry items are have, low or out (ADR 0002).
- Nothing in setup is required, and every question after dinner can be skipped. Never block a screen on missing setup.
- Never put an "Ask first" gear recipe in the week without asking.
- If a site blocks us, fall back to a link, photo, PDF or pasted text. Don't work around the block.
- Pages saved with the Delish bookmark or shortcut are read by code, never sent to Claude. Drafting may use their title, category, times and ingredients, never the steps (ADR 0007).
- Never check out at a store. Stop at the list or cart (ADR 0006).
- Identity comes from Cloudflare Access; never add passwords (ADR 0005).
- `proxy.ts` checks the Access token on every request. Never give it a `matcher` or a second open path.
- Stickers come from `public/stickers/`. New ones follow docs/branding.md and are added only after the owner approves them.
- Public repo: only the handle dividedby, no real names or emails, no household data. Test fixtures are made-up recipes and pages, never saved copies of real sites.
- Secrets stay in env files on the server. Never commit, log or paste them; `.env.example` lists names only.
- Deploys go through CD. Don't call something fixed until it has run for real. The exception is what runs as root on the host: `compose.yaml` and the files in `deploy/` are installed by hand (`deploy/README.md`).
- Migrations must stay readable by the previous release: add first, remove in a later deploy.

## Workflow

- Trunk-based: `feature/*` → PR → `main` (prod). No staging environment, so no staging branch.
- Merge commits only. CHANGELOG.md `## [Unreleased]` is updated in the same PR as the change.
- Issues follow docs/agents/issue-tracker.md and docs/agents/triage-labels.md; loose ideas go to the Idea Inbox issue (docs/agents/idea-inbox.md).
