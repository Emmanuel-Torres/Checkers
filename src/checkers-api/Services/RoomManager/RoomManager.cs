using checkers_api.Models.GameLogic;
using checkers_api.Models.GameModels;
using checkers_api.Models.Requests;
using checkers_api.Models.Responses;

namespace checkers_api.Services;

public class RoomManager : IRoomManager
{
    private readonly ILogger<RoomManager> _logger;
    private readonly ICodeGenerator _codeGenerator;

    // Both indexes and the mutable rooms they reference share one critical section.
    // Only snapshots leave the manager. SignalR sends happen outside the lock.
    private readonly Lock _gate = new();
    private readonly Dictionary<string, Room> _rooms = new();
    private readonly Dictionary<string, Room> _playerRoom = new();

    public RoomManager(ILogger<RoomManager> logger, ICodeGenerator codeGenerator)
    {
        _logger = logger;
        _codeGenerator = codeGenerator;
    }

    public RoomInfo CreateRoom(Player roomOwner, string? roomId = null)
    {
        roomId ??= _codeGenerator.GenerateCode();
        var room = new Room(roomId, roomOwner);

        lock (_gate)
        {
            if (_playerRoom.ContainsKey(roomOwner.PlayerId))
                throw new InvalidOperationException("Cannot create room because player is already in a room");

            if (!_rooms.TryAdd(roomId, room))
                throw new InvalidOperationException("Cannot create room because room id already exists");

            _playerRoom.Add(roomOwner.PlayerId, room);
            return Snapshot(room);
        }
    }

    public RoomInfo JoinRoom(string roomId, Player roomGuest)
    {
        lock (_gate)
        {
            if (_playerRoom.ContainsKey(roomGuest.PlayerId))
                throw new InvalidOperationException("Cannot join room because player is already in a room");

            if (!_rooms.TryGetValue(roomId, out var room))
                throw new InvalidOperationException("Cannot complete action <Join Room> because room does not exist");

            room.JoinRoom(roomGuest);
            _playerRoom.Add(roomGuest.PlayerId, room);
            return Snapshot(room);
        }
    }

    public RoomInfo? RemoveRoom(string roomId)
    {
        _logger.LogInformation("Removing room {roomId}", roomId);
        lock (_gate)
        {
            return _rooms.TryGetValue(roomId, out var room) ? Remove(room) : null;
        }
    }

    public RoomInfo? RemoveRoomForPlayer(string playerId)
    {
        lock (_gate)
        {
            return _playerRoom.TryGetValue(playerId, out var room) ? Remove(room) : null;
        }
    }

    private RoomInfo Remove(Room room)
    {
        _rooms.Remove(room.RoomId);
        _playerRoom.Remove(room.RoomOwner.PlayerId);
        if (room.RoomGuest is { } guest)
            _playerRoom.Remove(guest.PlayerId);

        return Snapshot(room);
    }

    public GameInfo StartGame(string requestorId)
    {
        lock (_gate)
        {
            return RoomFor(requestorId, "start a game").StartGame(requestorId);
        }
    }

    public IEnumerable<ValidMove> GetValidMoves(string requestorId, Location source)
    {
        _logger.LogDebug("Getting valid moves for player {pId}", requestorId);
        lock (_gate)
        {
            return RoomFor(requestorId, "get valid moves").GetValidMoves(requestorId, source).ToArray();
        }
    }

    public GameInfo MakeMove(string requestorId, MoveRequest request)
    {
        lock (_gate)
        {
            return RoomFor(requestorId, "make move").MakeMove(requestorId, request);
        }
    }

    public (RoomInfo roomInfo, Player? kickedPlayer) KickGuestPlayer(string requestorId)
    {
        lock (_gate)
        {
            var room = RoomFor(requestorId, "complete action");
            var guest = room.RoomGuest;
            if (guest is not null)
            {
                room.KickGuestPlayer(requestorId);
                _playerRoom.Remove(guest.PlayerId);
            }

            return (Snapshot(room), guest);
        }
    }

    public RoomInfo? GetRoomInfo(string roomId)
    {
        lock (_gate)
        {
            return _rooms.TryGetValue(roomId, out var room) ? Snapshot(room) : null;
        }
    }

    public bool PlayerExists(string playerId)
    {
        lock (_gate)
        {
            return _playerRoom.ContainsKey(playerId);
        }
    }

    public string? GetRoomIdByPlayerId(string playerId)
    {
        lock (_gate)
        {
            return _playerRoom.GetValueOrDefault(playerId)?.RoomId;
        }
    }

    private Room RoomFor(string playerId, string action) =>
        _playerRoom.TryGetValue(playerId, out var room)
            ? room
            : throw new InvalidOperationException($"Cannot {action} because player is not in a room");

    private static RoomInfo Snapshot(Room room) => new(room.RoomId, room.RoomOwner, room.RoomGuest);
}
