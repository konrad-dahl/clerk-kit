import { createLocalJWKSet, createRemoteJWKSet, errors, jwtVerify, type JSONWebKeySet, type JWTPayload, type JWTVerifyGetKey } from "jose";
import { AuthError, type AuthErrorCode } from "./types.js";

export interface VerifyOptions {
  /** The instance's Frontend API URL (the `iss` claim). */
  issuer: string;
  /** Exact origins the `azp` claim may name. An empty list skips the check. */
  allowedOrigins: string[];
  keys: JWTVerifyGetKey;
  clockToleranceSec?: number;
  /** Fixed clock, for tests. */
  now?: Date;
}

export interface VerifiedSession {
  sub: string;
  sid: string | null;
  azp: string | null;
  claims: JWTPayload;
}

/** The instance's key set, cached by jose and fetched again when a token names an unknown key id. */
export function remoteKeys(frontendApi: string): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL("/.well-known/jwks.json", frontendApi), {
    cooldownDuration: 30_000,
    timeoutDuration: 5_000,
  });
}

/** A fixed key set, for tests. */
export function localKeys(jwks: JSONWebKeySet): JWTVerifyGetKey {
  return createLocalJWKSet(jwks);
}

function classify(error: unknown): AuthErrorCode {
  if (error instanceof errors.JWTExpired) return "expired";
  if (error instanceof errors.JWTClaimValidationFailed) {
    if (error.claim === "nbf") return "not-yet-valid";
    if (error.claim === "iss") return "issuer";
    return "malformed";
  }
  if (error instanceof errors.JOSEAlgNotAllowed) return "algorithm";
  if (
    error instanceof errors.JWSSignatureVerificationFailed ||
    error instanceof errors.JWKSNoMatchingKey ||
    error instanceof errors.JWKSMultipleMatchingKeys
  ) {
    return "signature";
  }
  if (error instanceof errors.JWKSTimeout) return "unavailable";
  if (error instanceof errors.JOSEError) return "malformed";
  return "unavailable";
}

/** Contract section 2. Throws AuthError with the code of the first failed step. */
export async function verifySessionToken(token: string, options: VerifyOptions): Promise<VerifiedSession> {
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, options.keys, {
      issuer: options.issuer,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
      clockTolerance: options.clockToleranceSec ?? 5,
      currentDate: options.now,
    }));
  } catch (error) {
    throw new AuthError(classify(error));
  }

  if (typeof payload.sub !== "string" || payload.sub === "") throw new AuthError("malformed");
  const azp = typeof payload.azp === "string" ? payload.azp : null;
  if (!azpAllowed(azp, options.allowedOrigins)) throw new AuthError("azp");
  if (payload.sts === "pending") throw new AuthError("pending");

  return { sub: payload.sub, sid: typeof payload.sid === "string" ? payload.sid : null, azp, claims: payload };
}

/** Contract section 2, step 4: a token without `azp` passes; one with it must name an allowed origin. An empty list skips the check. */
export function azpAllowed(azp: string | null | undefined, allowedOrigins: string[]): boolean {
  return !azp || allowedOrigins.length === 0 || allowedOrigins.includes(azp);
}
