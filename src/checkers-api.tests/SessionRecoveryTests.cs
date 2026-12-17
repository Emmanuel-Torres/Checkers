using checkers_api.Models.GameModels;
using checkers_api.Models.Requests;
using checkers_api.Models.Responses;
using checkers_api.Services;
using Microsoft.Extensions.Logging.Abstractions;
using NUnit.Framework;

namespace checkers_api.tests;

public class SessionRecoveryTests
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = DateTimeOffset.UnixEpoch;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private readonly Clock _clock = new();
    private RoomManager _rooms = null!;
    private PlayerSession _owner = null!;
    private PlayerSession _guest = null!;

    [SetUp]
    public void SetUp()
    {
        _rooms = new RoomManager(NullLogger<RoomManager>.Instance, new CodeGenerator(), _clock);
        _owner = _rooms.CreateRoom(new Player("host", "Host"), "ROOM1", "a");
        _guest = _rooms.JoinRoom("ROOM1", new Player("guest", "Guest"), "b");
    }

    [Test]
    public void ResumeRestoresSamePlayerBoardAndTurn()
    {
        _rooms.StartGame("a");
        _rooms.MakeMove("a", new MoveRequest([new Move(new Location(2, 0), new Location(3, 1))]));
        Assert.That(_rooms.Disconnect("b")!.IsPaused, Is.True);
        Assert.Throws<InvalidOperationException>(() => _rooms.GetValidMoves("a", new Location(3, 1)));
        _clock.Now = _clock.Now.AddSeconds(29);
        var restored = _rooms.Resume("c", _guest.Token)!;
        Assert.That(restored.Player, Is.SameAs(_guest.Player));
        Assert.That(restored.Room.IsPaused, Is.False);
        Assert.That(restored.Game!.NextPlayerTurn, Is.SameAs(_guest.Player));
        Assert.That(restored.Game.Board[3][1]?.OwnerId, Is.EqualTo("host"));
        Assert.That(_rooms.GetValidMoves("c", new Location(5, 1)), Is.Not.Empty);
        _clock.Now = _clock.Now.AddSeconds(10);
        Assert.That(_rooms.ExpireDisconnected(), Is.Empty);
    }

    [Test]
    public void RefreshCanPrecedeOldDisconnectWithoutLosingTheSeat()
    {
        var restored = _rooms.Resume("c", _owner.Token)!;
        Assert.That(restored.Game, Is.Null);
        Assert.That(_rooms.Disconnect("a"), Is.Null);
        Assert.That(_rooms.Leave("a"), Is.Null);
        Assert.Throws<InvalidOperationException>(() => _rooms.StartGame("a"));
        Assert.That(_rooms.StartGame("c").NextPlayerTurn, Is.SameAs(_owner.Player));
    }

    [Test]
    public void InvalidTokenOrOccupiedConnectionCannotClaimSeat()
    {
        Assert.That(_rooms.Resume("c", _owner.Player.PlayerId), Is.Null);
        Assert.That(_rooms.Resume("a", _guest.Token), Is.Null);
        Assert.That(_rooms.StartGame("a").NextPlayerTurn, Is.SameAs(_owner.Player));
    }

    [Test]
    public void PausedRoomRejectsMovesUntilBothPlayersResume()
    {
        _rooms.StartGame("a");
        _rooms.Disconnect("a");
        _rooms.Disconnect("b");
        Assert.That(_rooms.Resume("c", _owner.Token)!.Room.IsPaused, Is.True);
        var move = new MoveRequest([new Move(new Location(2, 0), new Location(3, 1))]);
        Assert.Throws<InvalidOperationException>(() => _rooms.MakeMove("c", move));
        Assert.That(_rooms.Resume("d", _guest.Token)!.Room.IsPaused, Is.False);
        Assert.That(_rooms.MakeMove("c", move).NextPlayerTurn, Is.SameAs(_guest.Player));
    }

    [Test]
    public void DeadlineIsEnforcedBeforeCleanupAndRoomExpiresOnce()
    {
        _rooms.Disconnect("a");
        _clock.Now = _clock.Now.AddSeconds(30);
        Assert.That(_rooms.Resume("c", _owner.Token), Is.Null);
        var departure = _rooms.ExpireDisconnected().Single();
        Assert.That(departure.RemainingConnectionId, Is.EqualTo("b"));
        Assert.That(_rooms.ExpireDisconnected(), Is.Empty);
        Assert.That(_rooms.GetRoomInfo("ROOM1"), Is.Null);
        Assert.That(_rooms.Resume("c", _guest.Token), Is.Null);
        Assert.That(_rooms.PlayerExists("host"), Is.False);
        Assert.That(_rooms.PlayerExists("guest"), Is.False);
    }

    [Test]
    public void TwoDisconnectedPlayersExpireTogether()
    {
        _rooms.Disconnect("a");
        _rooms.Disconnect("b");
        _clock.Now = _clock.Now.AddMinutes(1);
        Assert.That(_rooms.ExpireDisconnected().Single().RemainingConnectionId, Is.Null);
        Assert.That(_rooms.ExpireDisconnected(), Is.Empty);
    }

    [Test]
    public void LeaveWhileOpponentOfflineRevokesBothTokensImmediately()
    {
        _rooms.Disconnect("b");
        _rooms.Leave("a");
        Assert.That(_rooms.Resume("c", _guest.Token), Is.Null);
        Assert.That(_rooms.Resume("d", _owner.Token), Is.Null);
        _clock.Now = _clock.Now.AddMinutes(1);
        Assert.That(_rooms.ExpireDisconnected(), Is.Empty);
    }
}
