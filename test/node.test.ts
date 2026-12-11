// The Node part against the same vectors as every other part: the token vectors (contract section 2) through authenticate,
// the mapping vectors (section 3) through the part's own profile call, the delete vectors (section 10) through deleteIdentity,
// and the headers, the start guards, the demo mode and the health check the part adds.
import { errors } from "jose";
import { describe, expect, it } from "vitest";
import deleteVectors from "../contract/delete.vectors.json";
import mappingVectors from "../contract/mapping.vectors.json";
import tokenVectors from "../contract/token.vectors.json";
import {
  AuthError,
  bearerToken,
  cookieValue,
  createNodeAuth,
  fetchClerkProfile,
  localKeys,
  profileFromClerkUser,
  resolveAppUser,
  toHeaders,
  type AppUserStore,
  type ClerkProfile,
  type NewAppUser,
} from "../src/node/index.js";

interface Row {
  id: string;
  clerkId: string | null;
  email: string;
  name?: string | null;
}

function memoryStore(rows: Row[], raceWinner?: Row) {
  let counter = 0;
  const store: AppUserStore<Row> = {
    findByClerkId: async (clerkId) => rows.find((row) => row.clerkId === clerkId) ?? null,
    findByEmail: async (email) => rows.find((row) => row.email.toLowerCase() === email.toLowerCase()) ?? null,
    clerkIdOf: (user) => user.clerkId,
    linkClerkId: async (user, clerkId) => {
      user.clerkId = clerkId;
      return user;
    },
    create: async (input: NewAppUser) => {
      if (raceWinner) {
        rows.push({ ...raceWinner });
        throw new Error("unique constraint failed");
      }
      const row: Row = { id: `new-${++counter}`, clerkId: input.clerkId, email: input.email, name: input.name };
      rows.push(row);
      return row;
    },
  };
  return store;
}

/** What Clerk's Backend API answers for a user, built from the profile a vector names. */
function clerkUserJson(profile: ClerkProfile) {
  return {
    id: "user_x",
    primary_email_address_id: profile.email === null ? null : "idn_primary",
    email_addresses: [
      { id: "idn_other", email_address: "other@example.com", verification: { status: "verified" } },
      ...(profile.email === null
        ? []
        : [{ id: "idn_primary", email_address: profile.email, verification: { status: profile.emailVerified ? "verified" : "unverified" } }]),
    ],
    first_name: profile.name,
    username: null,
  };
}

function fakeFetch(answer: { status?: number; unreachable?: boolean; json?: unknown; text?: string }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const send = (async (url: string | URL, init: RequestInit) => {
    calls.push({ url: String(url), init });
    if (answer.unreachable) throw new TypeError("fetch failed");
    if (answer.text !== undefined) return new Response(answer.text, { status: answer.status ?? 200 });
    return new Response(answer.json === undefined ? null : JSON.stringify(answer.json), { status: answer.status ?? 200 });
  }) as unknown as typeof fetch;
  return { send, calls };
}

const host = new URL(tokenVectors.issuer).host;
const clerkEnv = {
  CLERK_PUBLISHABLE_KEY: `pk_test_${btoa(`${host}$`)}`,
  CLERK_SECRET_KEY: deleteVectors.secretKey,
  AUTH_ALLOWED_ORIGINS: tokenVectors.allowedOrigins.join(","),
};
const keys = localKeys(tokenVectors.jwks as never);
const now = new Date(tokenVectors.now * 1000);

function authFor(rows: Row[], extra: Partial<Parameters<typeof createNodeAuth<Row>>[0]> = {}) {
  const lines: string[] = [];
  const auth = createNodeAuth<Row>({
    store: memoryStore(rows),
    env: clerkEnv,
    keys,
    now,
    log: (event, data) => lines.push(`${event} ${String(data.reason)}`),
    ...extra,
  });
  return { auth, lines };
}

describe("contract section 2 through authenticate", () => {
  for (const c of tokenVectors.cases) {
    it(c.name, async () => {
      const want = c.expect as { ok: boolean; sub?: string; code?: string };
      const { auth, lines } = authFor([{ id: "u1", clerkId: "user_2abc", email: "ann@example.com" }]);
      const user = await auth.authenticate({ authorization: `Bearer ${c.token}` });
      if (want.ok) {
        expect(user?.id).toBe("u1");
        expect(lines).toEqual([]);
      } else {
        expect(user).toBeNull();
        // An empty token is no token at the header level ("Bearer " has nothing to read), so it is anonymous and never reaches the verifier.
        expect(lines).toEqual(c.token === "" ? [] : [`refused ${want.code}`]);
      }
    });
  }
});

describe("where the token comes from", () => {
  const good = tokenVectors.cases[0]!.token;
  const row = { id: "u1", clerkId: "user_2abc", email: "ann@example.com" };

  it("reads the __session cookie when there is no Bearer header", async () => {
    const { auth } = authFor([row]);
    expect((await auth.authenticate({ cookie: `theme=dark; __session=${good}; other=1` }))?.id).toBe("u1");
  });

  it("lets the Bearer header win over the cookie, both ways", async () => {
    const { auth } = authFor([row]);
    expect((await auth.authenticate({ authorization: `Bearer ${good}`, cookie: "__session=not-a-token" }))?.id).toBe("u1");
    expect(await auth.authenticate({ authorization: "Bearer not-a-token", cookie: `__session=${good}` })).toBeNull();
  });

  it("takes Node's header object and a Fetch Headers alike", async () => {
    const { auth } = authFor([row]);
    expect((await auth.authenticate(new Headers({ Authorization: `Bearer ${good}` })))?.id).toBe("u1");
    expect(await auth.authenticate({})).toBeNull();
    expect(await auth.authenticate({ authorization: "Basic abc" })).toBeNull();
  });

  it("answers anonymous for a request with no token, without touching the store or Clerk", async () => {
    const { send, calls } = fakeFetch({ status: 500 });
    const { auth } = authFor([], { fetch: send });
    expect(await auth.authenticate({ accept: "*/*" })).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("throws unavailable, and never answers anonymous, when the key set cannot be reached", async () => {
    const down = (async () => {
      throw new errors.JWKSTimeout();
    }) as never;
    const { auth, lines } = authFor([row], { keys: down });
    await expect(auth.authenticate({ authorization: `Bearer ${good}` })).rejects.toMatchObject({ name: "AuthError", code: "unavailable" });
    expect(lines).toEqual([]);
  });
});

describe("the header helpers", () => {
  it("reads a Bearer token in any case, with any spacing, and nothing else", () => {
    expect(bearerToken({ authorization: "Bearer abc" })).toBe("abc");
    expect(bearerToken({ authorization: "  bearer   abc  " })).toBe("abc");
    expect(bearerToken({ authorization: "Bearer a b" })).toBeNull();
    expect(bearerToken({ authorization: "Token abc" })).toBeNull();
    expect(bearerToken({})).toBeNull();
    expect(bearerToken(new Headers({ authorization: "Bearer xyz" }))).toBe("xyz");
  });

  it("reads one cookie by name, decoded, and refuses a broken one", () => {
    expect(cookieValue({ cookie: "a=1; b=hello%20world; c=3" }, "b")).toBe("hello world");
    expect(cookieValue({ cookie: "a=1" }, "b")).toBeNull();
    expect(cookieValue({ cookie: "b=%E0%A4%A" }, "b")).toBeNull();
    expect(cookieValue({ cookie: ["a=1", "b=2"] }, "b")).toBe("2");
    expect(cookieValue({}, "b")).toBeNull();
    expect(cookieValue(new Headers({ cookie: "b=2" }), "b")).toBe("2");
  });

  it("turns Node's header object into a Fetch Headers", () => {
    const headers = toHeaders({ "x-demo-user": "ann@example.com", cookie: "a=1", skipped: undefined });
    expect(headers.get("x-demo-user")).toBe("ann@example.com");
    expect(headers.has("skipped")).toBe(false);
  });
});

describe("contract section 3 through the part's own profile call", () => {
  for (const c of mappingVectors.cases) {
    it(c.name, async () => {
      if (c.profile) {
        expect(profileFromClerkUser(clerkUserJson(c.profile))).toEqual(c.profile);
      }
      const rows: Row[] = c.users.map((user) => ({ ...user }));
      const raceWinner = "raceWinner" in c ? (c.raceWinner as Row) : undefined;
      const { send, calls } = fakeFetch({ json: c.profile ? clerkUserJson(c.profile) : {} });
      const result = await resolveAppUser(
        c.clerkId,
        () => fetchClerkProfile(c.clerkId, { secretKey: "sk_test_x", fetch: send }),
        memoryStore(rows, raceWinner),
      );
      const want = c.expect as Record<string, unknown>;
      expect(result.kind).toBe(want.kind);
      expect(calls.length > 0).toBe(want.profileAsked);
      if (calls.length > 0) expect(calls[0]!.url).toBe(`https://api.clerk.com/v1/users/${encodeURIComponent(c.clerkId)}`);
      expect(rows.length).toBe(want.rowCount);
      if (result.kind === "user") expect(result.via).toBe(want.via);
      else expect(result.reason).toBe(want.reason);
    });
  }

  it("asks Clerk with the secret key and a timeout, and never in a token's place", async () => {
    const { send, calls } = fakeFetch({ json: clerkUserJson({ email: "ann@example.com", emailVerified: true, name: "Ann" }) });
    await fetchClerkProfile("user_a", { secretKey: "sk_test_x", fetch: send });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer sk_test_x");
    expect(calls[0]!.init.signal).toBeInstanceOf(AbortSignal);
  });

  it("fails as config without a secret key and as unavailable for every other failure", async () => {
    await expect(fetchClerkProfile("user_a", { secretKey: undefined, fetch: fakeFetch({}).send })).rejects.toMatchObject({ code: "config" });
    await expect(fetchClerkProfile("user_a", { secretKey: "sk", fetch: fakeFetch({ unreachable: true }).send })).rejects.toMatchObject({ code: "unavailable" });
    await expect(fetchClerkProfile("user_a", { secretKey: "sk", fetch: fakeFetch({ status: 500 }).send })).rejects.toMatchObject({ code: "unavailable" });
    await expect(fetchClerkProfile("user_a", { secretKey: "sk", fetch: fakeFetch({ text: "not json" }).send })).rejects.toMatchObject({ code: "unavailable" });
  });

  it("reads a user with no primary address or an unverified one as such", () => {
    expect(profileFromClerkUser({})).toEqual({ email: null, emailVerified: false, name: null });
    expect(profileFromClerkUser(null)).toEqual({ email: null, emailVerified: false, name: null });
    expect(profileFromClerkUser({ username: "ann", primary_email_address_id: "i", email_addresses: [{ id: "i", email_address: "a@b.se", verification: { status: "unverified" } }] })).toEqual({
      email: "a@b.se",
      emailVerified: false,
      name: "ann",
    });
  });
});

describe("contract section 10 through deleteIdentity", () => {
  for (const vector of deleteVectors.cases) {
    it(`follows the shared vector: ${vector.name}`, async () => {
      const { send, calls } = fakeFetch(vector.answer);
      const { auth } = authFor([], { fetch: send });
      const outcome = auth.deleteIdentity(deleteVectors.clerkId);
      if (vector.expect.ok) await outcome;
      else await expect(outcome).rejects.toMatchObject({ name: "AuthError", code: "unavailable" });
      expect(calls).toHaveLength(1);
      expect(calls[0]!.init.method).toBe(deleteVectors.request.method);
      expect(calls[0]!.url).toBe(deleteVectors.request.url);
      expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(deleteVectors.request.authorization);
    });
  }

  it("does nothing for a person with no Clerk id", async () => {
    const { send, calls } = fakeFetch({ status: 200 });
    const { auth } = authFor([], { fetch: send });
    await auth.deleteIdentity(null);
    await auth.deleteIdentity(undefined);
    expect(calls).toHaveLength(0);
  });
});

describe("the start guards (contract sections 6 and 8): the process stops at start", () => {
  const store = memoryStore([]);
  const make = (env: Record<string, string>) => () => createNodeAuth<Row>({ store, env });

  it("refuses a missing publishable key", () => {
    expect(make({})).toThrowError(AuthError);
    expect(make({})).toThrowError(/CLERK_PUBLISHABLE_KEY/);
  });

  it("refuses production with no secret key or no allowed origins", () => {
    expect(make({ ...clerkEnv, NODE_ENV: "production", CLERK_SECRET_KEY: "" })).toThrowError(/CLERK_SECRET_KEY/);
    expect(make({ ...clerkEnv, NODE_ENV: "production", AUTH_ALLOWED_ORIGINS: "" })).toThrowError(/AUTH_ALLOWED_ORIGINS/);
    expect(make({ ...clerkEnv, NODE_ENV: "production" })).not.toThrow();
  });

  it("refuses the demo login in production unless it is allowed on purpose", () => {
    expect(make({ AUTH_MODE: "demo", NODE_ENV: "production" })).toThrowError(/AUTH_DEMO_IN_PRODUCTION/);
    expect(make({ AUTH_MODE: "demo", NODE_ENV: "production", AUTH_DEMO_IN_PRODUCTION: "yes" })).not.toThrow();
  });
});

describe("demo mode (contract section 6)", () => {
  const never: AppUserStore<Row> = {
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
  const demo = { resolve: async (headers: Headers) => (headers.get("x-demo-user") ? { id: headers.get("x-demo-user")!, clerkId: null, email: "" } : null) };

  it("hands the headers to the project's demo login and never asks Clerk or the store", async () => {
    const { send, calls } = fakeFetch({ status: 500 });
    const auth = createNodeAuth<Row>({ store: never, demo, env: { AUTH_MODE: "demo" }, fetch: send });
    expect(auth.mode).toBe("demo");
    expect((await auth.authenticate({ "x-demo-user": "ann" }))?.id).toBe("ann");
    expect(await auth.authenticate({})).toBeNull();
    await auth.deleteIdentity("user_a");
    expect(await auth.health()).toMatchObject({ ok: true, mode: "demo" });
    expect(calls).toHaveLength(0);
  });

  it("has no users without a demo login", async () => {
    const auth = createNodeAuth<Row>({ store: never, env: { AUTH_MODE: "demo" } });
    expect(await auth.authenticate({ "x-demo-user": "ann" })).toBeNull();
  });
});

describe("contract section 7: the health check", () => {
  it("is healthy when the key set answers with keys", async () => {
    const { send, calls } = fakeFetch({ json: { keys: [{ kid: "k" }] } });
    const { auth } = authFor([], { fetch: send });
    expect(await auth.health()).toMatchObject({ ok: true, mode: "clerk" });
    expect(calls[0]!.url).toBe(`${tokenVectors.issuer}/.well-known/jwks.json`);
  });

  it("is unhealthy when the key set cannot be reached, without throwing", async () => {
    const { auth } = authFor([], { fetch: fakeFetch({ unreachable: true }).send });
    expect(await auth.health()).toMatchObject({ ok: false, mode: "clerk" });
  });
});
