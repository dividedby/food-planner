import { and, eq, gte, lt, sum } from "drizzle-orm";
import { PAUSE, WARN } from "../claude/config";
import type { Db } from "./client";
import { claudeCalls } from "./schema";

const DOLLAR = 1_000_000;

// Drop float noise first, so 3.0000000000000004 doesn't become 4.
const roundUp = (micros: number) => Math.ceil(Number(micros.toFixed(6)));

/** Micro-dollars spent in the UTC month that `now` falls in. */
export function monthSpendMicros(db: Db, now: Date): number {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const row = db
    .select({ total: sum(claudeCalls.costMicros) })
    .from(claudeCalls)
    .where(
      and(
        gte(claudeCalls.at, new Date(Date.UTC(year, month, 1))),
        lt(claudeCalls.at, new Date(Date.UTC(year, month + 1, 1))),
      ),
    )
    .get();
  return Number(row?.total ?? 0);
}

export function spendThisMonth(db: Db, now = new Date()) {
  const micros = monthSpendMicros(db, now);
  const state =
    micros >= PAUSE * DOLLAR
      ? ("paused" as const)
      : micros >= WARN * DOLLAR
        ? ("warn" as const)
        : ("ok" as const);
  return { micros, state };
}

/**
 * Sets aside the most a call could cost, before it's made. Null when that would
 * take the month past the limit. The row keeps the most until it's settled, so
 * two calls at once can't pass the limit and a crash loses no spending.
 */
export function reserveClaudeCall(
  db: Db,
  call: { job: string; model: string; costMicros: number },
  now: Date,
): number | null {
  const costMicros = roundUp(call.costMicros);
  return db.transaction(
    (tx) => {
      if (monthSpendMicros(tx, now) + costMicros > PAUSE * DOLLAR) return null;
      return tx
        .insert(claudeCalls)
        .values({
          ...call,
          costMicros,
          at: now,
          inputTokens: 0,
          outputTokens: 0,
          settled: false,
        })
        .returning()
        .get().id;
    },
    // Locks before the total is read.
    { behavior: "immediate" },
  );
}

/** Puts what a call really cost in place of the most it could have. */
export function settleClaudeCall(
  db: Db,
  id: number,
  cost: {
    inputTokens: number;
    outputTokens: number;
    cacheWriteTokens: number;
    cacheReadTokens: number;
    costMicros: number;
  },
) {
  db.update(claudeCalls)
    .set({ ...cost, costMicros: roundUp(cost.costMicros), settled: true })
    .where(eq(claudeCalls.id, id))
    .run();
}
