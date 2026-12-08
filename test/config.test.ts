import { describe, expect, it } from "vitest";
import { authMode, azpAllowed, clerkReachable, frontendApiFromPublishableKey, readConfig } from "../src/core/index.js";

const host = "example-12.clerk.accounts.dev";
const key = `pk_test_${Buffer.from(`${host}$`).toString("base64")}`;

describe("contract section 8: configuration", () => {
  it("decodes the Frontend API from the publishable key", () => {
    expect(frontendApiFromPublishableKey(key)).toBe(`https://${host}`);
    expect(frontendApiFromPublishableKey(key.replace("pk_test_", "pk_live_"))).toBe(`https://${host}`);
  });

  it("refuses a key of an unknown shape", () => {
    expect(() => frontendApiFromPublishableKey("sk_test_abc")).toThrow(/unknown shape/);
    expect(() => frontendApiFromPublishableKey("pk_test_$$$")).toThrow(/decode/);
  });

  it("reads the key under any of the three names", () => {
    for (const name of ["CLERK_PUBLISHABLE_KEY", "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "VITE_CLERK_PUBLISHABLE_KEY"]) {
      expect(readConfig({ [name]: key }).frontendApi).toBe(`https://${host}`);
    }
  });

  it("splits and trims the allowed origins", () => {
    const config = readConfig({ CLERK_PUBLISHABLE_KEY: key, AUTH_ALLOWED_ORIGINS: " http://a.test , http://b.test ," });
    expect(config.allowedOrigins).toEqual(["http://a.test", "http://b.test"]);
  });

  it("stops a production process with a missing secret or an empty origin list", () => {
    const base = { CLERK_PUBLISHABLE_KEY: key, NODE_ENV: "production" };
    expect(() => readConfig(base)).toThrow(/CLERK_SECRET_KEY/);
    expect(() => readConfig({ ...base, CLERK_SECRET_KEY: "sk_test_x" })).toThrow(/AUTH_ALLOWED_ORIGINS/);
    expect(readConfig({ ...base, CLERK_SECRET_KEY: "sk_test_x", AUTH_ALLOWED_ORIGINS: "https://a.test" }).mode).toBe("clerk");
  });
});

describe("contract section 6: demo mode", () => {
  it("is off by default and rejects unknown values", () => {
    expect(authMode({})).toBe("clerk");
    expect(() => authMode({ AUTH_MODE: "both" })).toThrow(/clerk or demo/);
  });

  it("reads the browser-prefixed names too", () => {
    expect(authMode({ NEXT_PUBLIC_AUTH_MODE: "demo" })).toBe("demo");
    expect(authMode({ VITE_AUTH_MODE: "demo" })).toBe("demo");
  });

  it("refuses demo mode in production without the second variable", () => {
    expect(() => authMode({ AUTH_MODE: "demo", NODE_ENV: "production" })).toThrow(/AUTH_DEMO_IN_PRODUCTION/);
    expect(authMode({ AUTH_MODE: "demo", NODE_ENV: "production", AUTH_DEMO_IN_PRODUCTION: "yes" })).toBe("demo");
  });

  it("needs no Clerk key in demo mode", () => {
    expect(readConfig({ AUTH_MODE: "demo" })).toMatchObject({ mode: "demo", frontendApi: null });
  });
});

describe("contract section 7: reachability", () => {
  const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it("reports ok when the key set answers", async () => {
    const result = await clerkReachable(`https://${host}`, 1000, async () => jsonResponse({ keys: [{ kid: "a" }] }));
    expect(result).toMatchObject({ ok: true, status: 200 });
  });

  it("reports a failure with a reason and never throws", async () => {
    expect(await clerkReachable(`https://${host}`, 1000, async () => jsonResponse({}, 503))).toMatchObject({ ok: false, error: "HTTP 503" });
    expect(await clerkReachable(`https://${host}`, 1000, async () => jsonResponse({ keys: [] }))).toMatchObject({ ok: false, error: "the key set is empty" });
    expect((await clerkReachable(`https://${host}`, 1000, async () => { throw new TypeError("fetch failed"); })).ok).toBe(false);
  });
});

describe("contract section 2, step 4: the azp rule the Next adapter applies itself", () => {
  const allowed = ["http://localhost:3192"];

  it("lets a token without azp pass", () => {
    expect(azpAllowed(null, allowed)).toBe(true);
    expect(azpAllowed(undefined, allowed)).toBe(true);
  });

  it("lets an allowed origin pass and stops any other", () => {
    expect(azpAllowed("http://localhost:3192", allowed)).toBe(true);
    expect(azpAllowed("https://other.example.com", allowed)).toBe(false);
  });

  it("skips the check when no origin is listed", () => {
    expect(azpAllowed("https://anything.example.com", [])).toBe(true);
  });
});
