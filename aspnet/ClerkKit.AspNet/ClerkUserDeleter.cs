using System.Net;
using System.Net.Http.Headers;

namespace KonradDahl.ClerkKit.AspNet;

/// Deletes the Clerk user behind a Clerk id (contract section 10).
public interface IClerkUserDeleter
{
    /// Returns when the Clerk user no longer exists, whether this call removed it or it was gone already.
    /// Throws ClerkUnavailableException for any other answer from Clerk and when Clerk cannot be reached.
    Task DeleteAsync(string clerkId, CancellationToken cancellationToken);
}

/// Deletes the user through Clerk's backend API with the instance's secret key.
public sealed class ClerkBackendUserDeleter(IHttpClientFactory clients, string? secretKey) : IClerkUserDeleter
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    public async Task DeleteAsync(string clerkId, CancellationToken cancellationToken)
    {
        if (string.IsNullOrEmpty(secretKey)) throw new ClerkConfigException("CLERK_SECRET_KEY is not set");

        var http = clients.CreateClient();
        http.Timeout = Timeout;
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"https://api.clerk.com/v1/users/{Uri.EscapeDataString(clerkId)}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secretKey);

        try
        {
            using var response = await http.SendAsync(request, cancellationToken);
            if (response.IsSuccessStatusCode || response.StatusCode == HttpStatusCode.NotFound) return;
            throw new ClerkUnavailableException($"Clerk answered HTTP {(int)response.StatusCode}");
        }
        catch (Exception ex) when (ex is HttpRequestException || (ex is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            throw new ClerkUnavailableException($"Clerk could not be reached: {ex.GetType().Name}", ex);
        }
    }
}

/// Demo mode has no Clerk users, so there is nothing to delete.
public sealed class NoClerkUserDeleter : IClerkUserDeleter
{
    public Task DeleteAsync(string clerkId, CancellationToken cancellationToken) => Task.CompletedTask;
}
