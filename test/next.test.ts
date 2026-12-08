import { describe, expect, it } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import { AuthError, createClerkAuth, createClerkProxy, type AppUserStore } from "../src/next/index.js";

interface User {
  id: string;
}

const neverUsed: AppUserStore<User> = {
  findByClerkId: async () => {
    throw new Error("the store must not be touched in demo mode");
  },
  findByEmail: async () => {
    throw new Error("the store must not be touched in demo mode");
  },
  clerkIdOf: () => null,
  linkClerkId: async () => {
    throw new Error("unused");
  },
  create: async () => {
    throw new Error("unused");
  },
};

describe("the Next adapter in demo mode", () => {
  const demo = { resolve: async (headers: Headers) => (headers.get("x-demo") ? { id: headers.get("x-demo")! } : null) };
  const auth = createClerkAuth<User>({ store: neverUsed, demo, env: { AUTH_MODE: "demo" } });

  it("resolves the demo user and never asks Clerk or the store", async () => {
    expect(auth.mode).toBe("demo");
    expect(await auth.getAppUser(new Headers({ "x-demo": "alice" }))).toEqual({ id: "alice" });
    expect(await auth.getAppUser(new Headers())).toBeNull();
  });

  it("requireAppUser throws the unauthenticated error for nobody", async () => {
    await expect(auth.requireAppUser(new Headers())).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(auth.requireAppUser(new Headers())).rejects.toBeInstanceOf(AuthError);
  });

  it("runs the project's own middleware logic on its own in demo mode", async () => {
    const seen: string[] = [];
    const proxy = auth.withMiddleware((request) => {
      seen.push(request.nextUrl.pathname);
      return new Response("handled");
    });
    const response = await proxy(new NextRequest("http://localhost/en/admin"), {} as NextFetchEvent);
    expect(seen).toEqual(["/en/admin"]);
    expect(await (response as Response).text()).toBe("handled");
  });

  it("reports healthy without a network call", async () => {
    expect(await auth.health()).toMatchObject({ ok: true, mode: "demo" });
  });

  it("is lazy: a bad configuration fails on first use and not when the adapter is created", async () => {
    const broken = createClerkAuth<User>({ store: neverUsed, env: { AUTH_MODE: "nonsense" } });
    await expect(broken.getAppUser()).rejects.toMatchObject({ code: "config" });
  });
});

describe("the proxy on its own (no store, so the Edge runtime can import it)", () => {
  const proxy = createClerkProxy({ env: { AUTH_MODE: "demo" } });

  it("passes a request through in demo mode", async () => {
    const response = await proxy.middleware(new NextRequest("http://localhost/en"), {} as NextFetchEvent);
    expect((response as Response).headers.get("x-middleware-next")).toBe("1");
  });

  it("runs the project's handler on its own in demo mode", async () => {
    const wrapped = proxy.withMiddleware(() => new Response("mine", { status: 202 }));
    const response = (await wrapped(new NextRequest("http://localhost/en/admin"), {} as NextFetchEvent)) as Response;
    expect(response.status).toBe(202);
  });
});
