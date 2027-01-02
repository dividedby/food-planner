// `askClaude` with the real SDK and a stand-in for the network.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askClaude, claudeStatus } from "@/lib/claude";
import { LOOK_SCHEMA } from "@/lib/claude/look-prompt";
import { reserveClaudeCall } from "@/lib/db/spending";
import { claudeCalls } from "@/lib/db/schema";
import { testDb } from "../db/helpers";

const db = testDb();
const DECEMBER = new Date("2026-12-15T12:00:00Z");
const api = vi.fn<typeof fetch>();

const answered = (over: object = {}) =>
  Response.json({
    id: "msg_made_up",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: [
      { type: "thinking", thinking: "", signature: "made-up" },
      { type: "text", text: '{"unclear":[]}' },
    ],
    stop_reason: "end_turn",
    usage: { input_tokens: 1000, output_tokens: 200 },
    ...over,
  });

const ask = () =>
  askClaude(
    db(),
    { job: "look", system: "Look.", content: "{}", schema: LOOK_SCHEMA },
    DECEMBER,
  );
const calls = () => db().select().from(claudeCalls).all();
const spent = (micros: number) =>
  reserveClaudeCall(
    db(),
    { job: "look", model: "made-up", costMicros: micros },
    DECEMBER,
  );

beforeEach(() => {
  api.mockReset().mockImplementation(async () => answered());
  vi.stubGlobal("fetch", api);
  vi.stubEnv("ANTHROPIC_API_KEY", "not-a-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("askClaude", () => {
  it("asks Haiku for the schema, and records what it cost", async () => {
    expect(await ask()).toEqual({ ok: true, answer: { unclear: [] } });

    const body = JSON.parse(String(api.mock.calls[0][1]!.body));
    expect(body.model).toBe("claude-haiku-5-5");
    expect(body.output_config.effort).toBe("medium");
    expect(body.output_config.format.schema.additionalProperties).toBe(false);
    for (const unwanted of ["thinking", "temperature", "fallbacks"]) {
      expect(body).not.toHaveProperty(unwanted);
    }
    // 1000 in at $0.10 and 200 out at $0.50 per million
    expect(calls()).toMatchObject([
      { costMicros: 200, settled: true, inputTokens: 1000, outputTokens: 200 },
    ]);
  });

  it("charges the longer rates past 100K prompt tokens, cache counted", async () => {
    api.mockImplementation(async () =>
      answered({
        usage: {
          input_tokens: 100_000,
          output_tokens: 1000,
          cache_creation_input_tokens: 1000,
          cache_read_input_tokens: 1000,
        },
      }),
    );

    await ask();

    expect(calls()[0].costMicros).toBe(50_000 + 2500 + 625 + 50);
  });

  it.each(["", "   "])(
    "is off with the key %j, and calls nothing",
    async (k) => {
      vi.stubEnv("ANTHROPIC_API_KEY", k);

      expect(await ask()).toEqual({ ok: false, why: "off" });
      expect(api).not.toHaveBeenCalled();
      expect(claudeStatus(db(), DECEMBER)).toMatchObject({ on: false });
    },
  );

  it("calls nothing once the month is spent", async () => {
    spent(80_000_000);

    expect(await ask()).toEqual({ ok: false, why: "paused" });
    expect(api).not.toHaveBeenCalled();
    expect(claudeStatus(db(), DECEMBER)).toEqual({
      on: true,
      paused: true,
      note: "Claude is paused until January 1. Everything else works.",
    });
  });

  it("lets only one of two calls at once have the last of the money", async () => {
    // Room for one call's most, about $0.0042, and not two.
    spent(80_000_000 - 6000);

    const both = await Promise.all([ask(), ask()]);

    expect(both.map((one) => one.ok)).toEqual([true, false]);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("says how much is used from $60", () => {
    spent(61_900_000);

    expect(claudeStatus(db(), DECEMBER).note).toBe(
      "Claude has used $61 of $80 this month.",
    );
  });

  it.each(["refusal", "max_tokens", "schema_enforcement_failed"])(
    "can't use %s, and still pays for it",
    async (stop_reason) => {
      api.mockImplementation(async () => answered({ stop_reason }));

      expect(await ask()).toEqual({ ok: false, why: "failed" });
      expect(calls()).toMatchObject([{ costMicros: 200, settled: true }]);
    },
  );

  it.each([
    [400, "API error"],
    [401, "key refused"],
    [429, "too many calls"],
    [500, "API error"],
    [529, "API error"],
  ])(
    "pays nothing for a %i, doesn't try again, and logs only its kind",
    async (status, kind) => {
      api.mockImplementation(async () =>
        Response.json(
          { type: "error", error: { type: "made_up", message: "secret text" } },
          { status },
        ),
      );

      expect(await ask()).toEqual({ ok: false, why: "failed" });
      expect(api).toHaveBeenCalledTimes(1);
      expect(calls()).toMatchObject([{ costMicros: 0, settled: true }]);
      const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
      expect(logged).toContain(kind);
      expect(logged).not.toMatch(/secret text|not-a-key/);
    },
  );

  it("keeps the most when no answer comes back", async () => {
    api.mockRejectedValue(new TypeError("fetch failed"));

    expect(await ask()).toEqual({ ok: false, why: "failed" });
    const [row] = calls();
    expect(row.settled).toBe(false);
    expect(row.costMicros).toBeGreaterThan(4000);
  });

  it("names a time-out in the middle of the answer, and keeps the most", async () => {
    const body = new ReadableStream({
      start: (stream) =>
        stream.error(new DOMException("made up", "TimeoutError")),
    });
    api.mockResolvedValue(
      new Response(body, { headers: { "content-type": "application/json" } }),
    );

    expect(await ask()).toEqual({ ok: false, why: "failed" });
    expect(vi.mocked(console.error).mock.lastCall).toContain("timed out");
    const [row] = calls();
    expect(row.settled).toBe(false);
    expect(row.costMicros).toBeGreaterThan(4000);
  });
});
