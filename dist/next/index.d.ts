import { NextMiddleware } from 'next/server';
import { ClerkConfig, Reachability, AppUserStore } from '../core/index.js';
export { AuthError, AuthErrorCode, AuthMode, ClerkProfile, NewAppUser, RefusedReason, Resolution, VerifiedSession, VerifyErrorCode, VerifyOptions, Via, authMode, clerkReachable, frontendApiFromPublishableKey, localKeys, readConfig, remoteKeys, resolveAppUser, verifySessionToken } from '../core/index.js';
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
interface ClerkAuth<U> {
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
    health(): Promise<Reachability & {
        mode: ClerkConfig["mode"];
    }>;
}
/**
 * Checks the whole configuration the contract requires. Call it from `instrumentation.ts` so a production
 * process with a missing secret or an empty origin list stops at start. It is separate from createClerkAuth
 * because `next build` runs without the runtime secrets.
 */
declare function validateAuthConfig(env?: Env): ClerkConfig;
declare function createClerkAuth<U>(options: ClerkAuthOptions<U>): ClerkAuth<U>;

export { AppUserStore, ClerkConfig, Reachability, createClerkAuth, validateAuthConfig };
export type { ClerkAuth, ClerkAuthOptions, DemoIdentity };
