import { AuthError } from "./types.js";

export interface DeleteClerkUserOptions {
  /** `CLERK_SECRET_KEY`. */
  secretKey: string | undefined;
  /** Replaces `fetch`, for tests. */
  fetch?: typeof fetch;
  /** Milliseconds before the call gives up; 10 000 by default. */
  timeoutMs?: number;
}

/**
 * Deletes the Clerk user behind a Clerk id (contract section 10). Resolves when the user no longer
 * exists, whether this call removed it or it was gone already. Throws `AuthError("unavailable")` for any
 * other answer and when Clerk cannot be reached, and `AuthError("config")` when there is no secret key.
 */
export async function deleteClerkUser(clerkId: string, options: DeleteClerkUserOptions): Promise<void> {
  if (!options.secretKey) throw new AuthError("config", "CLERK_SECRET_KEY is not set");

  const send = options.fetch ?? fetch;
  let status: number;
  try {
    const response = await send(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${options.secretKey}` },
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
    status = response.status;
  } catch (error) {
    throw new AuthError("unavailable", `Clerk could not be reached: ${error instanceof Error ? error.name : "error"}`);
  }
  if ((status >= 200 && status < 300) || status === 404) return;
  throw new AuthError("unavailable", `Clerk answered HTTP ${status}`);
}
