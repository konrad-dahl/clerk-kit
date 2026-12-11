import * as react from 'react';
import { ReactNode } from 'react';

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
 * The account control (contract section 11) for Next.js: one button signed out, Clerk's avatar menu signed in.
 * Import `@konrad-dahl/clerk-kit/account.css` once and give `ClerkProvider` `appearance={accountAppearance()}`
 * from `@konrad-dahl/clerk-kit/account` (merged under your own with `withAccountAppearance`). This is a client
 * component in its own entry, so the proxy file never pulls it in; the appearance helpers live in the framework-free
 * `account` entry because a server component cannot call a function exported from a client module.
 */
declare function AccountControl({ signInLabel, afterSignInUrl, demo }: AccountControlProps): react.JSX.Element;

export { AccountControl };
export type { AccountControlProps };
