using checkers_api.Models;
using checkers_api.Models.GameModels;
using checkers_api.Models.Requests;
using checkers_api.Services;
using Microsoft.Extensions.Logging.Abstractions;
using NUnit.Framework;

namespace checkers_api.tests;

public class RoomConcurrencyTests
{
    private static RoomManager CreateManager() =>
        new(NullLogger<RoomManager>.Instance, new CodeGenerator());

    private static readonly Player Host = new("host", "Host");
    private static readonly Player Guest = new("guest", "Guest");

    private sealed class CollidingCodes(int collisions) : ICodeGenerator
    {
        public int Attempts { get; private set; }
        public string GenerateCode() => ++Attempts <= collisions ? "ROOM1" : "ROOM2";
    }

    [TestCase(9)]
    [TestCase(10)]
    public void GeneratedCodesRetryWithoutOverwritingOrLeakingMembership(int collisions)
    {
        var codes = new CollidingCodes(collisions);
        var manager = new RoomManager(NullLogger<RoomManager>.Instance, codes);
        manager.CreateRoom(Host, "ROOM1");
        if (collisions == 10)
        {
            var error = Assert.Throws<CommandRejectedException>(() => manager.CreateRoom(Guest, connectionId: "socket"));
            Assert.That(error!.Code, Is.EqualTo(CommandError.RoomCodeTaken));
            Assert.That(manager.PlayerExists(Guest.PlayerId), Is.False);
            Assert.That(manager.GetRoomInfo("ROOM2"), Is.Null);
            manager.JoinRoom("ROOM1", Guest, "socket");
        }
        else
        {
            var created = manager.CreateRoom(Guest, connectionId: "socket");
            Assert.That(created.Room.RoomId, Is.EqualTo("ROOM2"));
            Assert.That(manager.GetRoomIdByPlayerId(Guest.PlayerId), Is.EqualTo("ROOM2"));
        }
        Assert.That(codes.Attempts, Is.EqualTo(10));
        Assert.That(manager.GetRoomInfo("ROOM1")!.RoomOwner, Is.SameAs(Host));
    }

    [Test]
    public async Task CompetingGuestsGetExactlyOneSeatAndNoStaleMappings()
    {
        var manager = CreateManager();
        var other = new Player("other", "Other");

        for (int i = 0; i < 100; i++)
        {
            manager.CreateRoom(Host, "ROOM1");
            var results = await Race(
                () => TryAction(() => manager.JoinRoom("ROOM1", Guest)),
                () => TryAction(() => manager.JoinRoom("ROOM1", other)));

            Assert.That(results.Count(success => success), Is.EqualTo(1));
            var winner = results[0] ? Guest : other;
            var loser = results[0] ? other : Guest;
            Assert.That(manager.GetRoomInfo("ROOM1")?.RoomGuest, Is.SameAs(winner));
            Assert.That(manager.GetRoomIdByPlayerId(winner.PlayerId), Is.EqualTo("ROOM1"));
            Assert.That(manager.PlayerExists(loser.PlayerId), Is.False);
            manager.RemoveRoom("ROOM1");
            Assert.That(manager.PlayerExists(winner.PlayerId), Is.False);
        }
    }

    [Test]
    public async Task SameGuestCannotClaimTwoRooms()
    {
        var manager = CreateManager();
        manager.CreateRoom(Host, "ROOM1");
        manager.CreateRoom(new Player("other", "Other"), "ROOM2");
        var results = await Race(
            () => TryAction(() => manager.JoinRoom("ROOM1", Guest)),
            () => TryAction(() => manager.JoinRoom("ROOM2", Guest)));

        Assert.That(results.Count(success => success), Is.EqualTo(1));
        Assert.That(manager.GetRoomIdByPlayerId(Guest.PlayerId), Is.EqualTo(results[0] ? "ROOM1" : "ROOM2"));
        Assert.That(manager.GetRoomInfo("ROOM1")!.RoomGuest, Is.EqualTo(results[0] ? Guest : null));
        Assert.That(manager.GetRoomInfo("ROOM2")!.RoomGuest, Is.EqualTo(results[1] ? Guest : null));
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task ConcurrentDeparturesCloseTheRoomOnce(bool started)
    {
        var manager = CreateManager();
        manager.CreateRoom(Host, "ROOM1");
        manager.JoinRoom("ROOM1", Guest);
        if (started)
            manager.StartGame(Host.PlayerId);

        var removals = await Race(
            () => manager.Leave(Host.PlayerId),
            () => manager.Leave(Guest.PlayerId));

        // A lobby guest may vacate their seat just before the host closes the room.
        Assert.That(removals.Count(result => result is { RemainingRoom: null }), Is.EqualTo(1));
        if (started)
            Assert.That(removals.Count(result => result is not null), Is.EqualTo(1));
        Assert.That(manager.GetRoomInfo("ROOM1"), Is.Null);
        Assert.That(manager.PlayerExists(Host.PlayerId), Is.False);
        Assert.That(manager.PlayerExists(Guest.PlayerId), Is.False);
    }

    [Test]
    public async Task GuestLeaveRacingKickFreesOnlyOneSeat()
    {
        var manager = CreateManager();
        manager.CreateRoom(Host, "ROOM1");
        var guest = manager.JoinRoom("ROOM1", Guest);
        var results = await Race(
            () => manager.Leave(Guest.PlayerId) is not null,
            () => TryAction(() => manager.KickGuestPlayer(Host.PlayerId)));

        Assert.That(results.Count(changed => changed), Is.EqualTo(1));
        Assert.That(manager.GetRoomInfo("ROOM1")!.RoomGuest, Is.Null);
        Assert.That(manager.Resume("new", guest.Token), Is.Null);
        Assert.That(manager.Disconnect(Guest.PlayerId), Is.Null);
        Assert.That(manager.GetRoomIdByPlayerId(Host.PlayerId), Is.EqualTo("ROOM1"));
    }

    [Test]
    public async Task DuplicateMovesCommitOnceAndLeavePreviousUpdateUnchanged()
    {
        var manager = CreateManager();
        manager.CreateRoom(Host, "ROOM1");
        manager.JoinRoom("ROOM1", Guest);
        var initial = manager.StartGame(Host.PlayerId);
        var request = new MoveRequest(initial.GameId, initial.Revision, [new Move(new Location(2, 0), new Location(3, 1))]);
        bool MoveOnce() => TryAction(() => manager.MakeMove(Host.PlayerId, request));

        var results = await Race(MoveOnce, MoveOnce);
        Assert.That(results.Count(success => success), Is.EqualTo(1));
        Assert.That(initial.Board[2][0]?.OwnerId, Is.EqualTo(Host.PlayerId));
        Assert.That(initial.Board[3][1], Is.Null);
        Assert.That(initial.ValidMoves.All(m => m.MoveSequence.First().Source.row == 2), Is.True);
        var stale = Assert.Throws<CommandRejectedException>(() => manager.MakeMove(Host.PlayerId, request))!;
        Assert.That(stale.CurrentGame!.ValidMoves.Any(m => m.MoveSequence.First().Source == new Location(5, 1)), Is.True);
    }

    private static bool TryAction(Action action)
    {
        try
        {
            action();
            return true;
        }
        catch (CommandRejectedException)
        {
            return false;
        }
    }

    private static async Task<T[]> Race<T>(Func<T> first, Func<T> second)
    {
        using var start = new Barrier(2);
        Task<T> Run(Func<T> action) => Task.Run(() =>
        {
            if (!start.SignalAndWait(TimeSpan.FromSeconds(5)))
                throw new TimeoutException("Timed out waiting for both callers");
            return action();
        });
        return await Task.WhenAll(Run(first), Run(second));
    }
}
