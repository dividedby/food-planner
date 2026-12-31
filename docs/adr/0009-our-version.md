# 9. Our version

Date: 2026-12-31
Status: Accepted.

## Context

We tweak recipes, and the tweak that worked is easy to forget. Overwriting the recipe loses what it said to begin with.

## Decision

Our changes never overwrite the original. Each one is stored on its own and marked Keep it or Not again. Changes marked Keep it make up our version, which is what we see next time. The original is one tap away.

Amended 2026-12-31: an import mistake is corrected in the original, so it matches the source. Anything we did differently is still a change. Allergy checks run again after a correction too.

## Consequences

- Matching, the List and allergy checks use our version when there is one.
- A kept change can add an allergen, so allergy checks run again when our version changes.
- Importing the same recipe again must not touch our version.
