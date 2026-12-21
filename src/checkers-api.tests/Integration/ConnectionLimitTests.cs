using System.Net;
using checkers_api.Hubs;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using NUnit.Framework;

namespace checkers_api.tests.Integration;

public class ConnectionLimitTests
{
    private const string First = "192.0.2.1";
    private const string Other = "2001:db8::2";
    private const string Negotiate = "/hubs/checkers/negotiate?negotiateVersion=1";

    private static WebApplicationFactory<CheckersHub> Start(string service = "srv-reviewed",
        string environment = "Production", string type = "web", string render = "true")
    {
        var api = new WebApplicationFactory<CheckersHub>().WithWebHostBuilder(builder => builder
            .UseEnvironment(environment)
            .UseSetting("TrustedRenderFreeServiceId", "srv-reviewed")
            .UseSetting("RENDER_SERVICE_ID", service)
            .UseSetting("RENDER_SERVICE_TYPE", type)
            .UseSetting("RENDER", render));
        api.UseKestrel(0);
        api.StartServer();
        return api;
    }

    private static async Task<HttpStatusCode> StartAsync(HttpClient client, params string[] addresses)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, Negotiate);
        if (addresses.Length > 0)
            request.Headers.Add("CF-Connecting-IP", addresses);
        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }

    private static async Task UseBudgetAsync(HttpClient client, params string[] addresses)
    {
        for (int i = 1; i <= 60; i++)
            Assert.That(await StartAsync(client, addresses), Is.EqualTo(HttpStatusCode.OK), $"Start {i}");
        Assert.That(await StartAsync(client, addresses), Is.EqualTo(HttpStatusCode.TooManyRequests));
    }

    [TestCase("srv-other", "Production", "web", "true")]
    [TestCase("srv-reviewed", "Development", "web", "true")]
    [TestCase("srv-reviewed", "Production", "pserv", "true")]
    [TestCase("srv-reviewed", "Production", "web", "false")]
    public async Task UntrustedDeploymentsIgnoreClientHeaders(string service, string environment,
        string type, string render)
    {
        await using var api = Start(service, environment, type, render);
        using var client = new HttpClient { BaseAddress = api.ClientOptions.BaseAddress };
        await UseBudgetAsync(client);
        client.DefaultRequestHeaders.Add("X-Forwarded-For", Other);
        client.DefaultRequestHeaders.Add("True-Client-IP", Other);
        Assert.That(await StartAsync(client, First), Is.EqualTo(HttpStatusCode.TooManyRequests));
    }

    [Test]
    public async Task ReviewedEdgeUsesOneBudgetPerAddressIncludingDirectStarts()
    {
        await using var api = Start();
        using var client = new HttpClient { BaseAddress = api.ClientOptions.BaseAddress };
        await UseBudgetAsync(client, First);
        client.DefaultRequestHeaders.Add("X-Forwarded-For", Other);
        Assert.That(await StartAsync(client, First), Is.EqualTo(HttpStatusCode.TooManyRequests));
        Assert.That(await StartAsync(client, "::ffff:" + First), Is.EqualTo(HttpStatusCode.TooManyRequests));
        Assert.That(await StartAsync(client, Other), Is.EqualTo(HttpStatusCode.OK));

        client.DefaultRequestHeaders.Add("CF-Connecting-IP", First);
        using var direct = await client.GetAsync("/hubs/checkers");
        Assert.That(direct.StatusCode, Is.EqualTo(HttpStatusCode.TooManyRequests));
        using var transport = await client.GetAsync("/hubs/checkers?id=unknown");
        Assert.That(transport.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
        using var negotiate = await client.PostAsync(Negotiate + "&id=unknown", null);
        Assert.That(negotiate.StatusCode, Is.EqualTo(HttpStatusCode.TooManyRequests));
    }

    [Test]
    public async Task MissingOrAmbiguousEdgeAddressesShareTheSocketBudget()
    {
        await using var api = Start();
        using var client = new HttpClient { BaseAddress = api.ClientOptions.BaseAddress };
        await UseBudgetAsync(client);
        client.DefaultRequestHeaders.Add("X-Forwarded-For", First);
        foreach (var invalid in new[] { "invalid", "123", "192.0.2.1:80", "[::1]:80", "fe80::1%3", $"{First}, {Other}" })
            Assert.That(await StartAsync(client, invalid), Is.EqualTo(HttpStatusCode.TooManyRequests), invalid);
        Assert.That(await StartAsync(client, First, Other), Is.EqualTo(HttpStatusCode.TooManyRequests));
        Assert.That(await StartAsync(client, First), Is.EqualTo(HttpStatusCode.OK));
    }
}
