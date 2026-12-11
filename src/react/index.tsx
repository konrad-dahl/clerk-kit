import { ClerkProvider, useAuth } from "@clerk/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { withAccountAppearance } from "../account/appearance.js";
import { createAuthFetch, loadAppUser, type AppAuthState, type FetchLike } from "./app-user.js";

export { createAuthFetch, loadAppUser, type AppAuthState, type FetchLike } from "./app-user.js";
export { AccountControl, type AccountControlProps } from "./account-control.js";
export { ACCOUNT_ELEMENTS, ACCOUNT_TOKENS, accountAppearance, computedTokenReader, withAccountAppearance } from "../account/appearance.js";
export type { AccountAppearance, AccountAppearanceOptions, AccountToken, AccountVariables } from "../account/appearance.js";
// The components a project signs in with come straight from Clerk; re-exported so one import covers the kit.
export { SignIn, SignInButton, SignUp, UserButton } from "@clerk/react";

export interface AppAuth<U> extends AppAuthState<U> {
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
export type ClerkProviderOptions = Omit<ComponentProps<typeof ClerkProvider>, "publishableKey" | "children">;

export interface AppAuthProviderProps {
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

const Context = createContext<AppAuth<unknown> | null>(null);

function useLoadedUser<U>(
  authFetch: FetchLike,
  meUrl: string,
  ready: boolean,
  signedIn: boolean,
): [AppAuthState<U>, () => Promise<void>] {
  const [state, setState] = useState<AppAuthState<U>>({ status: "loading", user: null });

  const refresh = useCallback(async () => {
    try {
      setState(await loadAppUser<U>(authFetch, meUrl));
    } catch (error) {
      console.error("[clerk-kit] could not load the signed-in user", error);
      setState({ status: "signedOut", user: null });
    }
  }, [authFetch, meUrl]);

  useEffect(() => {
    if (!ready) return;
    if (!signedIn) {
      setState({ status: "signedOut", user: null });
      return;
    }
    void refresh();
  }, [ready, signedIn, refresh]);

  return [state, refresh];
}

function ClerkSide({ meUrl, children }: { meUrl: string; children: ReactNode }) {
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const authFetch = useMemo(() => createAuthFetch(() => getToken()), [getToken]);
  const [state, refresh] = useLoadedUser<unknown>(authFetch, meUrl, isLoaded, Boolean(isSignedIn));
  const value = useMemo<AppAuth<unknown>>(
    () => ({ ...state, isDemo: false, authFetch, refresh, signOut: () => signOut() }),
    [state, authFetch, refresh, signOut],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

function DemoSide({
  meUrl,
  onDemoSignOut,
  children,
}: {
  meUrl: string;
  onDemoSignOut?: () => Promise<void> | void;
  children: ReactNode;
}) {
  const authFetch = useMemo(() => createAuthFetch(async () => null), []);
  const [state, refresh] = useLoadedUser<unknown>(authFetch, meUrl, true, true);
  const value = useMemo<AppAuth<unknown>>(
    () => ({
      ...state,
      isDemo: true,
      authFetch,
      refresh,
      signOut: async () => {
        await onDemoSignOut?.();
        await refresh();
      },
    }),
    [state, authFetch, refresh, onDemoSignOut],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** Wrap the app once. It holds Clerk's provider (or the demo login) and the signed-in app user. */
export function AppAuthProvider({
  publishableKey,
  clerkProps,
  mode = "clerk",
  meUrl = "/api/users/me",
  onDemoSignOut,
  children,
}: AppAuthProviderProps) {
  if (mode === "demo") {
    return (
      <DemoSide meUrl={meUrl} onDemoSignOut={onDemoSignOut}>
        {children}
      </DemoSide>
    );
  }
  if (!publishableKey) throw new Error("AppAuthProvider needs publishableKey (VITE_CLERK_PUBLISHABLE_KEY) unless mode is demo");
  return (
    <ClerkProvider {...clerkProps} appearance={withAccountAppearance(clerkProps?.appearance) as ClerkProviderOptions["appearance"]} publishableKey={publishableKey}>
      <ClerkSide meUrl={meUrl}>{children}</ClerkSide>
    </ClerkProvider>
  );
}

/** The signed-in app user, the session-carrying fetch and sign-out. Call it under AppAuthProvider. */
export function useAppAuth<U>(): AppAuth<U> {
  const value = useContext(Context);
  if (!value) throw new Error("useAppAuth must be used under AppAuthProvider");
  return value as AppAuth<U>;
}
