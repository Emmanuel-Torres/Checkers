using checkers_api.Models.GameModels;

namespace checkers_api.Models.Responses;

public sealed record MoveOptions(string GameId, long Revision, Location Source, ValidMove[] Choices);
