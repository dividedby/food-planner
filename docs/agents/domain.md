# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`CONTEXT.md`** at the repo root: the domain glossary (Night, Draft, Our version, Level, Frozen amount, Buy, …). This repo uses `CONTEXT.md` where other repos use `GLOSSARY.md`.
- **`docs/adr/`**: read the ADRs that touch the area you're about to work in.

This is a **single-context** repo: one root `CONTEXT.md`.

## Use the glossary's vocabulary

When your output names a domain concept (an issue title, a refactor proposal, a test name), use the term as defined in `CONTEXT.md`. Don't drift to synonyms it avoids (e.g. "Food to avoid", not "dislike"; "Hands-on time", not "prep time").

If the concept isn't in the glossary, either you're inventing language the project doesn't use, or there's a real gap to add.

## Flag ADR conflicts

If your output contradicts an existing ADR, say so explicitly rather than silently overriding it:

> _Contradicts ADR 0002 (rough levels, except the freezer), but worth reopening because…_
