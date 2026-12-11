"use client";
import {
  ACCOUNT_ELEMENTS,
  ACCOUNT_TOKENS,
  accountAppearance,
  computedTokenReader,
  withAccountAppearance
} from "../chunk-DJU6LFEM.js";

// src/next/account.tsx
import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { jsx, jsxs } from "react/jsx-runtime";
function AccountControl({ signInLabel = "Sign in", afterSignInUrl, demo }) {
  if (demo !== void 0) return /* @__PURE__ */ jsx("span", { className: "account-control", children: demo });
  return /* @__PURE__ */ jsxs("span", { className: "account-control", children: [
    /* @__PURE__ */ jsx(Show, { when: "signed-out", children: /* @__PURE__ */ jsx(SignInButton, { mode: "modal", forceRedirectUrl: afterSignInUrl, children: /* @__PURE__ */ jsx("button", { type: "button", className: "account-button", children: signInLabel }) }) }),
    /* @__PURE__ */ jsx(Show, { when: "signed-in", children: /* @__PURE__ */ jsx(UserButton, {}) })
  ] });
}
export {
  ACCOUNT_ELEMENTS,
  ACCOUNT_TOKENS,
  AccountControl,
  accountAppearance,
  computedTokenReader,
  withAccountAppearance
};
