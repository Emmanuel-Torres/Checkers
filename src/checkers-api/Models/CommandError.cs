using checkers_api.Models.Responses;

namespace checkers_api.Models;

// These names are serialized by the SignalR JSON protocol. Keep them stable.
public enum CommandError
{
    RoomNotFound,
    RoomFull,
    RoomCodeTaken,
    AlreadyInRoom,
    NotInRoom,
    RoomPaused,
    GuestRequired,
    HostOnly,
    GameInProgress,
    GameNotStarted,
    GameOver,
    NotYourTurn,
    InvalidMove,
    StaleMove,
    InvalidName,
    InvalidRoomCode,
    RateLimited,
    SessionExpired,
    UpdateFailed,
    ServerError
}

public sealed class CommandRejectedException(CommandError code, string message)
    : InvalidOperationException(message)
{
    public CommandError Code { get; } = code;
    public GameInfo? CurrentGame { get; init; }
}
