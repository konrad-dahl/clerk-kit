import { describe, expect, it } from "vitest";
import vectors from "../contract/delete.vectors.json";
import { AuthError, deleteClerkUser } from "../src/core/index.js";

function fakeFetch(answer: { status?: number; unreachable?: boolean }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (answer.unreachable) throw new TypeError("fetch failed");
    return new Response(null, { status: answer.status });
  }) as unknown as typeof fetch;
  return { send, calls };
}

describe("deleting a Clerk user (contract section 10)", () => {
  for (const vector of vectors.cases) {
    it(`follows the shared vector: ${vector.name}`, async () => {
      const { send, calls } = fakeFetch(vector.answer);
      const outcome = deleteClerkUser(vectors.clerkId, { secretKey: vectors.secretKey, fetch: send });

      if (vector.expect.ok) await outcome;
      else await expect(outcome).rejects.toMatchObject({ name: "AuthError", code: "unavailable" });

      expect(calls).toHaveLength(1);
      expect(calls[0]!.init.method).toBe(vectors.request.method);
      expect(calls[0]!.url).toBe(vectors.request.url);
      expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(vectors.request.authorization);
    });
  }

  it("refuses to call Clerk without a secret key", async () => {
    const { send, calls } = fakeFetch({ status: 200 });
    await expect(deleteClerkUser(vectors.clerkId, { secretKey: undefined, fetch: send })).rejects.toBeInstanceOf(AuthError);
    expect(calls).toHaveLength(0);
  });
});
