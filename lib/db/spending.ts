import { and, gte, lt, sum } from "drizzle-orm";
import type { Db } from "./client";
import { claudeCalls } from "./schema";

/** Records one Claude call. The cost is in micro-dollars, rounded up. */
export function recordClaudeCall(
  db: Db,
  call: Omit<typeof claudeCalls.$inferInsert, "id" | "at">,
  now: Date,
) {
  // Drop float noise first, so 3.0000000000000004 doesn't become 4.
  const costMicros = Math.ceil(Number(call.costMicros.toFixed(6)));
  db.insert(claudeCalls)
    .values({ ...call, costMicros, at: now })
    .run();
}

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
