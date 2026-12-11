# clerk-kit for ASP.NET Core

The ASP.NET Core 10 half of clerk-kit. It does what [the auth contract](../docs/CONTRACT.md) says and nothing else: a request arrives with a Clerk session token, the token is verified, and the project gets its own user row back. The TypeScript parts in this repository follow the same contract and run against the same vectors, so a Next.js site and an ASP.NET API sign people in the same way.

Namespace `KonradDahl.ClerkKit.AspNet`. The kit never touches a database. The project writes a small store over its own users and the kit calls it.

## Adopt it in five steps

**1. Reference the project.**

```
dotnet add reference ../clerk-kit/aspnet/ClerkKit.AspNet/ClerkKit.AspNet.csproj
```

**2. Write the store.** One class over the project's own user table. `FindByEmailAsync` must ignore case, and `CreateAsync` must fail on a duplicate Clerk id or email (a unique index on each does it). New users get the project's default role here; the kit never reads roles from Clerk.

```csharp
public sealed class AppUserStore(AppDbContext db) : IAppUserStore<AppUser>
{
    public Task<AppUser?> FindByClerkIdAsync(string clerkId, CancellationToken ct) =>
        db.Users.FirstOrDefaultAsync(u => u.ClerkId == clerkId, ct);

    public Task<AppUser?> FindByEmailAsync(string email, CancellationToken ct) =>
        db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == email.ToLower(), ct);

    public string? ClerkIdOf(AppUser user) => user.ClerkId;

    public async Task<AppUser> LinkClerkIdAsync(AppUser user, string clerkId, CancellationToken ct)
    {
        user.ClerkId = clerkId;
        await db.SaveChangesAsync(ct);
        return user;
    }

    public async Task<AppUser> CreateAsync(NewAppUser input, CancellationToken ct)
    {
        var user = new AppUser { ClerkId = input.ClerkId, Email = input.Email, Name = input.Name, Role = Roles.Member };
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        return user;
    }
}
```

**3. Register it.** `AddClerkAuth` reads the configuration right away, so a production process with a missing secret or an empty origin list stops at start.

```csharp
builder.Services.AddClerkAuth<AppUser>(builder.Configuration, builder.Environment);
builder.Services.AddScoped<IAppUserStore<AppUser>, AppUserStore>();
```

**4. Add the middleware and the health route.**

```csharp
app.UseAuthentication();
app.UseAuthorization();

app.MapClerkHealth("/health/clerk").RequireAuthorization();
```

The route answers 200 when Clerk's key set can be fetched and 503 when it cannot, with the time it took in milliseconds. Keep it behind `RequireAuthorization()` or on an internal port, wherever the operator can watch it.

**5. Use the app user.** The scheme is called `Clerk` and is the default. `RequireAuthorization()` gives a 401 to anyone without a valid token. Inside the endpoint, `GetAppUserAsync` returns the project's own row, resolved once per request.

```csharp
app.MapGet("/api/me", async (HttpContext http) =>
    await http.GetAppUserAsync<AppUser>() is { } user ? Results.Ok(new { user.Email, user.Role }) : Results.Unauthorized())
    .RequireAuthorization();
```

`GetAppUserAsync` returns null for nobody and for a refused sign-in (unverified email, no email, email linked to another Clerk id). The refusal reason is logged as a code and never sent to the caller.

The token is read from `Authorization: Bearer <token>` first and from the `__session` cookie after that. When both are there, the header wins.

### When Clerk is unreachable

Verifying tokens keeps working as long as the key set is cached. Linking or creating a user on a first sign-in needs Clerk, and when it cannot be reached the kit throws `ClerkUnavailableException` and writes nothing. Turn it into a 503 once, for the whole app:

```csharp
app.UseExceptionHandler(errors => errors.Run(context =>
{
    var failure = context.Features.Get<IExceptionHandlerFeature>()?.Error;
    context.Response.StatusCode = failure is ClerkUnavailableException ? 503 : 500;
    return Task.CompletedTask;
}));
```

### Demo mode

`AUTH_MODE=demo` switches Clerk off for the process: no token check and no request to Clerk. The identity comes from a class the project supplies, and the store is never touched.

```csharp
public sealed class DemoIdentity(AppDbContext db) : IDemoIdentity<AppUser>
{
    public Task<AppUser?> ResolveAsync(HttpContext context) =>
        db.Users.FirstOrDefaultAsync(u => u.Email == "demo@example.com");
}

builder.Services.AddScoped<IDemoIdentity<AppUser>, DemoIdentity>();
```

In a `Production` environment the process refuses to start in demo mode unless `AUTH_DEMO_IN_PRODUCTION=yes` is also set. A demo build says on the page that it is a demo.

## Configuration

Read from `IConfiguration`, so environment variables, `appsettings.json` and user secrets all work. The names are the same in every project.

| Variable | Meaning |
|---|---|
| `AUTH_MODE` | `clerk` (default) or `demo` |
| `CLERK_PUBLISHABLE_KEY` | the publishable key; `VITE_CLERK_PUBLISHABLE_KEY` is read too, so one `.env` can serve the browser app and the API |
| `CLERK_SECRET_KEY` | the secret key, used to ask Clerk for a user on the first sign-in; required in production |
| `AUTH_ALLOWED_ORIGINS` | comma-separated origins the token's `azp` may name, scheme included; required in production, and empty in development skips the check |
| `AUTH_DEMO_IN_PRODUCTION` | `yes` allows demo mode when the environment is `Production` |

The Frontend API URL is decoded from the publishable key. Nothing else configures the instance.

## What is in the box

| Type | Does |
|---|---|
| `ClerkConfig` | reads and checks the settings above |
| `ClerkTokenVerifier` | contract section 2: RS256, key set from `<frontend API>/.well-known/jwks.json`, `exp`, `nbf`, `iss`, `azp`, `sts` |
| `IJwksSource`, `HttpJwksSource` | where the verifier gets the key set; swap it for a fixed set in tests |
| `ClerkUserResolver<TUser>` | contract section 3: Clerk id, then verified email, then link or create, with the race rule |
| `IAppUserStore<TUser>` | the project's adapter over its users |
| `IClerkProfileSource`, `ClerkBackendProfileSource` | asks Clerk's backend API for the primary email and whether it is verified |
| `IClerkUserDeleter`, `ClerkBackendUserDeleter` | contract section 10: deletes the Clerk user when a person deletes their account; a user that is gone already counts as deleted, any other failure throws `ClerkUnavailableException`; demo mode registers `NoClerkUserDeleter`, which does nothing |
| `IDemoIdentity<TUser>` | the demo user, for demo mode |
| `ClerkReachability`, `MapClerkHealth` | contract section 7 |

A test that needs a fixed key set, a fake Clerk profile or a fixed clock registers its own `IJwksSource`, `IClerkProfileSource` or `TimeProvider` after `AddClerkAuth`; the last registration wins.

## Run the tests

The .NET 10 SDK is needed.

```
cd aspnet
dotnet test
```

The tests read `contract/token.vectors.json` and `contract/mapping.vectors.json` from the repository, the same files the TypeScript tests use, and need no network.
