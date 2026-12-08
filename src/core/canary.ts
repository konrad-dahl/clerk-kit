export interface Reachability {
  ok: boolean;
  ms: number;
  status?: number;
  error?: string;
}

/**
 * Contract section 7: can this process reach the instance's key set right now.
 * A project exposes the result on its health route so an outage of sign-in is seen the day it starts.
 */
export async function clerkReachable(
  frontendApi: string,
  timeoutMs = 3000,
  fetchImpl: typeof fetch = fetch,
): Promise<Reachability> {
  const started = Date.now();
  try {
    const response = await fetchImpl(new URL("/.well-known/jwks.json", frontendApi), {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: "application/json" },
    });
    const body = response.ok ? ((await response.json()) as { keys?: unknown }) : null;
    const hasKeys = Array.isArray(body?.keys) && body.keys.length > 0;
    const ok = response.ok && hasKeys;
    return {
      ok,
      ms: Date.now() - started,
      status: response.status,
      ...(ok ? {} : { error: response.ok ? "the key set is empty" : `HTTP ${response.status}` }),
    };
  } catch (error) {
    return { ok: false, ms: Date.now() - started, error: error instanceof Error ? error.name : "error" };
  }
}
