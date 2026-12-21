# Checkers Online release plan

**Planned for the first hobby release · December 18, 2026**

Track delivery and verification in the [phased implementation checklist](Implementation/render-release.md).

Deploy one Docker image to one Render Free web service. ASP.NET Core will
serve the React build and run the existing SignalR hub. Keep the two source
projects and the current local development workflow. Target $0 in recurring
hosting charges within the free allowances, excluding domain renewal.

## How the browser gets the game

When a player opens `www.checkersonline.link/room`, Render terminates HTTPS
and forwards the request to ASP.NET Core. The server returns `index.html`.
The browser downloads the JavaScript and CSS named in that file, runs React,
and lets React Router choose the screen. The URL stays at `/room`, so a
reload can restore the player's session.

The client already uses the relative URL [`/hubs/checkers`](../src/checkers-client/src/hooks/useRoom.ts).
The browser negotiates a SignalR connection with that same host and can
upgrade to a secure WebSocket. The API still owns room membership, move
validation, turns and recovery. Both players must reach the same running
process because [RoomManager](../src/checkers-api/Services/RoomManager/RoomManager.cs)
stores rooms in memory.

| Request | Handler | Expected response |
| --- | --- | --- |
| `GET /` or `GET /room` | ASP.NET Core SPA routes | The same `index.html` with the original URL preserved |
| `GET /assets/…`, `/favicon.ico`, `/manifest.json` | Static file middleware | The requested file and correct content type |
| `POST /hubs/checkers/negotiate` | SignalR | Negotiation response subject to the connection limit |
| `/hubs/checkers` | SignalR | WebSocket or supported fallback transport |
| `GET /healthz` | Health endpoint | HTTP 200 without creating a room or connection |
| Missing files or unknown hub and API paths | ASP.NET Core | HTTP 404 with no SPA document |

## 1. Package the client and server together

Use a [multi-stage Docker build](https://render.com/docs/docker) with the
repository root as the build context. The current [Compose file](../docker-compose.yml)
gives each service its own source directory, so neither build can see both
projects. Add a root Dockerfile and exclude local `.dotnet/`, `dist/`,
dependencies, build output and local environment files from the context.

| Stage | Work | Output |
| --- | --- | --- |
| Node.js 24 | Run `npm ci` and `npm run build` in `src/checkers-client` | Vite's `dist/` directory |
| .NET 10 SDK | Restore and publish `src/checkers-api` in Release mode | Published API files |
| ASP.NET Core 10 runtime | Copy API files to `/app/` and the **contents** of `dist/` to `/app/wwwroot/` | One non-root process running `dotnet checkers-api.dll` from `/app` |

Only the compiled public files belong under `wwwroot`. Keep the application
DLLs and configuration outside it. No Node.js process, Nginx or SWAG is
needed in the final image. Keep the existing Docker setup available through
cutover, then retire it once the rollback path has been verified.

### Proposed routing in Program.cs

Keep the current service registrations and hub limits in [Program.cs](../src/checkers-api/Program.cs).
The following illustrates the production routes. Configure trusted proxy
handling before the limiter as described in section 3.

```csharp
app.UseStaticFiles();
app.UseRouting();
app.UseRateLimiter();

app.MapHub<CheckersHub>("/hubs/checkers").RequireRateLimiting("hub-connect");
app.MapGet("/healthz", () => Results.Ok("ok"));
app.MapFallbackToFile("/", "index.html");
app.MapFallbackToFile("/room", "index.html");

app.Run();
```

Use [static file middleware](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/static-files?view=aspnetcore-10.0)
because Docker copies the assets into the runtime image after .NET publishes.
Use [explicit fallback routes](https://learn.microsoft.com/en-us/dotnet/api/microsoft.aspnetcore.builder.staticfilesendpointroutebuilderextensions.mapfallbacktofile?view=aspnetcore-10.0)
so a mistyped hub path cannot return HTML. Add future browser routes alongside
the [React routes](../src/checkers-client/src/App.tsx). Remove the blank demo
route and correct the manifest's placeholder name and missing icons before launch.
Revalidate HTML on navigation and reserve long-lived caching for hashed assets.

During development, keep Vite on port 3000 and the API on port 5000 with
the [existing proxy](../src/checkers-client/vite.config.ts). A frontend edit
should still appear without rebuilding Docker.

## 2. Verify each release

Replace the [self-hosted Compose deployment](../.github/workflows/deploy.yml)
with GitHub Actions checks on pull requests and pushes to `main`. Disable
the old deploy step before switching targets to avoid deploying twice.

1. Run `dotnet test src/checkers-api.tests`, including the SignalR suite.
2. Run `npm ci`, `npm test` and `npm run build` in the client directory.
3. Build the root Dockerfile from a clean checkout. Start the image with a
   test port, wait for `/healthz`, then check the HTTP responses above.
4. Set `VITE_TEST_HUB` to the running container's hub URL and rerun `npm test`.
   Require the two-client test to execute. Verify that a direct room reload
   loads all assets and restores the same board.
5. Connect the GitHub repository to Render and select
   [After CI Checks Pass](https://render.com/docs/deploys) for `main`.
   Render builds the checked commit from the same Dockerfile. Verify the
   deployed service separately because this is a second build.

## 3. Validate Render before switching DNS

- Create one [Docker web service](https://render.com/docs/web-services) on
  Free compute. Bind Kestrel to `0.0.0.0` on Render's `PORT` at runtime.
  Set [HTTP health checks](https://render.com/docs/health-checks) to `/healthz`.
  Test the assigned `onrender.com` address first.
- **Release blocker** — Resolve the [shared connection budget](core-release-audit.md#2-high--the-deployment-shares-a-connection-budget-across-players).
  Confirm the actual proxy chain and how it supplies client addresses.
  Configure [trusted forwarding](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer?view=aspnetcore-10.0)
  before rate limiting, or enforce the limit at a trusted edge. Never trust
  arbitrary client-supplied addresses. Verify with two independent networks
  that one hitting the 60-start limit receives HTTP 429 while the other
  can still join and reconnect.
- Test [WebSockets](https://render.com/docs/websocket) over HTTPS with two
  browsers. Create, join, play, interrupt a connection, resume within 30
  seconds, finish, rematch and leave. Repeat with a phone on cellular data.
- Exercise a cold visit to both `/` and `/room`. [Render Free](https://render.com/docs/free)
  sleeps after 15 minutes without inbound HTTP requests or WebSocket messages.
  Waking can take about a minute. Verify the loading experience and Retry
  behavior, including an already-open home tab whose next request is Play.
- Check the workspace's 750 monthly free instance hours, outbound bandwidth
  and build minutes. Confirm billing settings before launch. Free instances
  may restart at any time. The 30-second reconnect grace period only works
  while the original process retains the room.

## 4. Cut over and recover

1. Record the prior DNS values and confirm the previous working deployment
   is available. Choose a quiet window and tell players that active rooms
   can close. Each restart or deployment can discard in-memory games.
2. Add [`www.checkersonline.link` on Render](https://render.com/docs/custom-domains).
   Apply the assigned DNS records, verify managed TLS and check that the
   apex domain redirects to `www`.
3. Repeat the health, direct room reload and two-player checks on the public
   domain. Watch for unexpected HTTP 429s, failed negotiations and disconnects.
4. If the first cutover fails, restore the previous DNS target if it is still
   operational. For subsequent releases, [roll back](https://render.com/docs/rollbacks)
   to a known-good combined deployment. Recheck both players and ask open
   tabs to reload. In-memory games cannot be recovered by rolling back.

## Evidence so far

A temporary .NET 10 Release publish with the existing client build copied
into `wwwroot` served both browser routes, JavaScript, CSS, favicon, manifest
and health endpoint on one port. Missing asset, hub and API paths returned
404. All 19 client tests passed against that server, including the live
SignalR contract. The Docker image, Render proxy behavior and public domain
cutover remain to be implemented and verified.
