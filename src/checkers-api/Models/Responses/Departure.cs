namespace checkers_api.Models.Responses;

public enum SessionEndReason { Left, OpponentLeft, Kicked, Replaced }

// Routing information captured under the room lock, never sent as a whole.
public sealed record Departure(string PlayerId, string? ConnectionId, string? RemainingPlayerId,
    string? RemainingConnectionId, RoomInfo? RemainingRoom, bool Kicked);
