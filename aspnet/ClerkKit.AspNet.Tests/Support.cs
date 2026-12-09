using System.Text.Json;
using KonradDahl.ClerkKit.AspNet;
using Microsoft.IdentityModel.Tokens;

namespace ClerkKit.AspNet.Tests;

// The contract's vectors, read from the repository's contract folder (copied beside the tests at build time).
public sealed record TokenVectors(long Now, string Issuer, string[] AllowedOrigins, JsonElement Jwks, TokenCase[] Cases)
{
    public DateTimeOffset NowTime => DateTimeOffset.FromUnixTimeSeconds(Now);

    public JsonWebKeySet KeySet() => new(Jwks.GetRawText());

    public TokenCase Case(string name) => Cases.Single(c => c.Name == name);
}

public sealed record TokenCase(string Name, string Token, TokenExpect Expect);

public sealed record TokenExpect(bool Ok, string? Sub, string? Code);

public sealed record DeleteVectors(string ClerkId, string SecretKey, DeleteRequest Request, DeleteCase[] Cases);

public sealed record DeleteRequest(string Method, string Url, string Authorization);

public sealed record DeleteCase(string Name, DeleteAnswer Answer, DeleteExpect Expect);

public sealed record DeleteAnswer(int? Status, bool? Unreachable);

public sealed record DeleteExpect(bool Ok);

public sealed record MappingVectors(MappingCase[] Cases);

public sealed record MappingCase(string Name, List<UserRow> Users, string ClerkId, ClerkProfile? Profile, UserRow? RaceWinner, JsonElement Expect);

public static class Vectors
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static readonly TokenVectors Tokens = Load<TokenVectors>("token.vectors.json");
    public static readonly MappingVectors Mapping = Load<MappingVectors>("mapping.vectors.json");
    public static readonly DeleteVectors Delete = Load<DeleteVectors>("delete.vectors.json");

    private static T Load<T>(string file) =>
        JsonSerializer.Deserialize<T>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "contract", file)), Options)!;
}

public sealed class UserRow
{
    public string Id { get; set; } = "";
    public string? ClerkId { get; set; }
    public string Email { get; set; } = "";
    public string? Name { get; set; }
}

/// An in-memory store. With a race winner, the first create adds the winner's row and then fails on "uniqueness".
public sealed class MemoryStore(List<UserRow> rows, UserRow? raceWinner = null) : IAppUserStore<UserRow>
{
    private int _created;

    public List<UserRow> Rows => rows;

    public Task<UserRow?> FindByClerkIdAsync(string clerkId, CancellationToken cancellationToken) =>
        Task.FromResult(rows.FirstOrDefault(row => row.ClerkId == clerkId));

    public Task<UserRow?> FindByEmailAsync(string email, CancellationToken cancellationToken) =>
        Task.FromResult(rows.FirstOrDefault(row => string.Equals(row.Email, email, StringComparison.OrdinalIgnoreCase)));

    public string? ClerkIdOf(UserRow user) => user.ClerkId;

    public Task<UserRow> LinkClerkIdAsync(UserRow user, string clerkId, CancellationToken cancellationToken)
    {
        user.ClerkId = clerkId;
        return Task.FromResult(user);
    }

    public Task<UserRow> CreateAsync(NewAppUser input, CancellationToken cancellationToken)
    {
        if (raceWinner is not null)
        {
            rows.Add(raceWinner);
            throw new InvalidOperationException("unique constraint failed");
        }
        var row = new UserRow { Id = $"new-{++_created}", ClerkId = input.ClerkId, Email = input.Email, Name = input.Name };
        rows.Add(row);
        return Task.FromResult(row);
    }
}

/// Answers with a fixed profile, or with nothing when Clerk must not be asked, and counts the questions.
public sealed class CountingProfiles(ClerkProfile? profile) : IClerkProfileSource
{
    public int Asked { get; private set; }

    public Task<ClerkProfile> GetProfileAsync(string clerkId, CancellationToken cancellationToken)
    {
        Asked++;
        return profile is null
            ? throw new InvalidOperationException("Clerk must not be asked in this case")
            : Task.FromResult(profile);
    }
}

public sealed class TestClock(DateTimeOffset now) : TimeProvider
{
    public DateTimeOffset Now { get; set; } = now;

    public override DateTimeOffset GetUtcNow() => Now;
}

/// A key set source with no network. The function gets the number of this fetch, starting at 1.
public sealed class StubJwks(Func<int, JsonWebKeySet> answer) : IJwksSource
{
    public int Fetches { get; private set; }

    public Task<JsonWebKeySet> FetchAsync(CancellationToken cancellationToken) => Task.FromResult(answer(++Fetches));
}

public sealed class FakeHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> answer) : HttpMessageHandler
{
    public List<HttpRequestMessage> Requests { get; } = [];

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Requests.Add(request);
        return answer(request, cancellationToken);
    }

    public static FakeHandler Json(string body, int status = 200) =>
        new((_, _) => Task.FromResult(new HttpResponseMessage((System.Net.HttpStatusCode)status) { Content = new StringContent(body) }));
}

public sealed class StubClients(HttpMessageHandler handler) : IHttpClientFactory
{
    public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
}
