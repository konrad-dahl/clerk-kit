// The Node part: for a plain Node API (no framework) that turns a request's headers into the app user. It assembles what `core`
// holds into the same behaviour `createClerkAuth` gives a Next.js project: the session token from `Authorization: Bearer` or the
// `__session` cookie (Bearer first), verified against the instance's key set (contract section 2), mapped onto the project's own
// user row (section 3), plus the deletion of the Clerk user (section 10) and the reachability check (section 7).
import {
  AuthError,
  clerkReachable,
  deleteClerkUser,
  readConfig,
  remoteKeys,
  resolveAppUser,
  verifySessionToken,
  type AppUserStore,
  type ClerkConfig,
  type ClerkProfile,
  type DemoIdentity,
  type Reachability,
} from "../core/index.js";
import type { JWTVerifyGetKey } from "jose";

export * from "../core/index.js";

type Env = Record<string, string | undefined>;

/** A request's headers: Node's `req.headers` (lower-case names, a value may be a list) or a Fetch `Headers`. */
export type HeaderBag = Headers | Record<string, string | string[] | undefined>;

function headerValue(headers: HeaderBag, name: string): string | null {
  if (headers instanceof Headers) return headers.get(name);
  const raw = headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw.join(name.toLowerCase() === "cookie" ? "; " : ", ");
  return typeof raw === "string" ? raw : null;
}

/** The token of an `Authorization: Bearer <token>` header, or null. */
export function bearerToken(headers: HeaderBag): string | null {
  const header = headerValue(headers, "authorization");
  if (header === null) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? (match[1] ?? null) : null;
}

/** One cookie by name from the Cookie header, decoded, or null. */
export function cookieValue(headers: HeaderBag, name: string): string | null {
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

/** The headers as a Fetch `Headers`, which is what a demo login reads. */
export function toHeaders(headers: HeaderBag): Headers {
  if (headers instanceof Headers) return headers;
  const out = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (Array.isArray(value)) for (const item of value) out.append(name, item);
    else if (typeof value === "string") out.set(name, value);
  }
  return out;
}

/** Contract section 3: the primary e-mail address of a Clerk user (Backend API JSON), whether Clerk has verified it, and a display name. */
export function profileFromClerkUser(user: unknown): ClerkProfile {
  const u = (user ?? {}) as {
    primary_email_address_id?: unknown;
    email_addresses?: unknown;
    first_name?: unknown;
    username?: unknown;
  };
  const primary = typeof u.primary_email_address_id === "string" ? u.primary_email_address_id : null;
  const address = Array.isArray(u.email_addresses)
    ? (u.email_addresses as { id?: unknown; email_address?: unknown; verification?: { status?: unknown } }[]).find((a) => a?.id === primary)
    : undefined;
  const name = u.first_name || u.username || null;
  return {
    email: typeof address?.email_address === "string" ? address.email_address : null,
    emailVerified: address?.verification?.status === "verified",
    name: typeof name === "string" ? name : null,
  };
}

export interface FetchClerkProfileOptions {
  /** `CLERK_SECRET_KEY`. */
  secretKey: string | undefined;
  fetch?: typeof fetch;
  /** Milliseconds before the call gives up; 10 000 by default. */
  timeoutMs?: number;
}

/**
 * Asks Clerk's Backend API for a user's profile (the call of contract section 3, step 2). Throws `AuthError("config")` without a
 * secret key and `AuthError("unavailable")` when Clerk is unreachable, answers with an error, or answers with something that is not a user.
 */
export async function fetchClerkProfile(clerkId: string, options: FetchClerkProfileOptions): Promise<ClerkProfile> {
  if (!options.secretKey) throw new AuthError("config", "CLERK_SECRET_KEY is not set");
  const send = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await send(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkId)}`, {
      headers: { Authorization: `Bearer ${options.secretKey}`, Accept: "application/json" },
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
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

export interface NodeAuthOptions<U> {
  store: AppUserStore<U>;
  /** Used when AUTH_MODE=demo. Without it demo mode has no users. */
  demo?: DemoIdentity<U>;
  env?: Env;
  /** Replaces `fetch` for the profile call, the deletion and the health check (tests). */
  fetch?: typeof fetch;
  /** Replaces the instance's key set (tests). */
  keys?: JWTVerifyGetKey;
  /** A fixed clock (tests). */
  now?: Date;
  /** Receives a code and no token or personal data whenever a sign-in is refused. */
  log?: (event: string, data: Record<string, unknown>) => void;
}

export interface NodeAuth<U> {
  readonly mode: ClerkConfig["mode"];
  readonly allowedOrigins: string[];
  /**
   * The app user behind this request's headers, or null for an anonymous or refused request. Throws `AuthError("unavailable")`
   * when Clerk is needed and out of reach (answer 503, never 401) and `AuthError("config")` for a missing secret key.
   */
  authenticate(headers: HeaderBag): Promise<U | null>;
  /** Deletes the Clerk user behind a Clerk id (contract section 10). Nothing happens in demo mode or for a person with no Clerk id. */
  deleteIdentity(clerkId: string | null | undefined): Promise<void>;
  /** Contract section 7: whether the instance's key set is reachable from this process. */
  health(): Promise<Reachability & { mode: ClerkConfig["mode"] }>;
}

/**
 * Reads the whole configuration at once, so a process with a missing key, an empty origin list in production, or demo mode in
 * production without `AUTH_DEMO_IN_PRODUCTION=yes` stops at start (this throws `AuthError("config")`), unlike the Next adapter, which is lazy
 * because `next build` runs without the runtime secrets.
 */
export function createNodeAuth<U>(options: NodeAuthOptions<U>): NodeAuth<U> {
  const env = options.env ?? process.env;
  const send = options.fetch ?? fetch;
  const log = options.log ?? ((event, data) => console.warn(`[clerk-kit] ${event}`, data));
  const config = readConfig(env);
  const isDemo = config.mode === "demo";
  const keys = isDemo ? null : (options.keys ?? remoteKeys(config.frontendApi as string));

  async function clerkUser(headers: HeaderBag): Promise<U | null> {
    const token = bearerToken(headers) ?? cookieValue(headers, "__session");
    if (!token) return null;
    let session;
    try {
      session = await verifySessionToken(token, {
        issuer: config.frontendApi as string,
        allowedOrigins: config.allowedOrigins,
        keys: keys as JWTVerifyGetKey,
        now: options.now,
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
    authenticate: (headers) => (isDemo ? (options.demo ? options.demo.resolve(toHeaders(headers)) : Promise.resolve(null)) : clerkUser(headers)),
    async deleteIdentity(clerkId) {
      if (isDemo || !clerkId) return;
      await deleteClerkUser(clerkId, { secretKey: env.CLERK_SECRET_KEY, fetch: send });
    },
    async health() {
      if (isDemo || !config.frontendApi) return { ok: true, ms: 0, mode: config.mode };
      return { ...(await clerkReachable(config.frontendApi, 3000, send)), mode: config.mode };
    },
  };
}
