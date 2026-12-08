/** What a React front end knows about the person using it. `user` is the project's own user, as its API returns it. */
export interface AppAuthState<U> {
  status: "loading" | "signedOut" | "signedIn";
  user: U | null;
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/**
 * A fetch that carries the Clerk session token as `Authorization: Bearer <token>` (contract section 1), the way an
 * API on another origin or port needs it. With no token it sends the browser's cookies instead, which is how the
 * demo login reaches its own API.
 */
export function createAuthFetch(getToken: () => Promise<string | null>, base: FetchLike = (input, init) => fetch(input, init)): FetchLike {
  return async (input, init) => {
    const token = await getToken();
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
      return base(input, { ...init, headers });
    }
    return base(input, { ...init, headers, credentials: init?.credentials ?? "include" });
  };
}

/**
 * Asks the project's API who the signed-in person is. 401 and 403 mean nobody (a refused sign-in is anonymous,
 * contract section 2); any other failure throws so a broken API is never shown as "signed out".
 */
export async function loadAppUser<U>(authFetch: FetchLike, meUrl: string): Promise<AppAuthState<U>> {
  const response = await authFetch(meUrl, { headers: { Accept: "application/json" } });
  if (response.status === 401 || response.status === 403) return { status: "signedOut", user: null };
  if (!response.ok) throw new Error(`${meUrl} answered ${response.status}`);
  return { status: "signedIn", user: (await response.json()) as U };
}
