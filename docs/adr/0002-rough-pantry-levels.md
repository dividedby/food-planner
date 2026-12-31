# 2. Rough levels, except the freezer

Date: 2026-12-31
Status: Accepted.

## Context

Exact inventory needs constant upkeep, and that upkeep is what makes people quit. But frozen food is different: if we buy 6 chicken thighs, use 2 and freeze 4, then "have" isn't enough to plan with. Frozen amounts also change rarely, because food goes in and comes out in deliberate steps.

## Decision

- Fridge and Pantry items are have, low or out. No amounts and no barcodes.
- Perishables get a use-by day, filled in from a table of typical shelf life, shown as a guess and easy to change.
- Freezer items have an amount we set and the day they were frozen.
- Checking off a List line offers to freeze what the week won't use, in one skippable line.
- Drafts use expiring food first, then frozen food. The List subtracts what's frozen: need 6, have 4 frozen, buy 2.

## Consequences

- The same food can be in the fridge at a level and in the freezer with an amount.
- The app never claims to know how much is in the fridge or pantry, so "have" may still be too little for a big recipe.
- Amounts in different units ("4 thighs", "1 lb") can't always be subtracted. When they can't, the List shows both instead of guessing.
