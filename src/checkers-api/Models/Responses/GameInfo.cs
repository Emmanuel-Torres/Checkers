using checkers_api.Models.GameLogic;
using checkers_api.Models.GameModels;

namespace checkers_api.Models.Responses;

public sealed record PieceInfo(string OwnerId, PieceState State);

public sealed record LastMoveInfo(IReadOnlyList<Move> MoveSequence, IReadOnlyList<PieceInfo> CapturedPieces);

public sealed class GameInfo
{
    public string GameId { get; }
    public long Revision { get; }
    public string RoomId { get; }
    public bool IsGameOver { get; }
    public Player NextPlayerTurn { get; }
    public Player? Winner { get; }
    public LastMoveInfo? LastMove { get; }
    public IReadOnlyList<ValidMove> ValidMoves { get; }
    public IReadOnlyList<IReadOnlyList<PieceInfo?>> Board { get; }

    internal IReadOnlyList<string> RecipientIds { get; set; } = [];

    public GameInfo(string roomId, Game game, long revision)
    {
        RoomId = roomId;
        GameId = game.Id;
        Revision = revision;
        NextPlayerTurn = game.CurrentTurn;
        Winner = game.Winner;
        LastMove = game.LastMove;
        IsGameOver = game.IsGameOver;
        ValidMoves = game.MoveOptions;
        // A later turn may move or crown a piece while SignalR serializes this update.
        Board = game.Board.ConvertAll(row => row.ConvertAll(piece =>
            piece is null ? null : new PieceInfo(piece.OwnerId, piece.State)).AsReadOnly()).AsReadOnly();
    }
}
