using checkers_api.Models;
using checkers_api.Models.Responses;
using Microsoft.AspNetCore.SignalR;

namespace checkers_api.Hubs;

public sealed class CommandLimitFilter(TimeProvider clock) : IHubFilter
{
    private static readonly object Key = new();
    private static readonly TimeSpan Window = TimeSpan.FromSeconds(5);

    private sealed class Counter(DateTimeOffset start)
    {
        public DateTimeOffset Start { get; } = start;
        public int Count { get; set; }
    }

    public ValueTask<object?> InvokeMethodAsync(HubInvocationContext invocation,
        Func<HubInvocationContext, ValueTask<object?>> next)
    {
        // SignalR serializes commands per connection. Items disappear with the connection.
        var items = invocation.Context.Items;
        var now = clock.GetUtcNow();
        if (!items.TryGetValue(Key, out var value) || value is not Counter counter || now - counter.Start >= Window)
        {
            counter = new Counter(now);
            items[Key] = counter;
        }

        return ++counter.Count > 40
            ? ValueTask.FromResult<object?>(new CommandResult(CommandError.RateLimited))
            : next(invocation);
    }
}
