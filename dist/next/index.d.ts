import { NextMiddleware } from 'next/server';
import { ClerkConfig, Reachability, AppUserStore } from '../core/index.js';
export { AuthError, AuthErrorCode, AuthMode, ClerkProfile, DeleteClerkUserOptions, NewAppUser, RefusedReason, Resolution, VerifiedSession, VerifyErrorCode, VerifyOptions, Via, authMode, azpAllowed, clerkReachable, deleteClerkUser, frontendApiFromPublishableKey, localKeys, readConfig, remoteKeys, resolveAppUser, verifySessionToken } from '../core/index.js';
import 'jose';

type Env = Record<string, string | undefined>;
/** The demo login: turns a request into one of the project's demo users. */
interface DemoIdentity<U> {
    resolve(headers: Headers): Promise<U | null>;
}
interface ClerkAuthOptions<U> {
    store: AppUserStore<U>;
    /** Used when AUTH_MODE=demo. Without it demo mode has no users. */
    demo?: DemoIdentity<U>;
    env?: Env;
    /** Receives a code and no personal data whenever a sign-in is refused. */
    log?: (event: string, data: Record<string, unknown>) => void;
}
interface ClerkAuth<U> extends ClerkProxy {
    readonly mode: ClerkConfig["mode"];
    /** The app user behind this request, or null when nobody is signed in or the sign-in is refused. */
    getAppUser(headers?: Headers): Promise<U | null>;
    /** The same, and throws AuthError("unauthenticated") for null. Route handlers map it to 401. */
    requireAppUser(headers?: Headers): Promise<U>;
    /** Contract section 7: whether the instance's key set is reachable from this process. */
    health(): Promise<Reachability & {
        mode: ClerkConfig["mode"];
    }>;
}
/** The proxy half of the kit. It needs no store, so a middleware that runs on the Edge runtime can import it without the database. */
interface ClerkProxy {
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
declare function createClerkProxy(options?: {
    env?: Env;
}): ClerkProxy;
/**
 * Checks the whole configuration the contract requires. Call it from `instrumentation.ts` so a production
 * process with a missing secret or an empty origin list stops at start. It is separate from createClerkAuth
 * because `next build` runs without the runtime secrets.
 */
declare function validateAuthConfig(env?: Env): ClerkConfig;
declare function createClerkAuth<U>(options: ClerkAuthOptions<U>): ClerkAuth<U>;

export { AppUserStore, ClerkConfig, Reachability, createClerkAuth, createClerkProxy, validateAuthConfig };
export type { ClerkAuth, ClerkAuthOptions, ClerkProxy, DemoIdentity };
