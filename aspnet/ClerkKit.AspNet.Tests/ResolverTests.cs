using System.Text.Json;
using KonradDahl.ClerkKit.AspNet;
using Xunit;

namespace ClerkKit.AspNet.Tests;

// Contract section 3, through the shared vectors.
public class ResolverTests
{
    public static TheoryData<string> CaseNames()
    {
        var names = new TheoryData<string>();
        foreach (var c in Vectors.Mapping.Cases) names.Add(c.Name);
        return names;
    }

    [Theory]
    [MemberData(nameof(CaseNames))]
    public async Task Vector(string name)
    {
        var c = Vectors.Mapping.Cases.Single(c => c.Name == name);
        var store = new MemoryStore(c.Users, c.RaceWinner);
        var profiles = new CountingProfiles(c.Profile);
        var want = c.Expect;

        var result = await new ClerkUserResolver<UserRow>(store, profiles).ResolveAsync(c.ClerkId);

        Assert.Equal(want.GetProperty("kind").GetString() == "user", result.User is not null);
        Assert.Equal(want.GetProperty("profileAsked").GetBoolean(), profiles.Asked > 0);
        Assert.Equal(want.GetProperty("rowCount").GetInt32(), store.Rows.Count);

        if (result.User is not null)
        {
            Assert.Equal(want.GetProperty("via").GetString(), result.Via?.ToCode());
            if (want.TryGetProperty("userId", out var userId)) Assert.Equal(userId.GetString(), result.User.Id);
            if (want.TryGetProperty("createdWith", out var created))
            {
                Assert.Equal(created.GetProperty("clerkId").GetString(), result.User.ClerkId);
                Assert.Equal(created.GetProperty("email").GetString(), result.User.Email);
                Assert.Equal(created.GetProperty("name").GetString(), result.User.Name);
            }
        }
        else
        {
            Assert.Equal(want.GetProperty("reason").GetString(), result.Refused?.ToCode());
        }

        if (want.TryGetProperty("clerkIdAfter", out var after))
        {
            Assert.Equal(after.ValueKind == JsonValueKind.Null ? null : after.GetString(), store.Rows[0].ClerkId);
        }
    }

    [Fact]
    public async Task RethrowsWhenACreateFailsAndNobodyWon()
    {
        var store = new FailingCreateStore();
        var profiles = new CountingProfiles(new ClerkProfile("new@example.com", true, "New"));

        await Assert.ThrowsAsync<InvalidOperationException>(() => new ClerkUserResolver<UserRow>(store, profiles).ResolveAsync("user_new"));
    }

    [Fact]
    public async Task WritesNothingWhenClerkCannotBeReached()
    {
        var store = new MemoryStore([]);
        var profiles = new UnreachableProfiles();

        await Assert.ThrowsAsync<ClerkUnavailableException>(() => new ClerkUserResolver<UserRow>(store, profiles).ResolveAsync("user_new"));
        Assert.Empty(store.Rows);
    }

    private sealed class UnreachableProfiles : IClerkProfileSource
    {
        public Task<ClerkProfile> GetProfileAsync(string clerkId, CancellationToken cancellationToken) =>
            throw new ClerkUnavailableException("Clerk could not be reached");
    }

    private sealed class FailingCreateStore : IAppUserStore<UserRow>
    {
        public Task<UserRow?> FindByClerkIdAsync(string clerkId, CancellationToken cancellationToken) => Task.FromResult<UserRow?>(null);

        public Task<UserRow?> FindByEmailAsync(string email, CancellationToken cancellationToken) => Task.FromResult<UserRow?>(null);

        public string? ClerkIdOf(UserRow user) => user.ClerkId;

        public Task<UserRow> LinkClerkIdAsync(UserRow user, string clerkId, CancellationToken cancellationToken) => Task.FromResult(user);

        public Task<UserRow> CreateAsync(NewAppUser input, CancellationToken cancellationToken) =>
            throw new InvalidOperationException("the database is down");
    }
}
