using checkers_api.Models.GameModels;
using checkers_api.Models.Requests;
using checkers_api.Models.Responses;

namespace checkers_api.Models.GameLogic;

public class Room
{
    private readonly string _roomId;
    private readonly Player _roomOwner;
    private Player? _roomGuest;
    private Game? _game;
    private long _snapshotRevision;

    public Room(string roomId, Player roomOwner)
    {
        _roomId = roomId;
        _roomOwner = roomOwner;
    }

    public string RoomId => _roomId;
    public Player RoomOwner => _roomOwner;
    public Player? RoomGuest => _roomGuest;
    public Game? Game => _game;

    internal long GameRevision { get; private set; }
    internal long NextSnapshotRevision() => ++_snapshotRevision;

    public void JoinRoom(Player guestPlayer)
    {
        if (guestPlayer.PlayerId == _roomOwner.PlayerId)
        {
            throw new CommandRejectedException(CommandError.AlreadyInRoom, "Cannot join room because you are already in the room");
        }

        if (_roomGuest is not null)
        {
            throw new CommandRejectedException(CommandError.RoomFull, "Cannot join room because it is already full");
        }

        _roomGuest = guestPlayer;
    }

    public GameInfo StartGame(string requestorId)
    {
        if (_roomGuest is null)
        {
            throw new CommandRejectedException(CommandError.GuestRequired, "Cannot start a game with only one player");
        }

        if (requestorId != _roomOwner.PlayerId)
        {
            throw new CommandRejectedException(CommandError.HostOnly, "Room guest cannot start a game");
        }

        if (_game is not null && _game.Winner is null)
        {
            throw new CommandRejectedException(CommandError.GameInProgress, "Cannot start a new game while one is already ongoing");
        }

        _game = new Game(Guid.NewGuid().ToString("N"), _roomOwner, _roomGuest);
        GameRevision = NextSnapshotRevision();
        return new GameInfo(_roomId, _game, GameRevision);
    }

    public MoveOptions GetValidMoves(string playerId, Location source)
    {
        if (_game is null)
        {
            throw new CommandRejectedException(CommandError.GameNotStarted, "Cannot get valid moves because a game has not started");
        }

        if (playerId != _roomOwner.PlayerId && playerId != _roomGuest?.PlayerId)
        {
            throw new CommandRejectedException(CommandError.NotInRoom, "Cannot get valid moves because player is not in this room");
        }

        return new MoveOptions(_game.Id, GameRevision, source, _game.GetMoveOptions(playerId, source).ToArray());
    }

    public GameInfo MakeMove(string playerId, MoveRequest request)
    {
        if (_game is null)
        {
            throw new CommandRejectedException(CommandError.GameNotStarted, "Cannot make move because a game has not started");
        }

        if (playerId != _roomOwner.PlayerId && playerId != _roomGuest?.PlayerId)
        {
            throw new CommandRejectedException(CommandError.NotInRoom, "Cannot make move because player is not in this room");
        }

        // The manager holds the room lock through this check and the entire turn.
        if (request is null || string.IsNullOrEmpty(request.GameId) || request.Revision <= 0)
            throw new CommandRejectedException(CommandError.InvalidMove, "Missing board version");
        if (request.GameId != _game.Id || request.Revision != GameRevision)
            throw new CommandRejectedException(CommandError.StaleMove, "The board has changed")
            {
                CurrentGame = new GameInfo(_roomId, _game, GameRevision)
            };

        _game.MakeMove(playerId, request.Moves);
        GameRevision = NextSnapshotRevision();
        return new GameInfo(_roomId, _game, GameRevision);
    }

    public void KickGuestPlayer(string requestorId)
    {
        if (requestorId != _roomOwner.PlayerId)
        {
            throw new CommandRejectedException(CommandError.HostOnly, "Only room owner can kick guest player from room");
        }

        RemoveGuest();
    }

    internal void RemoveGuest()
    {
        _roomGuest = null;
        _game = null;
    }
}