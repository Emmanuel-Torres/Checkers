using System.Runtime.CompilerServices;
using checkers_api.Models;
using checkers_api.Models.GameModels;
using checkers_api.Models.Requests;
using checkers_api.Models.Responses;
using checkers_api.Services;
using Microsoft.AspNetCore.SignalR;

namespace checkers_api.Hubs;

public class CheckersHub : Hub<ICheckersHub>
{
    private readonly ILogger<CheckersHub> _logger;
    private readonly IRoomManager _roomManager;

    public CheckersHub(ILogger<CheckersHub> logger, IRoomManager roomManager)
    {
        _logger = logger;
        _roomManager = roomManager;
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        try
        {
            var room = _roomManager.Disconnect(Context.ConnectionId);
            if (room is not null && room.RecipientIds.Count > 0)
                await Clients.Clients(room.RecipientIds).SendRoomInfoAsync(room);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to handle disconnect for {ConnectionId}", Context.ConnectionId);
        }
        finally
        {
            await base.OnDisconnectedAsync(exception);
        }
    }

    public Task<CommandResult> CreateRoomAsync(string name, RoomOptions? options = null) =>
        ExecuteAsync(() =>
        {
            if (options?.RoomId is not null)
                throw new CommandRejectedException(CommandError.InvalidRoomCode, "Room codes are server assigned");
            return _roomManager.CreateRoom(NewPlayer(name), connectionId: Context.ConnectionId);
        }, SendSessionAsync);

    public Task<CommandResult> JoinRoomAsync(string roomId, string name) =>
        ExecuteAsync(() =>
        {
            if (roomId is not { Length: 5 } || roomId.Any(c => !char.IsAsciiLetterOrDigit(c)))
                throw new CommandRejectedException(CommandError.InvalidRoomCode, "Expected five letters or digits");

            return _roomManager.JoinRoom(roomId.ToUpperInvariant(), NewPlayer(name), Context.ConnectionId);
        }, SendSessionAsync);

    public Task<CommandResult> ResumeSessionAsync(string token) =>
        ExecuteAsync(() => _roomManager.Resume(Context.ConnectionId, token)
            ?? throw new CommandRejectedException(CommandError.SessionExpired, "Session unavailable"),
            SendSessionAsync);

    public Task<CommandResult> StartGameAsync() =>
        ExecuteAsync(() => _roomManager.StartGame(Context.ConnectionId), SendGameAsync);

    public Task<CommandResult> GetValidMovesAsync(Location source) =>
        ExecuteAsync(() =>
        {
            if (source is null || source.row is < 0 or > 7 || source.column is < 0 or > 7)
                throw new CommandRejectedException(CommandError.InvalidMove, "Invalid board position");

            return _roomManager.GetValidMoves(Context.ConnectionId, source);
        }, moves => Clients.Caller.SendValidMovesAsync(source, moves));

    public Task<CommandResult> MakeMoveAsync(IEnumerable<Move> moves) =>
        ExecuteAsync(() => _roomManager.MakeMove(Context.ConnectionId, new MoveRequest(moves)), SendGameAsync);

    public Task<CommandResult> LeaveRoomAsync() =>
        ExecuteAsync(() => _roomManager.Leave(Context.ConnectionId)
            ?? throw new CommandRejectedException(CommandError.NotInRoom, "No room to leave"),
            Clients.NotifyDepartureAsync);

    public Task<CommandResult> KickGuestPlayer() =>
        ExecuteAsync(() => _roomManager.KickGuestPlayer(Context.ConnectionId), Clients.NotifyDepartureAsync);

    private static Player NewPlayer(string name)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Length > 20 || name.Any(char.IsControl))
            throw new CommandRejectedException(CommandError.InvalidName, "Invalid player name");
        return new Player(Guid.NewGuid().ToString("N"), name.Trim());
    }

    private Task SendGameAsync(GameInfo game) =>
        Clients.Clients(game.RecipientIds).SendGameInfoAsync(game);

    private async Task SendSessionAsync(PlayerSession session)
    {
        await Clients.Caller.SendSessionAsync(session);
        foreach (var recipient in session.Room.RecipientIds)
        {
            if (recipient != Context.ConnectionId)
                await Clients.Client(recipient).SendRoomInfoAsync(session.Room);
        }
        if (session.PreviousConnectionId is { } old && old != Context.ConnectionId)
            await Clients.Client(old).SendSessionEndedAsync(session.Player.PlayerId, SessionEndReason.Replaced);
    }

    private async Task<CommandResult> ExecuteAsync<T>(Func<T> execute, Func<T, Task> notify,
        [CallerMemberName] string command = "")
    {
        T result;
        try
        {
            result = execute();
        }
        catch (CommandRejectedException ex)
        {
            return new CommandResult(ex.Code);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Command {Command} failed for connection {ConnectionId}", command, Context.ConnectionId);
            return new CommandResult(CommandError.ServerError);
        }

        // The state change already happened. A failed broadcast must not prompt a replay.
        try
        {
            await notify(result);
            return new CommandResult();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Notification failed after {Command} for connection {ConnectionId}", command, Context.ConnectionId);
            return new CommandResult(CommandError.UpdateFailed);
        }
    }
}
