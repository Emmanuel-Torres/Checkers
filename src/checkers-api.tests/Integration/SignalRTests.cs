using System.Text.Json;
using checkers_api.Hubs;
using checkers_api.Models.GameModels;
using checkers_api.Models.Responses;
using checkers_api.tests.Helpers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using NUnit.Framework;

namespace checkers_api.tests.Integration;

[Category("SignalR")]
public class SignalRTests
{
    private sealed class Clock : TimeProvider
    {
        private long _seconds;
        public override DateTimeOffset GetUtcNow() => DateTimeOffset.UnixEpoch.AddSeconds(Interlocked.Read(ref _seconds));
        public void Advance(long seconds) => Interlocked.Add(ref _seconds, seconds);
    }

    private sealed class Api : WebApplicationFactory<CheckersHub>
    {
        public Clock Clock { get; } = new();

        protected override void ConfigureWebHost(IWebHostBuilder builder) =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(Clock));
    }

    private Api _api = null!;
    private readonly List<SignalRPlayer> _clients = [];
    private SignalRPlayer _host = null!;
    private SignalRPlayer _guest = null!;

    [SetUp]
    public async Task StartAsync()
    {
        _api = new Api();
        _api.UseKestrel(0);
        _api.StartServer();
        _host = await ConnectAsync("Host");
        _guest = await ConnectAsync("Guest");
    }

    private async Task<SignalRPlayer> ConnectAsync(string name)
    {
        var client = new SignalRPlayer(_api.ClientOptions.BaseAddress, name);
        _clients.Add(client);
        await client.ConnectAsync();
        return client;
    }

    [TearDown]
    public async Task StopAsync()
    {
        try
        {
            await Task.WhenAll(_clients.Select(client => client.DisposeAsync().AsTask()));
        }
        finally
        {
            _clients.Clear();
            await _api.DisposeAsync();
        }
    }

    private async Task<(Session Host, Session Guest)> FillRoomAsync()
    {
        var host = await _host.CreateAsync();
        var guest = await _guest.JoinAsync(host.Room.RoomId);
        var update = await _host.NextAsync<RoomInfo>();
        Assert.That(update.RoomGuest?.PlayerId, Is.EqualTo(guest.Player.PlayerId));
        Assert.That(guest.Room.RoomOwner.PlayerId, Is.EqualTo(host.Player.PlayerId));
        Assert.That(guest.Token, Is.Not.Empty.And.Not.EqualTo(host.Token));
        return (host, guest);
    }

    private async Task<JsonElement> SameGameAsync()
    {
        var host = await _host.NextAsync<JsonElement>();
        var guest = await _guest.NextAsync<JsonElement>();
        Assert.That(JsonElement.DeepEquals(host, guest), Is.True, "Players received different game snapshots");
        return host;
    }

    [Test]
    public async Task MissingFullAndDuplicateMembershipAreRejectedWithoutChangingTheRoom()
    {
        var third = await ConnectAsync("Third");
        await third.RejectAsync("RoomNotFound", "JoinRoomAsync", "EMPTY", "Third");
        var (host, guest) = await FillRoomAsync();
        await third.RejectAsync("RoomFull", "JoinRoomAsync", host.Room.RoomId, "Third");
        await _guest.RejectAsync("AlreadyInRoom", "CreateRoomAsync", "Guest", null);
        await _guest.RejectAsync("HostOnly", "StartGameAsync");
        await _guest.RejectAsync("HostOnly", "KickGuestPlayer");
        await third.RejectAsync("NotInRoom", "StartGameAsync");
        await _host.AcceptAsync("StartGameAsync");
        var game = await SameGameAsync();
        Assert.That(game.GetProperty("roomId").GetString(), Is.EqualTo(host.Room.RoomId));
        Assert.That(game.GetProperty("nextPlayerTurn").GetProperty("playerId").GetString(), Is.EqualTo(host.Player.PlayerId));
        Assert.That(game.GetProperty("board")[5][1].GetProperty("ownerId").GetString(), Is.EqualTo(guest.Player.PlayerId));

        // The third client must see its own session next, never the other room's broadcasts.
        var other = await third.CreateAsync();
        Assert.That(other.Room.RoomId, Is.Not.EqualTo(host.Room.RoomId));
    }

    [Test]
    public async Task ConcurrentJoinsAdmitExactlyOneGuestAndOnlyTheWinnerReceivesTheGame()
    {
        var challenger = await ConnectAsync("Challenger");
        var host = await _host.CreateAsync();
        var id = host.Room.RoomId;
        await _host.RejectAsync("GuestRequired", "StartGameAsync");
        var results = await Task.WhenAll(
            _guest.InvokeAsync("JoinRoomAsync", id, "Guest"),
            challenger.InvokeAsync("JoinRoomAsync", id, "Challenger"));
        Assert.That(results, Is.EquivalentTo(new[] { new Reply(true, null), new Reply(false, "RoomFull") }));

        var winner = results[0].Success ? _guest : challenger;
        var loser = results[0].Success ? challenger : _guest;
        var admitted = await winner.NextAsync<Session>();
        var update = await _host.NextAsync<RoomInfo>();
        Assert.That(update.RoomGuest?.PlayerId, Is.EqualTo(admitted.Player.PlayerId));
        await _host.AcceptAsync("StartGameAsync");
        var game = await _host.NextAsync<JsonElement>();
        Assert.That(JsonElement.DeepEquals(game, await winner.NextAsync<JsonElement>()), Is.True);
        Assert.That(game.GetProperty("board")[5][1].GetProperty("ownerId").GetString(), Is.EqualTo(admitted.Player.PlayerId));
        await loser.RejectMoveAsync("NotInRoom", game, Array.Empty<Move>());
        await loser.CreateAsync();
    }

    [Test]
    public async Task InvalidTurnsDoNotBroadcastAndEachBoardIncludesTheNextPlayersMoves()
    {
        var (host, guest) = await FillRoomAsync();
        var source = new Location(2, 0);
        await _host.RejectAsync("GameNotStarted", "MakeMoveAsync", new { moves = Array.Empty<Move>() });
        await _host.AcceptAsync("StartGameAsync");
        var initial = await SameGameAsync();
        await _host.RejectAsync("GameInProgress", "StartGameAsync");
        await _guest.RejectMoveAsync("NotYourTurn", initial, Array.Empty<Move>());
        await _host.RejectMoveAsync("InvalidMove", initial,
            Parser.ParseMoveRequestsFromString("2,2>3,3>4,4").ToArray());

        var options = initial.GetProperty("validMoves").Deserialize<ValidMove[]>(JsonSerializerOptions.Web)!;
        Assert.That(options, Has.Length.EqualTo(7));
        Assert.That(options.All(m => m.MoveSequence.First().Source.row == 2), Is.True);
        var selected = options.Single(m => m.MoveSequence.First().Source == source);
        Assert.That(selected.Destination, Is.EqualTo(new Location(3, 1)));
        await _host.MoveAsync(initial, selected.MoveSequence.ToArray());
        var updated = await SameGameAsync();
        var replies = updated.GetProperty("validMoves").Deserialize<ValidMove[]>(JsonSerializerOptions.Web)!;
        Assert.That(replies, Has.Length.EqualTo(7));
        Assert.That(replies.All(m => m.MoveSequence.First().Source.row == 5), Is.True);
        var board = updated.GetProperty("board");
        Assert.That(board[2][0].ValueKind, Is.EqualTo(JsonValueKind.Null));
        Assert.That(board[3][1].GetProperty("ownerId").GetString(), Is.EqualTo(host.Player.PlayerId));
        Assert.That(board[3][1].GetProperty("state").GetString(), Is.EqualTo("Regular"));
        Assert.That(updated.GetProperty("nextPlayerTurn").GetProperty("playerId").GetString(), Is.EqualTo(guest.Player.PlayerId));
        for (int row = 0; row < 8; row++)
        for (int col = 0; col < 8; col++)
        {
            if ((row, col) is (2, 0) or (3, 1)) continue;
            Assert.That(JsonElement.DeepEquals(board[row][col], initial.GetProperty("board")[row][col]),
                Is.True, $"Unexpected change at {row},{col}");
        }
    }

    [Test]
    public async Task BothPlayersSeeOnlyTheForcedJumpAndTheServerRejectsSkippingIt()
    {
        await FillRoomAsync();
        await _host.AcceptAsync("StartGameAsync");
        await _host.MoveAsync(await SameGameAsync(), [new Move(new(2, 0), new(3, 1))]);
        await _guest.MoveAsync(await SameGameAsync(), [new Move(new(5, 3), new(4, 2))]);

        var current = await SameGameAsync();
        var options = current.GetProperty("validMoves").Deserialize<ValidMove[]>(JsonSerializerOptions.Web)!;
        Move[] jump = [new Move(new(3, 1), new(5, 3))];
        Assert.That(options.Single().MoveSequence, Is.EqualTo(jump));

        await _host.RejectMoveAsync("InvalidMove", current, new[] { new Move(new(2, 6), new(3, 7)) });
        await _host.MoveAsync(current, jump);
        var next = await SameGameAsync();
        Assert.That(next.GetProperty("revision").GetInt64(), Is.EqualTo(current.GetProperty("revision").GetInt64() + 1));
        Assert.That(next.GetProperty("board")[4][2].ValueKind, Is.EqualTo(JsonValueKind.Null));
    }

    [Test]
    public async Task GuestMustJumpFromC4EvenWhenA4CanSlide()
    {
        await FillRoomAsync();
        await _host.AcceptAsync("StartGameAsync");
        await _host.MoveAsync(await SameGameAsync(), [new Move(new(2, 4), new(3, 5))]);
        await _guest.MoveAsync(await SameGameAsync(), [new Move(new(5, 1), new(4, 0))]);
        await _host.MoveAsync(await SameGameAsync(), [new Move(new(2, 6), new(3, 7))]);
        await _guest.MoveAsync(await SameGameAsync(), [new Move(new(5, 3), new(4, 2))]);
        await _host.MoveAsync(await SameGameAsync(), [new Move(new(2, 2), new(3, 3))]);

        var current = await SameGameAsync();
        var options = current.GetProperty("validMoves").Deserialize<ValidMove[]>(JsonSerializerOptions.Web)!;
        Move[] jump = [new Move(new(4, 2), new(2, 4))];
        Assert.That(options.Single().MoveSequence, Is.EqualTo(jump));

        await _guest.RejectMoveAsync("InvalidMove", current, new[] { new Move(new(4, 0), new(3, 1)) });
        await _guest.MoveAsync(current, jump);
        var next = await SameGameAsync();
        Assert.That(next.GetProperty("board")[3][3].ValueKind, Is.EqualTo(JsonValueKind.Null));
    }

    [Test]
    public async Task StillLegalMoveFromTwoTurnsAgoIsRejectedAndOnlyCallerGetsCurrentBoard()
    {
        await FillRoomAsync();
        await _host.AcceptAsync("StartGameAsync");
        var opening = await SameGameAsync();
        Move[] delayed = [new Move(new(2, 0), new(3, 1))];
        await _host.MoveAsync(opening, [new Move(new(2, 6), new(3, 7))]);
        var second = await SameGameAsync();
        await _guest.MoveAsync(second, [new Move(new(5, 1), new(4, 0))]);
        var current = await SameGameAsync();

        var reply = await _host.InvokeAsync("MakeMoveAsync", SignalRPlayer.Submission(opening, delayed));
        Assert.That(reply.Success, Is.False);
        Assert.That(reply.ErrorCode, Is.EqualTo("StaleMove"));
        Assert.That(JsonElement.DeepEquals(reply.CurrentGame!.Value, current), Is.True);

        // Same path, now chosen on the current board. No intervening broadcasts or revisions.
        await _host.MoveAsync(current, delayed);
        var next = await SameGameAsync();
        Assert.That(next.GetProperty("revision").GetInt64(), Is.EqualTo(current.GetProperty("revision").GetInt64() + 1));
    }

    [Test]
    public async Task LobbyGuestCanLeaveAndBeReplacedWithoutClosingTheRoom()
    {
        var (host, guest) = await FillRoomAsync();
        await _guest.AcceptAsync("LeaveRoomAsync");
        Assert.That(await _guest.NextAsync<Ended>(), Is.EqualTo(new Ended(guest.Player.PlayerId, "Left")));
        var vacant = await _host.NextAsync<RoomInfo>();
        Assert.That(vacant.RoomGuest, Is.Null);
        Assert.That(vacant.RoomId, Is.EqualTo(host.Room.RoomId));
        await _guest.RejectAsync("SessionExpired", "ResumeSessionAsync", guest.Token);
        var replacement = await _guest.JoinAsync(vacant.RoomId);
        Assert.That(replacement.Player.PlayerId, Is.Not.EqualTo(guest.Player.PlayerId));
        Assert.That((await _host.NextAsync<RoomInfo>()).Revision, Is.GreaterThan(vacant.Revision));

        await _host.AcceptAsync("LeaveRoomAsync");
        Assert.That(await _host.NextAsync<Ended>(), Is.EqualTo(new Ended(host.Player.PlayerId, "Left")));
        Assert.That(await _guest.NextAsync<Ended>(), Is.EqualTo(new Ended(replacement.Player.PlayerId, "OpponentLeft")));
        await _guest.RejectAsync("RoomNotFound", "JoinRoomAsync", vacant.RoomId, "Guest");
    }

    [Test]
    public async Task KickRevokesGuestSessionAndHostCanStartWithANewGuest()
    {
        var (host, guest) = await FillRoomAsync();
        await _host.AcceptAsync("StartGameAsync");
        await SameGameAsync();
        await _host.AcceptAsync("KickGuestPlayer");
        Assert.That(await _guest.NextAsync<Ended>(), Is.EqualTo(new Ended(guest.Player.PlayerId, "Kicked")));
        Assert.That((await _host.NextAsync<RoomInfo>()).RoomGuest, Is.Null);
        await _guest.RejectAsync("SessionExpired", "ResumeSessionAsync", guest.Token);
        await _guest.RejectAsync("NotInRoom", "StartGameAsync");

        var next = await _guest.JoinAsync(host.Room.RoomId);
        Assert.That((await _host.NextAsync<RoomInfo>()).RoomGuest?.PlayerId, Is.EqualTo(next.Player.PlayerId));
        await _host.AcceptAsync("StartGameAsync");
        var game = await SameGameAsync();
        Assert.That(game.GetProperty("board")[5][1].GetProperty("ownerId").GetString(), Is.EqualTo(next.Player.PlayerId));
    }

    [Test]
    public async Task SimultaneousLeavesEndTheGameOnceAndReleaseBothConnections()
    {
        var (host, guest) = await FillRoomAsync();
        await _host.AcceptAsync("StartGameAsync");
        await SameGameAsync();
        var results = await Task.WhenAll(_host.InvokeAsync("LeaveRoomAsync"), _guest.InvokeAsync("LeaveRoomAsync"));
        Assert.That(results, Is.EquivalentTo(new[] { new Reply(true, null), new Reply(false, "NotInRoom") }));
        var hostEnd = await _host.NextAsync<Ended>();
        var guestEnd = await _guest.NextAsync<Ended>();
        Assert.That(hostEnd.PlayerId, Is.EqualTo(host.Player.PlayerId));
        Assert.That(guestEnd.PlayerId, Is.EqualTo(guest.Player.PlayerId));
        Assert.That(new[] { hostEnd.Reason, guestEnd.Reason }, Is.EquivalentTo(new[] { "Left", "OpponentLeft" }));
        await _host.RejectAsync("SessionExpired", "ResumeSessionAsync", host.Token);
        await _guest.RejectAsync("SessionExpired", "ResumeSessionAsync", guest.Token);
        await FillRoomAsync();
    }

    [Test]
    public async Task NewConnectionResumesSameBoardAndPlaysThePendingTurn()
    {
        var (host, guest) = await FillRoomAsync();
        await _host.AcceptAsync("StartGameAsync");
        var opening = await SameGameAsync();
        await _host.MoveAsync(opening, [new Move(new(2, 0), new(3, 1))]);
        var before = await SameGameAsync();

        await _guest.DisconnectAsync();
        Assert.That((await _host.NextAsync<RoomInfo>()).IsPaused, Is.True);
        await _host.RejectMoveAsync("RoomPaused", before, Array.Empty<Move>());
        _api.Clock.Advance(29);
        _guest = await ConnectAsync("Returning guest");
        await _guest.RejectAsync("SessionExpired", "ResumeSessionAsync", guest.Player.PlayerId);
        var restored = await _guest.ResumeAsync(guest.Token);
        Assert.That(restored.Player.PlayerId, Is.EqualTo(guest.Player.PlayerId));
        Assert.That(restored.Room.RoomOwner.PlayerId, Is.EqualTo(host.Player.PlayerId));
        Assert.That(JsonElement.DeepEquals(before, restored.Game!.Value), Is.True);
        Assert.That((await _host.NextAsync<RoomInfo>()).IsPaused, Is.False);

        _api.Clock.Advance(2);
        await _guest.MoveAsync(restored.Game.Value, [new Move(new(5, 1), new(4, 0))]);
        var after = await SameGameAsync();
        Assert.That(after.GetProperty("nextPlayerTurn").GetProperty("playerId").GetString(), Is.EqualTo(host.Player.PlayerId));
        Assert.That(after.GetProperty("board")[4][0].GetProperty("ownerId").GetString(), Is.EqualTo(guest.Player.PlayerId));
    }

    [Test]
    public async Task RefreshSupersedesOldConnectionAndLateDisconnectDoesNotPauseRoom()
    {
        var (host, _) = await FillRoomAsync();
        var old = _host;
        _host = await ConnectAsync("Refreshed host");
        var restored = await _host.ResumeAsync(host.Token);
        Assert.That(restored.Player.PlayerId, Is.EqualTo(host.Player.PlayerId));
        Assert.That(await old.NextAsync<Ended>(), Is.EqualTo(new Ended(host.Player.PlayerId, "Replaced")));
        Assert.That((await _guest.NextAsync<RoomInfo>()).IsPaused, Is.False);
        await old.RejectAsync("NotInRoom", "StartGameAsync");
        await old.DisconnectAsync();
        await _host.AcceptAsync("StartGameAsync");
        await SameGameAsync();
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task ExpiryWorkerFreesLobbySeatOrClosesStartedGame(bool started)
    {
        var (host, guest) = await FillRoomAsync();
        if (started)
        {
            await _host.AcceptAsync("StartGameAsync");
            await SameGameAsync();
        }

        await _guest.DisconnectAsync();
        Assert.That((await _host.NextAsync<RoomInfo>()).IsPaused, Is.True);
        _api.Clock.Advance(30);
        // Wait for the hosted worker's actual notification, never a guessed delay.
        if (started)
        {
            Assert.That(await _host.NextAsync<Ended>(), Is.EqualTo(new Ended(host.Player.PlayerId, "OpponentLeft")));
        }
        else
        {
            var waiting = await _host.NextAsync<RoomInfo>();
            Assert.That(waiting.IsPaused, Is.False);
            Assert.That(waiting.RoomGuest, Is.Null);
        }
        var late = await ConnectAsync("Late guest");
        await late.RejectAsync("SessionExpired", "ResumeSessionAsync", guest.Token);
        if (started)
            await late.RejectAsync("RoomNotFound", "JoinRoomAsync", host.Room.RoomId, "Late guest");
        else
            await late.JoinAsync(host.Room.RoomId);
    }

    [Test]
    public async Task MalformedInputsLeaveMembershipAndBoardUnchanged()
    {
        foreach (var name in new[] { " ", "bad\nname", new string('x', 21) })
            await _host.RejectAsync("InvalidName", "CreateRoomAsync", name, null);
        await _host.RejectAsync("InvalidRoomCode", "CreateRoomAsync", "Host", new { roomId = "ABCDE" });
        foreach (var code in new[] { "ABCD", "ABCDE1", "ABC!D", "中文123" })
            await _guest.RejectAsync("InvalidRoomCode", "JoinRoomAsync", code, "Guest");

        var host = await _host.CreateAsync();
        Assert.That(host.Room.RoomId, Does.Match("^[A-Z0-9]{5}$"));
        await _guest.JoinAsync(host.Room.RoomId.ToLowerInvariant());
        await _host.NextAsync<RoomInfo>();
        await _host.AcceptAsync("StartGameAsync");
        var before = await SameGameAsync();
        var legal = new Move(new(2, 0), new(3, 1));
        await _host.RejectMoveAsync("InvalidMove", before, new[] { new Move(new(-1, 0), legal.Destination) });
        await _host.RejectAsync("InvalidMove", "MakeMoveAsync", (object?)null);
        await _host.RejectAsync("InvalidMove", "MakeMoveAsync", new { moves = new[] { legal } });
        await _host.RejectMoveAsync("InvalidMove", before, null);
        await _host.RejectMoveAsync("InvalidMove", before, new Move?[] { null });
        await _host.RejectMoveAsync("InvalidMove", before, new[] {
            new { source = new { row = 2 }, destination = legal.Destination }
        });
        await _host.RejectMoveAsync("InvalidMove", before, Enumerable.Repeat(legal, 13).ToArray());
        await _host.RejectMoveAsync("InvalidMove", before, new[] {
            legal, new Move(new(3, 1), new(int.MaxValue, 0))
        });
        await _host.MoveAsync(before, [legal]);
        var after = await SameGameAsync();
        Assert.That(after.GetProperty("revision").GetInt64(), Is.EqualTo(before.GetProperty("revision").GetInt64() + 1));
    }

    [Test]
    public async Task CommandBudgetIsPerConnectionAndRecovers()
    {
        for (int i = 0; i < 40; i++)
            await _host.RejectAsync("NotInRoom", "StartGameAsync");
        await _host.RejectAsync("RateLimited", "CreateRoomAsync", "Host", null);
        var other = await _guest.CreateAsync();
        _api.Clock.Advance(5);
        await _host.JoinAsync(other.Room.RoomId);
    }

    [Test]
    public async Task ExcessNegotiationsAreLimitedButHealthAndExistingConnectionsStillWork()
    {
        using var client = new HttpClient { BaseAddress = _api.ClientOptions.BaseAddress };
        // Two clients negotiated during setup.
        for (int i = 2; i <= 60; i++)
        {
            using var response = await client.PostAsync("/hubs/checkers/negotiate?negotiateVersion=1", null);
            Assert.That((int)response.StatusCode, Is.EqualTo(i < 60 ? 200 : 429));
        }
        using var direct = await client.GetAsync("/hubs/checkers");
        Assert.That((int)direct.StatusCode, Is.EqualTo(429));
        for (int i = 0; i < 3; i++)
        {
            using var health = await client.GetAsync("/healthz");
            Assert.That(health.StatusCode, Is.EqualTo(System.Net.HttpStatusCode.OK));
            Assert.That(await health.Content.ReadAsStringAsync(), Is.EqualTo("ok"));
        }
        await _host.CreateAsync();
    }

    [Test]
    public async Task CompletedGameAllowsOnlyHostToStartAFreshRematch()
    {
        var (_, guest) = await FillRoomAsync();
        await _host.AcceptAsync("StartGameAsync");
        var initial = await SameGameAsync();

        var id = initial.GetProperty("gameId").GetString();
        Assert.That(id, Is.Not.Null.And.Not.Empty);
        var revision = initial.GetProperty("revision").GetInt64();

        var current = initial;
        // Fixed legal turns from the standard opening. The guest crowns on turn 12.
        string[] turns = [
            "2,2>3,1", "5,1>4,0", "2,6>3,5", "4,0>2,2", "1,1>3,3", "5,3>4,2",
            "3,3>5,1", "6,0>4,2", "0,2>1,1", "6,2>5,3", "2,0>3,1", "4,2>2,0>0,2",
            "1,5>2,6", "7,1>6,2", "0,0>1,1", "0,2>2,0", "3,5>4,6", "5,5>3,7>1,5",
            "0,4>2,6", "2,0>1,1", "1,3>2,2", "1,1>3,3>1,5>3,7", "0,6>1,5",
            "5,3>4,4", "1,5>2,6", "3,7>1,5", "1,7>2,6", "1,5>3,7"
        ];
        for (int i = 0; i < turns.Length; i++)
        {
            var mover = i % 2 == 0 ? _host : _guest;
            var expected = Parser.ParseMoveRequestsFromString(turns[i]).ToArray();
            var moves = current.GetProperty("validMoves").Deserialize<ValidMove[]>(JsonSerializerOptions.Web)!;
            var chosen = moves.Single(m => m.MoveSequence.SequenceEqual(expected));
            await mover.MoveAsync(current, chosen.MoveSequence.ToArray());
            var game = await SameGameAsync();
            current = game;
            Assert.That(game.GetProperty("gameId").GetString(), Is.EqualTo(id));
            Assert.That(game.GetProperty("revision").GetInt64(), Is.EqualTo(++revision));
            Assert.That(game.GetProperty("isGameOver").GetBoolean(), Is.EqualTo(i == turns.Length - 1), $"Turn {i + 1}");
            if (i == 11)
            {
                Assert.That(game.GetProperty("board")[0][2].GetProperty("state").GetString(), Is.EqualTo("King"));
                var last = game.GetProperty("lastMove");
                Assert.That(last.GetProperty("moveSequence")[1].GetProperty("destination").GetProperty("row").GetInt32(), Is.Zero);
                Assert.That(last.GetProperty("capturedPieces").GetArrayLength(), Is.EqualTo(2));
                Assert.That(last.GetProperty("capturedPieces")[0].GetProperty("state").GetString(), Is.EqualTo("Regular"));
            }
            if (i == turns.Length - 1)
                Assert.That(game.GetProperty("winner").GetProperty("playerId").GetString(), Is.EqualTo(guest.Player.PlayerId));
        }

        await _host.RejectMoveAsync("GameOver", current, Array.Empty<Move>());
        await _guest.RejectAsync("HostOnly", "StartGameAsync");
        await _host.AcceptAsync("StartGameAsync");
        var rematch = await SameGameAsync();
        Assert.That(rematch.GetProperty("gameId").GetString(), Is.Not.EqualTo(id));
        Assert.That(rematch.GetProperty("revision").GetInt64(), Is.GreaterThan(revision));
        Assert.That(JsonElement.DeepEquals(initial.GetProperty("board"), rematch.GetProperty("board")), Is.True);
        Assert.That(rematch.GetProperty("isGameOver").GetBoolean(), Is.False);
        Assert.That(rematch.GetProperty("winner").ValueKind, Is.EqualTo(JsonValueKind.Null));
        Assert.That(current.GetProperty("validMoves").GetArrayLength(), Is.Zero);
        Assert.That(JsonElement.DeepEquals(initial.GetProperty("validMoves"), rematch.GetProperty("validMoves")), Is.True);
        Assert.That(rematch.GetProperty("lastMove").ValueKind, Is.EqualTo(JsonValueKind.Null));
        Assert.That(rematch.GetProperty("roomId").GetString(), Is.EqualTo(guest.Room.RoomId));
        Move[] firstTurn = [new Move(new(2, 0), new(3, 1))];
        await _host.RejectMoveAsync("StaleMove", initial, firstTurn);
        // Even a matching revision cannot authorize the previous game ID.
        await _host.RejectAsync("StaleMove", "MakeMoveAsync", new
        {
            gameId = id, revision = rematch.GetProperty("revision").GetInt64(), moves = firstTurn
        });
        await _host.MoveAsync(rematch, firstTurn);
        await SameGameAsync();
    }
}
