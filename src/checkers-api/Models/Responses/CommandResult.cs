using System.Text.Json.Serialization;

namespace checkers_api.Models.Responses;

public sealed record CommandResult(CommandError? ErrorCode = null)
{
    public bool Success => ErrorCode is null;

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public GameInfo? CurrentGame { get; init; }
}
