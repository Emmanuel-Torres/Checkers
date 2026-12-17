using System.Text.Json;
using System.Threading.Channels;
using checkers_api.Models.GameModels;
using checkers_api.Models.Responses;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using NUnit.Framework;

namespace checkers_api.tests.Integration;

// Model the JSON received by a client, including the string values of error codes and reasons.
internal sealed record Reply(bool Success, string? ErrorCode, JsonElement? CurrentGame = null);
internal sealed record Session(string Token, Player Player, RoomInfo Room, JsonElement? Game);
internal sealed record Ended(string PlayerId, string Reason);

internal sealed class SignalRPlayer : IAsyncDisposable
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);
    private readonly HubConnection _connection;
    private readonly Channel<object> _events = Channel.CreateUnbounded<object>();
    private readonly string _name;

    public SignalRPlayer(Uri address, string name)
    {
        _name = name;
        _connection = new HubConnectionBuilder()
            .WithUrl(new Uri(address, "/hubs/checkers"), options => options.Transports = HttpTransportType.WebSockets)
            .Build();

        // A single queue makes duplicate events or events sent to the wrong client observable.
        _connection.On<Session>("SendSessionAsync", Enqueue);
        _connection.On<RoomInfo>("SendRoomInfoAsync", Enqueue);
        _connection.On<JsonElement>("SendGameInfoAsync", game => Enqueue(game));
        _connection.On<MoveOptions>("SendValidMovesAsync", Enqueue);
        _connection.On<string, string>("SendSessionEndedAsync", (id, reason) => Enqueue(new Ended(id, reason)));
        _connection.Closed += error =>
        {
            _events.Writer.TryComplete(error);
            return Task.CompletedTask;
        };
    }

    private void Enqueue(object message) => _events.Writer.TryWrite(message);

    public async Task ConnectAsync()
    {
        using var timeout = new CancellationTokenSource(Timeout);
        await _connection.StartAsync(timeout.Token);
    }

    public async Task<T> NextAsync<T>()
    {
        using var timeout = new CancellationTokenSource(Timeout);
        try
        {
            var message = await _events.Reader.ReadAsync(timeout.Token);
            Assert.That(message.GetType(), Is.EqualTo(typeof(T)), $"Unexpected event for {_name}");
            return (T)message;
        }
        catch (OperationCanceledException)
        {
            throw new TimeoutException($"{_name} did not receive {typeof(T).Name} within {Timeout}.");
        }
    }

    public async Task<Reply> InvokeAsync(string method, params object?[] args)
    {
        using var timeout = new CancellationTokenSource(Timeout);
        return await _connection.InvokeCoreAsync<Reply>(method, args, timeout.Token);
    }

    public async Task AcceptAsync(string method, params object?[] args)
    {
        var reply = await InvokeAsync(method, args);
        Assert.That(reply, Is.EqualTo(new Reply(true, null)), $"{_name} calling {method}");
    }

    public async Task RejectAsync(string code, string method, params object?[] args)
    {
        var reply = await InvokeAsync(method, args);
        Assert.That(reply.Success, Is.False, $"{_name} calling {method}");
        Assert.That(reply.ErrorCode, Is.EqualTo(code));
        Assert.That(reply.CurrentGame.HasValue, Is.EqualTo(code == "StaleMove"));
    }

    public async Task<Session> CreateAsync()
    {
        await AcceptAsync("CreateRoomAsync", _name, null);
        return await NextAsync<Session>();
    }

    public async Task<Session> JoinAsync(string roomId)
    {
        await AcceptAsync("JoinRoomAsync", roomId, _name);
        return await NextAsync<Session>();
    }

    public async Task<Session> ResumeAsync(string token)
    {
        await AcceptAsync("ResumeSessionAsync", token);
        return await NextAsync<Session>();
    }

    public static object Submission(JsonElement game, object? moves) => new
    {
        gameId = game.GetProperty("gameId").GetString(),
        revision = game.GetProperty("revision").GetInt64(),
        moves
    };

    public Task MoveAsync(JsonElement game, Move[] moves) => AcceptAsync("MakeMoveAsync", Submission(game, moves));

    public Task RejectMoveAsync(string code, JsonElement game, object? moves) =>
        RejectAsync(code, "MakeMoveAsync", Submission(game, moves));

    public Task DisconnectAsync() => _connection.StopAsync().WaitAsync(Timeout);
    public ValueTask DisposeAsync() => _connection.DisposeAsync();
}
