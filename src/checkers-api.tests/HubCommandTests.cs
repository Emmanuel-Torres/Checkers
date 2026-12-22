using checkers_api.Hubs;
using checkers_api.Models;
using checkers_api.Models.GameModels;
using checkers_api.Models.Responses;
using checkers_api.Services;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using NUnit.Framework;

namespace checkers_api.tests;

public class HubCommandTests
{
    private RoomManager _rooms = null!;
    private Mock<ICheckersHub> _callbacks = null!;
    private Mock<ILogger<CheckersHub>> _logger = null!;

    [SetUp]
    public void SetUp()
    {
        _rooms = new RoomManager(NullLogger<RoomManager>.Instance, new CodeGenerator());
        _callbacks = new Mock<ICheckersHub>();
        _logger = new Mock<ILogger<CheckersHub>>();
    }

    private CheckersHub Hub(string id, IRoomManager? manager = null)
    {
        var clients = new Mock<IHubCallerClients<ICheckersHub>>();
        clients.SetupGet(c => c.Caller).Returns(_callbacks.Object);
        clients.Setup(c => c.Client(It.IsAny<string>())).Returns(_callbacks.Object);
        clients.Setup(c => c.Clients(It.IsAny<IReadOnlyList<string>>())).Returns(_callbacks.Object);
        return new CheckersHub(_logger.Object, manager ?? _rooms)
        {
            Clients = clients.Object,
            Context = Mock.Of<HubCallerContext>(c => c.ConnectionId == id)
        };
    }

    private void FillRoom()
    {
        _rooms.CreateRoom(new Player("owner", "Host"), "ABCDE", "a");
        _rooms.JoinRoom("ABCDE", new Player("guest", "Guest"), "b");
    }

    [Test]
    public async Task MissingAndFullRoomsGiveDistinctRejectionsWithoutRegisteringTheCaller()
    {
        using var caller = Hub("c");
        var missing = await caller.JoinRoomAsync("ABCDE", "Pat");
        Assert.That(missing.Success, Is.False);
        Assert.That(missing.ErrorCode, Is.EqualTo(CommandError.RoomNotFound));
        FillRoom();
        Assert.That((await caller.JoinRoomAsync("ABCDE", "Pat")).ErrorCode, Is.EqualTo(CommandError.RoomFull));
        _callbacks.VerifyNoOtherCalls();
        _logger.VerifyNoOtherCalls();
        Assert.That((await caller.CreateRoomAsync("Pat")).Success, Is.True);
    }

    [Test]
    public async Task SuccessfulCommandWaitsForNotification()
    {
        var sent = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        _callbacks.Setup(c => c.SendSessionAsync(It.IsAny<PlayerSession>())).Returns(sent.Task);
        using var caller = Hub("a");
        var pending = caller.CreateRoomAsync("Host");
        Assert.That(pending.IsCompleted, Is.False);
        sent.SetResult();
        var result = await pending;
        Assert.That(result.Success, Is.True);
        Assert.That(result.ErrorCode, Is.Null);
    }

    [Test]
    public async Task RejectedCommandsDoNotBroadcastOrAdvanceTheTurn()
    {
        FillRoom();
        using var host = Hub("a");
        using var guest = Hub("b");
        Assert.That((await guest.StartGameAsync()).ErrorCode, Is.EqualTo(CommandError.HostOnly));
        var initial = _rooms.StartGame("a");
        Assert.That((await guest.MakeMoveAsync(new(initial.GameId, initial.Revision, []))).ErrorCode, Is.EqualTo(CommandError.NotYourTurn));
        Assert.That((await host.MakeMoveAsync(new(initial.GameId, initial.Revision, []))).ErrorCode, Is.EqualTo(CommandError.InvalidMove));
        Assert.That((await host.MakeMoveAsync(new(initial.GameId, initial.Revision, [new Move(new(-1, 0), new(0, 1))]))).ErrorCode, Is.EqualTo(CommandError.InvalidMove));
        _callbacks.VerifyNoOtherCalls();
        Assert.That((await host.MakeMoveAsync(new(initial.GameId, initial.Revision, [new Move(new(2, 0), new(3, 1))]))).Success, Is.True);
        _callbacks.Verify(c => c.SendGameInfoAsync(It.IsAny<GameInfo>()), Times.Once);
    }

    [Test]
    public async Task ResumeAndLeaveReportMissingMembership()
    {
        using var caller = Hub("a");
        Assert.That((await caller.ResumeSessionAsync("unknown")).ErrorCode, Is.EqualTo(CommandError.SessionExpired));
        Assert.That((await caller.LeaveRoomAsync()).ErrorCode, Is.EqualTo(CommandError.NotInRoom));
    }

    [Test]
    public async Task UnexpectedExceptionIsLoggedAndOnlySafeCodeIsReturned()
    {
        var error = new InvalidOperationException("internal detail");
        var manager = new Mock<IRoomManager>();
        manager.Setup(m => m.StartGame("a")).Throws(error);
        using var caller = Hub("a", manager.Object);
        var result = await caller.StartGameAsync();
        Assert.That(result.ErrorCode, Is.EqualTo(CommandError.ServerError));
        Assert.That(result.ToString(), Does.Not.Contain(error.Message));
        AssertCommandLog(LogLevel.Error, nameof(CheckersHub.StartGameAsync), error);
    }

    private void AssertCommandLog(LogLevel level, string command, Exception error)
    {
        var log = _logger.Invocations.Single().Arguments;
        Assert.That(log[0], Is.EqualTo(level));
        Assert.That(log[3], Is.SameAs(error));
        var fields = ((IEnumerable<KeyValuePair<string, object?>>)log[2]!).ToDictionary();
        Assert.That(fields["Command"], Is.EqualTo(command));
        Assert.That(fields["ConnectionId"], Is.EqualTo("a"));
    }

    [Test]
    public async Task FailedBroadcastDistinguishesCommittedMoveFromRejection()
    {
        FillRoom();
        var initial = _rooms.StartGame("a");
        var error = new IOException();
        _callbacks.Setup(c => c.SendGameInfoAsync(It.IsAny<GameInfo>())).ThrowsAsync(error);
        using var host = Hub("a");
        var result = await host.MakeMoveAsync(new(initial.GameId, initial.Revision, [new Move(new(2, 0), new(3, 1))]));
        Assert.That(result.ErrorCode, Is.EqualTo(CommandError.UpdateFailed));
        AssertCommandLog(LogLevel.Warning, nameof(CheckersHub.MakeMoveAsync), error);
        _callbacks.Verify(c => c.SendGameInfoAsync(It.Is<GameInfo>(g =>
            g.NextPlayerTurn.PlayerId == "guest" && g.ValidMoves.Count > 0)), Times.Once);
    }

    [Test]
    public async Task FailedLeaveNoticeStillNotifiesOpponentAndFreesBothSeats()
    {
        FillRoom();
        _rooms.StartGame("a");
        _callbacks.Setup(c => c.SendSessionEndedAsync("owner", SessionEndReason.Left)).Throws(new IOException());
        using var host = Hub("a");
        var result = await host.LeaveRoomAsync();
        Assert.That(result.ErrorCode, Is.EqualTo(CommandError.UpdateFailed));
        _callbacks.Verify(c => c.SendSessionEndedAsync("guest", SessionEndReason.OpponentLeft), Times.Once);
        Assert.That(_rooms.GetRoomInfo("ABCDE"), Is.Null);
        Assert.That(_rooms.Leave("b"), Is.Null);
        Assert.That(_rooms.Disconnect("a"), Is.Null);
    }

    [Test]
    public async Task KickResetsGuestEvenWhenHostUpdateFails()
    {
        FillRoom();
        _callbacks.Setup(c => c.SendRoomInfoAsync(It.IsAny<RoomInfo>())).ThrowsAsync(new IOException());
        using var host = Hub("a");
        var result = await host.KickGuestPlayer();
        Assert.That(result.ErrorCode, Is.EqualTo(CommandError.UpdateFailed));
        _callbacks.Verify(c => c.SendSessionEndedAsync("guest", SessionEndReason.Kicked), Times.Once);
        Assert.That(_rooms.GetRoomInfo("ABCDE")!.RoomGuest, Is.Null);
        Assert.That(_rooms.Disconnect("b"), Is.Null);
    }

    [Test]
    public async Task FailedPauseNotificationPreservesRecoveryAndRepeatedDisconnectIsIgnored()
    {
        var session = _rooms.CreateRoom(new Player("owner", "Host"), "ABCDE", "a");
        _rooms.JoinRoom("ABCDE", new Player("guest", "Guest"), "b");
        _callbacks.Setup(c => c.SendRoomInfoAsync(It.IsAny<RoomInfo>())).ThrowsAsync(new IOException());
        using var host = Hub("a");
        await host.OnDisconnectedAsync(null);
        await host.OnDisconnectedAsync(null);
        _callbacks.Verify(c => c.SendRoomInfoAsync(It.IsAny<RoomInfo>()), Times.Once);
        Assert.That(_rooms.Resume("new", session.Token)!.Room.IsPaused, Is.False);
    }
}
