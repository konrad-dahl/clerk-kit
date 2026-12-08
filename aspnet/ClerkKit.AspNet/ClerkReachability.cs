using System.Diagnostics;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace KonradDahl.ClerkKit.AspNet;

public sealed record Reachability(bool Ok, long Ms, int? Status = null, string? Error = null);

public static class ClerkReachability
{
    /// Contract section 7: can this process reach the instance's key set right now. It never throws.
    public static async Task<Reachability> CheckAsync(
        HttpClient http,
        string frontendApi,
        TimeSpan? timeout = null,
        CancellationToken cancellationToken = default)
    {
        var started = Stopwatch.GetTimestamp();
        long Elapsed() => (long)Stopwatch.GetElapsedTime(started).TotalMilliseconds;

        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(timeout ?? TimeSpan.FromSeconds(3));
        try
        {
            using var response = await http.GetAsync(HttpJwksSource.UrlFor(frontendApi), limit.Token);
            var status = (int)response.StatusCode;
            if (!response.IsSuccessStatusCode) return new Reachability(false, Elapsed(), status, $"HTTP {status}");

            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(limit.Token), cancellationToken: limit.Token);
            var hasKeys = document.RootElement.ValueKind == JsonValueKind.Object
                && document.RootElement.TryGetProperty("keys", out var keys)
                && keys.ValueKind == JsonValueKind.Array
                && keys.GetArrayLength() > 0;
            return hasKeys ? new Reachability(true, Elapsed(), status) : new Reachability(false, Elapsed(), status, "the key set is empty");
        }
        catch (Exception ex)
        {
            return new Reachability(false, Elapsed(), Error: ex.GetType().Name);
        }
    }

    /// Maps a GET route where the operator can watch contract section 7: 200 when Clerk's key set answers, 503 when it does not.
    /// In demo mode nothing is asked and the answer is always ok. Add `.RequireAuthorization()` to keep it private.
    public static RouteHandlerBuilder MapClerkHealth(this IEndpointRouteBuilder endpoints, string path) =>
        endpoints.MapGet(path, async (HttpContext context) =>
        {
            var config = context.RequestServices.GetRequiredService<ClerkConfig>();
            if (config.Mode == AuthMode.Demo) return Results.Json(new { ok = true, ms = 0, mode = config.Mode.ToCode() });

            var clients = context.RequestServices.GetRequiredService<IHttpClientFactory>();
            var result = await CheckAsync(clients.CreateClient(), config.FrontendApi!, cancellationToken: context.RequestAborted);
            return Results.Json(
                new { ok = result.Ok, ms = result.Ms, mode = config.Mode.ToCode(), status = result.Status, error = result.Error },
                statusCode: result.Ok ? StatusCodes.Status200OK : StatusCodes.Status503ServiceUnavailable);
        });
}
