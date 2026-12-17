using checkers_api.Models.GameModels;

namespace checkers_api.Models.Requests;

public sealed record MoveRequest(string GameId, long Revision, IEnumerable<Move> Moves);
