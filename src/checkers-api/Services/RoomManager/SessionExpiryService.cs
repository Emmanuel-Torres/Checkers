using checkers_api.Hubs;
using Microsoft.AspNetCore.SignalR;

namespace checkers_api.Services;

public sealed class SessionExpiryService(IRoomManager rooms, IHubContext<CheckersHub, ICheckersHub> hub,
    ILogger<SessionExpiryService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            foreach (var departure in rooms.ExpireDisconnected())
            {
                if (departure.RemainingConnectionId is not { } connection)
                    continue;
                try
                {
                    await hub.Clients.Client(connection).SendPlayerDisconnectedAsync(departure.Player, false);
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Could not notify remaining player of room expiry");
                }
            }
        }
    }
}
