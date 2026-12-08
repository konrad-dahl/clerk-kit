namespace KonradDahl.ClerkKit.AspNet;

/// The project's adapter over its own user rows. The kit never touches a database itself.
public interface IAppUserStore<TUser> where TUser : class
{
    /// The app user holding this Clerk id, or null.
    Task<TUser?> FindByClerkIdAsync(string clerkId, CancellationToken cancellationToken);

    /// The app user with this email address, ignoring case, or null.
    Task<TUser?> FindByEmailAsync(string email, CancellationToken cancellationToken);

    /// The Clerk id stored on this app user, or null when it has none yet.
    string? ClerkIdOf(TUser user);

    /// Stores the Clerk id on an existing app user and returns the updated user.
    Task<TUser> LinkClerkIdAsync(TUser user, string clerkId, CancellationToken cancellationToken);

    /// Creates an app user with the project's default role. Must fail on a duplicate Clerk id or email.
    Task<TUser> CreateAsync(NewAppUser input, CancellationToken cancellationToken);
}

public sealed record NewAppUser(string ClerkId, string Email, string? Name);

/// What Clerk says about a user, as far as the contract needs it.
public sealed record ClerkProfile(string? Email, bool EmailVerified, string? Name);

public interface IClerkProfileSource
{
    Task<ClerkProfile> GetProfileAsync(string clerkId, CancellationToken cancellationToken);
}
