using System.Security.Cryptography;

namespace checkers_api.Services;

public class CodeGenerator : ICodeGenerator
{
    private const string Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

    public string GenerateCode() => RandomNumberGenerator.GetString(Alphabet, 5);
}
