using Microsoft.IdentityModel.Tokens;

namespace KonradDahl.ClerkKit.AspNet;

/// Where the verifier gets the instance's key set. Tests feed a fixed set; the app reads it over HTTP.
public interface IJwksSource
{
    Task<JsonWebKeySet> FetchAsync(CancellationToken cancellationToken);
}

/// Reads `<frontend API>/.well-known/jwks.json`.
public sealed class HttpJwksSource(IHttpClientFactory clients, string frontendApi) : IJwksSource
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(5);

    public async Task<JsonWebKeySet> FetchAsync(CancellationToken cancellationToken)
    {
        var http = clients.CreateClient();
        http.Timeout = Timeout;
        return new JsonWebKeySet(await http.GetStringAsync(UrlFor(frontendApi), cancellationToken));
    }

    internal static Uri UrlFor(string frontendApi) => new(new Uri(frontendApi), "/.well-known/jwks.json");
}
