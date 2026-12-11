import { Show, SignInButton, UserButton } from "@clerk/react";
import type { ReactNode } from "react";

export interface AccountControlProps {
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
export function AccountControl({ signInLabel = "Sign in", afterSignInUrl, demo }: AccountControlProps) {
  if (demo !== undefined) return <span className="account-control">{demo}</span>;
  return (
    <span className="account-control">
      <Show when="signed-out">
        <SignInButton mode="modal" forceRedirectUrl={afterSignInUrl}>
          <button type="button" className="account-button">
            {signInLabel}
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </span>
  );
}
