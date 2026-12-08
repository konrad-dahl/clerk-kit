using System.Text.Json;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace KonradDahl.ClerkKit.AspNet;

/// The first step of contract section 2 that failed. Unavailable means the key set could not be fetched and the cache did not hold the key.
public enum VerifyCode
{
    Malformed,
    Algorithm,
    Signature,
    Expired,
    NotYetValid,
    Issuer,
    Azp,
    Pending,
    Unavailable,
}

public sealed record VerifiedSession(string Sub, string? Sid, string? Azp, JsonElement Claims);

/// A session when the token passed every step, otherwise the code of the first step that failed.
public sealed record VerifyResult(VerifiedSession? Session, VerifyCode? Error)
{
    public static VerifyResult Success(VerifiedSession session) => new(session, null);

    public static VerifyResult Failure(VerifyCode error) => new(null, error);
}

/// Contract section 2. The key set is fetched on first use, kept, and fetched again when a token names a key id the kept set lacks.
/// That second fetch waits at least 30 seconds after the last one, so tokens with made-up key ids cannot hammer Clerk.
public sealed class ClerkTokenVerifier
{
    private const long SkewSeconds = 5;
    private static readonly TimeSpan Cooldown = TimeSpan.FromSeconds(30);

    private readonly string _issuer;
    private readonly IReadOnlyList<string> _allowedOrigins;
    private readonly IJwksSource _source;
    private readonly TimeProvider _time;
    private readonly JsonWebTokenHandler _handler = new();
    private readonly SemaphoreSlim _fetching = new(1, 1);
    private volatile JsonWebKeySet? _keys;
    private DateTimeOffset _fetchedAt;

    /// An empty list of allowed origins skips the azp check (development).
    public ClerkTokenVerifier(string issuer, IReadOnlyList<string> allowedOrigins, IJwksSource source, TimeProvider? time = null)
    {
        _issuer = issuer;
        _allowedOrigins = allowedOrigins;
        _source = source;
        _time = time ?? TimeProvider.System;
    }

    public async Task<VerifyResult> VerifyAsync(string token, CancellationToken cancellationToken = default)
    {
        JsonWebToken jwt;
        try
        {
            jwt = _handler.ReadJsonWebToken(token);
        }
        catch (Exception)
        {
            return VerifyResult.Failure(VerifyCode.Malformed);
        }

        if (jwt.Alg != SecurityAlgorithms.RsaSha256) return VerifyResult.Failure(VerifyCode.Algorithm);
        if (string.IsNullOrEmpty(jwt.Kid)) return VerifyResult.Failure(VerifyCode.Signature);

        JsonWebKey? key;
        try
        {
            key = await FindKeyAsync(jwt.Kid, cancellationToken);
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            return VerifyResult.Failure(VerifyCode.Unavailable);
        }
        if (key is null) return VerifyResult.Failure(VerifyCode.Signature);

        // Only the signature is checked here. The claims follow below, so each failure gets its own code.
        var signature = await _handler.ValidateTokenAsync(jwt, new TokenValidationParameters
        {
            IssuerSigningKey = key,
            ValidAlgorithms = [SecurityAlgorithms.RsaSha256],
            RequireSignedTokens = true,
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateLifetime = false,
        });
        if (!signature.IsValid) return VerifyResult.Failure(VerifyCode.Signature);

        try
        {
            using var document = JsonDocument.Parse(Base64UrlEncoder.DecodeBytes(jwt.EncodedPayload));
            return document.RootElement.ValueKind == JsonValueKind.Object
                ? CheckClaims(document.RootElement)
                : VerifyResult.Failure(VerifyCode.Malformed);
        }
        catch (Exception ex) when (ex is JsonException or FormatException or ArgumentException)
        {
            return VerifyResult.Failure(VerifyCode.Malformed);
        }
    }

    // The order is the reference implementation's: iss, nbf, exp, sub, azp, sts.
    private VerifyResult CheckClaims(JsonElement claims)
    {
        if (Text(claims, "iss") != _issuer) return VerifyResult.Failure(VerifyCode.Issuer);

        var now = _time.GetUtcNow().ToUnixTimeSeconds();
        if (claims.TryGetProperty("nbf", out var notBefore))
        {
            if (!IsNumber(notBefore, out var nbf)) return VerifyResult.Failure(VerifyCode.Malformed);
            if (nbf > now + SkewSeconds) return VerifyResult.Failure(VerifyCode.NotYetValid);
        }

        // A token without exp never expires, so it is refused as malformed.
        if (!claims.TryGetProperty("exp", out var expires) || !IsNumber(expires, out var exp)) return VerifyResult.Failure(VerifyCode.Malformed);
        if (exp <= now - SkewSeconds) return VerifyResult.Failure(VerifyCode.Expired);

        var sub = Text(claims, "sub");
        if (string.IsNullOrEmpty(sub)) return VerifyResult.Failure(VerifyCode.Malformed);

        var azp = Text(claims, "azp");
        if (!string.IsNullOrEmpty(azp) && _allowedOrigins.Count > 0 && !_allowedOrigins.Contains(azp)) return VerifyResult.Failure(VerifyCode.Azp);

        if (Text(claims, "sts") == "pending") return VerifyResult.Failure(VerifyCode.Pending);

        return VerifyResult.Success(new VerifiedSession(sub, Text(claims, "sid"), azp, claims.Clone()));
    }

    private async Task<JsonWebKey?> FindKeyAsync(string kid, CancellationToken cancellationToken)
    {
        var key = Find(_keys, kid);
        if (key is not null) return key;

        await _fetching.WaitAsync(cancellationToken);
        try
        {
            // A request that waited here may find the key already fetched by the one before it.
            key = Find(_keys, kid);
            if (key is not null) return key;

            var now = _time.GetUtcNow();
            if (_keys is null || now - _fetchedAt >= Cooldown)
            {
                _keys = await _source.FetchAsync(cancellationToken);
                _fetchedAt = now;
                key = Find(_keys, kid);
            }
            return key;
        }
        finally
        {
            _fetching.Release();
        }
    }

    private static JsonWebKey? Find(JsonWebKeySet? keys, string kid) =>
        keys?.Keys.FirstOrDefault(k => k.Kty == JsonWebAlgorithmsKeyTypes.RSA && k.Kid == kid);

    private static bool IsNumber(JsonElement element, out double value)
    {
        value = 0;
        return element.ValueKind == JsonValueKind.Number && element.TryGetDouble(out value);
    }

    private static string? Text(JsonElement claims, string name) =>
        claims.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}
