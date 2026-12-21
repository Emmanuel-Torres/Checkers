using checkers_api.Models.Responses;

namespace checkers_api.Hubs;

public interface ICheckersHub
{
    public Task SendRoomInfoAsync(RoomInfo roomInfo);
    public Task SendGameInfoAsync(GameInfo gameInfo);
    public Task SendSessionAsync(PlayerSession session);
    public Task SendValidMovesAsync(MoveOptions options);
    public Task SendSessionEndedAsync(string playerId, SessionEndReason reason);
}