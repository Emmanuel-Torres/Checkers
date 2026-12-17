using checkers_api.Models.Responses;
using checkers_api.Models.GameModels;
using checkers_api.Models.Requests;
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

    public override async Task OnConnectedAsync()
    {
        _logger.LogDebug("[{location}]: Player {connectionId} connected to the server", nameof(CheckersHub), Context.ConnectionId);
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var room = _roomManager.Disconnect(Context.ConnectionId);
        if (room is not null && room.RecipientIds.Count > 0)
            await Clients.Clients(room.RecipientIds).SendRoomInfoAsync(room);
        await base.OnDisconnectedAsync(exception);
    }

    public Task CreateRoomAsync(string name, RoomOptions? options = null)
    {
        var player = new Player(Guid.NewGuid().ToString("N"), name);
        return SendSessionAsync(_roomManager.CreateRoom(player, options?.RoomId, Context.ConnectionId));
    }

    public Task JoinRoomAsync(string roomId, string name)
    {
        var player = new Player(Guid.NewGuid().ToString("N"), name);
        return SendSessionAsync(_roomManager.JoinRoom(roomId, player, Context.ConnectionId));
    }

    public async Task<bool> ResumeSessionAsync(string token)
    {
        var session = _roomManager.Resume(Context.ConnectionId, token);
        if (session is null)
            return false;

        await SendSessionAsync(session);
        if (session.PreviousConnectionId is { } old && old != Context.ConnectionId)
            await Clients.Client(old).SendPlayerDisconnectedAsync(session.Player, true);
        return true;
    }

    private async Task SendSessionAsync(PlayerSession session)
    {
        await Clients.Caller.SendSessionAsync(session);
        foreach (var recipient in session.Room.RecipientIds)
        {
            if (recipient != Context.ConnectionId)
                await Clients.Client(recipient).SendRoomInfoAsync(session.Room);
        }
    }

    public async Task StartGameAsync()
    {
        _logger.LogInformation("Starting Game");
        try
        {
            var gameInfo = _roomManager.StartGame(Context.ConnectionId);
            _logger.LogInformation("Created game for room {roomId}", gameInfo.RoomId);
            await Clients.Clients(gameInfo.RecipientIds).SendGameInfoAsync(gameInfo);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex.Message);
            // _logger.LogError("[{location}]: Could not start game for players {p1} and {p2}. Ex: {ex}", nameof(CheckersHub), p1.PlayerId, p2.PlayerId, ex);
        }
    }

    public async Task GetValidMovesAsync(Location source)
    {
        _logger.LogInformation("Getting valid moves for player {playerId}", Context.ConnectionId);
        try
        {
            var moves = _roomManager.GetValidMoves(Context.ConnectionId, source);
            await Clients.Client(Context.ConnectionId).SendValidMovesAsync(source, moves);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex.Message);
        }
    }

    public async Task MakeMoveAsync(IEnumerable<Move> moves)
    {
        _logger.LogInformation("Received move request from player {playerId}", Context.ConnectionId);
        try
        {
            var gameInfo = _roomManager.MakeMove(Context.ConnectionId, new MoveRequest(moves));
            await Clients.Clients(gameInfo.RecipientIds).SendGameInfoAsync(gameInfo);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex.Message);
            // _logger.LogError("[{location}]: Could not make move. Ex: {ex}", nameof(CheckersHub), ex);
            // await Clients.Client(Context.ConnectionId).SendMessageAsync("server", "Something went wrong when making your move");
        }
    }

    public async Task LeaveRoomAsync()
    {
        var departure = _roomManager.Leave(Context.ConnectionId);
        if (departure is null)
            return;

        await Clients.Caller.SendPlayerDisconnectedAsync(departure.Player, true);
        if (departure.RemainingConnectionId is { } connection)
            await Clients.Client(connection).SendPlayerDisconnectedAsync(departure.Player, false);
    }

    public async Task KickGuestPlayer()
    {
        try
        {
            var (roomInfo, kickedPlayer) = _roomManager.KickGuestPlayer(Context.ConnectionId);
            if (kickedPlayer is not null)
            {
                await Clients.Caller.SendRoomInfoAsync(roomInfo);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex.Message);
            // _logger.LogError("[{location}]: Could not make move. Ex: {ex}", nameof(CheckersHub), ex);
            // await Clients.Client(Context.ConnectionId).SendMessageAsync("server", "Something went wrong when making your move");
        }
    }
}
