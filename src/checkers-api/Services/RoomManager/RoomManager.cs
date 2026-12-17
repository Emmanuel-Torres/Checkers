using System.Security.Cryptography;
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
        roomId ??= _codeGenerator.GenerateCode();
        connectionId ??= roomOwner.PlayerId;
        var room = new Room(roomId, roomOwner);
        lock (_gate)
        {
            if (_players.ContainsKey(roomOwner.PlayerId) || _connections.ContainsKey(connectionId))
                throw new InvalidOperationException("Cannot create room because player is already in a room");
            if (!_rooms.TryAdd(roomId, room))
                throw new InvalidOperationException("Cannot create room because room id already exists");

            return Register(new Seat(roomOwner, room, connectionId));
        }
    }

    public PlayerSession JoinRoom(string roomId, Player roomGuest, string? connectionId = null)
    {
        connectionId ??= roomGuest.PlayerId;
        lock (_gate)
        {
            if (_players.ContainsKey(roomGuest.PlayerId) || _connections.ContainsKey(connectionId))
                throw new InvalidOperationException("Cannot join room because player is already in a room");
            if (!_rooms.TryGetValue(roomId, out var room))
                throw new InvalidOperationException("Cannot complete action <Join Room> because room does not exist");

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
            if (Seats(seat.Room).Any(member => member.Deadline <= now))
                return null;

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
            var expired = _offline.Where(s => s.Deadline <= now).DistinctBy(s => s.Room).ToArray();
            return expired.Select(EndRoom).ToArray();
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
            return _connections.TryGetValue(connectionId, out var seat) ? EndRoom(seat) : null;
        }
    }

    private Departure EndRoom(Seat seat)
    {
        var other = Seats(seat.Room).FirstOrDefault(member => member != seat);
        Remove(seat.Room);
        return new Departure(seat.Player, other?.ConnectionId);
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

    public (RoomInfo roomInfo, Player? kickedPlayer) KickGuestPlayer(string connectionId)
    {
        lock (_gate)
        {
            var seat = ActiveSeat(connectionId);
            var room = seat.Room;
            var guest = room.RoomGuest;
            if (guest is not null)
            {
                room.KickGuestPlayer(seat.Player.PlayerId);
                Forget(_players[guest.PlayerId]);
            }
            return (Snapshot(room), guest);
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

    private Seat ActiveSeat(string connectionId)
    {
        if (!_connections.TryGetValue(connectionId, out var seat))
            throw new InvalidOperationException("Player is not in a room");
        EnsureOnline(seat.Room);
        return seat;
    }

    private void EnsureOnline(Room room)
    {
        if (Seats(room).Any(member => member.ConnectionId is null))
            throw new InvalidOperationException("Waiting for player to reconnect");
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
        RecipientIds = Connections(room),
        IsPaused = Seats(room).Any(member => member.ConnectionId is null)
    };

    private PlayerSession SessionFor(Seat seat) => new(seat.Token, seat.Player, Snapshot(seat.Room),
        seat.Room.Game is { } game ? new GameInfo(seat.Room.RoomId, game) : null);
}
