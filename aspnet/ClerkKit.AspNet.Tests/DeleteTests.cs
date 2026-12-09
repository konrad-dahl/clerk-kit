using KonradDahl.ClerkKit.AspNet;
using Xunit;

namespace ClerkKit.AspNet.Tests;

/// Contract section 10, against the shared vectors in contract/delete.vectors.json.
public class DeleteTests
{
    private static readonly DeleteVectors Vector = Vectors.Delete;

    public static IEnumerable<object[]> Cases() => Vector.Cases.Select(c => new object[] { c.Name });

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task FollowsTheSharedVectors(string name)
    {
        var vector = Vector.Cases.Single(c => c.Name == name);
        var handler = vector.Answer.Unreachable == true
            ? new FakeHandler((_, _) => throw new HttpRequestException("no route"))
            : FakeHandler.Json("{}", vector.Answer.Status!.Value);
        var deleter = new ClerkBackendUserDeleter(new StubClients(handler), Vector.SecretKey);

        var call = deleter.DeleteAsync(Vector.ClerkId, CancellationToken.None);

        if (vector.Expect.Ok) await call;
        else await Assert.ThrowsAsync<ClerkUnavailableException>(() => call);

        var request = handler.Requests.Single();
        Assert.Equal(Vector.Request.Method, request.Method.Method);
        Assert.Equal(Vector.Request.Url, request.RequestUri!.ToString());
        Assert.Equal(Vector.Request.Authorization, request.Headers.Authorization!.ToString());
    }

    [Fact]
    public async Task RefusesToCallClerkWithoutASecretKey()
    {
        var handler = FakeHandler.Json("{}");
        var deleter = new ClerkBackendUserDeleter(new StubClients(handler), null);

        await Assert.ThrowsAsync<ClerkConfigException>(() => deleter.DeleteAsync(Vector.ClerkId, CancellationToken.None));
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task DemoModeHasNothingToDelete()
    {
        await new NoClerkUserDeleter().DeleteAsync(Vector.ClerkId, CancellationToken.None);
    }
}
