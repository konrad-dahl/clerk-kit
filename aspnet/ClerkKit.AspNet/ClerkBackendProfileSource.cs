using System.Net.Http.Headers;
using System.Text.Json;

namespace KonradDahl.ClerkKit.AspNet;

/// Clerk could not be reached, or did not answer with a user. Contract section 7: the request fails with a 503 and nothing is written.
public sealed class ClerkUnavailableException(string message, Exception? inner = null) : Exception(message, inner);

/// Asks Clerk's backend API for the user behind a Clerk id.
public sealed class ClerkBackendProfileSource(IHttpClientFactory clients, string? secretKey) : IClerkProfileSource
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    public async Task<ClerkProfile> GetProfileAsync(string clerkId, CancellationToken cancellationToken)
    {
        if (string.IsNullOrEmpty(secretKey)) throw new ClerkConfigException("CLERK_SECRET_KEY is not set");

        var http = clients.CreateClient();
        http.Timeout = Timeout;
        using var request = new HttpRequestMessage(HttpMethod.Get, $"https://api.clerk.com/v1/users/{Uri.EscapeDataString(clerkId)}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secretKey);

        try
        {
            using var response = await http.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode) throw new ClerkUnavailableException($"Clerk answered HTTP {(int)response.StatusCode}");

            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            return ReadProfile(document.RootElement);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || (ex is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            throw new ClerkUnavailableException($"Clerk could not be reached: {ex.GetType().Name}", ex);
        }
    }

    private static ClerkProfile ReadProfile(JsonElement user)
    {
        var primaryId = Text(user, "primary_email_address_id");
        string? email = null;
        var verified = false;
        if (primaryId is not null && user.TryGetProperty("email_addresses", out var addresses) && addresses.ValueKind == JsonValueKind.Array)
        {
            foreach (var address in addresses.EnumerateArray())
            {
                if (Text(address, "id") != primaryId) continue;
                email = Text(address, "email_address");
                verified = address.TryGetProperty("verification", out var verification) && Text(verification, "status") == "verified";
                break;
            }
        }

        var firstName = Text(user, "first_name");
        var name = !string.IsNullOrEmpty(firstName) ? firstName : Text(user, "username");
        return new ClerkProfile(email, verified, string.IsNullOrEmpty(name) ? null : name);
    }

    private static string? Text(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;
}
