using System.Security.Cryptography;
using KonradDahl.ClerkKit.AspNet;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace ClerkKit.AspNet.Tests;

// Contract section 2, through the shared vectors.
public class TokenVerifierTests
{
    private static readonly TokenVectors V = Vectors.Tokens;

    public static TheoryData<string> CaseNames()
    {
        var names = new TheoryData<string>();
        foreach (var c in V.Cases) names.Add(c.Name);
        return names;
    }

    private static ClerkTokenVerifier Verifier(IReadOnlyList<string>? origins = null, IJwksSource? source = null, TimeProvider? time = null) =>
        new(V.Issuer, origins ?? V.AllowedOrigins, source ?? new StubJwks(_ => V.KeySet()), time ?? new TestClock(V.NowTime));

    [Theory]
    [MemberData(nameof(CaseNames))]
    public async Task Vector(string name)
    {
        var c = V.Case(name);
        var result = await Verifier().VerifyAsync(c.Token);

        if (c.Expect.Ok)
        {
            Assert.True(result.Session is not null, $"expected a session, got {result.Error?.ToCode()}");
            Assert.Equal(c.Expect.Sub, result.Session!.Sub);
        }
        else
        {
            Assert.Null(result.Session);
            Assert.Equal(c.Expect.Code, result.Error?.ToCode());
        }
    }

    [Fact]
    public async Task SkipsTheAzpCheckWhenTheProjectListsNoOrigins()
    {
        var result = await Verifier(origins: []).VerifyAsync(V.Case("a token whose azp is not an allowed origin").Token);

        Assert.Equal("https://evil.example", result.Session?.Azp);
    }

    [Fact]
    public async Task ReturnsTheClaimsOfAValidToken()
    {
        var result = await Verifier().VerifyAsync(V.Case("a valid token").Token);

        Assert.Equal("sess_2abc", result.Session!.Sid);
        Assert.Equal("http://localhost:3192", result.Session.Azp);
        Assert.Equal(2, result.Session.Claims.GetProperty("v").GetInt32());
    }

    [Fact]
    public async Task FetchesTheKeySetOnceAndKeepsIt()
    {
        var source = new StubJwks(_ => V.KeySet());
        var verifier = Verifier(source: source);

        await verifier.VerifyAsync(V.Case("a valid token").Token);
        await verifier.VerifyAsync(V.Case("a valid token for another allowed origin").Token);

        Assert.Equal(1, source.Fetches);
    }

    [Fact]
    public async Task FetchesAgainWhenATokenNamesAnUnknownKeyId()
    {
        var clock = new TestClock(V.NowTime);
        // The first answer lacks the key, as a cache from before a rotation would.
        var source = new StubJwks(n => n == 1 ? new JsonWebKeySet("""{"keys":[]}""") : V.KeySet());
        var verifier = Verifier(source: source, time: clock);
        var token = V.Case("a valid token").Token;

        Assert.Equal("signature", (await verifier.VerifyAsync(token)).Error?.ToCode());

        clock.Now = V.NowTime.AddSeconds(31);
        Assert.NotNull((await verifier.VerifyAsync(token)).Session);
        Assert.Equal(2, source.Fetches);
    }

    [Fact]
    public async Task DoesNotFetchAgainInsideTheCooldown()
    {
        var source = new StubJwks(_ => V.KeySet());
        var verifier = Verifier(source: source);
        var unknownKey = V.Case("a token naming a key id the key set does not hold").Token;

        for (var i = 0; i < 5; i++) await verifier.VerifyAsync(unknownKey);

        Assert.Equal(1, source.Fetches);
    }

    [Fact]
    public async Task ReportsUnavailableWhenTheKeySetCannotBeFetched()
    {
        var source = new StubJwks(_ => throw new HttpRequestException("down"));

        var result = await Verifier(source: source).VerifyAsync(V.Case("a valid token").Token);

        Assert.Equal("unavailable", result.Error?.ToCode());
    }

    [Fact]
    public async Task KeepsVerifyingWithTheCachedKeySetWhileClerkIsDown()
    {
        var clock = new TestClock(V.NowTime);
        var source = new StubJwks(n => n == 1 ? V.KeySet() : throw new HttpRequestException("down"));
        var verifier = Verifier(source: source, time: clock);
        var token = V.Case("a valid token").Token;

        Assert.NotNull((await verifier.VerifyAsync(token)).Session);
        clock.Now = V.NowTime.AddSeconds(40);

        Assert.NotNull((await verifier.VerifyAsync(token)).Session);
        Assert.Equal(1, source.Fetches);
    }

    [Fact]
    public async Task RefusesATokenWithoutExp()
    {
        // The vectors always carry exp and their private key is gone, so this test signs with a key of its own.
        using var rsa = RSA.Create(2048);
        var signing = new RsaSecurityKey(rsa) { KeyId = "test_key" };
        var keys = new JsonWebKeySet();
        keys.Keys.Add(JsonWebKeyConverter.ConvertFromRSASecurityKey(new RsaSecurityKey(rsa.ExportParameters(false)) { KeyId = "test_key" }));
        var verifier = Verifier(source: new StubJwks(_ => keys));
        var credentials = new SigningCredentials(signing, SecurityAlgorithms.RsaSha256);
        string Token(string payload) => new JsonWebTokenHandler().CreateToken(payload, credentials);

        var withoutExp = $$"""{"sub":"user_x","iss":"{{V.Issuer}}"}""";
        var withExp = $$"""{"sub":"user_x","iss":"{{V.Issuer}}","exp":{{V.Now + 50}}}""";

        Assert.Equal("malformed", (await verifier.VerifyAsync(Token(withoutExp))).Error?.ToCode());
        Assert.Equal("user_x", (await verifier.VerifyAsync(Token(withExp))).Session?.Sub);
    }
}
