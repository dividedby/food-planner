# 4. SQLite with Drizzle on the VPS

Date: 2026-12-31
Status: Accepted.

## Context

One household on a small server doesn't need a database server.

## Decision

One SQLite file through better-sqlite3, with Drizzle for the schema and migrations, in WAL mode. Recipe photos are files beside it. Receipt and fridge photos are deleted once we've confirmed what was read.

## Consequences

- Migrations are an explicit deploy step, never run at app start. They must stay readable by the previous release, because a failed deploy rolls back the app and not the data.
- Backups cover the database and the photo folder together.
- One running copy of the app at a time.
