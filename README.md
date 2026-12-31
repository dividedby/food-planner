# Picnic

A household dinner planner: keep recipes, track the kitchen, plan easy weekly dinners that use up what's there, and remember what was good.

Status: early build. Tooling, CI, the artwork and the components are in place (all shown at `/components`), and the app can be added to a home screen. The database and its migrations are in place, but no page uses it yet. The image, sign-in check and deploy are ready; the server setup in [deploy/README.md](deploy/README.md) is still to be done. So far the home page is the farm header and bottom nav, and Stats says what it will show. [docs/plans/v1.md](docs/plans/v1.md) is the approved v1 plan.

## v1

- **Recipes:** import from a website, photo, PDF, typing or chat. Changes worth keeping become "our version"; the original stays
- **Kitchen:** fridge and pantry as have, low or out, with use-by days, plus a freezer with amounts
- **Plan:** a week drafted by Claude on request, a month calendar, and moving dinners around
- **After dinner:** one shared rating, what changed, and how long it really took
- **List:** what the week needs, with totals and the dinners they're for
- **Setup:** allergies, foods to avoid, kitchen gear and more. All of it can be skipped

## Develop

Needs Node 24 or newer and pnpm.

```sh
pnpm install
pnpm dev
```

Then open <http://localhost:3000>. No page uses the database yet, so `pnpm db:migrate` isn't needed before `pnpm dev`; once pages do, run it first. The other commands are in [CLAUDE.md](CLAUDE.md#commands).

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
