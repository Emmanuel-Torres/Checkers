# Checkers Online release plan

**Planned for the first hobby release · Updated December 21, 2026**

Track delivery and verification in the [phased implementation checklist](Implementation/render-release.md).

GitHub Actions builds and tests one Docker image per release, publishes it
to GitHub Container Registry (GHCR) and tells Render to run that exact image
on one Free web service. ASP.NET Core serves the React build and runs the
existing SignalR hub. Keep both source projects and the current local
development workflow. Target $0 in recurring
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

The [root Dockerfile](../Dockerfile) builds one image for
[Render's required `linux/amd64` platform](https://render.com/docs/deploying-an-image).
The [build and run instructions](../README.md#run-the-release-image) use the
repository root as the context. [Docker's ignore file](../.dockerignore) limits
the inputs to the client and API sources, configuration and dependency manifests.
The existing [Compose file](../docker-compose.yml) still uses per-project builds.

| Stage | Work | Output |
| --- | --- | --- |
| Node.js 24 | Run `npm ci` and `npm run build` in `src/checkers-client` | Vite's `dist/` directory |
| .NET 10 SDK | Restore and publish `src/checkers-api` in Release mode | Published API files |
| ASP.NET Core 10 runtime | Copy API files to `/app/` and the **contents** of `dist/` to `/app/wwwroot/` | One non-root process running `dotnet checkers-api.dll` from `/app` |

Only the compiled public files belong under `wwwroot`. Keep the application
DLLs and configuration outside it. No Node.js process, Nginx or SWAG is
needed in the final image. Keep the existing Docker setup available through
cutover, then retire it once the rollback path has been verified.

### Routing in Program.cs

[Program.cs](../src/checkers-api/Program.cs) serves the client when `wwwroot` is
present. The [local release preview](../README.md#preview-the-single-port-release)
uses the same layout as the release image. The health endpoint returns plain text
`ok` outside the hub connection policy. Configure trusted proxy handling before
the limiter as described in section 3.

Use [static file middleware](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/static-files?view=aspnetcore-10.0)
because Docker copies the assets into the runtime image after .NET publishes.
Use [explicit fallback routes](https://learn.microsoft.com/en-us/dotnet/api/microsoft.aspnetcore.builder.staticfilesendpointroutebuilderextensions.mapfallbacktofile?view=aspnetcore-10.0)
so a mistyped hub path cannot return HTML. Keep the server routes aligned with
the [React routes](../src/checkers-client/src/App.tsx) for `/` and `/room`.
HTML and unversioned files require revalidation. Files under `/assets/` with
Vite's eight-character hash suffix are immutable for one year.

During development, keep Vite on port 3000 and the API on port 5000 with
the [existing proxy](../src/checkers-client/vite.config.ts). A frontend edit
should still appear without rebuilding Docker.

## 2. Build once and deploy the tested image

The [CI workflow](../.github/workflows/deploy.yml) runs separate read-only
client and API checks on standard Ubuntu runners. After both pass, pull
requests run the [container check](../.github/actions/check-image/action.yml)
with read-only access. Pushes to this repository's `main` run that same check
in the publishing job. A merged commit gets its own build. Deployment
stays paused until the Render service and GitHub environment are ready.

1. Run `dotnet build src/checkers-api -c Release` and
   `dotnet test src/checkers-api.tests -c Release`, including the SignalR suite.
2. Run `npm ci`, `npm run build` and `npm test` in the client directory.
3. Build the root Dockerfile once from a clean checkout. Start the image with a
   test port, wait for `/healthz`, then check the HTTP responses above.
4. Set `VITE_TEST_HUB` to the running container's hub URL and rerun `npm test`.
   Require the two-client test to execute. Verify that a direct room reload
   loads all assets and restores the same board.
5. On `main`, tag the tested local image with the full commit SHA and push
   it to `ghcr.io/emmanuel-torres/checkers` using the workflow's
   [`GITHUB_TOKEN`](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry).
   The [publication script](../scripts/publish-image.sh) checks the package's
   public visibility and repository link and captures the manifest digest from the push.
   Log out of GHCR and use a fresh Docker configuration to pull anonymously by
   `ghcr.io/emmanuel-torres/checkers@sha256:<digest>`, confirm the local
   image ID matches the tested image and repeat the HTTP and live checks.
   The digest identifies the image contents even if a tag moves. Only a passing
   round trip sets `needs.publish.outputs.image` and records the verified
   reference, source commit and run link in the Actions summary.
6. After publication succeeds, the read-only [deploy job](../scripts/deploy-render.mjs)
   checks the Free service and rechecks the tip of `main` inside the service's
   concurrency group. It skips superseded commits. The job verifies the checksum of
   [Render CLI 2.45.0](https://github.com/render-oss/cli/releases/tag/v2.45.0) and
   runs `deploys create` with the full digest in `--image` and a 12-minute limit
   on `--wait`. It checks the live deployment ID and digest before and after
   the HTTP and two-player SignalR checks. Negotiation must lead to a WebSocket
   connection. The Actions summary records the commit, digest, result and
   deployment ID when available.

### Enable or pause Render releases

1. Check [Free usage and billing](https://render.com/docs/free) in the intended
   workspace before creating a service. Confirm sufficient remaining instance
   hours and outbound bandwidth. Stop if this would require paid resources.
   Launch and verify the first image as described in section 3.
2. Create the [GitHub environment](https://github.com/Emmanuel-Torres/Checkers/settings/environments)
   `render`. Under **Selected branches and tags**, allow only the branch `main`.
   Use a dedicated [Render API key](https://render.com/docs/api-keys) for the
   intended workspace with **Services → Read** for service configuration and
   **Deploys → Run** for deployment and status checks. Leave access to environment
   variables and secret files off. These permissions extend across the workspace.
   Save `RENDER_API_KEY` as an environment secret. Keep it out of repository
   variables, PR jobs and the application.
3. In [repository Actions variables](https://github.com/Emmanuel-Torres/Checkers/settings/variables/actions),
   set `RENDER_SERVICE_ID` to the verified service's `srv-…` ID. Set
   `RENDER_DEPLOYS_ENABLED` to `true` last. Both are repository variables so
   Actions can evaluate the job condition and concurrency group before it starts.
   Only an eligible push to `main` can start a release.
4. To pause, set `RENDER_DEPLOYS_ENABLED` to `false`. CI and GHCR verification
   continue. Review queued runs and allow any submitted Render deployment
   to settle before cutover or rollback. Changing the switch does not cancel
   an existing run. If the CLI times out, inspect Render before retrying.
   Resuming the switch alone does not deploy an older image.

### Cost and registry access

The [Checkers repository](https://github.com/Emmanuel-Torres/Checkers) is public,
so [standard GitHub-hosted runners](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
are free. [GHCR currently includes image storage and bandwidth at no charge](https://docs.github.com/en/billing/concepts/product-billing/github-packages).
The [Checkers package](https://github.com/Emmanuel-Torres/Checkers/pkgs/container/checkers)
is public. Anyone can pull the image. Keep secrets out of its layers and
leave the registry credential unset in Render. Only the trusted publication
job needs package write access. Store the Render API key in a
[GitHub deployment environment](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
restricted to `main`.

The existing Docker Hub account is an alternative if we change registries.
GHCR lets Actions publish without another account token. Maintain a single
registry. Retain all versions, including untagged ones. CI never deletes
packages or versions. Before introducing any cleanup, record and exclude the
first verified candidate, Render's configured default, the live image and
every reserved rollback digest. Verify each can still be pulled by digest.
If the protected set cannot be established, leave all versions in place.

## 3. Validate Render before switching DNS

- After the first verified GHCR push, create one [image-backed web service](https://render.com/docs/deploying-an-image)
  on Free compute. Select **Existing Image** and enter the verified digest
  reference. Creation triggers the first pull. Subsequent releases come
  from Actions. Render never builds the repository. Always specify the
  intended digest for manual deployments as well. Leave the registry credential
  unset. Use one instance with `ASPNETCORE_ENVIRONMENT=Production` and let
  Kestrel bind to `0.0.0.0` on Render's `PORT` at runtime.
  Set [HTTP health checks](https://render.com/docs/health-checks) to `/healthz`.
  Test the assigned `onrender.com` address first.
- **Verified on Render** — The [connection budget](core-release-audit.md#2-resolved-on-render--shared-connection-budget)
  passed the two-network test.
  [Phase 7](Implementation/render-release.md#phase-7--keep-connection-limits-independent)
  trusts Cloudflare's single client address only on the reviewed Free service.
  Disable that trust before switching plans or adding another ingress path.
  Repeat the two-network check after any such change.
- Test [WebSockets](https://render.com/docs/websocket) over HTTPS with two
  browsers. Create, join, play, interrupt a connection, resume within 30
  seconds, finish, rematch and leave. Repeat with a phone on cellular data.
- [Phase 8](Implementation/render-release.md#phase-8--handle-a-sleeping-service)
  verified cold visits to `/` and `/room`, Play from an idle tab and Retry after
  a failed connection on Wi-Fi. The three startup paths took 13.54–15.22 seconds
  to reach a usable form in these tests. [Render Free](https://render.com/docs/free)
  sleeps after 15 minutes without inbound HTTP requests or WebSocket messages.
  Allow for longer wake times. Real cellular recovery still needs verification.
- Check the workspace's 750 monthly free instance hours, outbound bandwidth
  and any other metered usage. Confirm billing settings before launch. Free instances
  may restart at any time. The 30-second reconnect grace period only works
  while the original process retains the room.

## 4. Cut over and recover

1. Record the prior DNS values and rehearse switching between the candidate and
   fallback digests. Pause automated deploys for the switch.
   Choose a quiet window and tell players that active rooms
   can close. Each restart or deployment can discard in-memory games.
2. Add [`www.checkersonline.link` on Render](https://render.com/docs/custom-domains).
   Apply the assigned DNS records, verify managed TLS and check that the
   apex domain redirects to `www`.
3. Repeat the health, direct room reload and two-player checks on the public
   domain. Watch for unexpected HTTP 429s, failed negotiations and disconnects.
4. If the first cutover fails, restore the previous DNS target if it is still
   operational. For subsequent
   releases, [roll back](https://render.com/docs/rollbacks) to the recorded
   known-good GHCR digest. Render must still be able to pull it. Recheck both
   players and ask open tabs to reload. Rollback cannot restore lost games.
5. After cutover or recovery, review pending commits and resume automation
   once the service is healthy and any failed revision can no longer deploy.

## Evidence so far

The local Release publish and [Phase 4 container](Implementation/render-release.md#phase-4--build-one-portable-docker-image)
passed the HTTP, live SignalR and two-player checks. The non-root image worked
with its default port 8080 and with `PORT=10000`. After a container restart,
both players saw the room close and could start a new game.
[Phase 5](Implementation/render-release.md#phase-5--test-and-publish-one-release-image)
verified a public GHCR digest with matching pre-push and post-pull image IDs.
The [first Render release](https://checkers-online-iult.onrender.com) passed HTTP,
WebSocket and two-player Safari checks. [GitHub Actions](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50886324750)
then deployed the next verified GHCR digest to the same Free instance and confirmed
its live identity and hosted behavior. The [Phase 6 evidence](Implementation/render-release.md#phase-6--deploy-the-verified-ghcr-image-from-github-actions)
records both digests. [Phase 7](Implementation/render-release.md#phase-7--keep-connection-limits-independent)
verified independent connection budgets on the assigned hostname. Public DNS cutover remains pending.
