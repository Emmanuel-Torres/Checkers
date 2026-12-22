using checkers_api.Models;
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
        var initial = _rooms.StartGame("a");
        _rooms.MakeMove("a", new MoveRequest(initial.GameId, initial.Revision, [new Move(new Location(2, 0), new Location(3, 1))]));
        Assert.That(_rooms.Disconnect("b")!.IsPaused, Is.True);
        Assert.Throws<CommandRejectedException>(() => _rooms.MakeMove("a", new MoveRequest(initial.GameId, initial.Revision, [])));
        _clock.Now = _clock.Now.AddSeconds(29);
        var restored = _rooms.Resume("c", _guest.Token)!;
        Assert.That(restored.Player, Is.SameAs(_guest.Player));
        Assert.That(restored.Room.IsPaused, Is.False);
        Assert.That(restored.Game!.NextPlayerTurn, Is.SameAs(_guest.Player));
        Assert.That(restored.Game.Board[3][1]?.OwnerId, Is.EqualTo("host"));
        Assert.That(restored.Game.LastMove!.MoveSequence.Single(), Is.EqualTo(new Move(new(2, 0), new(3, 1))));
        Assert.That(restored.Game.LastMove.CapturedPieces, Is.Empty);
        Assert.That(restored.Game.ValidMoves.Any(m => m.MoveSequence.First().Source == new Location(5, 1)), Is.True);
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
        Assert.Throws<CommandRejectedException>(() => _rooms.StartGame("a"));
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
        var initial = _rooms.StartGame("a");
        _rooms.Disconnect("a");
        _rooms.Disconnect("b");
        Assert.That(_rooms.Resume("c", _owner.Token)!.Room.IsPaused, Is.True);
        var move = new MoveRequest(initial.GameId, initial.Revision, [new Move(new Location(2, 0), new Location(3, 1))]);
        Assert.Throws<CommandRejectedException>(() => _rooms.MakeMove("c", move));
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

    [TestCase("a", "b")]
    [TestCase("b", "a")]
    public void TwoDisconnectedPlayersExpireTogether(string first, string second)
    {
        _rooms.Disconnect(first);
        _rooms.Disconnect(second);
        _clock.Now = _clock.Now.AddMinutes(1);
        Assert.That(_rooms.ExpireDisconnected().Single().RemainingConnectionId, Is.Null);
        Assert.That(_rooms.GetRoomInfo("ROOM1"), Is.Null);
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

    [TestCase(false)]
    [TestCase(true)]
    public void LobbyGuestDepartureKeepsHostAndFreesSeat(bool timeout)
    {
        Departure departure;
        if (timeout)
        {
            _rooms.Disconnect("b");
            _clock.Now = _clock.Now.AddSeconds(30);
            departure = _rooms.ExpireDisconnected().Single();
            Assert.That(departure.ConnectionId, Is.Null);
        }
        else
        {
            departure = _rooms.Leave("b")!;
            Assert.That(departure.ConnectionId, Is.EqualTo("b"));
        }

        Assert.That(departure.RemainingRoom!.RoomGuest, Is.Null);
        Assert.That(departure.RemainingRoom.IsPaused, Is.False);
        Assert.That(_rooms.Resume("c", _guest.Token), Is.Null);
        Assert.That(_rooms.Disconnect("b"), Is.Null);
        Assert.That(_rooms.Leave("b"), Is.Null);
        Assert.That(_rooms.Resume("new-host", _owner.Token)!.Room.RoomId, Is.EqualTo("ROOM1"));
        var replacement = _rooms.JoinRoom("ROOM1", new Player("next", "Next"), "d");
        Assert.That(replacement.Room.Revision, Is.GreaterThan(departure.RemainingRoom.Revision));
        Assert.That(_rooms.StartGame("new-host").NextPlayerTurn, Is.SameAs(_owner.Player));
    }

    [Test]
    public void HostCanRecoverWhenGuestExpiredBeforeTheSweep()
    {
        _rooms.Disconnect("b");
        _clock.Now = _clock.Now.AddSeconds(10);
        _rooms.Disconnect("a");
        _clock.Now = _clock.Now.AddSeconds(20);
        var recovered = _rooms.Resume("c", _owner.Token)!;
        Assert.That(recovered.Room.RoomGuest, Is.Null);
        Assert.That(recovered.Room.IsPaused, Is.False);
        Assert.That(_rooms.Resume("d", _guest.Token), Is.Null);
        Assert.That(_rooms.ExpireDisconnected(), Is.Empty);
    }

    [TestCase("a")]
    [TestCase("b")]
    public void GameTimeoutRevokesBothTokensAndSkipsTheDisconnectedPlayer(string connection)
    {
        _rooms.StartGame("a");
        _rooms.Disconnect(connection);
        _clock.Now = _clock.Now.AddSeconds(29);
        Assert.That(_rooms.Disconnect(connection), Is.Null);
        _clock.Now = _clock.Now.AddSeconds(1);
        var departure = _rooms.ExpireDisconnected().Single();
        Assert.That(departure.ConnectionId, Is.Null);
        Assert.That(departure.RemainingConnectionId, Is.EqualTo(connection == "a" ? "b" : "a"));
        Assert.That(departure.RemainingRoom, Is.Null);
        Assert.That(_rooms.Resume("c", _owner.Token), Is.Null);
        Assert.That(_rooms.Resume("d", _guest.Token), Is.Null);
        Assert.That(_rooms.GetRoomInfo("ROOM1"), Is.Null);
    }

    [Test]
    public void OfflineKickCannotExpireTheReplacementGuest()
    {
        _rooms.StartGame("a");
        _rooms.Disconnect("b");
        var departure = _rooms.KickGuestPlayer("a");
        Assert.That(departure.ConnectionId, Is.Null);
        Assert.That(departure.RemainingRoom!.RoomGuest, Is.Null);
        Assert.That(_rooms.Resume("c", _guest.Token), Is.Null);
        Assert.Throws<CommandRejectedException>(() => _rooms.KickGuestPlayer("a"));
        _rooms.JoinRoom("ROOM1", new Player("replacement", "Guest"), "d");
        _rooms.StartGame("a");
        _clock.Now = _clock.Now.AddMinutes(1);
        Assert.That(_rooms.ExpireDisconnected(), Is.Empty);
        Assert.That(_rooms.GetRoomInfo("ROOM1")!.RoomGuest!.PlayerId, Is.EqualTo("replacement"));
    }
}
