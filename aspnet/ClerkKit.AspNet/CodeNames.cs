using System.Text.RegularExpressions;

namespace KonradDahl.ClerkKit.AspNet;

public static class CodeNames
{
    /// The contract writes every outcome as lower-case words joined by hyphens ("not-yet-valid").
    /// The enums keep C# names; this turns one into the contract's spelling for logs and tests.
    public static string ToCode<TEnum>(this TEnum value) where TEnum : struct, Enum =>
        Regex.Replace(value.ToString(), "(?<!^)(?=[A-Z])", "-").ToLowerInvariant();
}
