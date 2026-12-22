using checkers_api.Models;
using checkers_api.Models.GameLogic;
using checkers_api.Models.GameModels;
using checkers_api.Models.Responses;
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
        var lastMove = game.LastMove;

        Assert.Throws<CommandRejectedException>(() => game.MakeMove(turn.PlayerId, moves));
        Assert.That(game.Board.SelectMany(row => row).Select(piece => piece?.ToString()), Is.EqualTo(before));
        Assert.That(game.CurrentTurn, Is.SameAs(turn));
        Assert.That(game.Winner, Is.SameAs(winner));
        Assert.That(game.LastMove, Is.SameAs(lastMove));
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
    public void CaptureOverridesRegularMovesForEveryPiece()
    {
        var game = CreateGame((2, 0, "A"), (2, 4, "A"), (3, 5, "B"));
        var jump = Step(2, 4, 4, 6);

        Assert.That(game.GetValidMoves("A", new Location(2, 0)), Is.Empty);
        Assert.That(new GameInfo("room", game, 1).ValidMoves.Single().MoveSequence, Is.EqualTo(new[] { jump }));
        AssertRejected(game, Step(2, 0, 3, 1));
        AssertRejected(game, Step(2, 4, 3, 3));
        game.MakeMove("A", [jump]);
        Assert.That(game.Winner?.PlayerId, Is.EqualTo("A"));
    }

    [Test]
    public void PlayerCanStopAfterOneJumpEvenWhenAnotherJumpIsAvailable()
    {
        var game = CreateGame((2, 0, "A"), (2, 4, "A"), (3, 1, "B"), (5, 3, "B"), (3, 5, "B"));
        var choices = new GameInfo("room", game, 1).ValidMoves;
        Assert.That(choices.Select(move => move.MoveSequence.Count()), Is.EquivalentTo(new[] { 1, 1, 2 }));

        var firstJump = Step(2, 0, 4, 2);
        Assert.That(choices.Any(move => move.MoveSequence.SequenceEqual([firstJump])), Is.True);
        game.MakeMove("A", [firstJump]);
        Assert.That(game.Board[4][2]?.OwnerId, Is.EqualTo("A"));
        Assert.That(game.Board[3][1], Is.Null);
        Assert.That(game.Board[5][3]?.OwnerId, Is.EqualTo("B"));
        Assert.That(game.CurrentTurn.PlayerId, Is.EqualTo("B"));
        Assert.That(game.LastMove!.CapturedPieces, Has.Count.EqualTo(1));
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
        game.MakeMove("A", [Step(2, 0, 4, 2)]);
        Assert.That(game.Winner?.PlayerId, Is.EqualTo("A"));
        AssertRejected(game);
        AssertRejected(game, Step(3, 1, 2, 0));
    }

    [Test]
    public void KingCanReturnToStartingSquareOverFourDifferentPieces()
    {
        var game = CreateGame((2, 2, "A"), (3, 1, "B"), (3, 3, "B"), (5, 1, "B"), (5, 3, "B"));
        game.Board[2][2]!.KingPiece();
        game.MakeMove("A", [
            Step(2, 2, 4, 0), Step(4, 0, 6, 2), Step(6, 2, 4, 4), Step(4, 4, 2, 2)
        ]);
        Assert.That(game.Board[2][2]?.State, Is.EqualTo(PieceState.King));
        Assert.That(game.Board.SelectMany(row => row).Count(piece => piece != null), Is.EqualTo(1));
        Assert.That(game.Winner?.PlayerId, Is.EqualTo("A"));
    }

    [Test]
    public void FriendlyJumpDoesNotKeepBlockedPlayerInGame()
    {
        var game = CreateGame((5, 1, "A"), (1, 1, "B"), (0, 0, "B"), (0, 2, "A"), (2, 0, "A"));
        game.Board[0][0]!.KingPiece();
        game.MakeMove("A", [Step(5, 1, 6, 2)]);
        Assert.That(game.Winner?.PlayerId, Is.EqualTo("A"));
    }

    [Test]
    public void SixCompleteKingPathsOfferOneOutcomeButEveryDirectionRemainsLegal()
    {
        Game Position()
        {
            var game = CreateGame((5, 3, "A"), (2, 2, "B"), (2, 4, "B"), (4, 2, "B"),
                (4, 4, "B"), (4, 6, "B"), (6, 4, "B"), (6, 6, "B"));
            game.Board[5][3]!.KingPiece();
            return game;
        }

        var game = Position();
        var start = new Location(5, 3);
        var legal = game.GetValidMoves("A", start).ToArray();
        var choices = new GameInfo("room", game, 1).ValidMoves.ToArray();
        Assert.That(legal.Count(move => move.MoveSequence.Count() == 7), Is.EqualTo(6));
        Assert.That(choices.Count(move => move.MoveSequence.Count() == 7), Is.EqualTo(1));

        string Outcome(IEnumerable<Move> path)
        {
            var copy = Position();
            copy.MakeMove("A", path);
            return string.Join(",", copy.Board.SelectMany(row => row).Select(p => p?.ToString()));
        }

        Assert.That(choices.Select(m => Outcome(m.MoveSequence)),
            Is.EquivalentTo(legal.Select(m => Outcome(m.MoveSequence)).Distinct()));
    }

    [Test]
    public void DistinctPathsToSameSquareCaptureOnlyRequestedPieces()
    {
        var game = CreateGame((2, 2, "A"), (3, 1, "B"), (3, 3, "B"), (5, 1, "B"), (5, 3, "B"));
        game.Board[5][1]!.KingPiece();
        Assert.That(new GameInfo("room", game, 1).ValidMoves
            .Count(m => m.Destination == new Location(6, 2)), Is.EqualTo(2));
        Move[] chosen = [Step(2, 2, 4, 0), Step(4, 0, 6, 2)];
        game.MakeMove("A", chosen);
        Assert.That(game.Board[6][2]?.OwnerId, Is.EqualTo("A"));
        Assert.That(game.Board[3][1], Is.Null);
        Assert.That(game.Board[5][1], Is.Null);
        Assert.That(game.Board[3][3]?.OwnerId, Is.EqualTo("B"));
        Assert.That(game.Board[5][3]?.OwnerId, Is.EqualTo("B"));
        Assert.That(game.CurrentTurn.PlayerId, Is.EqualTo("B"));
        var snapshot = new GameInfo("room", game, 1);
        AssertRejected(game, Step(3, 3, 4, 2));
        game.MakeMove("B", [Step(3, 3, 2, 2)]);
        Assert.That(game.LastMove!.CapturedPieces, Is.Empty);
        Assert.That(snapshot.LastMove!.MoveSequence, Is.EqualTo(chosen));
        Assert.That(snapshot.LastMove.CapturedPieces, Is.EqualTo(new[] {
            new PieceInfo("B", PieceState.Regular), new PieceInfo("B", PieceState.King)
        }));
    }
}
