/** The project's adapter over its own user rows. The kit never touches a database itself. */
export interface AppUserStore<U> {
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

export interface NewAppUser {
  clerkId: string;
  email: string;
  name: string | null;
}

/** What Clerk says about a user, as far as the contract needs it. */
export interface ClerkProfile {
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

export type Via = "clerk-id" | "linked-by-email" | "created";
export type RefusedReason = "no-email" | "email-unverified" | "email-linked-elsewhere";

export type Resolution<U> =
  | { kind: "user"; user: U; via: Via }
  | { kind: "refused"; reason: RefusedReason };

export type AuthMode = "clerk" | "demo";

export type VerifyErrorCode =
  | "malformed"
  | "algorithm"
  | "signature"
  | "expired"
  | "not-yet-valid"
  | "issuer"
  | "azp"
  | "pending";

export type AuthErrorCode = VerifyErrorCode | "unauthenticated" | "config" | "unavailable";

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  constructor(code: AuthErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AuthError";
    this.code = code;
  }
}

/** The demo login (contract section 6): turns a request into one of the project's demo users. */
export interface DemoIdentity<U> {
  resolve(headers: Headers): Promise<U | null>;
}
