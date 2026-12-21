using System.Net;

namespace checkers_api.Hubs;

internal static class ConnectionNetwork
{
    public static string GetKey(HttpContext context, bool trustRenderEdge)
    {
        // Only the reviewed Free service has public-only ingress through Cloudflare.
        // Revisit this before enabling private traffic. Never walk X-Forwarded-For.
        var address = context.Connection.RemoteIpAddress;
        if (trustRenderEdge)
            address = ReadEdgeAddress(context.Request.Headers) ?? address;

        if (address?.IsIPv4MappedToIPv6 == true)
            address = address.MapToIPv4();
        return address?.ToString() ?? "local";
    }

    private static IPAddress? ReadEdgeAddress(IHeaderDictionary headers)
    {
        var values = headers["CF-Connecting-IP"];
        if (values.Count != 1 || values[0] is not { } value ||
            value.AsSpan().ContainsAnyExcept("0123456789abcdefABCDEF:.") ||
            !IPAddress.TryParse(value, out var address))
            return null;

        // TryParse also accepts shorthand and octal IPv4. Require dotted decimal.
        return value.Contains(':') || address.ToString() == value ? address : null;
    }
}
