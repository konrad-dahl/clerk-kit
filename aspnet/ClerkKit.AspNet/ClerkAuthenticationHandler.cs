using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace KonradDahl.ClerkKit.AspNet;

/// Signs a request in from its Clerk session token. The verifier decides, so a token that fails any step
/// leaves the request anonymous and only the code of the failed step is logged.
public sealed class ClerkAuthenticationHandler<TUser>(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    ClerkConfig config) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    where TUser : class
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (config.Mode == AuthMode.Demo)
        {
            // Contract section 6: no token check. Whoever the project's demo identity names is signed in.
            var demoUser = await Context.GetAppUserAsync<TUser>();
            return demoUser is null ? AuthenticateResult.NoResult() : Succeed("demo", null, null);
        }

        var token = ReadToken();
        if (token is null) return AuthenticateResult.NoResult();

        var verifier = Context.RequestServices.GetRequiredService<ClerkTokenVerifier>();
        var result = await verifier.VerifyAsync(token, Context.RequestAborted);
        if (result.Session is not { } session)
        {
            Logger.LogInformation("Clerk token refused: {Code}", result.Error?.ToCode());
            return AuthenticateResult.NoResult();
        }
        return Succeed(session.Sub, session.Sid, session.Azp);
    }

    // Contract section 1: the Bearer header wins over the __session cookie, even when its token is bad.
    private string? ReadToken()
    {
        const string prefix = "Bearer ";
        var header = Request.Headers.Authorization.ToString();
        if (header.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            var bearer = header[prefix.Length..].Trim();
            if (bearer.Length > 0) return bearer;
        }
        return Request.Cookies[ClerkDefaults.SessionCookie] is { Length: > 0 } cookie ? cookie : null;
    }

    private AuthenticateResult Succeed(string clerkId, string? sessionId, string? authorizedParty)
    {
        var identity = new ClaimsIdentity(Scheme.Name);
        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, clerkId));
        if (sessionId is not null) identity.AddClaim(new Claim("sid", sessionId));
        if (authorizedParty is not null) identity.AddClaim(new Claim("azp", authorizedParty));
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }
}
