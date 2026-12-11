import * as react from 'react';
import { ReactNode, ComponentProps } from 'react';
import { ClerkProvider } from '@clerk/react';
export { SignIn, SignInButton, SignUp, UserButton } from '@clerk/react';
export { A as ACCOUNT_ELEMENTS, a as ACCOUNT_TOKENS, b as AccountAppearance, c as AccountAppearanceOptions, d as AccountToken, e as AccountVariables, f as accountAppearance, g as computedTokenReader, w as withAccountAppearance } from '../appearance-LByZbvNi.js';

/** What a React front end knows about the person using it. `user` is the project's own user, as its API returns it. */
interface AppAuthState<U> {
    status: "loading" | "signedOut" | "signedIn";
    user: U | null;
}
type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
/**
 * A fetch that carries the Clerk session token as `Authorization: Bearer <token>` (contract section 1), the way an
 * API on another origin or port needs it. With no token it sends the browser's cookies instead, which is how the
 * demo login reaches its own API.
 */
declare function createAuthFetch(getToken: () => Promise<string | null>, base?: FetchLike): FetchLike;
/**
 * Asks the project's API who the signed-in person is. 401 and 403 mean nobody (a refused sign-in is anonymous,
 * contract section 2); any other failure throws so a broken API is never shown as "signed out".
 */
declare function loadAppUser<U>(authFetch: FetchLike, meUrl: string): Promise<AppAuthState<U>>;

interface AccountControlProps {
    /** The signed-out button's text; a prop so each language sets its own. */
    signInLabel?: string;
    /** Where the person lands after signing in. Defaults to the current page. */
    afterSignInUrl?: string;
    /**
     * Shown instead of Clerk's parts. A demo build runs without Clerk's provider, so a project passes its own demo
     * switcher here when its demo mode is on, and Clerk's components are never mounted.
     */
    demo?: ReactNode;
}
/**
 * The account control (contract section 11): one button signed out, Clerk's avatar menu signed in.
 * Import `@konrad-dahl/clerk-kit/account.css` once; the site sets only the colour tokens.
 */
declare function AccountControl({ signInLabel, afterSignInUrl, demo }: AccountControlProps): react.JSX.Element;

interface AppAuth<U> extends AppAuthState<U> {
    /** True when the provider runs the project's demo login (contract section 6): a demo build says so on the page. */
    isDemo: boolean;
    /** A fetch for the project's API that carries the session. */
    authFetch: FetchLike;
    /** Asks the API again who is signed in, for instance after a profile change. */
    refresh(): Promise<void>;
    /** Ends the Clerk session. In demo mode it calls `onDemoSignOut`, if the project gave one. */
    signOut(): Promise<void>;
}
/** What Clerk's own provider takes, minus the two props the kit sets itself. */
type ClerkProviderOptions = Omit<ComponentProps<typeof ClerkProvider>, "publishableKey" | "children">;
interface AppAuthProviderProps {
    /** `import.meta.env.VITE_CLERK_PUBLISHABLE_KEY`. Not needed in demo mode. */
    publishableKey?: string;
    /**
     * Handed to Clerk's provider, for instance `{ localization: svSE }` from `@clerk/localizations`. Ignored in demo mode.
     * Its `appearance` is laid over the account control's (`accountAppearance()`), so Clerk's panels take the site's
     * `--account-*` colours without any wiring.
     */
    clerkProps?: ClerkProviderOptions;
    /** `clerk` (default) or `demo`; pass `import.meta.env.VITE_AUTH_MODE`. */
    mode?: "clerk" | "demo";
    /** The API route that returns the signed-in app user as JSON. */
    meUrl?: string;
    onDemoSignOut?: () => Promise<void> | void;
    children: ReactNode;
}
/** Wrap the app once. It holds Clerk's provider (or the demo login) and the signed-in app user. */
declare function AppAuthProvider({ publishableKey, clerkProps, mode, meUrl, onDemoSignOut, children, }: AppAuthProviderProps): react.JSX.Element;
/** The signed-in app user, the session-carrying fetch and sign-out. Call it under AppAuthProvider. */
declare function useAppAuth<U>(): AppAuth<U>;

export { AccountControl, AppAuthProvider, createAuthFetch, loadAppUser, useAppAuth };
export type { AccountControlProps, AppAuth, AppAuthProviderProps, AppAuthState, ClerkProviderOptions, FetchLike };
