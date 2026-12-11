import * as react from 'react';
import { ReactNode } from 'react';
export { A as ACCOUNT_ELEMENTS, a as ACCOUNT_TOKENS, b as AccountAppearance, c as AccountAppearanceOptions, d as AccountToken, e as AccountVariables, f as accountAppearance, g as computedTokenReader, w as withAccountAppearance } from '../appearance-LByZbvNi.js';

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
 * (merged under your own with `withAccountAppearance`). A client component, so it lives in its own entry and
 * the proxy file never pulls it in.
 */
declare function AccountControl({ signInLabel, afterSignInUrl, demo }: AccountControlProps): react.JSX.Element;

export { AccountControl };
export type { AccountControlProps };
