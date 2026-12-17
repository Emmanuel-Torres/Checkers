namespace checkers_api.Models.GameModels;

public sealed record Location(int row, int column)
{
    public override string ToString() => $"{row},{column}";
}
