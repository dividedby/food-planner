# 5. Hosting: compose on the VPS behind Cloudflare Access

Date: 2026-12-31
Status: Accepted.

## Context

The app holds household data and can spend money on Claude calls, so it shouldn't be public.

## Decision

Deploy with this repo's own `compose.yaml` and a GitHub Actions workflow that builds the image in CI. Expose it through a Cloudflare Tunnel at picnic.dvdby.cc with Cloudflare Access; origin ports stay closed. Access decides who gets in, so the app has no passwords. Trunk-based: `main` is prod, with no staging environment.

## Consequences

- Everyone Access lets in is the household and can do everything.
- Tools that call the app from outside a signed-in browser, such as an iPhone shortcut, can't simply post to it (ADR 0007).
- The repo is public under MIT, so it never holds household data, and test pages are made up.
