import { auth, clerkMiddleware, currentUser } from "@clerk/nextjs/server";
import { NextResponse, type NextMiddleware } from "next/server";
import {
  AuthError,
  azpAllowed,
  clerkReachable,
  readConfig,
  resolveAppUser,
  type AppUserStore,
  type ClerkConfig,
  type ClerkProfile,
  type Reachability,
} from "../core/index.js";

export * from "../core/index.js";

type Env = Record<string, string | undefined>;

/** The demo login: turns a request into one of the project's demo users. */
export interface DemoIdentity<U> {
  resolve(headers: Headers): Promise<U | null>;
}

export interface ClerkAuthOptions<U> {
  store: AppUserStore<U>;
  /** Used when AUTH_MODE=demo. Without it demo mode has no users. */
  demo?: DemoIdentity<U>;
  env?: Env;
  /** Receives a code and no personal data whenever a sign-in is refused. */
  log?: (event: string, data: Record<string, unknown>) => void;
}

export interface ClerkAuth<U> extends ClerkProxy {
  readonly mode: ClerkConfig["mode"];
  /** The app user behind this request, or null when nobody is signed in or the sign-in is refused. */
  getAppUser(headers?: Headers): Promise<U | null>;
  /** The same, and throws AuthError("unauthenticated") for null. Route handlers map it to 401. */
  requireAppUser(headers?: Headers): Promise<U>;
  /** Contract section 7: whether the instance's key set is reachable from this process. */
  health(): Promise<Reachability & { mode: ClerkConfig["mode"] }>;
}

/** The proxy half of the kit. It needs no store, so a middleware that runs on the Edge runtime can import it without the database. */
export interface ClerkProxy {
  /** Clerk's proxy, or a pass-through in demo mode. The `azp` check happens in getAppUser (contract section 2). */
  middleware: NextMiddleware;
  /**
   * The same, with the project's own logic (an i18n proxy, a role gate) running after Clerk has read the session.
   * The handler has the shape of a Next middleware. In demo mode it runs on its own.
   */
  withMiddleware(handler: NextMiddleware): NextMiddleware;
}

/**
 * The project's proxy (Next.js middleware). Import this, and not the object from createClerkAuth, in a file that
 * must stay free of the project's database: with Next 15 the middleware runs on the Edge runtime.
 */
export function createClerkProxy(options: { env?: Env } = {}): ClerkProxy {
  const env = options.env ?? process.env;
  let cached: ClerkConfig | undefined;
  const config = (): ClerkConfig => (cached ??= readConfig(env));

  let inner: NextMiddleware | undefined;
  const middleware: NextMiddleware = (request, event) => {
    if (!inner) inner = config().mode === "demo" ? () => NextResponse.next() : clerkMiddleware();
    return inner(request, event);
  };

  function withMiddleware(handler: NextMiddleware): NextMiddleware {
    let wrapped: NextMiddleware | undefined;
    return (request, event) => {
      if (!wrapped) {
        wrapped =
          config().mode === "demo"
            ? handler
            : (clerkMiddleware((_auth, clerkRequest, clerkEvent) => handler(clerkRequest, clerkEvent)) as NextMiddleware);
      }
      return wrapped(request, event);
    };
  }

  return { middleware, withMiddleware };
}

/**
 * Checks the whole configuration the contract requires. Call it from `instrumentation.ts` so a production
 * process with a missing secret or an empty origin list stops at start. It is separate from createClerkAuth
 * because `next build` runs without the runtime secrets.
 */
export function validateAuthConfig(env: Env = process.env): ClerkConfig {
  return readConfig(env);
}

export function createClerkAuth<U>(options: ClerkAuthOptions<U>): ClerkAuth<U> {
  const env = options.env ?? process.env;
  const log = options.log ?? ((event, data) => console.warn(`[clerk-kit] ${event}`, data));
  let cached: ClerkConfig | undefined;
  const config = (): ClerkConfig => (cached ??= readConfig(env));

  async function profile(): Promise<ClerkProfile> {
    const user = await currentUser();
    const email = user?.primaryEmailAddress ?? null;
    return {
      email: email?.emailAddress ?? null,
      emailVerified: email?.verification?.status === "verified",
      name: user?.firstName || user?.username || null,
    };
  }

  async function getAppUser(headers?: Headers): Promise<U | null> {
    if (config().mode === "demo") return options.demo ? options.demo.resolve(headers ?? new Headers()) : null;
    const { userId, sessionClaims } = await auth();
    if (!userId) return null;
    // Contract section 2, step 4. Clerk's own middleware would also refuse a token with no azp, which the contract allows.
    const azp = typeof sessionClaims?.azp === "string" ? sessionClaims.azp : null;
    if (!azpAllowed(azp, config().allowedOrigins)) {
      log("refused", { reason: "azp" });
      return null;
    }
    const result = await resolveAppUser(userId, profile, options.store);
    if (result.kind === "refused") {
      log("refused", { reason: result.reason });
      return null;
    }
    return result.user;
  }

  async function requireAppUser(headers?: Headers): Promise<U> {
    const user = await getAppUser(headers);
    if (!user) throw new AuthError("unauthenticated");
    return user;
  }

  const proxy = createClerkProxy({ env });

  async function health() {
    const current = config();
    if (current.mode === "demo" || !current.frontendApi) return { ok: true, ms: 0, mode: current.mode };
    return { ...(await clerkReachable(current.frontendApi)), mode: current.mode };
  }

  return {
    get mode() {
      return config().mode;
    },
    getAppUser,
    requireAppUser,
    middleware: proxy.middleware,
    withMiddleware: proxy.withMiddleware,
    health,
  };
}
