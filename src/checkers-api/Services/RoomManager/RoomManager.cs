using System.Security.Cryptography;
using checkers_api.Models;
using checkers_api.Models.GameLogic;
using checkers_api.Models.GameModels;
using checkers_api.Models.Requests;
using checkers_api.Models.Responses;

namespace checkers_api.Services;

public class RoomManager : IRoomManager
{
    private sealed class Seat(Player player, Room room, string connectionId)
    {
        public Player Player { get; } = player;
        public Room Room { get; } = room;
        public string Token { get; } = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        public string? ConnectionId { get; set; } = connectionId;
        public DateTimeOffset? Deadline { get; set; }
    }

    private static readonly TimeSpan GracePeriod = TimeSpan.FromSeconds(30);
    private readonly TimeProvider _clock;
    private readonly ILogger<RoomManager> _logger;
    private readonly ICodeGenerator _codeGenerator;

    // Every index and the mutable rooms share one lock. Only snapshots leave the manager.
    private readonly Lock _gate = new();
    private readonly Dictionary<string, Room> _rooms = new();
    private readonly Dictionary<string, Seat> _players = new();
    private readonly Dictionary<string, Seat> _connections = new();
    private readonly Dictionary<string, Seat> _tokens = new();
    private readonly HashSet<Seat> _offline = new();

    public RoomManager(ILogger<RoomManager> logger, ICodeGenerator codeGenerator, TimeProvider? clock = null)
    {
        _logger = logger;
        _codeGenerator = codeGenerator;
        _clock = clock ?? TimeProvider.System;
    }

    public PlayerSession CreateRoom(Player roomOwner, string? roomId = null, string? connectionId = null)
    {
        connectionId ??= roomOwner.PlayerId;
        lock (_gate)
        {
            if (_players.ContainsKey(roomOwner.PlayerId) || _connections.ContainsKey(connectionId))
                throw new CommandRejectedException(CommandError.AlreadyInRoom, "Cannot create room because player is already in a room");
            // Explicit IDs are for internal callers only. Reserve before creating any seat indexes.
            const int maxAttempts = 10;
            for (var attempt = 0; attempt < maxAttempts; attempt++)
            {
                var code = roomId ?? _codeGenerator.GenerateCode();
                var room = new Room(code, roomOwner);
                if (_rooms.TryAdd(code, room))
                    return Register(new Seat(roomOwner, room, connectionId));
                if (roomId is not null)
                    throw new CommandRejectedException(CommandError.RoomCodeTaken, "Cannot create room because room id already exists");
            }
            throw new CommandRejectedException(CommandError.RoomCodeTaken, "No available room code");
        }
    }

    public PlayerSession JoinRoom(string roomId, Player roomGuest, string? connectionId = null)
    {
        connectionId ??= roomGuest.PlayerId;
        lock (_gate)
        {
            if (_players.ContainsKey(roomGuest.PlayerId) || _connections.ContainsKey(connectionId))
                throw new CommandRejectedException(CommandError.AlreadyInRoom, "Cannot join room because player is already in a room");
            if (!_rooms.TryGetValue(roomId, out var room))
                throw new CommandRejectedException(CommandError.RoomNotFound, "Cannot complete action <Join Room> because room does not exist");

            EnsureOnline(room);
            room.JoinRoom(roomGuest);
            return Register(new Seat(roomGuest, room, connectionId));
        }
    }

    private PlayerSession Register(Seat seat)
    {
        _players.Add(seat.Player.PlayerId, seat);
        _connections.Add(seat.ConnectionId!, seat);
        _tokens.Add(seat.Token, seat);
        return SessionFor(seat);
    }

    public RoomInfo? Disconnect(string connectionId)
    {
        lock (_gate)
        {
            if (!_connections.Remove(connectionId, out var seat))
                return null;

            seat.ConnectionId = null;
            seat.Deadline = _clock.GetUtcNow() + GracePeriod;
            _offline.Add(seat);
            return Snapshot(seat.Room);
        }
    }

    public PlayerSession? Resume(string connectionId, string token)
    {
        lock (_gate)
        {
            if (string.IsNullOrEmpty(token) || !_tokens.TryGetValue(token, out var seat))
                return null;
            if (_connections.TryGetValue(connectionId, out var current) && current != seat)
                return null;

            var now = _clock.GetUtcNow();
            if (seat.Deadline <= now)
                return null;

            // The host may return between the guest deadline and the next expiry sweep.
            var expired = Seats(seat.Room).FirstOrDefault(member => member.Deadline <= now);
            if (expired is not null)
            {
                if (!IsLobbyGuest(expired))
                    return null;
                Depart(expired);
            }

            // A refresh can reconnect before the server observes the old socket closing.
            var previous = seat.ConnectionId;
            if (previous is not null)
                _connections.Remove(previous);
            _offline.Remove(seat);
            seat.Deadline = null;
            seat.ConnectionId = connectionId;
            _connections.Add(connectionId, seat);
            return SessionFor(seat) with { PreviousConnectionId = previous };
        }
    }

    public IReadOnlyList<Departure> ExpireDisconnected()
    {
        lock (_gate)
        {
            if (_offline.Count == 0)
                return [];

            var now = _clock.GetUtcNow();
            // If both seats expired, close once through the host, regardless of disconnect order.
            var expired = _offline.Where(s => s.Deadline <= now)
                .GroupBy(s => s.Room)
                .Select(group => group.FirstOrDefault(s => s.Player == group.Key.RoomOwner) ?? group.First())
                .ToArray();
            return expired.Select(seat => Depart(seat)).ToArray();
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

    public Departure? Leave(string connectionId)
    {
        lock (_gate)
        {
            return _connections.TryGetValue(connectionId, out var seat) ? Depart(seat) : null;
        }
    }

    private static bool IsLobbyGuest(Seat seat) =>
        seat.Room.Game is null && seat.Player == seat.Room.RoomGuest;

    private Departure Depart(Seat seat, string? kickedBy = null)
    {
        var room = seat.Room;
        var other = Seats(room).FirstOrDefault(member => member != seat);
        RoomInfo? remainingRoom = null;
        if (kickedBy is not null || IsLobbyGuest(seat))
        {
            if (kickedBy is not null)
                room.KickGuestPlayer(kickedBy);
            else
                room.RemoveGuest();
            Forget(seat);
            remainingRoom = Snapshot(room);
        }
        else
        {
            Remove(room);
        }

        return new Departure(seat.Player.PlayerId, seat.ConnectionId, other?.Player.PlayerId,
            other?.ConnectionId, remainingRoom, kickedBy is not null);
    }

    private RoomInfo Remove(Room room)
    {
        var snapshot = Snapshot(room);
        _rooms.Remove(room.RoomId);
        foreach (var seat in Seats(room))
            Forget(seat);
        return snapshot;
    }

    private void Forget(Seat seat)
    {
        _players.Remove(seat.Player.PlayerId);
        _tokens.Remove(seat.Token);
        _offline.Remove(seat);
        if (seat.ConnectionId is { } connection)
            _connections.Remove(connection);
    }

    public GameInfo StartGame(string connectionId)
    {
        lock (_gate)
        {
            var seat = ActiveSeat(connectionId);
            var game = seat.Room.StartGame(seat.Player.PlayerId);
            game.RecipientIds = Connections(seat.Room);
            return game;
        }
    }

    public IEnumerable<ValidMove> GetValidMoves(string connectionId, Location source)
    {
        lock (_gate)
        {
            var seat = ActiveSeat(connectionId);
            return seat.Room.GetValidMoves(seat.Player.PlayerId, source).ToArray();
        }
    }

    public GameInfo MakeMove(string connectionId, MoveRequest request)
    {
        lock (_gate)
        {
            var seat = ActiveSeat(connectionId);
            var game = seat.Room.MakeMove(seat.Player.PlayerId, request);
            game.RecipientIds = Connections(seat.Room);
            return game;
        }
    }

    public Departure KickGuestPlayer(string connectionId)
    {
        lock (_gate)
        {
            var seat = ConnectedSeat(connectionId);
            if (seat.Room.RoomGuest is not { } guest)
                throw new CommandRejectedException(CommandError.GuestRequired, "No guest to remove");

            return Depart(_players[guest.PlayerId], kickedBy: seat.Player.PlayerId);
        }
    }

    public RoomInfo? GetRoomInfo(string roomId)
    {
        lock (_gate)
            return _rooms.TryGetValue(roomId, out var room) ? Snapshot(room) : null;
    }

    public bool PlayerExists(string playerId)
    {
        lock (_gate)
            return _players.ContainsKey(playerId);
    }

    public string? GetRoomIdByPlayerId(string playerId)
    {
        lock (_gate)
            return _players.GetValueOrDefault(playerId)?.Room.RoomId;
    }

    private Seat ConnectedSeat(string connectionId) =>
        _connections.TryGetValue(connectionId, out var seat) ? seat
            : throw new CommandRejectedException(CommandError.NotInRoom, "Player is not in a room");

    private Seat ActiveSeat(string connectionId)
    {
        var seat = ConnectedSeat(connectionId);
        EnsureOnline(seat.Room);
        return seat;
    }

    private void EnsureOnline(Room room)
    {
        if (Seats(room).Any(member => member.ConnectionId is null))
            throw new CommandRejectedException(CommandError.RoomPaused, "Waiting for player to reconnect");
    }

    private IEnumerable<Seat> Seats(Room room)
    {
        yield return _players[room.RoomOwner.PlayerId];
        if (room.RoomGuest is { } guest)
            yield return _players[guest.PlayerId];
    }

    private string[] Connections(Room room) =>
        Seats(room).Select(member => member.ConnectionId).OfType<string>().ToArray();

    private RoomInfo Snapshot(Room room) => new(room.RoomId, room.RoomOwner, room.RoomGuest)
    {
        Revision = room.NextSnapshotRevision(),
        RecipientIds = Connections(room),
        IsPaused = Seats(room).Any(member => member.ConnectionId is null)
    };

    private PlayerSession SessionFor(Seat seat) => new(seat.Token, seat.Player, Snapshot(seat.Room),
        seat.Room.Game is { } game ? new GameInfo(seat.Room.RoomId, game, seat.Room.GameRevision) : null);
}
