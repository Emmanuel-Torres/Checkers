using checkers_api.Models.GameModels;

namespace checkers_api.Models.Responses;

// Contains a bearer credential. Send only to the connection that owns the seat.
public sealed record PlayerSession(string Token, Player Player, RoomInfo Room, GameInfo? Game)
{
    internal string? PreviousConnectionId { get; init; }
}

public sealed record Departure(Player Player, string? RemainingConnectionId);
