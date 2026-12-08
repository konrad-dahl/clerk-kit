using KonradDahl.ClerkKit.AspNet;
using Xunit;

namespace ClerkKit.AspNet.Tests;

// Contract section 7 (reachability) and the profile lookup of section 3 step 2, with no network.
public class ClerkCallsTests
{
    private const string FrontendApi = "https://example-12.clerk.accounts.dev";

    private static Task<Reachability> Check(FakeHandler handler, TimeSpan? timeout = null) =>
        ClerkReachability.CheckAsync(new HttpClient(handler), FrontendApi, timeout);

    [Fact]
    public async Task ReportsOkWhenTheKeySetAnswers()
    {
        var handler = FakeHandler.Json("""{"keys":[{"kid":"a"}]}""");

        var result = await Check(handler);

        Assert.True(result.Ok);
        Assert.Equal(200, result.Status);
        Assert.Null(result.Error);
        Assert.Equal($"{FrontendApi}/.well-known/jwks.json", handler.Requests.Single().RequestUri!.ToString());
    }

    [Fact]
    public async Task ReportsAFailureWithAReasonForABadStatus()
    {
        var result = await Check(FakeHandler.Json("{}", 503));

        Assert.False(result.Ok);
        Assert.Equal(503, result.Status);
        Assert.Equal("HTTP 503", result.Error);
    }

    [Fact]
    public async Task ReportsAFailureForAnEmptyKeySet()
    {
        var result = await Check(FakeHandler.Json("""{"keys":[]}"""));

        Assert.False(result.Ok);
        Assert.Equal("the key set is empty", result.Error);
    }

    [Fact]
    public async Task ReportsAFailureWhenTheConnectionFailsAndNeverThrows()
    {
        var result = await Check(new FakeHandler((_, _) => throw new HttpRequestException("no route")));

        Assert.False(result.Ok);
        Assert.Equal("HttpRequestException", result.Error);
    }

    [Fact]
    public async Task ReportsAFailureWhenTheAnswerIsSlowerThanTheTimeout()
    {
        var handler = new FakeHandler(async (_, cancellationToken) =>
        {
            await Task.Delay(Timeout.Infinite, cancellationToken);
            return new HttpResponseMessage();
        });

        var result = await Check(handler, TimeSpan.FromMilliseconds(50));

        Assert.False(result.Ok);
        Assert.True(result.Ms < 5000);
    }

    private static ClerkBackendProfileSource Source(FakeHandler handler, string? secret = "sk_test_x") =>
        new(new StubClients(handler), secret);

    private static string User(string emailStatus = "verified", string primary = "idn_1") => $$"""
        {
          "id": "user_2abc",
          "first_name": "Ann",
          "username": "ann42",
          "primary_email_address_id": "{{primary}}",
          "email_addresses": [
            { "id": "idn_0", "email_address": "old@example.com", "verification": { "status": "unverified" } },
            { "id": "idn_1", "email_address": "ann@example.com", "verification": { "status": "{{emailStatus}}" } }
          ]
        }
        """;

    [Fact]
    public async Task ReadsThePrimaryVerifiedEmailAndTheFirstName()
    {
        var handler = FakeHandler.Json(User());

        var profile = await Source(handler).GetProfileAsync("user_2abc", CancellationToken.None);

        Assert.Equal(new ClerkProfile("ann@example.com", true, "Ann"), profile);
        var request = handler.Requests.Single();
        Assert.Equal("https://api.clerk.com/v1/users/user_2abc", request.RequestUri!.ToString());
        Assert.Equal("Bearer sk_test_x", request.Headers.Authorization!.ToString());
    }

    [Fact]
    public async Task ReportsAnUnverifiedPrimaryEmailAsUnverified()
    {
        var profile = await Source(FakeHandler.Json(User("unverified"))).GetProfileAsync("user_2abc", CancellationToken.None);

        Assert.Equal(new ClerkProfile("ann@example.com", false, "Ann"), profile);
    }

    [Fact]
    public async Task ReportsNoEmailWhenThereIsNoPrimaryAddress()
    {
        var profile = await Source(FakeHandler.Json("""{"first_name":"","username":"ann42","primary_email_address_id":null,"email_addresses":[]}"""))
            .GetProfileAsync("user_2abc", CancellationToken.None);

        Assert.Equal(new ClerkProfile(null, false, "ann42"), profile);
    }

    [Fact]
    public async Task FailsAsUnavailableWhenClerkAnswersWithAnError()
    {
        await Assert.ThrowsAsync<ClerkUnavailableException>(() => Source(FakeHandler.Json("{}", 500)).GetProfileAsync("user_2abc", CancellationToken.None));
    }

    [Fact]
    public async Task FailsAsUnavailableWhenClerkCannotBeReached()
    {
        var handler = new FakeHandler((_, _) => throw new HttpRequestException("no route"));

        await Assert.ThrowsAsync<ClerkUnavailableException>(() => Source(handler).GetProfileAsync("user_2abc", CancellationToken.None));
    }

    [Fact]
    public async Task FailsAsAConfigErrorWithoutASecretKey()
    {
        await Assert.ThrowsAsync<ClerkConfigException>(() => Source(FakeHandler.Json(User()), secret: null).GetProfileAsync("user_2abc", CancellationToken.None));
    }
}
