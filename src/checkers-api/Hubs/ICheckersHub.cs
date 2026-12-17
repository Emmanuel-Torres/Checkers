using checkers_api.Models.GameModels;
using checkers_api.Models.Responses;

namespace checkers_api.Hubs;

public interface ICheckersHub
{
    public Task SendRoomInfoAsync(RoomInfo roomInfo);
    public Task SendGameInfoAsync(GameInfo gameInfo);
    public Task SendSessionAsync(PlayerSession session);
    public Task SendValidMovesAsync(Location source, IEnumerable<ValidMove> validMoves);
    public Task SendSessionEndedAsync(string playerId, SessionEndReason reason);
}