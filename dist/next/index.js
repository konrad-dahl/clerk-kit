import {
  AuthError,
  authMode,
  azpAllowed,
  clerkReachable,
  deleteClerkUser,
  frontendApiFromPublishableKey,
  localKeys,
  readConfig,
  remoteKeys,
  resolveAppUser,
  verifySessionToken
} from "../chunk-7CHQIQEV.js";

// src/next/index.ts
import { auth, clerkMiddleware, currentUser } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
function createClerkProxy(options = {}) {
  const env = options.env ?? process.env;
  let cached;
  const config = () => cached ??= readConfig(env);
  let inner;
  const middleware = (request, event) => {
    if (!inner) inner = config().mode === "demo" ? () => NextResponse.next() : clerkMiddleware();
    return inner(request, event);
  };
  function withMiddleware(handler) {
    let wrapped;
    return (request, event) => {
      if (!wrapped) {
        wrapped = config().mode === "demo" ? handler : clerkMiddleware((_auth, clerkRequest, clerkEvent) => handler(clerkRequest, clerkEvent));
      }
      return wrapped(request, event);
    };
  }
  return { middleware, withMiddleware };
}
function validateAuthConfig(env = process.env) {
  return readConfig(env);
}
function createClerkAuth(options) {
  const env = options.env ?? process.env;
  const log = options.log ?? ((event, data) => console.warn(`[clerk-kit] ${event}`, data));
  let cached;
  const config = () => cached ??= readConfig(env);
  async function profile() {
    const user = await currentUser();
    const email = user?.primaryEmailAddress ?? null;
    return {
      email: email?.emailAddress ?? null,
      emailVerified: email?.verification?.status === "verified",
      name: user?.firstName || user?.username || null
    };
  }
  async function getAppUser(headers) {
    if (config().mode === "demo") return options.demo ? options.demo.resolve(headers ?? new Headers()) : null;
    const { userId, sessionClaims } = await auth();
    if (!userId) return null;
    const azp = typeof sessionClaims?.azp === "string" ? sessionClaims.azp : null;
    if (!azpAllowed(azp, config().allowedOrigins)) {
      log("refused", { reason: "azp" });
      return null;
    }
    const result = await resolveAppUser(userId, profile, options.store);
    if (result.kind === "refused") {
      log("refused", { reason: result.reason });
      return null;
    }
    return result.user;
  }
  async function requireAppUser(headers) {
    const user = await getAppUser(headers);
    if (!user) throw new AuthError("unauthenticated");
    return user;
  }
  const proxy = createClerkProxy({ env });
  async function health() {
    const current = config();
    if (current.mode === "demo" || !current.frontendApi) return { ok: true, ms: 0, mode: current.mode };
    return { ...await clerkReachable(current.frontendApi), mode: current.mode };
  }
  return {
    get mode() {
      return config().mode;
    },
    getAppUser,
    requireAppUser,
    middleware: proxy.middleware,
    withMiddleware: proxy.withMiddleware,
    health
  };
}
export {
  AuthError,
  authMode,
  azpAllowed,
  clerkReachable,
  createClerkAuth,
  createClerkProxy,
  deleteClerkUser,
  frontendApiFromPublishableKey,
  localKeys,
  readConfig,
  remoteKeys,
  resolveAppUser,
  validateAuthConfig,
  verifySessionToken
};
