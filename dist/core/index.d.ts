import { JWTPayload, JWTVerifyGetKey, JSONWebKeySet } from 'jose';

/** The project's adapter over its own user rows. The kit never touches a database itself. */
interface AppUserStore<U> {
    /** The app user holding this Clerk id, or null. */
    findByClerkId(clerkId: string): Promise<U | null>;
    /** The app user with this email address, ignoring case, or null. */
    findByEmail(email: string): Promise<U | null>;
    /** The Clerk id stored on this app user, or null when it has none yet. */
    clerkIdOf(user: U): string | null;
    /** Stores the Clerk id on an existing app user and returns the updated user. */
    linkClerkId(user: U, clerkId: string): Promise<U>;
    /** Creates an app user with the project's default role. Must fail on a duplicate Clerk id or email. */
    create(input: NewAppUser): Promise<U>;
}
interface NewAppUser {
    clerkId: string;
    email: string;
    name: string | null;
}
/** What Clerk says about a user, as far as the contract needs it. */
interface ClerkProfile {
    email: string | null;
    emailVerified: boolean;
    name: string | null;
}
type Via = "clerk-id" | "linked-by-email" | "created";
type RefusedReason = "no-email" | "email-unverified" | "email-linked-elsewhere";
type Resolution<U> = {
    kind: "user";
    user: U;
    via: Via;
} | {
    kind: "refused";
    reason: RefusedReason;
};
type AuthMode = "clerk" | "demo";
type VerifyErrorCode = "malformed" | "algorithm" | "signature" | "expired" | "not-yet-valid" | "issuer" | "azp" | "pending";
type AuthErrorCode = VerifyErrorCode | "unauthenticated" | "config" | "unavailable";
declare class AuthError extends Error {
    readonly code: AuthErrorCode;
    constructor(code: AuthErrorCode, message?: string);
}
/** The demo login (contract section 6): turns a request into one of the project's demo users. */
interface DemoIdentity<U> {
    resolve(headers: Headers): Promise<U | null>;
}

type Env = Record<string, string | undefined>;
interface ClerkConfig {
    mode: AuthMode;
    publishableKey: string | null;
    /** The instance's Frontend API URL, decoded from the publishable key. */
    frontendApi: string | null;
    /** Exact origins the `azp` claim may name. */
    allowedOrigins: string[];
}
/** `pk_test_<base64 of "host$">` or `pk_live_...`: the host is the instance's Frontend API. */
declare function frontendApiFromPublishableKey(publishableKey: string): string;
/** Contract sections 6 and 8: the mode, with the production guard for the demo login. */
declare function authMode(env?: Env): AuthMode;
/** Reads the whole configuration and fails early, in production, on anything the contract requires. */
declare function readConfig(env?: Env): ClerkConfig;

/**
 * Contract section 3: maps a verified Clerk user id to the project's own user row.
 *
 * Clerk is asked for the profile only when the store does not know the Clerk id yet, so a signed-in
 * user costs no request to Clerk after the first sign-in.
 */
declare function resolveAppUser<U>(clerkId: string, getProfile: () => Promise<ClerkProfile>, store: AppUserStore<U>): Promise<Resolution<U>>;

interface VerifyOptions {
    /** The instance's Frontend API URL (the `iss` claim). */
    issuer: string;
    /** Exact origins the `azp` claim may name. An empty list skips the check. */
    allowedOrigins: string[];
    keys: JWTVerifyGetKey;
    clockToleranceSec?: number;
    /** Fixed clock, for tests. */
    now?: Date;
}
interface VerifiedSession {
    sub: string;
    sid: string | null;
    azp: string | null;
    claims: JWTPayload;
}
/** The instance's key set, cached by jose and fetched again when a token names an unknown key id. */
declare function remoteKeys(frontendApi: string): JWTVerifyGetKey;
/** A fixed key set, for tests. */
declare function localKeys(jwks: JSONWebKeySet): JWTVerifyGetKey;
/** Contract section 2. Throws AuthError with the code of the first failed step. */
declare function verifySessionToken(token: string, options: VerifyOptions): Promise<VerifiedSession>;
/** Contract section 2, step 4: a token without `azp` passes; one with it must name an allowed origin. An empty list skips the check. */
declare function azpAllowed(azp: string | null | undefined, allowedOrigins: string[]): boolean;

interface Reachability {
    ok: boolean;
    ms: number;
    status?: number;
    error?: string;
}
/**
 * Contract section 7: can this process reach the instance's key set right now.
 * A project exposes the result on its health route so an outage of sign-in is seen the day it starts.
 */
declare function clerkReachable(frontendApi: string, timeoutMs?: number, fetchImpl?: typeof fetch): Promise<Reachability>;

interface DeleteClerkUserOptions {
    /** `CLERK_SECRET_KEY`. */
    secretKey: string | undefined;
    /** Replaces `fetch`, for tests. */
    fetch?: typeof fetch;
    /** Milliseconds before the call gives up; 10 000 by default. */
    timeoutMs?: number;
}
/**
 * Deletes the Clerk user behind a Clerk id (contract section 10). Resolves when the user no longer
 * exists, whether this call removed it or it was gone already. Throws `AuthError("unavailable")` for any
 * other answer and when Clerk cannot be reached, and `AuthError("config")` when there is no secret key.
 */
declare function deleteClerkUser(clerkId: string, options: DeleteClerkUserOptions): Promise<void>;

export { AuthError, authMode, azpAllowed, clerkReachable, deleteClerkUser, frontendApiFromPublishableKey, localKeys, readConfig, remoteKeys, resolveAppUser, verifySessionToken };
export type { AppUserStore, AuthErrorCode, AuthMode, ClerkConfig, ClerkProfile, DeleteClerkUserOptions, DemoIdentity, NewAppUser, Reachability, RefusedReason, Resolution, VerifiedSession, VerifyErrorCode, VerifyOptions, Via };
