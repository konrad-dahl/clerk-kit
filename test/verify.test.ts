import { describe, expect, it } from "vitest";
import vectors from "../contract/token.vectors.json";
import { localKeys, verifySessionToken } from "../src/core/index.js";

describe("contract section 2: verifying the session token", () => {
  const keys = localKeys(vectors.jwks as never);
  for (const c of vectors.cases) {
    it(c.name, async () => {
      const run = verifySessionToken(c.token, {
        issuer: vectors.issuer,
        allowedOrigins: vectors.allowedOrigins,
        keys,
        now: new Date(vectors.now * 1000),
      });
      const want = c.expect as { ok: boolean; sub?: string; code?: string };
      if (want.ok) {
        expect((await run).sub).toBe(want.sub);
      } else {
        await expect(run).rejects.toMatchObject({ name: "AuthError", code: want.code });
      }
    });
  }

  it("skips the azp check when the project lists no origins (development)", async () => {
    const evil = vectors.cases.find((c) => c.name.includes("azp is not an allowed origin"));
    const session = await verifySessionToken(evil!.token, {
      issuer: vectors.issuer,
      allowedOrigins: [],
      keys,
      now: new Date(vectors.now * 1000),
    });
    expect(session.azp).toBe("https://evil.example");
  });
});
