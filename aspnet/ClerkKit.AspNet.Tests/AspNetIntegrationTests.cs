using System.Net;
using System.Net.Http.Headers;
using System.Text;
using KonradDahl.ClerkKit.AspNet;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ClerkKit.AspNet.Tests;

// The whole path through ASP.NET: scheme, verifier, resolver and store, on an in-memory test server.
public class AspNetIntegrationTests
{
    private static readonly TokenVectors V = Vectors.Tokens;

    private static readonly ClerkProfile Verified = new("ann@example.com", true, "Ann");

    private sealed class DemoByHeader : IDemoIdentity<UserRow>
    {
        public Task<UserRow?> ResolveAsync(HttpContext context) =>
            Task.FromResult<UserRow?>(context.Request.Headers.TryGetValue("x-demo", out var who)
                ? new UserRow { Id = who.ToString(), Email = $"{who}@demo.test" }
                : null);
    }

    private static string PublishableKey() =>
        "pk_test_" + Convert.ToBase64String(Encoding.UTF8.GetBytes($"{new Uri(V.Issuer).Host}$")).TrimEnd('=');

    private static Dictionary<string, string?> ClerkSettings() => new()
    {
        ["CLERK_PUBLISHABLE_KEY"] = PublishableKey(),
        ["CLERK_SECRET_KEY"] = "sk_test_x",
        ["AUTH_ALLOWED_ORIGINS"] = string.Join(",", V.AllowedOrigins),
    };

    private static async Task<WebApplication> Start(Dictionary<string, string?> settings, Action<IServiceCollection> register)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Development" });
        builder.WebHost.UseTestServer();
        builder.Configuration.AddInMemoryCollection(settings);
        builder.Services.AddClerkAuth<UserRow>(builder.Configuration, builder.Environment);
        register(builder.Services);

        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapGet("/me", async (HttpContext context) =>
            await context.GetAppUserAsync<UserRow>() is { } user ? Results.Text(user.Email) : Results.Unauthorized()).RequireAuthorization();
        app.MapGet("/open", () => "open");
        app.MapClerkHealth("/health");
        await app.StartAsync();
        return app;
    }

    // A project registers its store and, for demo mode, its demo identity. The clock stands at the vectors' time.
    private static Action<IServiceCollection> Project(MemoryStore store, CountingProfiles? profiles = null) => services =>
    {
        services.AddSingleton<IAppUserStore<UserRow>>(store);
        services.AddSingleton<TimeProvider>(new TestClock(V.NowTime));
        services.AddSingleton<IJwksSource>(new StubJwks(_ => V.KeySet()));
        if (profiles is not null) services.AddSingleton<IClerkProfileSource>(profiles);
        services.AddSingleton<IDemoIdentity<UserRow>, DemoByHeader>();
    };

    private static HttpRequestMessage Get(string path, string? bearer = null, string? cookie = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (bearer is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        if (cookie is not null) request.Headers.Add("Cookie", $"__session={cookie}");
        return request;
    }

    [Fact]
    public async Task AValidTokenReachesTheProtectedEndpointAndCreatesTheUser()
    {
        var store = new MemoryStore([]);
        var profiles = new CountingProfiles(Verified);
        await using var app = await Start(ClerkSettings(), Project(store, profiles));
        var client = app.GetTestClient();

        var first = await client.SendAsync(Get("/me", bearer: V.Case("a valid token").Token));
        var second = await client.SendAsync(Get("/me", bearer: V.Case("a valid token").Token));

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal("ann@example.com", await first.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Single(store.Rows);
        Assert.Equal("user_2abc", store.Rows[0].ClerkId);
        Assert.Equal(1, profiles.Asked);
    }

    [Fact]
    public async Task ARequestWithoutATokenIsUnauthorized()
    {
        await using var app = await Start(ClerkSettings(), Project(new MemoryStore([]), new CountingProfiles(Verified)));
        var client = app.GetTestClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Get("/me"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(Get("/open"))).StatusCode);
    }

    [Fact]
    public async Task TheSessionCookieSignsInToo()
    {
        await using var app = await Start(ClerkSettings(), Project(new MemoryStore([]), new CountingProfiles(Verified)));

        var response = await app.GetTestClient().SendAsync(Get("/me", cookie: V.Case("a valid token").Token));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task TheBearerHeaderWinsOverTheCookie()
    {
        await using var app = await Start(ClerkSettings(), Project(new MemoryStore([]), new CountingProfiles(Verified)));

        var response = await app.GetTestClient().SendAsync(
            Get("/me", bearer: V.Case("an expired token").Token, cookie: V.Case("a valid token").Token));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData("an expired token")]
    [InlineData("a token whose azp is not an allowed origin")]
    [InlineData("a token signed with HS256")]
    [InlineData("a string that is not a token")]
    public async Task ATokenThatFailsAStepIsUnauthorizedAndTheCallerLearnsNothingMore(string name)
    {
        await using var app = await Start(ClerkSettings(), Project(new MemoryStore([]), new CountingProfiles(Verified)));

        var response = await app.GetTestClient().SendAsync(Get("/me", bearer: V.Case(name).Token));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task AnUnverifiedEmailIsRefusedAndWritesNothing()
    {
        var store = new MemoryStore([]);
        await using var app = await Start(ClerkSettings(), Project(store, new CountingProfiles(Verified with { EmailVerified = false })));

        var response = await app.GetTestClient().SendAsync(Get("/me", bearer: V.Case("a valid token").Token));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Empty(store.Rows);
    }

    [Fact]
    public async Task DemoModeResolvesTheDemoUserWithoutAnyTokenCheck()
    {
        var settings = new Dictionary<string, string?> { ["AUTH_MODE"] = "demo" };
        await using var app = await Start(settings, Project(new MemoryStore([])));
        var client = app.GetTestClient();

        var demo = Get("/me");
        demo.Headers.Add("x-demo", "alice");
        var signedIn = await client.SendAsync(demo);

        Assert.Equal(HttpStatusCode.OK, signedIn.StatusCode);
        Assert.Equal("alice@demo.test", await signedIn.Content.ReadAsStringAsync());
        // A real Clerk token means nothing in demo mode.
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Get("/me", bearer: V.Case("a valid token").Token))).StatusCode);
    }

    [Fact]
    public async Task TheHealthRouteReportsDemoModeWithoutAskingClerk()
    {
        await using var app = await Start(new Dictionary<string, string?> { ["AUTH_MODE"] = "demo" }, Project(new MemoryStore([])));

        var response = await app.GetTestClient().GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("\"mode\":\"demo\"", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData(200, """{"keys":[{"kid":"a"}]}""", HttpStatusCode.OK)]
    [InlineData(503, "{}", HttpStatusCode.ServiceUnavailable)]
    public async Task TheHealthRouteMirrorsWhetherClerkAnswers(int status, string body, HttpStatusCode expected)
    {
        await using var app = await Start(ClerkSettings(), services =>
        {
            Project(new MemoryStore([]))(services);
            services.AddSingleton<IHttpClientFactory>(new StubClients(FakeHandler.Json(body, status)));
        });

        var response = await app.GetTestClient().GetAsync("/health");

        Assert.Equal(expected, response.StatusCode);
        Assert.Contains("\"mode\":\"clerk\"", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public void StartupRefusesDemoModeInProductionWithoutTheSecondVariable()
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Production" });
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?> { ["AUTH_MODE"] = "demo" });

        Assert.Throws<ClerkConfigException>(() => builder.Services.AddClerkAuth<UserRow>(builder.Configuration, builder.Environment));
    }
}
