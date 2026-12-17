namespace checkers_api.Models.Responses;

public sealed record CommandResult(CommandError? ErrorCode = null)
{
    public bool Success => ErrorCode is null;
}
