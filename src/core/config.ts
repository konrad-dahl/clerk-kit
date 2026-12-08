import { AuthError, type AuthMode } from "./types.js";

type Env = Record<string, string | undefined>;

export interface ClerkConfig {
  mode: AuthMode;
  publishableKey: string | null;
  /** The instance's Frontend API URL, decoded from the publishable key. */
  frontendApi: string | null;
  /** Exact origins the `azp` claim may name. */
  allowedOrigins: string[];
}

/** `pk_test_<base64 of "host$">` or `pk_live_...`: the host is the instance's Frontend API. */
export function frontendApiFromPublishableKey(publishableKey: string): string {
  const match = /^pk_(?:test|live)_(.+)$/.exec(publishableKey.trim());
  if (!match || !match[1]) throw new AuthError("config", "the Clerk publishable key has an unknown shape");
  // atob exists on every runtime the kit runs on, the Edge runtime included; Buffer does not.
  let host = "";
  try {
    host = atob(match[1]).replace(/\$+$/, "");
  } catch {
    // an invalid base64 string is the same failure as a string that decodes to no host
  }
  if (!host || /[^a-z0-9.\-]/i.test(host)) throw new AuthError("config", "the Clerk publishable key does not decode to a host");
  return `https://${host}`;
}

function first(env: Env, names: string[]): string | undefined {
  for (const name of names) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

/** Contract sections 6 and 8: the mode, with the production guard for the demo login. */
export function authMode(env: Env = process.env): AuthMode {
  const raw = first(env, ["AUTH_MODE", "NEXT_PUBLIC_AUTH_MODE", "VITE_AUTH_MODE"]) ?? "clerk";
  if (raw !== "clerk" && raw !== "demo") throw new AuthError("config", `AUTH_MODE must be clerk or demo, got "${raw}"`);
  if (raw === "demo" && env.NODE_ENV === "production" && env.AUTH_DEMO_IN_PRODUCTION !== "yes") {
    throw new AuthError("config", "demo login in production needs AUTH_DEMO_IN_PRODUCTION=yes");
  }
  return raw;
}

/** Reads the whole configuration and fails early, in production, on anything the contract requires. */
export function readConfig(env: Env = process.env): ClerkConfig {
  const mode = authMode(env);
  const publishableKey =
    first(env, ["CLERK_PUBLISHABLE_KEY", "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "VITE_CLERK_PUBLISHABLE_KEY"]) ?? null;
  const allowedOrigins = (env.AUTH_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (mode === "demo") return { mode, publishableKey, frontendApi: null, allowedOrigins };

  if (!publishableKey) throw new AuthError("config", "CLERK_PUBLISHABLE_KEY is not set");
  const frontendApi = frontendApiFromPublishableKey(publishableKey);
  if (env.NODE_ENV === "production") {
    if (!env.CLERK_SECRET_KEY) throw new AuthError("config", "CLERK_SECRET_KEY is not set");
    if (allowedOrigins.length === 0) throw new AuthError("config", "AUTH_ALLOWED_ORIGINS is empty in production");
  }
  return { mode, publishableKey, frontendApi, allowedOrigins };
}
