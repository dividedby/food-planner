// The Cloudflare Access token check (ADR 0005). Anything it can't verify is refused.
import {
  createRemoteJWKSet,
  errors,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";

// One DNS label, so the setting can't send the key fetch to another host.
const TEAM = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const AUDIENCE = /^[0-9a-f]{64}$/;
const HOUR_MS = 60 * 60 * 1000;

export type Verdict =
  { ok: true } | { ok: false; status: 403 | 503; reason: string };

let cached: { issuer: string; keys: JWTVerifyGetKey } | undefined;

function keysFor(issuer: string) {
  if (cached?.issuer !== issuer) {
    const url = new URL(`${issuer}/cdn-cgi/access/certs`);
    cached = {
      issuer,
      keys: createRemoteJWKSet(url, { cacheMaxAge: HOUR_MS }),
    };
  }
  return cached.keys;
}

const refuse = (status: 403 | 503, reason: string): Verdict => ({
  ok: false,
  status,
  reason,
});

/** Passes only a person: a valid token for this app that carries an email. */
export async function checkAccess(token: string | null): Promise<Verdict> {
  const team = process.env.ACCESS_TEAM ?? "";
  const audience = process.env.ACCESS_AUD ?? "";
  if (!TEAM.test(team) || !AUDIENCE.test(audience)) {
    return refuse(503, "ACCESS_TEAM or ACCESS_AUD is missing or malformed");
  }
  if (!token) return refuse(403, "no token");

  const issuer = `https://${team}.cloudflareaccess.com`;
  const keys = keysFor(issuer);
  // Tells "we couldn't get the keys" (503) apart from a bad token (403).
  let keysFailed = false;
  const getKey: JWTVerifyGetKey = async (header, input) => {
    try {
      return await keys(header, input);
    } catch (error) {
      keysFailed = !(
        error instanceof errors.JWKSNoMatchingKey ||
        error instanceof errors.JWKSMultipleMatchingKeys
      );
      throw error;
    }
  };

  try {
    const { payload } = await jwtVerify(token, getKey, {
      algorithms: ["RS256"],
      issuer,
      audience,
      requiredClaims: ["exp"],
      clockTolerance: 30,
    });
    // Service tokens have no email.
    if (typeof payload.email !== "string" || !payload.email) {
      return refuse(403, "no email claim");
    }
    return { ok: true };
  } catch (error) {
    // Only the code for token errors: their messages can quote the token.
    const reason =
      error instanceof errors.JOSEError && !keysFailed
        ? error.code
        : String(error);
    return refuse(keysFailed ? 503 : 403, reason);
  }
}
