import { ClerkConfig, Reachability, AppUserStore, DemoIdentity, ClerkProfile } from '../core/index.js';
export { AuthError, AuthErrorCode, AuthMode, DeleteClerkUserOptions, NewAppUser, RefusedReason, Resolution, VerifiedSession, VerifyErrorCode, VerifyOptions, Via, authMode, azpAllowed, clerkReachable, deleteClerkUser, frontendApiFromPublishableKey, localKeys, readConfig, remoteKeys, resolveAppUser, verifySessionToken } from '../core/index.js';
import { JWTVerifyGetKey } from 'jose';

type Env = Record<string, string | undefined>;
/** A request's headers: Node's `req.headers` (lower-case names, a value may be a list) or a Fetch `Headers`. */
type HeaderBag = Headers | Record<string, string | string[] | undefined>;
/** The token of an `Authorization: Bearer <token>` header, or null. */
declare function bearerToken(headers: HeaderBag): string | null;
/** One cookie by name from the Cookie header, decoded, or null. */
declare function cookieValue(headers: HeaderBag, name: string): string | null;
/** The headers as a Fetch `Headers`, which is what a demo login reads. */
declare function toHeaders(headers: HeaderBag): Headers;
/** Contract section 3: the primary e-mail address of a Clerk user (Backend API JSON), whether Clerk has verified it, and a display name. */
declare function profileFromClerkUser(user: unknown): ClerkProfile;
interface FetchClerkProfileOptions {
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
declare function fetchClerkProfile(clerkId: string, options: FetchClerkProfileOptions): Promise<ClerkProfile>;
interface NodeAuthOptions<U> {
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
interface NodeAuth<U> {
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
    health(): Promise<Reachability & {
        mode: ClerkConfig["mode"];
    }>;
}
/**
 * Reads the whole configuration at once, so a process with a missing key, an empty origin list in production, or demo mode in
 * production without `AUTH_DEMO_IN_PRODUCTION=yes` stops at start (this throws `AuthError("config")`), unlike the Next adapter, which is lazy
 * because `next build` runs without the runtime secrets.
 */
declare function createNodeAuth<U>(options: NodeAuthOptions<U>): NodeAuth<U>;

export { AppUserStore, ClerkConfig, ClerkProfile, DemoIdentity, Reachability, bearerToken, cookieValue, createNodeAuth, fetchClerkProfile, profileFromClerkUser, toHeaders };
export type { FetchClerkProfileOptions, HeaderBag, NodeAuth, NodeAuthOptions };
