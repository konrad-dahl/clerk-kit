import { auth, clerkMiddleware, currentUser } from "@clerk/nextjs/server";
import { NextResponse, type NextMiddleware } from "next/server";
import {
  AuthError,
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

export interface ClerkAuth<U> {
  readonly mode: ClerkConfig["mode"];
  /** The app user behind this request, or null when nobody is signed in or the sign-in is refused. */
  getAppUser(headers?: Headers): Promise<U | null>;
  /** The same, and throws AuthError("unauthenticated") for null. Route handlers map it to 401. */
  requireAppUser(headers?: Headers): Promise<U>;
  /** The project's proxy (middleware): Clerk's, with `azp` limited to AUTH_ALLOWED_ORIGINS, or a pass-through in demo mode. */
  middleware: NextMiddleware;
  /**
   * The same, with the project's own logic (an i18n proxy, a role gate) running after Clerk has read the session.
   * The handler has the shape of a Next middleware. In demo mode it runs on its own.
   */
  withMiddleware(handler: NextMiddleware): NextMiddleware;
  /** Contract section 7: whether the instance's key set is reachable from this process. */
  health(): Promise<Reachability & { mode: ClerkConfig["mode"] }>;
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
    const { userId } = await auth();
    if (!userId) return null;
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

  let inner: NextMiddleware | undefined;
  const middleware: NextMiddleware = (request, event) => {
    if (!inner) {
      const current = config();
      inner =
        current.mode === "demo"
          ? () => NextResponse.next()
          : clerkMiddleware(current.allowedOrigins.length > 0 ? { authorizedParties: current.allowedOrigins } : {});
    }
    return inner(request, event);
  };

  function withMiddleware(handler: NextMiddleware): NextMiddleware {
    let wrapped: NextMiddleware | undefined;
    return (request, event) => {
      if (!wrapped) {
        const current = config();
        wrapped =
          current.mode === "demo"
            ? handler
            : (clerkMiddleware(
                (_auth, clerkRequest, clerkEvent) => handler(clerkRequest, clerkEvent),
                current.allowedOrigins.length > 0 ? { authorizedParties: current.allowedOrigins } : {},
              ) as NextMiddleware);
      }
      return wrapped(request, event);
    };
  }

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
    middleware,
    withMiddleware,
    health,
  };
}
