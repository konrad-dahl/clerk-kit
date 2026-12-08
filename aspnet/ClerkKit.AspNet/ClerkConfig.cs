using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Configuration;

namespace KonradDahl.ClerkKit.AspNet;

public enum AuthMode
{
    Clerk,
    Demo,
}

/// A setting the contract requires is missing or wrong. It is thrown while the app starts, so a broken process never serves.
public sealed class ClerkConfigException(string message) : Exception(message);

/// Contract section 8: the settings every project shares, read under the same variable names.
/// FrontendApi is the instance's Frontend API URL, decoded from the publishable key (null in demo mode).
/// AllowedOrigins are the exact origins the azp claim may name.
public sealed record ClerkConfig(
    AuthMode Mode,
    string? PublishableKey,
    string? SecretKey,
    string? FrontendApi,
    IReadOnlyList<string> AllowedOrigins)
{
    // The default record text would print the secret key into any log line that shows the config.
    private bool PrintMembers(StringBuilder builder)
    {
        builder.Append($"Mode = {Mode}, FrontendApi = {FrontendApi}, AllowedOrigins = {string.Join(',', AllowedOrigins)}");
        return true;
    }

    private static readonly string[] Names =
    [
        "AUTH_MODE",
        "CLERK_PUBLISHABLE_KEY",
        "VITE_CLERK_PUBLISHABLE_KEY",
        "CLERK_SECRET_KEY",
        "AUTH_ALLOWED_ORIGINS",
        "AUTH_DEMO_IN_PRODUCTION",
    ];

    private static readonly Regex KeyShape = new(@"^pk_(?:test|live)_(.+)\z", RegexOptions.CultureInvariant);
    private static readonly Regex HostShape = new(@"^[a-z0-9.\-]+\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    /// Reads the settings from the app's configuration (environment variables, appsettings, user secrets).
    public static ClerkConfig Read(IConfiguration configuration, string environmentName) =>
        Read(Names.ToDictionary(name => name, name => configuration[name]), environmentName);

    /// Reads the settings and fails early, in production, on anything the contract requires.
    public static ClerkConfig Read(IReadOnlyDictionary<string, string?> values, string environmentName)
    {
        var production = string.Equals(environmentName, "Production", StringComparison.OrdinalIgnoreCase);

        var mode = First(values, "AUTH_MODE") ?? "clerk";
        if (mode is not ("clerk" or "demo")) throw new ClerkConfigException($"AUTH_MODE must be clerk or demo, got \"{mode}\"");
        if (mode == "demo" && production && Value(values, "AUTH_DEMO_IN_PRODUCTION") != "yes")
        {
            throw new ClerkConfigException("demo login in production needs AUTH_DEMO_IN_PRODUCTION=yes");
        }

        var publishableKey = First(values, "CLERK_PUBLISHABLE_KEY", "VITE_CLERK_PUBLISHABLE_KEY");
        var secretKey = First(values, "CLERK_SECRET_KEY");
        var allowedOrigins = (Value(values, "AUTH_ALLOWED_ORIGINS") ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

        if (mode == "demo") return new ClerkConfig(AuthMode.Demo, publishableKey, secretKey, null, allowedOrigins);

        if (publishableKey is null) throw new ClerkConfigException("CLERK_PUBLISHABLE_KEY is not set");
        var frontendApi = FrontendApiFromPublishableKey(publishableKey);
        if (production)
        {
            if (secretKey is null) throw new ClerkConfigException("CLERK_SECRET_KEY is not set");
            if (allowedOrigins.Length == 0) throw new ClerkConfigException("AUTH_ALLOWED_ORIGINS is empty in production");
        }
        return new ClerkConfig(AuthMode.Clerk, publishableKey, secretKey, frontendApi, allowedOrigins);
    }

    /// `pk_test_<base64 of "host$">` or `pk_live_...`: the host is the instance's Frontend API.
    public static string FrontendApiFromPublishableKey(string publishableKey)
    {
        var match = KeyShape.Match(publishableKey.Trim());
        if (!match.Success) throw new ClerkConfigException("the Clerk publishable key has an unknown shape");

        var host = DecodeBase64(match.Groups[1].Value).TrimEnd('$');
        if (host.Length == 0 || !HostShape.IsMatch(host)) throw new ClerkConfigException("the Clerk publishable key does not decode to a host");
        return $"https://{host}";
    }

    // Clerk writes the key without base64 padding.
    private static string DecodeBase64(string value)
    {
        try
        {
            return Encoding.UTF8.GetString(Convert.FromBase64String(value.PadRight((value.Length + 3) / 4 * 4, '=')));
        }
        catch (FormatException)
        {
            return "";
        }
    }

    private static string? Value(IReadOnlyDictionary<string, string?> values, string name) =>
        values.TryGetValue(name, out var value) ? value : null;

    private static string? First(IReadOnlyDictionary<string, string?> values, params string[] names)
    {
        foreach (var name in names)
        {
            var value = Value(values, name)?.Trim();
            if (!string.IsNullOrEmpty(value)) return value;
        }
        return null;
    }
}
