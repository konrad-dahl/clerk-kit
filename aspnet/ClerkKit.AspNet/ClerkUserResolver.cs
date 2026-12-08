namespace KonradDahl.ClerkKit.AspNet;

public enum ResolvedVia
{
    ClerkId,
    LinkedByEmail,
    Created,
}

public enum RefusedReason
{
    NoEmail,
    EmailUnverified,
    EmailLinkedElsewhere,
}

/// Either the app user and how it was found, or the reason the sign-in was refused.
public sealed record Resolution<TUser> where TUser : class
{
    public TUser? User { get; private init; }
    public ResolvedVia? Via { get; private init; }
    public RefusedReason? Refused { get; private init; }

    public static Resolution<TUser> Found(TUser user, ResolvedVia via) => new() { User = user, Via = via };

    public static Resolution<TUser> Refuse(RefusedReason reason) => new() { Refused = reason };
}

/// Contract section 3: maps a verified Clerk user id to the project's own user row.
/// Clerk is asked for the profile only when the store does not know the Clerk id yet, so a signed-in
/// user costs no request to Clerk after the first sign-in.
public sealed class ClerkUserResolver<TUser>(IAppUserStore<TUser> store, IClerkProfileSource profiles) where TUser : class
{
    public async Task<Resolution<TUser>> ResolveAsync(string clerkId, CancellationToken cancellationToken = default)
    {
        var known = await store.FindByClerkIdAsync(clerkId, cancellationToken);
        if (known is not null) return Resolution<TUser>.Found(known, ResolvedVia.ClerkId);

        var profile = await profiles.GetProfileAsync(clerkId, cancellationToken);
        if (string.IsNullOrEmpty(profile.Email)) return Resolution<TUser>.Refuse(RefusedReason.NoEmail);
        if (!profile.EmailVerified) return Resolution<TUser>.Refuse(RefusedReason.EmailUnverified);
        var email = profile.Email.Trim();

        var existing = await store.FindByEmailAsync(email, cancellationToken);
        if (existing is not null)
        {
            var current = store.ClerkIdOf(existing);
            if (current == clerkId) return Resolution<TUser>.Found(existing, ResolvedVia.ClerkId);
            if (current is not null) return Resolution<TUser>.Refuse(RefusedReason.EmailLinkedElsewhere);
            return Resolution<TUser>.Found(await store.LinkClerkIdAsync(existing, clerkId, cancellationToken), ResolvedVia.LinkedByEmail);
        }

        try
        {
            return Resolution<TUser>.Found(await store.CreateAsync(new NewAppUser(clerkId, email, profile.Name), cancellationToken), ResolvedVia.Created);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // A request that raced this one may have created the row first: the store's uniqueness rules
            // rejected our insert, so the winner's row is there to read.
            var winner = await store.FindByClerkIdAsync(clerkId, cancellationToken);
            if (winner is not null) return Resolution<TUser>.Found(winner, ResolvedVia.ClerkId);
            throw;
        }
    }
}
