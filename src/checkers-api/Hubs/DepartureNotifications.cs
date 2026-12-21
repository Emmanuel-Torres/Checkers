using checkers_api.Models.Responses;
using Microsoft.AspNetCore.SignalR;

namespace checkers_api.Hubs;

internal static class DepartureNotifications
{
    public static Task NotifyDepartureAsync(this IHubClients<ICheckersHub> clients, Departure departure)
    {
        // Start both sends independently, even if one client fails synchronously.
        return Task.WhenAll(NotifyDepartedAsync(), NotifyRemainingAsync());

        async Task NotifyDepartedAsync()
        {
            if (departure.ConnectionId is not { } connection)
                return;

            var reason = departure.Kicked ? SessionEndReason.Kicked : SessionEndReason.Left;
            await clients.Client(connection).SendSessionEndedAsync(departure.PlayerId, reason);
        }

        async Task NotifyRemainingAsync()
        {
            if (departure.RemainingConnectionId is not { } connection)
                return;

            var client = clients.Client(connection);
            if (departure.RemainingRoom is { } room)
                await client.SendRoomInfoAsync(room);
            else if (departure.RemainingPlayerId is { } playerId)
                await client.SendSessionEndedAsync(playerId, SessionEndReason.OpponentLeft);
        }
    }
}
