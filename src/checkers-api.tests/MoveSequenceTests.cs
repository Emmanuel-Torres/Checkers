using checkers_api.Models;
using checkers_api.Models.GameLogic;
using checkers_api.Models.GameModels;
using checkers_api.Models.Requests;
using NUnit.Framework;

namespace checkers_api.tests;

public class MoveSequenceTests
{
    private static Game CreateGame(params (int row, int column, string owner)[] pieces)
    {
        var board = Enumerable.Range(0, 8).Select(_ => new Piece?[8].ToList()).ToList();
        foreach (var (row, column, owner) in pieces)
            board[row][column] = new Piece(owner);

        return new Game("game", new Player("A", "A"), new Player("B", "B"), board);
    }

    private static Move Step(int r, int c, int toRow, int toColumn) =>
        new(new Location(r, c), new Location(toRow, toColumn));

    private static void AssertRejected(Game game, params Move[] moves)
    {
        var before = game.Board.SelectMany(row => row).Select(piece => piece?.ToString()).ToArray();
        var turn = game.CurrentTurn;
        var winner = game.Winner;

        Assert.Throws<CommandRejectedException>(() => game.MakeMove(turn.PlayerId, new MoveRequest(moves)));
        Assert.That(game.Board.SelectMany(row => row).Select(piece => piece?.ToString()), Is.EqualTo(before));
        Assert.That(game.CurrentTurn, Is.SameAs(turn));
        Assert.That(game.Winner, Is.SameAs(winner));
    }

    [Test]
    public void EmptyTurnIsRejected()
    {
        AssertRejected(CreateGame((2, 0, "A"), (5, 1, "B")));
    }

    [Test]
    public void CannotJumpOverFriendlyPiece()
    {
        AssertRejected(CreateGame((2, 0, "A"), (3, 1, "A")), Step(2, 0, 4, 2));
    }

    [Test]
    public void CannotChangePiecesBetweenCaptures()
    {
        var game = CreateGame((2, 0, "A"), (3, 1, "B"), (2, 4, "A"), (3, 5, "B"));
        AssertRejected(game, Step(2, 0, 4, 2), Step(2, 4, 4, 6));
    }

    [Test]
    public void KingCannotCaptureTheSamePieceTwice()
    {
        var game = CreateGame((2, 0, "A"), (3, 1, "B"));
        game.Board[2][0]!.KingPiece();
        AssertRejected(game, Step(2, 0, 4, 2), Step(4, 2, 2, 0));
    }

    [Test]
    public void FinishedGameCannotBeReopenedByEmptyTurn()
    {
        var game = CreateGame((2, 0, "A"), (3, 1, "B"));
        game.MakeMove("A", new MoveRequest([Step(2, 0, 4, 2)]));
        Assert.That(game.Winner?.PlayerId, Is.EqualTo("A"));
        AssertRejected(game);
        AssertRejected(game, Step(3, 1, 2, 0));
    }

    [Test]
    public void KingCanReturnToStartingSquareOverFourDifferentPieces()
    {
        var game = CreateGame((2, 2, "A"), (3, 1, "B"), (3, 3, "B"), (5, 1, "B"), (5, 3, "B"));
        game.Board[2][2]!.KingPiece();
        game.MakeMove("A", new MoveRequest([
            Step(2, 2, 4, 0), Step(4, 0, 6, 2), Step(6, 2, 4, 4), Step(4, 4, 2, 2)
        ]));
        Assert.That(game.Board[2][2]?.State, Is.EqualTo(PieceState.King));
        Assert.That(game.Board.SelectMany(row => row).Count(piece => piece != null), Is.EqualTo(1));
        Assert.That(game.Winner?.PlayerId, Is.EqualTo("A"));
    }

    [Test]
    public void FriendlyJumpDoesNotKeepBlockedPlayerInGame()
    {
        var game = CreateGame((5, 1, "A"), (1, 1, "B"), (0, 0, "B"), (0, 2, "A"));
        game.Board[0][0]!.KingPiece();
        game.MakeMove("A", new MoveRequest([Step(5, 1, 6, 2)]));
        Assert.That(game.Winner?.PlayerId, Is.EqualTo("A"));
    }

    [Test]
    public void DistinctPathsToSameSquareCaptureOnlyRequestedPieces()
    {
        var game = CreateGame((2, 2, "A"), (3, 1, "B"), (3, 3, "B"), (5, 1, "B"), (5, 3, "B"));
        game.MakeMove("A", new MoveRequest([Step(2, 2, 4, 0), Step(4, 0, 6, 2)]));
        Assert.That(game.Board[6][2]?.OwnerId, Is.EqualTo("A"));
        Assert.That(game.Board[3][1], Is.Null);
        Assert.That(game.Board[5][1], Is.Null);
        Assert.That(game.Board[3][3]?.OwnerId, Is.EqualTo("B"));
        Assert.That(game.Board[5][3]?.OwnerId, Is.EqualTo("B"));
        Assert.That(game.CurrentTurn.PlayerId, Is.EqualTo("B"));
    }
}
