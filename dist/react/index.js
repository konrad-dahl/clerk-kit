import {
  ACCOUNT_ELEMENTS,
  ACCOUNT_TOKENS,
  accountAppearance,
  computedTokenReader,
  withAccountAppearance
} from "../chunk-DJU6LFEM.js";

// src/react/index.tsx
import { ClerkProvider, useAuth } from "@clerk/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

// src/react/app-user.ts
function createAuthFetch(getToken, base = (input, init) => fetch(input, init)) {
  return async (input, init) => {
    const token = await getToken();
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : void 0));
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
      return base(input, { ...init, headers });
    }
    return base(input, { ...init, headers, credentials: init?.credentials ?? "include" });
  };
}
async function loadAppUser(authFetch, meUrl) {
  const response = await authFetch(meUrl, { headers: { Accept: "application/json" } });
  if (response.status === 401 || response.status === 403) return { status: "signedOut", user: null };
  if (!response.ok) throw new Error(`${meUrl} answered ${response.status}`);
  return { status: "signedIn", user: await response.json() };
}

// src/react/account-control.tsx
import { Show, SignInButton, UserButton } from "@clerk/react";
import { jsx, jsxs } from "react/jsx-runtime";
function AccountControl({ signInLabel = "Sign in", afterSignInUrl, demo }) {
  if (demo !== void 0) return /* @__PURE__ */ jsx("span", { className: "account-control", children: demo });
  return /* @__PURE__ */ jsxs("span", { className: "account-control", children: [
    /* @__PURE__ */ jsx(Show, { when: "signed-out", children: /* @__PURE__ */ jsx(SignInButton, { mode: "modal", forceRedirectUrl: afterSignInUrl, children: /* @__PURE__ */ jsx("button", { type: "button", className: "account-button", children: signInLabel }) }) }),
    /* @__PURE__ */ jsx(Show, { when: "signed-in", children: /* @__PURE__ */ jsx(UserButton, {}) })
  ] });
}

// src/react/index.tsx
import { SignIn, SignInButton as SignInButton2, SignUp, UserButton as UserButton2 } from "@clerk/react";
import { jsx as jsx2 } from "react/jsx-runtime";
var Context = createContext(null);
function useLoadedUser(authFetch, meUrl, ready, signedIn) {
  const [state, setState] = useState({ status: "loading", user: null });
  const refresh = useCallback(async () => {
    try {
      setState(await loadAppUser(authFetch, meUrl));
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
function ClerkSide({ meUrl, children }) {
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const authFetch = useMemo(() => createAuthFetch(() => getToken()), [getToken]);
  const [state, refresh] = useLoadedUser(authFetch, meUrl, isLoaded, Boolean(isSignedIn));
  const value = useMemo(
    () => ({ ...state, isDemo: false, authFetch, refresh, signOut: () => signOut() }),
    [state, authFetch, refresh, signOut]
  );
  return /* @__PURE__ */ jsx2(Context.Provider, { value, children });
}
function DemoSide({
  meUrl,
  onDemoSignOut,
  children
}) {
  const authFetch = useMemo(() => createAuthFetch(async () => null), []);
  const [state, refresh] = useLoadedUser(authFetch, meUrl, true, true);
  const value = useMemo(
    () => ({
      ...state,
      isDemo: true,
      authFetch,
      refresh,
      signOut: async () => {
        await onDemoSignOut?.();
        await refresh();
      }
    }),
    [state, authFetch, refresh, onDemoSignOut]
  );
  return /* @__PURE__ */ jsx2(Context.Provider, { value, children });
}
function AppAuthProvider({
  publishableKey,
  clerkProps,
  mode = "clerk",
  meUrl = "/api/users/me",
  onDemoSignOut,
  children
}) {
  if (mode === "demo") {
    return /* @__PURE__ */ jsx2(DemoSide, { meUrl, onDemoSignOut, children });
  }
  if (!publishableKey) throw new Error("AppAuthProvider needs publishableKey (VITE_CLERK_PUBLISHABLE_KEY) unless mode is demo");
  return /* @__PURE__ */ jsx2(ClerkProvider, { ...clerkProps, appearance: withAccountAppearance(clerkProps?.appearance), publishableKey, children: /* @__PURE__ */ jsx2(ClerkSide, { meUrl, children }) });
}
function useAppAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("useAppAuth must be used under AppAuthProvider");
  return value;
}
export {
  ACCOUNT_ELEMENTS,
  ACCOUNT_TOKENS,
  AccountControl,
  AppAuthProvider,
  SignIn,
  SignInButton2 as SignInButton,
  SignUp,
  UserButton2 as UserButton,
  accountAppearance,
  computedTokenReader,
  createAuthFetch,
  loadAppUser,
  useAppAuth,
  withAccountAppearance
};
