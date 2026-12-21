using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.StaticFiles;
using checkers_api.Hubs;
using checkers_api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<IRoomManager, RoomManager>();
builder.Services.AddHostedService<SessionExpiryService>();
builder.Services.AddSingleton<ICodeGenerator, CodeGenerator>();

builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxConcurrentConnections = 512;
    options.Limits.MaxConcurrentUpgradedConnections = 512;
});
builder.Services.AddSingleton(TimeProvider.System);
var trustRenderEdge = builder.Environment.IsProduction() &&
    builder.Configuration["RENDER"] == "true" &&
    builder.Configuration["RENDER_SERVICE_TYPE"] == "web" &&
    builder.Configuration["TrustedRenderFreeServiceId"] is { Length: > 0 } serviceId &&
    builder.Configuration["RENDER_SERVICE_ID"] == serviceId;

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("hub-connect", context =>
    {
        // Count negotiation and direct WebSocket starts. Existing transports can keep polling.
        var request = context.Request;
        var negotiate = request.Path.Value?.TrimEnd('/').EndsWith("/negotiate", StringComparison.OrdinalIgnoreCase) == true;
        if (!negotiate && !string.IsNullOrEmpty(request.Query["id"]))
            return RateLimitPartition.GetNoLimiter("transport");

        var network = ConnectionNetwork.GetKey(context, trustRenderEdge);
        return RateLimitPartition.GetFixedWindowLimiter(network,
            _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1) });
    });
});
builder.Services.AddSignalR(options =>
{
    options.MaximumReceiveMessageSize = 4096;
    options.MaximumParallelInvocationsPerClient = 1;
    options.AddFilter<CommandLimitFilter>();
}).AddJsonProtocol(options =>
   options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter())
);

var app = builder.Build();

// Local development uses Vite. The published API has a copy of dist in wwwroot.
if (Directory.Exists(app.Environment.WebRootPath))
{
    var contentTypes = new FileExtensionContentTypeProvider();
    contentTypes.Mappings[".woff"] = "font/woff";
    var clientFiles = new StaticFileOptions
    {
        ContentTypeProvider = contentTypes,
        OnPrepareResponse = context =>
        {
            // Vite emits assets/<name>-<eight-character hash>.<extension>.
            var path = context.Context.Request.Path.ToString();
            var fingerprinted = Regex.IsMatch(path, @"^/assets/[^/]+-[A-Za-z0-9_-]{8}\.[a-zA-Z0-9]+$");
            context.Context.Response.Headers.CacheControl = fingerprinted
                ? "public, max-age=31536000, immutable"
                : "no-cache";
        }
    };
    app.UseStaticFiles(clientFiles);
    app.MapFallbackToFile("/", "index.html", clientFiles);
    app.MapFallbackToFile("/room", "index.html", clientFiles);
}

app.UseRouting();
app.UseRateLimiter();

app.MapGet("/healthz", () => Results.Text("ok"));
app.MapHub<CheckersHub>("/hubs/checkers").RequireRateLimiting("hub-connect");

app.Run();
