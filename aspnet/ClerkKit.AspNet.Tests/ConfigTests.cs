using System.Text;
using KonradDahl.ClerkKit.AspNet;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace ClerkKit.AspNet.Tests;

// Contract sections 6 and 8.
public class ConfigTests
{
    private const string Host = "example-12.clerk.accounts.dev";

    // Clerk writes the key without base64 padding, so the helper strips it too.
    private static string Key(string host = Host, string prefix = "pk_test_") =>
        prefix + Convert.ToBase64String(Encoding.UTF8.GetBytes($"{host}$")).TrimEnd('=');

    private static Dictionary<string, string?> Env(params (string Name, string Value)[] pairs) =>
        pairs.ToDictionary(p => p.Name, p => (string?)p.Value);

    [Theory]
    [InlineData("example-12.clerk.accounts.dev")]
    [InlineData("a.b")]
    [InlineData("ab.clerk.accounts.dev")]
    public void DecodesTheFrontendApiFromThePublishableKey(string host)
    {
        Assert.Equal($"https://{host}", ClerkConfig.FrontendApiFromPublishableKey(Key(host)));
        Assert.Equal($"https://{host}", ClerkConfig.FrontendApiFromPublishableKey(Key(host, "pk_live_")));
    }

    [Fact]
    public void RefusesAKeyOfAnUnknownShape()
    {
        Assert.Contains("unknown shape", Assert.Throws<ClerkConfigException>(() => ClerkConfig.FrontendApiFromPublishableKey("sk_test_abc")).Message);
        Assert.Contains("decode", Assert.Throws<ClerkConfigException>(() => ClerkConfig.FrontendApiFromPublishableKey("pk_test_$$$")).Message);
    }

    [Theory]
    [InlineData("CLERK_PUBLISHABLE_KEY")]
    [InlineData("VITE_CLERK_PUBLISHABLE_KEY")]
    public void ReadsTheKeyUnderEitherName(string name)
    {
        Assert.Equal($"https://{Host}", ClerkConfig.Read(Env((name, Key())), "Development").FrontendApi);
    }

    [Fact]
    public void ReadsFromIConfiguration()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(Env(("CLERK_PUBLISHABLE_KEY", Key()), ("AUTH_ALLOWED_ORIGINS", "http://a.test")))
            .Build();

        var config = ClerkConfig.Read(configuration, "Development");

        Assert.Equal(AuthMode.Clerk, config.Mode);
        Assert.Equal(["http://a.test"], config.AllowedOrigins);
    }

    [Fact]
    public void SplitsAndTrimsTheAllowedOrigins()
    {
        var config = ClerkConfig.Read(Env(("CLERK_PUBLISHABLE_KEY", Key()), ("AUTH_ALLOWED_ORIGINS", " http://a.test , http://b.test ,")), "Development");

        Assert.Equal(["http://a.test", "http://b.test"], config.AllowedOrigins);
    }

    [Fact]
    public void StopsAProductionProcessWithAMissingSecretOrAnEmptyOriginList()
    {
        var withKey = Env(("CLERK_PUBLISHABLE_KEY", Key()));
        Assert.Contains("CLERK_SECRET_KEY", Assert.Throws<ClerkConfigException>(() => ClerkConfig.Read(withKey, "Production")).Message);

        var withSecret = Env(("CLERK_PUBLISHABLE_KEY", Key()), ("CLERK_SECRET_KEY", "sk_test_x"));
        Assert.Contains("AUTH_ALLOWED_ORIGINS", Assert.Throws<ClerkConfigException>(() => ClerkConfig.Read(withSecret, "Production")).Message);

        var complete = Env(("CLERK_PUBLISHABLE_KEY", Key()), ("CLERK_SECRET_KEY", "sk_test_x"), ("AUTH_ALLOWED_ORIGINS", "https://a.test"));
        Assert.Equal(AuthMode.Clerk, ClerkConfig.Read(complete, "Production").Mode);
    }

    [Fact]
    public void LetsDevelopmentRunWithoutASecretOrOrigins()
    {
        var config = ClerkConfig.Read(Env(("CLERK_PUBLISHABLE_KEY", Key())), "Development");

        Assert.Empty(config.AllowedOrigins);
        Assert.Null(config.SecretKey);
    }

    [Fact]
    public void NeedsAPublishableKeyInClerkMode()
    {
        Assert.Contains("CLERK_PUBLISHABLE_KEY", Assert.Throws<ClerkConfigException>(() => ClerkConfig.Read(Env(), "Development")).Message);
    }

    [Fact]
    public void IsClerkByDefaultAndRejectsUnknownModes()
    {
        Assert.Equal(AuthMode.Clerk, ClerkConfig.Read(Env(("CLERK_PUBLISHABLE_KEY", Key())), "Development").Mode);
        Assert.Contains("clerk or demo", Assert.Throws<ClerkConfigException>(() => ClerkConfig.Read(Env(("AUTH_MODE", "both")), "Development")).Message);
    }

    [Fact]
    public void RefusesDemoModeInProductionWithoutTheSecondVariable()
    {
        Assert.Contains("AUTH_DEMO_IN_PRODUCTION", Assert.Throws<ClerkConfigException>(() => ClerkConfig.Read(Env(("AUTH_MODE", "demo")), "Production")).Message);
        Assert.Throws<ClerkConfigException>(() => ClerkConfig.Read(Env(("AUTH_MODE", "demo"), ("AUTH_DEMO_IN_PRODUCTION", "true")), "Production"));
        Assert.Equal(AuthMode.Demo, ClerkConfig.Read(Env(("AUTH_MODE", "demo"), ("AUTH_DEMO_IN_PRODUCTION", "yes")), "Production").Mode);
    }

    [Fact]
    public void NeverPrintsTheSecretKey()
    {
        var config = ClerkConfig.Read(Env(("CLERK_PUBLISHABLE_KEY", Key()), ("CLERK_SECRET_KEY", "sk_test_hidden")), "Development");

        Assert.DoesNotContain("sk_test_hidden", config.ToString());
    }

    [Fact]
    public void NeedsNoClerkKeyInDemoMode()
    {
        var config = ClerkConfig.Read(Env(("AUTH_MODE", "demo")), "Development");

        Assert.Equal(AuthMode.Demo, config.Mode);
        Assert.Null(config.FrontendApi);
    }
}
