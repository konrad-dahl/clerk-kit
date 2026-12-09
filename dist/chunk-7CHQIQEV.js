// src/core/types.ts
var AuthError = class extends Error {
  code;
  constructor(code, message) {
    super(message ?? code);
    this.name = "AuthError";
    this.code = code;
  }
};

// src/core/config.ts
function frontendApiFromPublishableKey(publishableKey) {
  const match = /^pk_(?:test|live)_(.+)$/.exec(publishableKey.trim());
  if (!match || !match[1]) throw new AuthError("config", "the Clerk publishable key has an unknown shape");
  let host = "";
  try {
    host = atob(match[1]).replace(/\$+$/, "");
  } catch {
  }
  if (!host || /[^a-z0-9.\-]/i.test(host)) throw new AuthError("config", "the Clerk publishable key does not decode to a host");
  return `https://${host}`;
}
function first(env, names) {
  for (const name of names) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  return void 0;
}
function authMode(env = process.env) {
  const raw = first(env, ["AUTH_MODE", "NEXT_PUBLIC_AUTH_MODE", "VITE_AUTH_MODE"]) ?? "clerk";
  if (raw !== "clerk" && raw !== "demo") throw new AuthError("config", `AUTH_MODE must be clerk or demo, got "${raw}"`);
  if (raw === "demo" && env.NODE_ENV === "production" && env.AUTH_DEMO_IN_PRODUCTION !== "yes") {
    throw new AuthError("config", "demo login in production needs AUTH_DEMO_IN_PRODUCTION=yes");
  }
  return raw;
}
function readConfig(env = process.env) {
  const mode = authMode(env);
  const publishableKey = first(env, ["CLERK_PUBLISHABLE_KEY", "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "VITE_CLERK_PUBLISHABLE_KEY"]) ?? null;
  const allowedOrigins = (env.AUTH_ALLOWED_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
  if (mode === "demo") return { mode, publishableKey, frontendApi: null, allowedOrigins };
  if (!publishableKey) throw new AuthError("config", "CLERK_PUBLISHABLE_KEY is not set");
  const frontendApi = frontendApiFromPublishableKey(publishableKey);
  if (env.NODE_ENV === "production") {
    if (!env.CLERK_SECRET_KEY) throw new AuthError("config", "CLERK_SECRET_KEY is not set");
    if (allowedOrigins.length === 0) throw new AuthError("config", "AUTH_ALLOWED_ORIGINS is empty in production");
  }
  return { mode, publishableKey, frontendApi, allowedOrigins };
}

// src/core/resolve.ts
async function resolveAppUser(clerkId, getProfile, store) {
  const known = await store.findByClerkId(clerkId);
  if (known) return { kind: "user", user: known, via: "clerk-id" };
  const profile = await getProfile();
  if (!profile.email) return { kind: "refused", reason: "no-email" };
  if (!profile.emailVerified) return { kind: "refused", reason: "email-unverified" };
  const email = profile.email.trim();
  const existing = await store.findByEmail(email);
  if (existing) {
    const current = store.clerkIdOf(existing);
    if (current === clerkId) return { kind: "user", user: existing, via: "clerk-id" };
    if (current) return { kind: "refused", reason: "email-linked-elsewhere" };
    return { kind: "user", user: await store.linkClerkId(existing, clerkId), via: "linked-by-email" };
  }
  try {
    return { kind: "user", user: await store.create({ clerkId, email, name: profile.name }), via: "created" };
  } catch (error) {
    const winner = await store.findByClerkId(clerkId);
    if (winner) return { kind: "user", user: winner, via: "clerk-id" };
    throw error;
  }
}

// src/core/verify.ts
import { createLocalJWKSet, createRemoteJWKSet, errors, jwtVerify } from "jose";
function remoteKeys(frontendApi) {
  return createRemoteJWKSet(new URL("/.well-known/jwks.json", frontendApi), {
    cooldownDuration: 3e4,
    timeoutDuration: 5e3
  });
}
function localKeys(jwks) {
  return createLocalJWKSet(jwks);
}
function classify(error) {
  if (error instanceof errors.JWTExpired) return "expired";
  if (error instanceof errors.JWTClaimValidationFailed) {
    if (error.claim === "nbf") return "not-yet-valid";
    if (error.claim === "iss") return "issuer";
    return "malformed";
  }
  if (error instanceof errors.JOSEAlgNotAllowed) return "algorithm";
  if (error instanceof errors.JWSSignatureVerificationFailed || error instanceof errors.JWKSNoMatchingKey || error instanceof errors.JWKSMultipleMatchingKeys) {
    return "signature";
  }
  if (error instanceof errors.JWKSTimeout) return "unavailable";
  if (error instanceof errors.JOSEError) return "malformed";
  return "unavailable";
}
async function verifySessionToken(token, options) {
  let payload;
  try {
    ({ payload } = await jwtVerify(token, options.keys, {
      issuer: options.issuer,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
      clockTolerance: options.clockToleranceSec ?? 5,
      currentDate: options.now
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
function azpAllowed(azp, allowedOrigins) {
  return !azp || allowedOrigins.length === 0 || allowedOrigins.includes(azp);
}

// src/core/canary.ts
async function clerkReachable(frontendApi, timeoutMs = 3e3, fetchImpl = fetch) {
  const started = Date.now();
  try {
    const response = await fetchImpl(new URL("/.well-known/jwks.json", frontendApi), {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: "application/json" }
    });
    const body = response.ok ? await response.json() : null;
    const hasKeys = Array.isArray(body?.keys) && body.keys.length > 0;
    const ok = response.ok && hasKeys;
    return {
      ok,
      ms: Date.now() - started,
      status: response.status,
      ...ok ? {} : { error: response.ok ? "the key set is empty" : `HTTP ${response.status}` }
    };
  } catch (error) {
    return { ok: false, ms: Date.now() - started, error: error instanceof Error ? error.name : "error" };
  }
}

// src/core/delete.ts
async function deleteClerkUser(clerkId, options) {
  if (!options.secretKey) throw new AuthError("config", "CLERK_SECRET_KEY is not set");
  const send = options.fetch ?? fetch;
  let status;
  try {
    const response = await send(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${options.secretKey}` },
      signal: AbortSignal.timeout(options.timeoutMs ?? 1e4)
    });
    status = response.status;
  } catch (error) {
    throw new AuthError("unavailable", `Clerk could not be reached: ${error instanceof Error ? error.name : "error"}`);
  }
  if (status >= 200 && status < 300 || status === 404) return;
  throw new AuthError("unavailable", `Clerk answered HTTP ${status}`);
}

export {
  AuthError,
  frontendApiFromPublishableKey,
  authMode,
  readConfig,
  resolveAppUser,
  remoteKeys,
  localKeys,
  verifySessionToken,
  azpAllowed,
  clerkReachable,
  deleteClerkUser
};
