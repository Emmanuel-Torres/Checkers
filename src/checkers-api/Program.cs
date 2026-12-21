using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.SignalR;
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

        return RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "local",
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

app.UseRouting();
app.UseRateLimiter();

app.MapHub<CheckersHub>("/hubs/checkers").RequireRateLimiting("hub-connect");

app.Run();
