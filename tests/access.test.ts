import {
  exportJWK,
  exportSPKI,
  generateKeyPair,
  SignJWT,
  type JWTPayload,
} from "jose";
import { getRewrittenUrl } from "next/experimental/testing/server";
import { NextRequest, type NextResponse } from "next/server";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const TEAM = "test-team";
const AUD = "0123456789abcdef".repeat(4);
const ISSUER = `https://${TEAM}.cloudflareaccess.com`;
const EMAIL = "owner@example.com";

type Keys = Awaited<ReturnType<typeof generateKeyPair>>;
let keys: Keys;
let otherKeys: Keys;
let jwks: string;

beforeAll(async () => {
  keys = await generateKeyPair("RS256", { extractable: true });
  otherKeys = await generateKeyPair("RS256", { extractable: true });
  jwks = JSON.stringify({
    keys: [{ ...(await exportJWK(keys.publicKey)), kid: "k1", alg: "RS256" }],
  });
});

const fetchKeys = vi.fn<(url: string) => Promise<Response>>();
const warn = vi.fn();
let proxy: typeof import("@/proxy").proxy;

beforeEach(async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("ACCESS_TEAM", TEAM);
  vi.stubEnv("ACCESS_AUD", AUD);
  fetchKeys.mockReset().mockImplementation(async () => new Response(jwks));
  vi.stubGlobal("fetch", fetchKeys);
  warn.mockReset();
  vi.spyOn(console, "warn").mockImplementation(warn);
  // A fresh module, so no test sees another's cached keys.
  vi.resetModules();
  ({ proxy } = await import("@/proxy"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const now = () => Math.floor(Date.now() / 1000);

interface TokenOptions {
  claims?: JWTPayload;
  issuer?: string;
  audience?: string;
  exp?: number | null;
  key?: Keys;
}

function token({
  claims = { email: EMAIL },
  issuer = ISSUER,
  audience = AUD,
  exp = now() + 300,
  key = keys,
}: TokenOptions = {}) {
  const jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(issuer)
    .setAudience(audience);
  if (exp !== null) jwt.setExpirationTime(exp);
  return jwt.sign(key.privateKey);
}

const part = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

function send(jwt?: string, path = "/", method = "GET") {
  const headers = new Headers();
  if (jwt !== undefined) headers.set("Cf-Access-Jwt-Assertion", jwt);
  return proxy(
    new NextRequest(`http://localhost:3000${path}`, { method, headers }),
  );
}

async function expectRefused(
  response: Response | undefined,
  status: 403 | 503,
) {
  expect(response?.status).toBe(status);
  expect(response?.headers.get("cache-control")).toBe("no-store");
  expect(response?.headers.get("content-type")).toMatch(/^text\/plain/);
  expect(await response?.text()).toBe(
    status === 403 ? "Forbidden" : "Unavailable",
  );
}

describe("a signed-in person", () => {
  it("gets through, checked against the team's keys", async () => {
    expect(await send(await token())).toBeUndefined();
    expect(fetchKeys.mock.calls[0][0]).toBe(`${ISSUER}/cdn-cgi/access/certs`);
  });

  it("is checked against cached keys for an hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const jwt = await token({ exp: now() + 7200 });
      await send(jwt);
      vi.advanceTimersByTime(59 * 60 * 1000);
      await send(jwt);
      expect(fetchKeys).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(2 * 60 * 1000);
      expect(await send(jwt)).toBeUndefined();
      expect(fetchKeys).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is allowed a few seconds of clock difference", async () => {
    expect(await send(await token({ exp: now() - 5 }))).toBeUndefined();
  });
});

describe("everyone else is refused", () => {
  it.each<[string, () => Promise<string | undefined> | string | undefined]>([
    ["no token", () => undefined],
    ["an empty token", () => ""],
    ["garbage", () => "not.a.token"],
    ["another key", () => token({ key: otherKeys })],
    ["another audience", () => token({ audience: "f".repeat(64) })],
    [
      "another team",
      () => token({ issuer: "https://other.cloudflareaccess.com" }),
    ],
    ["an expired token", () => token({ exp: now() - 120 })],
    ["no expiry", () => token({ exp: null })],
    [
      "alg none",
      () =>
        `${part({ alg: "none" })}.${part({ iss: ISSUER, aud: AUD, email: EMAIL, exp: now() + 300 })}.`,
    ],
    [
      "HS256 signed with the public key",
      async () =>
        new SignJWT({ email: EMAIL })
          .setProtectedHeader({ alg: "HS256", kid: "k1" })
          .setIssuer(ISSUER)
          .setAudience(AUD)
          .setExpirationTime("5m")
          .sign(new TextEncoder().encode(await exportSPKI(keys.publicKey))),
    ],
    [
      "a service token",
      () => token({ claims: { common_name: "a-service.access" } }),
    ],
    ["an empty email", () => token({ claims: { email: "" } })],
    ["an email that isn't text", () => token({ claims: { email: true } })],
  ])("%s", async (_name, make) => {
    const jwt = await make();

    await expectRefused(await send(jwt), 403);
    expect(warn).toHaveBeenCalledOnce();
    if (jwt) expect(String(warn.mock.calls[0])).not.toContain(jwt);
  });
});

describe("when the check can't be made", () => {
  it.each<[string, () => Promise<Response>]>([
    ["unreachable", () => Promise.reject(new TypeError("fetch failed"))],
    ["an error page", async () => new Response("no", { status: 500 })],
    ["not JSON", async () => new Response("<html>")],
    ["not a key set", async () => new Response("{}")],
  ])("answers 503 when the keys are %s", async (_name, respond) => {
    fetchKeys.mockImplementation(respond);
    const jwt = await token();

    await expectRefused(await send(jwt), 503);
    expect(String(warn.mock.calls[0])).not.toContain(jwt);
  });

  it.each([
    ["ACCESS_TEAM", undefined],
    ["ACCESS_TEAM", ""],
    ["ACCESS_TEAM", "evil.example.com/"],
    ["ACCESS_TEAM", "evil.example.com#"],
    ["ACCESS_TEAM", "user@evil"],
    ["ACCESS_TEAM", "test-team.cloudflareaccess.com"],
    ["ACCESS_TEAM", "-team"],
    ["ACCESS_TEAM", "team\n"],
    ["ACCESS_AUD", undefined],
    ["ACCESS_AUD", ""],
    ["ACCESS_AUD", "too-short"],
  ])("answers 503 when %s is %j, fetching nothing", async (name, value) => {
    vi.stubEnv(name, value);

    await expectRefused(await send(await token()), 503);
    expect(fetchKeys).not.toHaveBeenCalled();
  });
});

describe("the health check", () => {
  it.each([
    ["GET", "/api/health"],
    ["HEAD", "/api/health"],
    ["GET", "/api/health?probe=1"],
  ])(
    "%s %s needs no token and reaches only the health route",
    async (method, path) => {
      vi.stubEnv("ACCESS_TEAM", undefined);
      vi.stubEnv("ACCESS_AUD", undefined);

      const response = await send(undefined, path, method);

      expect(getRewrittenUrl(response as NextResponse)).toBe(
        "http://localhost:3000/api/health",
      );
    },
  );

  it.each([
    ["POST", "/api/health"],
    ["PUT", "/api/health"],
    ["DELETE", "/api/health"],
    ["OPTIONS", "/api/health"],
    ["GET", "/api/health/"],
    ["GET", "/api/healthz"],
    ["GET", "/api/health/x"],
    ["GET", "/API/health"],
    ["GET", "//api/health"],
    ["GET", "/api/%68ealth"],
    ["GET", "/api%2Fhealth"],
    ["GET", "/api/health%2F"],
    ["GET", "/api/health%00"],
    ["GET", "/api/health.rsc"],
  ])("%s %s is not it", async (method, path) => {
    await expectRefused(await send(undefined, path, method), 403);
  });
});

it.each(["/", "/stats", "/icon.svg", "/_next/static/chunks/main.js"])(
  "%s is checked",
  async (path) => {
    await expectRefused(await send(undefined, path), 403);
  },
);

it("is open in development", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ACCESS_TEAM", undefined);
  vi.stubEnv("ACCESS_AUD", undefined);

  expect(await send()).toBeUndefined();
});
