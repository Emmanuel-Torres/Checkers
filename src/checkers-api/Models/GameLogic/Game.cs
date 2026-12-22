using checkers_api.Models.GameModels;
using checkers_api.Models.Responses;

namespace checkers_api.Models.GameLogic;

public class Game
{
    private const int PLAYER_1_HOME_ROW = 0;
    private const int PLAYER_2_HOME_ROW = 7;
    private readonly string _id;
    private readonly Player _player1;
    private readonly Player _player2;
    private readonly List<Player> _players;
    private readonly List<List<Piece?>> _board;
    private Player _currentTurn;
    private Player? _winner;
    private IReadOnlyList<ValidMove>? _legalMoves;
    private IReadOnlyList<ValidMove>? _moveOptions;
    public Game(string gameId, Player player1, Player player2, List<List<Piece?>>? startingBoard = null, Player? startingPlayer = null)
    {
        _id = gameId;
        _player1 = player1;
        _player2 = player2;
        _players = new() { player1, player2 };

        if (startingPlayer is null)
        {
            _currentTurn = player1;
        }
        else
        {
            _currentTurn = startingPlayer;
        }

        if (startingBoard is null)
        {
            _board = new() { new Piece?[8].ToList(), new Piece?[8].ToList(), new Piece?[8].ToList(), new Piece?[8].ToList(), new Piece?[8].ToList(), new Piece?[8].ToList(), new Piece?[8].ToList(), new Piece?[8].ToList() };
            InitBoard(player1.PlayerId, player2.PlayerId);
        }
        else
        {
            _board = startingBoard;
        }
    }

    public string Id => _id;
    public IEnumerable<Player> Players => _players;
    public List<List<Piece?>> Board => _board;
    public Player CurrentTurn => _currentTurn;
    public Player? Winner => _winner;
    public LastMoveInfo? LastMove { get; private set; }
    // Keep all ordered paths for validation, even if they produce the same board.
    private IReadOnlyList<ValidMove> LegalMoves => _legalMoves ??= GenerateLegalMoves();

    // Reuse one read-only set for game-over detection, broadcasts and reconnects.
    internal IReadOnlyList<ValidMove> MoveOptions => _moveOptions ??= LegalMoves.DistinctBy(MoveOutcome).ToList().AsReadOnly();
    public bool IsGameOver => _winner is not null;

    public IEnumerable<ValidMove> GetValidMoves(string playerId, Location source)
    {
        if (IsGameOver || playerId != _currentTurn.PlayerId || source is null || !IsLocationInBounds(source))
            return [];

        return LegalMoves.Where(move => move.MoveSequence.First().Source == source);
    }

    private (Location Source, Location Destination, ulong Captures) MoveOutcome(ValidMove move)
    {
        // One bit per captured square ignores jump order.
        ulong captures = 0;
        foreach (var step in move.MoveSequence)
        {
            if (Math.Abs(step.Destination.row - step.Source.row) == 2)
            {
                var middle = GetMiddleLocation(step.Source, step.Destination);
                captures |= 1UL << (middle.row * 8 + middle.column);
            }
        }
        return (move.MoveSequence.First().Source, move.Destination, captures);
    }

    public void MakeMove(string playerId, IEnumerable<Move> moves)
    {
        if (IsGameOver)
            throw new CommandRejectedException(CommandError.GameOver, "The game is over");
        if (_currentTurn.PlayerId != playerId)
            throw new CommandRejectedException(CommandError.NotYourTurn, $"Player {playerId} tried to move outside its turn");

        // Each jump removes one of at most twelve opposing pieces.
        const int maxSteps = 12;
        var steps = moves?.Take(maxSteps + 1).ToArray();
        if (steps is null || steps.Length is 0 or > maxSteps ||
            steps.Any(step => step?.Source is null || step.Destination is null))
            throw new CommandRejectedException(CommandError.InvalidMove, "A turn requires a complete move sequence");

        foreach (var step in steps)
        {
            if (!IsLocationInBounds(step.Source))
                throw new CommandRejectedException(CommandError.InvalidMove, $"Source location ({step.Source}) is out of bounds");
            if (!IsLocationInBounds(step.Destination))
                throw new CommandRejectedException(CommandError.InvalidMove, $"Destination location ({step.Destination}) is out of bounds");
        }

        var legalMove = GetValidMoves(playerId, steps[0].Source)
            .FirstOrDefault(candidate => candidate.MoveSequence.SequenceEqual(steps));
        if (legalMove is null)
            throw new CommandRejectedException(CommandError.InvalidMove, DescribeInvalidMove(playerId, steps));

        ApplyMove(legalMove);
        CycleTurn();
        if (MoveOptions.Count == 0)
            _winner = GetOppositePlayer();
    }

    private void ApplyMove(ValidMove move)
    {
        var captured = new List<PieceInfo>();
        var source = move.MoveSequence.First().Source;
        var piece = _board[source.row][source.column]!;
        _board[source.row][source.column] = null;

        foreach (var step in move.MoveSequence)
        {
            if (Math.Abs(step.Source.row - step.Destination.row) == 2)
            {
                var middle = GetMiddleLocation(step.Source, step.Destination);
                var taken = _board[middle.row][middle.column]!;
                captured.Add(new PieceInfo(taken.OwnerId, taken.State));
                _board[middle.row][middle.column] = null;
            }

            if (IsKingRow(piece.OwnerId, step.Destination.row))
                piece.KingPiece();
        }

        _board[move.Destination.row][move.Destination.column] = piece;
        LastMove = new LastMoveInfo(move.MoveSequence.ToList().AsReadOnly(), captured.AsReadOnly());
    }

    // Only explain a rejected sequence. GetValidMoves decides which turns are legal.
    private string DescribeInvalidMove(string playerId, Move[] steps)
    {
        var source = steps[0].Source;

        var piece = _board[source.row][source.column];
        if (piece is null)
            return $"Source location ({source}) does not contain a piece";
        if (piece.OwnerId != playerId)
            return $"Player {playerId} does not own the piece at source location ({source})";

        var king = piece.State == PieceState.King;
        foreach (var step in steps)
        {
            if (step.Source != source)
                return "Captures must continue from the previous destination";

            var destination = step.Destination;
            if (destination != steps[0].Source && _board[destination.row][destination.column] is not null)
                return $"Destination location ({destination}) is not empty";

            var delta = destination.row - source.row;
            if (!king && (playerId == _player1.PlayerId ? delta < 0 : delta > 0))
                return "Regular pieces cannot move backwards";
            if (Math.Abs(delta) != Math.Abs(destination.column - source.column))
                return "Pieces can only move diagonally";
            if (Math.Abs(delta) == 1 && steps.Length == 1)
                return "You must capture when a jump is available";
            if (Math.Abs(delta) == 1)
                return step == steps[0] ? "Piece can only make one regular move per turn"
                                        : "Piece cannot make a regular move after capturing";

            var middle = GetMiddleLocation(source, destination);
            if (Math.Abs(delta) != 2 || _board[middle.row][middle.column] is null)
                return "Pieces can only move one square when not capturing";

            if (!king && IsKingRow(playerId, destination.row) && step != steps[^1])
                return "Promotion ends the turn";
            source = destination;
        }

        return LegalMoves.Any(move => move.MoveSequence.Take(steps.Length).SequenceEqual(steps))
            ? "You must complete the capture sequence"
            : "Invalid capture sequence";
    }

    private IEnumerable<ValidMove> GetRegularMoves(string playerId, Location source, PieceState state)
    {
        foreach (var destination in Destinations(playerId, source, state, 1))
        {
            if (_board[destination.row][destination.column] is null)
                yield return new ValidMove(destination, [new Move(source, destination)]);
        }
    }

    private IEnumerable<Location> Destinations(string playerId, Location source, PieceState state, int distance)
    {
        var forward = playerId == _player1.PlayerId ? distance : -distance;
        foreach (var rowDelta in new[] { forward, -forward })
        {
            foreach (var columnDelta in new[] { distance, -distance })
            {
                var destination = new Location(source.row + rowDelta, source.column + columnDelta);
                if (IsLocationInBounds(destination))
                    yield return destination;
            }
            if (state != PieceState.King)
                yield break;
        }
    }

    private void Traverse(string playerId, Location originalSource, Location currentSource, PieceState state,
        List<ValidMove> validMoves, List<Move>? sequence = null, List<Location>? captured = null)
    {
        sequence ??= [];
        captured ??= [];
        var canContinue = false;

        foreach (var destination in Destinations(playerId, currentSource, state, 2))
        {
            var middle = GetMiddleLocation(currentSource, destination);
            var opponent = _board[middle.row][middle.column];
            if (opponent is null || opponent.OwnerId == playerId || captured.Contains(middle))
                continue;
            if (destination != originalSource && _board[destination.row][destination.column] is not null)
                continue;

            canContinue = true;
            List<Move> path = [.. sequence, new Move(currentSource, destination)];
            // A regular piece keeps its forward direction until the turn ends, even at the king row.
            Traverse(playerId, originalSource, destination, state, validMoves, path, [.. captured, middle]);
        }

        if (!canContinue && sequence.Count > 0)
            validMoves.Add(new ValidMove(currentSource, sequence.AsReadOnly()));
    }

    private List<ValidMove> GenerateLegalMoves()
    {
        var playerId = _currentTurn.PlayerId;
        var captures = new List<ValidMove>();
        var regular = new List<ValidMove>();
        for (int row = 0; row < 8; row++)
        {
            for (int column = 0; column < 8; column++)
            {
                var piece = _board[row][column];
                if (piece?.OwnerId != playerId) continue;
                var source = new Location(row, column);
                Traverse(playerId, source, source, piece.State, captures);
                if (captures.Count == 0)
                    regular.AddRange(GetRegularMoves(playerId, source, piece.State));
            }
        }
        return captures.Count > 0 ? captures : regular;
    }

    private bool IsKingRow(string playerId, int row)
    {
        return (playerId == _player1.PlayerId && row == PLAYER_2_HOME_ROW) || (playerId == _player2.PlayerId && row == PLAYER_1_HOME_ROW);
    }

    private void CycleTurn()
    {
        _currentTurn = GetOppositePlayer();
        _legalMoves = null;
        _moveOptions = null;
    }

    private Player GetOppositePlayer()
    {
        return _currentTurn.PlayerId == _player1.PlayerId ? _player2 : _player1;
    }

    private Location GetMiddleLocation(Location source, Location destination)
    {
        var middleRow = (source.row + destination.row) / 2;
        var middleColumn = (source.column + destination.column) / 2;

        return new Location(middleRow, middleColumn);
    }

    private bool IsLocationInBounds(Location source)
    {
        return source.row >= 0 && source.row <= 7 && source.column >= 0 && source.column <= 7;
    }

    private void InitBoard(string player1Id, string player2Id)
    {
        for (int row = 0; row < 3; row++)
        {
            for (int col = 0; col < 8; col++)
            {

                if (row % 2 == col % 2)
                {
                    _board[row][col] = new Piece(player1Id);
                }
            }
        }

        for (int row = 5; row < 8; row++)
        {
            for (int col = 0; col < 8; col++)
            {

                if (row % 2 == col % 2)
                {
                    _board[row][col] = new Piece(player2Id);
                }
            }
        }
    }
}
