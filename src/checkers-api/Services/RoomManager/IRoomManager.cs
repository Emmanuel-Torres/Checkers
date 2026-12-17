using checkers_api.Models.GameModels;
using checkers_api.Models.Requests;
using checkers_api.Models.Responses;

namespace checkers_api.Services;

public interface IRoomManager
{
    public PlayerSession CreateRoom(Player roomOwner, string? roomId = null, string? connectionId = null);
    public PlayerSession JoinRoom(string roomId, Player roomGuest, string? connectionId = null);
    public RoomInfo? RemoveRoom(string roomId);
    public Departure? Leave(string connectionId);
    public RoomInfo? Disconnect(string connectionId);
    public PlayerSession? Resume(string connectionId, string token);
    public IReadOnlyList<Departure> ExpireDisconnected();
    public GameInfo StartGame(string connectionId);
    public IEnumerable<ValidMove> GetValidMoves(string connectionId, Location source);
    public GameInfo MakeMove(string connectionId, MoveRequest request);
    public (RoomInfo roomInfo, Player? kickedPlayer) KickGuestPlayer(string connectionId);
    public RoomInfo? GetRoomInfo(string roomId);
    public bool PlayerExists(string playerId);
    public string? GetRoomIdByPlayerId(string playerId);
}