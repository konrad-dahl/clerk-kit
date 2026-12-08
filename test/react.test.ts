import { describe, expect, it } from "vitest";
import { createAuthFetch, loadAppUser, type FetchLike } from "../src/react/app-user.js";

function recorder(response: Response = new Response("{}")) {
  const calls: { input: unknown; init: RequestInit | undefined }[] = [];
  const base: FetchLike = async (input, init) => {
    calls.push({ input, init });
    return response;
  };
  return { base, calls };
}

describe("the session-carrying fetch (contract section 1)", () => {
  it("sends the session token as a Bearer header and keeps the caller's headers", async () => {
    const { base, calls } = recorder();
    const authFetch = createAuthFetch(async () => "tok_123", base);
    await authFetch("/api/things", { headers: { "X-Thing": "a" } });
    const headers = calls[0]!.init!.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer tok_123");
    expect(headers.get("X-Thing")).toBe("a");
  });

  it("sends cookies and no Authorization header when there is no token", async () => {
    const { base, calls } = recorder();
    const authFetch = createAuthFetch(async () => null, base);
    await authFetch("/api/things");
    expect((calls[0]!.init!.headers as Headers).has("Authorization")).toBe(false);
    expect(calls[0]!.init!.credentials).toBe("include");
  });

  it("does not overwrite a credentials mode the caller chose", async () => {
    const { base, calls } = recorder();
    await createAuthFetch(async () => null, base)("/x", { credentials: "omit" });
    expect(calls[0]!.init!.credentials).toBe("omit");
  });
});

describe("loading the signed-in app user", () => {
  const answer = (status: number, body?: unknown): FetchLike => async () => new Response(body === undefined ? null : JSON.stringify(body), { status });

  it("returns the user the API answers with", async () => {
    expect(await loadAppUser(answer(200, { id: "u1", name: "Ann" }), "/api/users/me")).toEqual({ status: "signedIn", user: { id: "u1", name: "Ann" } });
  });

  it("treats 401 and 403 as nobody signed in", async () => {
    expect(await loadAppUser(answer(401), "/me")).toEqual({ status: "signedOut", user: null });
    expect(await loadAppUser(answer(403), "/me")).toEqual({ status: "signedOut", user: null });
  });

  it("throws on any other failure, so a broken API never looks like signed out", async () => {
    await expect(loadAppUser(answer(500), "/me")).rejects.toThrow("answered 500");
  });
});
