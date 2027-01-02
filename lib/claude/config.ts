// What Claude is used for, what each model costs and where spending stops
// (ADR 0003). No SDK here, so the database code can read the limits.

/** Which model does each job. */
export const MODELS = { look: "claude-haiku-5-5" } as const;
export type Job = keyof typeof MODELS;

/** Dollars per million tokens. A longer prompt has its own rates. */
type Rates = { in: number; out: number };
export const PRICES: Record<
  (typeof MODELS)[Job],
  { upTo: number; short: Rates; long: Rates }
> = {
  "claude-haiku-5-5": {
    upTo: 100_000,
    short: { in: 0.1, out: 0.5 },
    long: { in: 0.5, out: 2.5 },
  },
};
/** Cache writes and reads, against the input rate. */
export const CACHE_WRITE = 1.25;
export const CACHE_READ = 0.1;

/** Dollars in a month */
export const WARN = 60;
export const PAUSE = 80;

export const JOBS: Record<
  Job,
  { maxTokens: number; timeoutMs: number; effort: "low" | "medium" | "high" }
> = {
  // The limit leaves room for thinking, which counts toward it.
  look: { maxTokens: 8000, timeoutMs: 20_000, effort: "medium" },
};
