# 6. Store plug-ins

Date: 2026-12-31
Status: Accepted.

## Context

H-E-B is the first store planned, and it has no official public API that we found. An unofficial client exists that needs a login, could break, and may conflict with their terms. Kroger and Instacart have official APIs; Instacart's makes a link where the shopper picks the store.

## Decision

The in-app List comes first and always works. A store is a separate plug-in behind one small interface that fills that store's list or cart. We always check out ourselves. H-E-B is planned for v1.2, after its terms have been read.

## Consequences

- A broken plug-in never blocks shopping.
- v1 builds only the List, not the interface.
