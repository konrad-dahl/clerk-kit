import {
  AuthError,
  authMode,
  azpAllowed,
  clerkReachable,
  deleteClerkUser,
  frontendApiFromPublishableKey,
  localKeys,
  readConfig,
  remoteKeys,
  resolveAppUser,
  verifySessionToken
} from "../chunk-7CHQIQEV.js";

// src/node/index.ts
function headerValue(headers, name) {
  if (headers instanceof Headers) return headers.get(name);
  const raw = headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw.join(name.toLowerCase() === "cookie" ? "; " : ", ");
  return typeof raw === "string" ? raw : null;
}
function bearerToken(headers) {
  const header = headerValue(headers, "authorization");
  if (header === null) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] ?? null : null;
}
function cookieValue(headers, name) {
  for (const part of (headerValue(headers, "cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) {
      try {
        return decodeURIComponent(part.slice(at + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}
function toHeaders(headers) {
  if (headers instanceof Headers) return headers;
  const out = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (Array.isArray(value)) for (const item of value) out.append(name, item);
    else if (typeof value === "string") out.set(name, value);
  }
  return out;
}
function profileFromClerkUser(user) {
  const u = user ?? {};
  const primary = typeof u.primary_email_address_id === "string" ? u.primary_email_address_id : null;
  const address = Array.isArray(u.email_addresses) ? u.email_addresses.find((a) => a?.id === primary) : void 0;
  const name = u.first_name || u.username || null;
  return {
    email: typeof address?.email_address === "string" ? address.email_address : null,
    emailVerified: address?.verification?.status === "verified",
    name: typeof name === "string" ? name : null
  };
}
async function fetchClerkProfile(clerkId, options) {
  if (!options.secretKey) throw new AuthError("config", "CLERK_SECRET_KEY is not set");
  const send = options.fetch ?? fetch;
  let response;
  try {
    response = await send(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkId)}`, {
      headers: { Authorization: `Bearer ${options.secretKey}`, Accept: "application/json" },
      signal: AbortSignal.timeout(options.timeoutMs ?? 1e4)
    });
  } catch (error) {
    throw new AuthError("unavailable", `Clerk could not be reached: ${error instanceof Error ? error.name : "error"}`);
  }
  if (!response.ok) throw new AuthError("unavailable", `Clerk answered HTTP ${response.status}`);
  try {
    return profileFromClerkUser(await response.json());
  } catch {
    throw new AuthError("unavailable", "Clerk answered with something that is not a user");
  }
}
function createNodeAuth(options) {
  const env = options.env ?? process.env;
  const send = options.fetch ?? fetch;
  const log = options.log ?? ((event, data) => console.warn(`[clerk-kit] ${event}`, data));
  const config = readConfig(env);
  const isDemo = config.mode === "demo";
  const keys = isDemo ? null : options.keys ?? remoteKeys(config.frontendApi);
  async function clerkUser(headers) {
    const token = bearerToken(headers) ?? cookieValue(headers, "__session");
    if (!token) return null;
    let session;
    try {
      session = await verifySessionToken(token, {
        issuer: config.frontendApi,
        allowedOrigins: config.allowedOrigins,
        keys,
        now: options.now
      });
    } catch (error) {
      if (error instanceof AuthError && error.code === "unavailable") throw error;
      log("refused", { reason: error instanceof AuthError ? error.code : "error" });
      return null;
    }
    const result = await resolveAppUser(session.sub, () => fetchClerkProfile(session.sub, { secretKey: env.CLERK_SECRET_KEY, fetch: send }), options.store);
    if (result.kind === "refused") {
      log("refused", { reason: result.reason });
      return null;
    }
    return result.user;
  }
  return {
    mode: config.mode,
    allowedOrigins: config.allowedOrigins,
    authenticate: (headers) => isDemo ? options.demo ? options.demo.resolve(toHeaders(headers)) : Promise.resolve(null) : clerkUser(headers),
    async deleteIdentity(clerkId) {
      if (isDemo || !clerkId) return;
      await deleteClerkUser(clerkId, { secretKey: env.CLERK_SECRET_KEY, fetch: send });
    },
    async health() {
      if (isDemo || !config.frontendApi) return { ok: true, ms: 0, mode: config.mode };
      return { ...await clerkReachable(config.frontendApi, 3e3, send), mode: config.mode };
    }
  };
}
export {
  AuthError,
  authMode,
  azpAllowed,
  bearerToken,
  clerkReachable,
  cookieValue,
  createNodeAuth,
  deleteClerkUser,
  fetchClerkProfile,
  frontendApiFromPublishableKey,
  localKeys,
  profileFromClerkUser,
  readConfig,
  remoteKeys,
  resolveAppUser,
  toHeaders,
  verifySessionToken
};
