using checkers_api.Models.GameLogic;
using checkers_api.Models.GameModels;

namespace checkers_api.Models.Responses;

public class GameInfo
{
    public string RoomId { get; }
    public bool IsGameOver { get; }
    public Player NextPlayerTurn { get; }
    public Player? Winner { get; }
    public List<List<Piece?>> Board { get; }

    internal IReadOnlyList<string> RecipientIds { get; }

    public GameInfo(string roomId, Game game)
    {
        RoomId = roomId;
        NextPlayerTurn = game.CurrentTurn;
        Winner = game.Winner;
        IsGameOver = game.IsGameOver;
        RecipientIds = game.Players.Select(player => player.PlayerId).ToArray();
        // A later turn may move or crown a piece while SignalR serializes this update.
        Board = game.Board.Select(row => row.Select(piece => piece?.Copy()).ToList()).ToList();
    }
}
