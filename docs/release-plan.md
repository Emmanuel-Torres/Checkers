# Deploying Checkers Online

[Play on the public site](https://www.checkersonline.link/) · [CI runs](https://github.com/Emmanuel-Torres/Checkers/actions/workflows/deploy.yml) · [Public image](https://github.com/Emmanuel-Torres/Checkers/pkgs/container/checkers)

## Production

One Free Render web service runs the [root Docker image](../Dockerfile).
ASP.NET Core serves the React build from `wwwroot`, handles `/` and `/room`
and hosts SignalR at `/hubs/checkers`. Both clients use the same origin.
The container runs as a non-root user and binds to `0.0.0.0` on Render's
`PORT`. Its health check is `GET /healthz` (200, plain text `ok`).

| Setting | Live configuration |
| --- | --- |
| Public host | `www.checkersonline.link` |
| Root domain | `checkersonline.link` redirects to `www` and preserves the path |
| Cloudflare | Both hosts use proxied A records pointing to Render. Both names are verified with certificates on Render. |
| Render | One Oregon instance, Existing Image, Production, no registry credential |
| Service address | [checkers-online-iult.onrender.com](https://checkers-online-iult.onrender.com/) must remain enabled for the hosted checks |

### Operating limits

- **Game state.** Keep one instance. Rooms and connection limits live in memory.
  A disconnected player gets 30 seconds to resume on the same running process.
  A restart or deployment ends every active game. Choose a quiet time to merge.
- **Cold starts.** [Render Free](https://render.com/docs/free) can sleep after
  15 minutes without incoming HTTP requests or WebSocket messages. Render can
  display a loading page before React starts. From an open Home tab, Play
  shows Connecting. Failed starts offer Retry after four attempts.
- **Costs.** At launch the Hobby workspace included 750 free instance hours,
  5 GB of bandwidth and two custom domains. These limits are shared. Review
  usage and billing before adding services or domains. Domain renewal is separate.
- **Network limits.** The hub allows 60 starts per minute per public address.
  Established transports can continue. Commands have a separate quota of
  40 per connection per five seconds. [Program.cs](../src/checkers-api/Program.cs)
  enables the [Cloudflare address check](../src/checkers-api/Hubs/ConnectionNetwork.cs)
  only for the configured production Render web service. Invalid or missing
  values fall back to the peer address. Direct clients cannot opt in with headers.
  [Free instances cannot receive private traffic](https://render.com/docs/private-network).
  Before changing ingress or enabling private access, clear
  `TrustedRenderFreeServiceId` and redeploy. Review proxy trust and repeat the
  two-network test before enabling it again.

## Release workflow

1. [CI](../.github/workflows/deploy.yml) runs the API, client and deployment
   tests. Pull requests also [build and check](../.github/actions/check-image/action.yml)
   the Linux AMD64 image with read-only permissions.
2. On a push to `main`, the publishing job builds and tests the merged revision,
   then [publishes](../scripts/publish-image.sh) it to GHCR under the commit SHA.
   It pulls the digest anonymously, compares Docker image IDs and repeats the
   HTTP and SignalR checks. The repository and package are public. Keep secrets
   out of the build context. CI does not delete image versions.
3. The [deployment job](../scripts/deploy-render.mjs) serializes releases for
   this service, checks the Free plan and current `main` revision, then passes
   the exact verified digest to Render. It confirms the live deployment before
   and after testing the service address. The Actions summary records the
   source revision, image digest, deploy ID and result.

Use the [repository variables](https://github.com/Emmanuel-Torres/Checkers/settings/variables/actions)
`RENDER_SERVICE_ID` and `RENDER_DEPLOYS_ENABLED`. The service ID must match
the reviewed service in [appsettings.json](../src/checkers-api/appsettings.json).
Store `RENDER_API_KEY` only in the protected GitHub environment `render`,
restricted to the `main` branch. The workspace key needs Services Read and
Deploys Run. Keep access to environment variables and secret files disabled.

## Verify the public site

From the repository root with Node.js 24, Bash, curl and jq installed, run
the following checks against the public host. They cover redirects, assets,
404s, WebSocket negotiation, a move and session recovery.

```sh
(
  set -eu
  (cd src/checkers-client && npm ci)
  site=https://www.checkersonline.link
  test "$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' https://checkersonline.link/room)" = "301 $site/room"
  node scripts/check-http.mjs "$site"
  work=$(mktemp -d)
  trap 'rm -f "$work/vitest.json" && rmdir "$work"' EXIT
  VITE_TEST_HUB="$site/hubs/checkers" bash scripts/check-live.sh "$work"
)
```

For local testing, follow the [README](../README.md#local-development).
For an isolated connection-limit check, run
`node scripts/check-connection-limit.mjs https://checkers-online-iult.onrender.com`
and dispatch [Check hosted SignalR](../.github/workflows/check-hosted.yml)
on `main` from a second network as the script approaches start 61.
The runner must join and resume between two confirmed 429s while the first
game keeps playing. Check that the first network can connect after reset.
This consumes the first network's allowance, so keep it out of normal CI.

## Pause and recover

1. Set `RENDER_DEPLOYS_ENABLED` to `false` to pause new deployments. Tests
   and publication continue. Inspect queued runs and Render deployments.
   Changing the flag does not cancel work already running.
2. If a release fails, identify the failing step in Actions. Compare the
   live digest on Render with the job summary. Check the service address
   separately from the public host to isolate DNS, TLS or proxy problems.
3. Correct configuration issues and rerun the public checks. For a code fix,
   verify the PR and confirm the failed run has settled. Re-enable deployments
   before merging the fix. This project uses forward fixes without a version
   rollback procedure. Players who lose a room must reload and start a new game.
4. Confirm the intended revision is live and repeat the public checks.
   Restoring the flag to `true` alone does not deploy commits skipped during
   the pause. Review any intervening pushes before resuming.

## Launch record

- **December 21, 2026.** [The first automated deployment](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50886324750)
  verified the public registry round trip. The [network limit release](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50890247180)
  passed 157 API tests, 18 offline client tests, eight deployment tests and
  the live contract. A [second network](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50891921957)
  joined and resumed while the first received 429 on start 61.
- **Cold starts.** Three separate idle shutdowns produced usable forms in
  14.91 seconds via Home, 13.54 seconds via an already open tab and 15.22
  seconds via a direct room visit. A simulated failure followed by Retry
  recovered in 1.34 seconds. A local process restart cleared both seats.
- **December 22, 2026.** The public launch used commit
  `54d59476e7a7c740d14ae3acbe1265a44e6a4c5d` and Render deployment
  `dep-dckokfss728c73b3jp00` with the following image.

  ```text
  ghcr.io/emmanuel-torres/checkers@sha256:2914828ad6555af63ac5ccff53f558e6b22eb5bfe45ddb72557a3fe832b4be57
  ```

  The public and Render addresses served matching HTML. HTTPS, root redirects,
  both routes, ten assets and WebSocket upgrades passed. Desktop and
  touch-emulated mobile Chromium clients finished a 28-turn game, reconnected
  and played a rematch turn. A separate 15-minute game from 02:39 to 02:54 UTC
  completed 11 turns and ten health checks without a reconnect. The deployment
  stayed unchanged throughout the pause. Automatic releases resumed after
  verification. **Real cellular play remains unverified.**
