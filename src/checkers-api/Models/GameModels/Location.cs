namespace checkers_api.Models.GameModels;

// Missing JSON coordinates must fail bounds checks instead of defaulting to square zero.
public sealed record Location(int row = -1, int column = -1)
{
    public override string ToString() => $"{row},{column}";
}
