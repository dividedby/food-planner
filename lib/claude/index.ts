// Every Claude call goes through here, so the monthly limit holds (ADR 0003).
// Nothing else imports the SDK. Server only.

import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import type { Db } from "../db/client";
import {
  reserveClaudeCall,
  settleClaudeCall,
  spendThisMonth,
} from "../db/spending";
import {
  CACHE_READ,
  CACHE_WRITE,
  JOBS,
  MODELS,
  PAUSE,
  PRICES,
  type Job,
} from "./config";

// In production the key only ever goes here. Elsewhere ANTHROPIC_BASE_URL can
// point at a stand-in.
const API = "https://api.anthropic.com";
// What the API adds to a prompt on its own, counted generously
const OVERHEAD = 1000;

const readKey = () => process.env.ANTHROPIC_API_KEY?.trim() || undefined;

export type Why = "off" | "paused" | "failed";
export type Answer = { ok: true; answer: unknown } | { ok: false; why: Why };

type Tokens = {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
};

/** In micro-dollars: dollars per million tokens is micro-dollars per token. */
function cost(model: (typeof MODELS)[Job], tokens: Tokens) {
  const { upTo, short, long } = PRICES[model];
  const prompt =
    tokens.inputTokens + tokens.cacheWriteTokens + tokens.cacheReadTokens;
  const rates = prompt > upTo ? long : short;
  return (
    (tokens.inputTokens +
      tokens.cacheWriteTokens * CACHE_WRITE +
      tokens.cacheReadTokens * CACHE_READ) *
      rates.in +
    tokens.outputTokens * rates.out
  );
}

export function pausedNote(now = new Date()) {
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  );
  const day = next.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  return `Claude is paused until ${day}. Everything else works.`;
}

/** Whether Claude is set up and under its limit, and what to say about money. */
export function claudeStatus(db: Db, now = new Date()) {
  if (!readKey()) return { on: false, paused: false, note: undefined };
  const { micros, state } = spendThisMonth(db, now);
  const used = Math.floor(micros / 1_000_000);
  const note =
    state === "paused"
      ? pausedNote(now)
      : state === "warn"
        ? `Claude has used $${used} of $${PAUSE} this month.`
        : undefined;
  return { on: true, paused: state === "paused", note };
}

/** What went wrong, for the log. The build shortens the names of classes. */
function kindOf(error: unknown) {
  if (
    error instanceof Anthropic.APIConnectionTimeoutError ||
    error instanceof Anthropic.APIUserAbortError
  ) {
    return "timed out";
  }
  // Cut off part way through the answer, the abort comes as it is.
  if (
    error instanceof DOMException &&
    ["TimeoutError", "AbortError"].includes(error.name)
  ) {
    return "timed out";
  }
  if (error instanceof Anthropic.APIConnectionError) return "no connection";
  if (error instanceof Anthropic.AuthenticationError) return "key refused";
  if (error instanceof Anthropic.RateLimitError) return "too many calls";
  if (error instanceof Anthropic.APIError) return "API error";
  return error instanceof SyntaxError ? "unreadable answer" : "error";
}

/**
 * Makes one call. It never throws for anything the API does, and never logs
 * what was sent or the key.
 */
export async function askClaude(
  db: Db,
  {
    job,
    system,
    content,
    schema,
  }: {
    job: Job;
    system: string;
    content: string;
    schema: Parameters<typeof jsonSchemaOutputFormat>[0];
  },
  now = new Date(),
): Promise<Answer> {
  const apiKey = readKey();
  if (!apiKey) return { ok: false, why: "off" };
  const model = MODELS[job];
  const { maxTokens, timeoutMs, effort } = JOBS[job];
  try {
    // A token is at least a byte, and all of it priced as a cache write.
    const bytes = Buffer.byteLength(system + content + JSON.stringify(schema));
    const most = cost(model, {
      inputTokens: 0,
      outputTokens: maxTokens,
      cacheWriteTokens: bytes + OVERHEAD,
      cacheReadTokens: 0,
    });
    const id = reserveClaudeCall(db, { job, model, costMicros: most }, now);
    if (id === null) return { ok: false, why: "paused" };

    const client = new Anthropic({
      apiKey,
      authToken: null,
      baseURL: process.env.NODE_ENV === "production" ? API : undefined,
      maxRetries: 0,
      timeout: timeoutMs,
      // Its debug log would print the recipe.
      logLevel: "off",
    });
    let message;
    try {
      message = await client.messages.create(
        {
          model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: "user", content }],
          output_config: { format: jsonSchemaOutputFormat(schema), effort },
        },
        // The client's timeout stops at the first byte of the answer.
        { signal: AbortSignal.timeout(timeoutMs) },
      );
    } catch (error) {
      // An error with a status isn't billed. With none, the answer was lost on
      // the way, so the most it could have cost stays.
      if (error instanceof Anthropic.APIError && error.status) {
        settleClaudeCall(db, id, {
          inputTokens: 0,
          outputTokens: 0,
          cacheWriteTokens: 0,
          cacheReadTokens: 0,
          costMicros: 0,
        });
      }
      throw error;
    }

    const { usage } = message;
    const tokens: Tokens = {
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
      cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    };
    settleClaudeCall(db, id, { ...tokens, costMicros: cost(model, tokens) });

    // Anything but a finished answer is no good, and is paid for all the same.
    if (message.stop_reason !== "end_turn") {
      console.error("claude: %s call stopped: %s", job, message.stop_reason);
      return { ok: false, why: "failed" };
    }
    const text = message.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("");
    return { ok: true, answer: JSON.parse(text) };
  } catch (error) {
    // The kind and status only: a message can quote what was sent.
    console.error(
      "claude: %s call failed: %s %s",
      job,
      kindOf(error),
      error instanceof Anthropic.APIError ? (error.status ?? "") : "",
    );
    return { ok: false, why: "failed" };
  }
}
