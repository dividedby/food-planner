# 8. Meal history and learning

Date: 2026-12-31
Status: Accepted.

## Context

The app should get better at planning for us, and we want to look back at what we ate. History that isn't recorded from the start can't be recovered later.

## Decision

- Every night keeps what was planned and what really happened, separately.
- One shared rating per meal, plus notes, changes, whether it was as easy as it said, and how long it took. All of it can be skipped.
- "Cooked it" and "Made it" are one action. If we cooked something else, the planned dinner is offered the next open night, or dropped.
- In v1.1, code finds the patterns, Claude gets a short summary when it drafts, and the app asks before acting on anything it learned. Anything learned can be corrected or removed.

## Consequences

- v1 records everything v1.1's stats need, before anything uses it.
- Editing a recipe later must not rewrite what a past night says we ate.

Amended 2027-01-01: a simple meal is planned with its own picks for that night, how many are eating and which extras, and neither is a change. The recorded night keeps only what was chosen, with its amounts typed for one and read at that number, or marked as for each person when the number was skipped. Editing the meal later does not rewrite it.
