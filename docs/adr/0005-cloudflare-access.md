# 5. Hosting: compose on the VPS behind Cloudflare Access

Date: 2026-12-31
Status: Accepted.

## Context

The app holds household data and can spend money on Claude calls, so it shouldn't be public.

## Decision

Deploy with this repo's own `compose.yaml` and a GitHub Actions workflow that builds the image in CI. Expose it through a Cloudflare Tunnel at picnic.dvdby.cc with Cloudflare Access; origin ports stay closed. Access decides who gets in, so the app has no passwords. Trunk-based: `main` is prod, with no staging environment.

Amended 2026-12-31: the app also verifies Access's signed token (`Cf-Access-Jwt-Assertion`) on every request, static files included, because it can spend money and a wrong tunnel or Access setting shouldn't expose it. Only a token carrying an email passes, so service tokens don't. Production fails closed: missing settings or unreachable keys answer 503, a missing or bad token 403. Only `GET`/`HEAD /api/health` is open, for the container and deploy health checks. `pnpm dev` isn't checked.

## Consequences

- Everyone Access lets in is the household and can do everything.
- Tools that call the app from outside a signed-in browser, such as an iPhone shortcut, can't simply post to it (ADR 0007).
- The repo is public under MIT, so it never holds household data, and test pages are made up.
- Production needs `ACCESS_TEAM` and `ACCESS_AUD`, and the server must reach the team's key address.
- A browser must send its sign-in cookie for everything, so the manifest link asks for credentials.
- Any future caller without a person behind it needs this decision revisited.
