using System.Net;
using checkers_api.Hubs;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using NUnit.Framework;

namespace checkers_api.tests.Integration;

public class ClientRoutingTests
{
    private const string Index = "<html>Checkers Online</html>";
    private DirectoryInfo _publish = null!;
    private WebApplicationFactory<CheckersHub> _api = null!;
    private HttpClient _client = null!;

    [OneTimeSetUp]
    public void Start()
    {
        _publish = Directory.CreateTempSubdirectory("checkers-");
        var root = _publish.CreateSubdirectory("wwwroot");
        var assets = root.CreateSubdirectory("assets");
        File.WriteAllText(Path.Combine(_publish.FullName, "appsettings.json"), "{}");
        File.WriteAllText(Path.Combine(root.FullName, "index.html"), Index);
        File.WriteAllText(Path.Combine(root.FullName, "manifest.json"), "{}");
        File.WriteAllText(Path.Combine(assets.FullName, "index-Ab3_4-6Z.js"), "export {}");
        File.WriteAllBytes(Path.Combine(assets.FullName, "pixel-1234abcd.woff"), [1, 2, 3]);
        File.WriteAllText(Path.Combine(assets.FullName, "styles.css"), "body {}");

        _api = new WebApplicationFactory<CheckersHub>()
            .WithWebHostBuilder(builder => builder.UseWebRoot(root.FullName));
        _client = _api.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
    }

    [OneTimeTearDown]
    public async Task Stop()
    {
        _client?.Dispose();
        if (_api != null)
            await _api.DisposeAsync();
        _publish?.Delete(recursive: true);
    }

    [TestCase("/")]
    [TestCase("/room")]
    [TestCase("/index.html")]
    public async Task NavigationRevalidatesTheSameDocument(string path)
    {
        using var response = await _client.GetAsync(path);
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That(response.Content.Headers.ContentType?.MediaType, Is.EqualTo("text/html"));
        Assert.That(response.Headers.CacheControl?.NoCache, Is.True);
        Assert.That(await response.Content.ReadAsStringAsync(), Is.EqualTo(Index));

        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.IfNoneMatch.Add(response.Headers.ETag!);
        using var revalidated = await _client.SendAsync(request);
        Assert.That(revalidated.StatusCode, Is.EqualTo(HttpStatusCode.NotModified));
        Assert.That(revalidated.Headers.CacheControl?.NoCache, Is.True);
    }

    [TestCase("/manifest.json", "application/json", "no-cache")]
    [TestCase("/assets/styles.css", "text/css", "no-cache")]
    [TestCase("/assets/pixel-1234abcd.woff", "font/woff", "public, max-age=31536000, immutable")]
    [TestCase("/assets/index-Ab3_4-6Z.js", "text/javascript", "public, max-age=31536000, immutable")]
    public async Task OnlyFingerprintedAssetsAreImmutable(string path, string mediaType, string cacheControl)
    {
        using var response = await _client.GetAsync(path);
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That(response.Content.Headers.ContentType?.MediaType, Is.EqualTo(mediaType));
        Assert.That(response.Headers.GetValues("Cache-Control").Single(), Is.EqualTo(cacheControl));
    }

    [TestCase("/demo")]
    [TestCase("/room/other")]
    [TestCase("/assets/missing.js")]
    [TestCase("/hubs/unknown")]
    [TestCase("/hubs/checkers/unknown")]
    [TestCase("/api/unknown")]
    [TestCase("/appsettings.json")]
    [TestCase("/checkers-api.dll")]
    public async Task UnknownAndPrivatePathsDoNotServeTheClient(string path)
    {
        using var response = await _client.GetAsync(path);
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
        Assert.That(await response.Content.ReadAsStringAsync(), Does.Not.Contain(Index));
    }
}
