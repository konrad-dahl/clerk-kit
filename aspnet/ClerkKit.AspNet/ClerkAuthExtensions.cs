using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace KonradDahl.ClerkKit.AspNet;

public static class ClerkDefaults
{
    public const string AuthenticationScheme = "Clerk";
    public const string SessionCookie = "__session";
}

/// The demo login of contract section 6: turns a request into one of the project's demo users, or null for nobody.
public interface IDemoIdentity<TUser> where TUser : class
{
    Task<TUser?> ResolveAsync(HttpContext context);
}

public static class ClerkAuthExtensions
{
    // The per-request cache of the app user is keyed by this type, one entry for each user type.
    private sealed class AppUserCache<TUser> { }

    /// Reads the configuration (and stops the process on a bad one), registers the "Clerk" authentication scheme,
    /// the token verifier and the user resolver. The project registers its own IAppUserStore{TUser} and,
    /// for demo mode, an IDemoIdentity{TUser}. Call UseAuthentication and UseAuthorization after this.
    public static IServiceCollection AddClerkAuth<TUser>(
        this IServiceCollection services,
        IConfiguration configuration,
        IWebHostEnvironment environment) where TUser : class
    {
        var config = ClerkConfig.Read(configuration, environment.EnvironmentName);

        services.AddHttpClient();
        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton(config);

        if (config.Mode == AuthMode.Clerk)
        {
            services.AddScoped<ClerkUserResolver<TUser>>();
            services.AddSingleton<IJwksSource>(sp => new HttpJwksSource(sp.GetRequiredService<IHttpClientFactory>(), config.FrontendApi!));
            services.AddSingleton<IClerkProfileSource>(sp => new ClerkBackendProfileSource(sp.GetRequiredService<IHttpClientFactory>(), config.SecretKey));
            services.AddSingleton<IClerkUserDeleter>(sp => new ClerkBackendUserDeleter(sp.GetRequiredService<IHttpClientFactory>(), config.SecretKey));
            services.AddSingleton(sp => new ClerkTokenVerifier(
                config.FrontendApi!,
                config.AllowedOrigins,
                sp.GetRequiredService<IJwksSource>(),
                sp.GetRequiredService<TimeProvider>()));
        }
        else
        {
            services.AddSingleton<IClerkUserDeleter, NoClerkUserDeleter>();
        }

        services.AddAuthentication(ClerkDefaults.AuthenticationScheme)
            .AddScheme<AuthenticationSchemeOptions, ClerkAuthenticationHandler<TUser>>(ClerkDefaults.AuthenticationScheme, null);
        services.AddAuthorization();
        return services;
    }

    /// The project's own user behind this request, resolved once per request. Null when nobody is signed in
    /// or the sign-in is refused; a refusal logs its code and nothing else.
    public static async Task<TUser?> GetAppUserAsync<TUser>(this HttpContext context) where TUser : class
    {
        if (context.Items.TryGetValue(typeof(AppUserCache<TUser>), out var cached)) return (TUser?)cached;

        var user = await ResolveAppUserAsync<TUser>(context);
        context.Items[typeof(AppUserCache<TUser>)] = user;
        return user;
    }

    private static async Task<TUser?> ResolveAppUserAsync<TUser>(HttpContext context) where TUser : class
    {
        var services = context.RequestServices;
        if (services.GetRequiredService<ClerkConfig>().Mode == AuthMode.Demo)
        {
            var demo = services.GetService<IDemoIdentity<TUser>>();
            return demo is null ? null : await demo.ResolveAsync(context);
        }

        var signedIn = await context.AuthenticateAsync(ClerkDefaults.AuthenticationScheme);
        var clerkId = signedIn.Principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        if (!signedIn.Succeeded || clerkId is null) return null;

        var resolution = await services.GetRequiredService<ClerkUserResolver<TUser>>().ResolveAsync(clerkId, context.RequestAborted);
        if (resolution.User is null)
        {
            services.GetRequiredService<ILoggerFactory>()
                .CreateLogger("KonradDahl.ClerkKit.AspNet")
                .LogWarning("Clerk sign-in refused: {Code}", resolution.Refused?.ToCode());
        }
        return resolution.User;
    }
}
