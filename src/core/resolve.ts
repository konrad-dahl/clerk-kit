import type { AppUserStore, ClerkProfile, Resolution } from "./types.js";

/**
 * Contract section 3: maps a verified Clerk user id to the project's own user row.
 *
 * Clerk is asked for the profile only when the store does not know the Clerk id yet, so a signed-in
 * user costs no request to Clerk after the first sign-in.
 */
export async function resolveAppUser<U>(
  clerkId: string,
  getProfile: () => Promise<ClerkProfile>,
  store: AppUserStore<U>,
): Promise<Resolution<U>> {
  const known = await store.findByClerkId(clerkId);
  if (known) return { kind: "user", user: known, via: "clerk-id" };

  const profile = await getProfile();
  if (!profile.email) return { kind: "refused", reason: "no-email" };
  if (!profile.emailVerified) return { kind: "refused", reason: "email-unverified" };
  const email = profile.email.trim();

  const existing = await store.findByEmail(email);
  if (existing) {
    const current = store.clerkIdOf(existing);
    if (current === clerkId) return { kind: "user", user: existing, via: "clerk-id" };
    if (current) return { kind: "refused", reason: "email-linked-elsewhere" };
    return { kind: "user", user: await store.linkClerkId(existing, clerkId), via: "linked-by-email" };
  }

  try {
    return { kind: "user", user: await store.create({ clerkId, email, name: profile.name }), via: "created" };
  } catch (error) {
    // A request that raced this one may have created the row first: the store's uniqueness rules
    // rejected our insert, so the winner's row is there to read.
    const winner = await store.findByClerkId(clerkId);
    if (winner) return { kind: "user", user: winner, via: "clerk-id" };
    throw error;
  }
}
