# 1. Build our own

Date: 2026-12-31
Status: Accepted.

## Context

Grocy tracks quantities and expiry dates, Mealie and Tandoor keep recipes and a calendar, and Pantry Raider ranks recipes by what's in stock on top of Grocy. Each covers part of this, and none plans the week the way we want or remembers how dinners went.

## Decision

Build one app for recipes, kitchen, plan and history. Borrow ideas from Pantry Raider (rank by what's in stock, use expiring food first). Dinners only in v1.

## Consequences

- We own the upkeep that an existing project would have shared.
- One household, one kitchen, one plan. No roles or permissions.
