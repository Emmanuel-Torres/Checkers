# Checkers Online release — implementation checklist

**Status — Phase 8 startup and recovery checks passed on Wi-Fi.** The existing
client handled three independent cold starts. Real cellular play remains open.
The public domain passed Phase 10. This checklist records the launch before cleanup.
The [release plan](../release-plan.md) defines the architecture.

## Working through the checklist

- Work in order, one phase at a time. Review each nested change before continuing.
  Stop at the end of each phase and present its evidence before starting the next.
- Mark a nested step complete when its change is in place. Mark the parent in both
  sections only after its validation passes. Record the revision, commands, results
  and any remaining issue under that phase. Keep the evidence through final review.
- Keep release work on a branch until the [CI workflow](../../.github/workflows/deploy.yml)
  reaches `main`. A push to `main` that still contains the old workflow can trigger a VM deployment.
- Phases 1–4 prepare the repository and image. Phase 5 publishes to GitHub Container
  Registry (GHCR). Phases 6–9 use the Render service address.
  Only Phase 10 changes public DNS. Phase 11 retires the old deployment files.
  Listing these steps does not start a deployment or authorize a domain change.

Keep the [local development workflow](../../README.md#local-development), the relative
`/hubs/checkers` URL, the current rules and the [recovery behavior](../core-release-audit.md)
intact. Use one in-memory API instance. Draws, matchmaking, persisted games and
horizontal scaling are outside this release.

**Release identity** — For each release, GitHub Actions builds the image once.
The full commit SHA identifies the source. The registry digest identifies the
exact published image. Carry the full reference
`ghcr.io/emmanuel-torres/checkers@sha256:<digest>` from verification through
deployment and rollback. Never deploy by `latest` or rebuild a tested candidate.
Use GHCR as the only release registry. The [cost and access assumptions](../release-plan.md#cost-and-registry-access)
cover the public repository, public GHCR package and Render Free service.

## Checks shared across phases

| Check | Procedure |
| --- | --- |
| Client | In `src/checkers-client`, run `npm ci` on a clean checkout, then `npm run build` and `npm test`. |
| API | From the root, run `dotnet build src/checkers-api -c Release` and `dotnet test src/checkers-api.tests -c Release` with loopback access. Include the SignalR cases. |
| Live contract | In the client directory, set `VITE_TEST_HUB` to the running service's HTTP(S) URL ending in `/hubs/checkers` and run `npm test`. Confirm the two-client test ran and passed. |
| Two-player game | In separate browser sessions, create, join, start and exchange moves. Reload `/room`, then interrupt and restore a connection within 30 seconds. Confirm the board and turn match, play the next move once, finish, rematch and leave. Verify both sessions clear. |

For browser evidence, identify the target and device. Omit tokens, player names and
raw connection URLs. A hosted service restart clears all rooms. The recovery check
requires the same server process to survive the interruption.

## Phase 1 — Replace automatic VM deployment with CI

Start here before merging release work. Preserve the Compose files and any working VM.

### Summary

- [ ] **1.1 Run checks without deploying.** A pull request or merge reports client and API results in
      GitHub Actions.

### Detailed implementation

- [ ] **1.1 Run checks without deploying.**
  - [ ] **1.1.1** Remove the automatic Compose invocation and self-hosted runner dependency from
        `.github/workflows/deploy.yml`. Preserve the last working VM release reference for rollback.
  - [x] **1.1.2** Run checks on pull requests and pushes to `main` using a standard GitHub-hosted
        Ubuntu runner. Use Node.js 24, the SDK selected by `global.json` and the client lockfile.
        Give the jobs read-only repository access. Keep pull requests isolated from package writes
        and deployment credentials.
  - [x] **1.1.3** Report separate client and API results using the shared commands above. Leave the
        container contract to Phase 5.

### Validation and test coverage

- [x] 1.1 — Review the workflow triggers and permissions. Run the client and API checks locally.
- [x] 1.1 — Confirm the workflow no longer uses Compose or a self-hosted runner. Keep the Compose files.
- [ ] 1.1 — Verify the last working release against the VM or its deployment records before
      relying on it for rollback.
- [x] 1.1 — Inspect both jobs on a pull request and confirm a failed check reports failure on GitHub.
- [x] 1.1 — Confirm the first push to `main` runs checks without
      invoking the VM, Compose, GHCR publication or Render.

**Local evidence · December 21, 2026** — Used a clean source export of `8adf8ef` on macOS
with Node.js 24.21.0 and .NET SDK 10.0.405. The shared client commands passed with 18 tests.
The live TypeScript contract was skipped without `VITE_TEST_HUB` as planned for Phase 5.
The Release build passed with no warnings or errors and all 136 API tests passed, including
SignalR. A temporary failing Vitest case returned exit code 1. The clean suite passed again
after removing it. `actionlint` 1.7.12 and local trigger and permission checks passed.

**GitHub Actions · December 21, 2026** — On [PR #11](https://github.com/Emmanuel-Torres/Checkers/pull/11),
the [failure check](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50862231528)
at `81cb112` failed only the temporary Vitest case. The Client job exited with code 1.
The API job passed all 136 tests independently. The temporary test was removed before merge.

The [clean PR run](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50862489445)
at `184d54e` and the [first push to main](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50862761105)
at `9753358` had identical source trees. Both ran the shared commands on GitHub-hosted
Ubuntu 26.04 with read-only access. Both builds passed on each run, along with 18 client
tests and 136 API tests. The live contract remains gated until Phase 5. Only Client and
API ran. Neither workflow invoked the VM, Compose, GHCR publication or Render.

**VM history** — The [old workflow at 372f1b5](https://github.com/Emmanuel-Torres/Checkers/blob/372f1b57d4160825ef30e4048f49cd59e08e4fae/.github/workflows/deploy.yml)
is preserved. [Run 51](https://github.com/Emmanuel-Torres/Checkers/actions/runs/49884771969)
was cancelled. GitHub returned no successful deployment runs or deployment records.
The [preceding main revision](https://github.com/Emmanuel-Torres/Checkers/commit/944e2603301cf36a95e0321448411396ee351880)
is a historical reference only. Neither revision is a verified rollback target.

### Completion criteria

- [x] **1.1** — Both events produce visible test results and neither deploys the app. Record the results
      and stop for review.

## Phase 2 — Prepare the public client

Keep the existing Home, Create / Join, waiting room and game screens.

### Summary

- [x] **2.1 Publish the supported routes and metadata.** Players see the Checkers Online name and
      working assets in the browser.

### Detailed implementation

- [x] **2.1 Publish the supported routes and metadata.**
  - [x] **2.1.1** Remove the empty `/demo` route from [App.tsx](../../src/checkers-client/src/App.tsx)
        and delete its unused view. Keep `/` and `/room` as the public browser routes.
  - [x] **2.1.2** Replace the sample names and missing icon references in
        [manifest.json](../../src/checkers-client/public/manifest.json). Use existing, correctly sized assets
        and the application's black background.

### Validation and test coverage

- [x] 2.1 — Run the client checks. Inspect the built manifest and resolve every listed icon against
      `dist/`. Confirm the browser loads the Home screen and Play opens the room form.
- [x] 2.1 — Verify both routes still work with Vite's development proxy and there is no remaining demo
      import.

**Local evidence · December 21, 2026** — Tested the Phase 2 changes on top of `9753358`.
In `src/checkers-client`, `npm ci`, `npm run build` and `npm test` passed with 18 offline tests.
With the development API on port 5000 and Vite on 3000, rerunning `npm test` with
`VITE_TEST_HUB` pointing at Vite's `/hubs/checkers` passed all 19 tests, including the
two-client contract.

The built HTML's assets resolved under `dist/`. Vite returned the same manifest and
favicon with HTTP 200 and the expected content types. The ICO contains the original
128 × 128 PNG unchanged. A search of the client source and build found no demo references
or sample metadata.

In the macOS in-app browser at 1280 × 720, Home loaded with its logo, Play opened
`/room`, and refreshing that URL restored the form. Both Join and Create displayed
their controls, and Back returned to Home.

### Completion criteria

- [x] **2.1** — The client build contains the intended public files and both supported screens open.
      Record the results and stop for review.

## Phase 3 — Serve React and SignalR on one port

Use the Phase 2 build in a temporary publish directory. This phase can be reviewed without Docker.

### Summary

- [x] **3.1 Serve the game from ASP.NET Core.** A player can visit or reload a room on the same host
      that runs the game.
- [x] **3.2 Expose a health endpoint.** The hosting service can tell whether the API is responding.

### Detailed implementation

- [x] **3.1 Serve the game from ASP.NET Core.**
  - [x] **3.1.1** Enable static file serving from `wwwroot` in
        [Program.cs](../../src/checkers-api/Program.cs). Keep hub routing, the connection policy and
        command limits intact.
  - [x] **3.1.2** Map only `/` and `/room` to `index.html` without redirecting. Revalidate the HTML on
        navigation. Apply long-lived immutable caching only to fingerprinted assets.
  - [x] **3.1.3** Document how to place the contents of Vite's `dist/` under the published API's
        `wwwroot/` for local testing. Keep generated assets out of source control.
- [x] **3.2 Expose a health endpoint.**
  - [x] **3.2.1** Map `GET /healthz` to a small HTTP 200 response outside the hub policy. Do not
        allocate a room, open a hub connection or expose configuration.

### Validation and test coverage

- [x] 3.1 — Add API routing coverage. Run the API checks and exercise a Release publish containing real
      client files. Compare HTML for both paths, load the referenced assets and check content types and
      cache headers.
- [x] 3.1 — Require 404s for missing files, unknown hub and API paths, and requests for private
      configuration. Run the live contract and two-player game against the published API. Keep local
      Vite on 3000 and the API on 5000.
- [x] 3.2 — Verify that repeated health requests return 200 with the expected body, even when the hub
      connection budget is exhausted.

**Local evidence · December 21, 2026** — Tested the Phase 2 and 3 changes on top of
`9753358`. The shared Release build had no warnings or errors. All 151 API tests passed,
including [routing](../../src/checkers-api.tests/Integration/ClientRoutingTests.cs) and
the hub limit test. The shared client build and 18 offline tests passed. All 19 tests
passed against both the [single-port Release publish](../../README.md#preview-the-single-port-release)
and the Vite proxy on 3000 with the development API on 5000.

Both browser routes returned the built HTML without redirects. Conditional requests
returned 304. Every published client file matched the build and its expected media type.
Only fingerprinted assets received one-year immutable caching. All 13 missing or private
paths tested returned 404. Three health requests returned 200 and `ok` between two hub
negotiations that returned 429.

**Two-player check** — Two macOS in-app browser sessions at 1280 × 720 used the same
published API on port 5080. A temporary loopback relay interrupted only the guest.
After five turns, a guest reload retained `/room` and the seat. A separate 6.5-second
outage showed the pause and reconnect dialogs. Both boards and the turn matched after
recovery. The next move applied once. The 28-turn game included promotion, multiple
jumps and matching win/loss screens. A rematch reset the board. After leaving and
dismissing the closure notice, both tabs reloaded to the room form.

### Completion criteria

- [x] **3.1–3.2** — One running API serves both screens, gameplay and health. Refresh preserves the room
      URL and a live seat. Record the results and stop for review.

## Phase 4 — Build one portable Docker image

Use the routing and publish layout from Phase 3. Preserve the existing per-project images for fallback.

### Summary

- [x] **4.1 Package the complete game.** A clean checkout produces one image that runs the site on a
      chosen port.

### Detailed implementation

- [x] **4.1 Package the complete game.**
  - [x] **4.1.1** Use the repository as the Docker context. Extend
        [.dockerignore](../../.dockerignore) to exclude local SDKs, environment files, credentials, dependencies
        and generated output, including `.dotnet/` and `dist/`.
  - [x] **4.1.2** Add a root [Dockerfile](../../Dockerfile) with separate Node.js 24 client and .NET 10 SDK publish
        stages. Install from the lockfile and publish the API in Release mode.
  - [x] **4.1.3** Copy published API files to `/app/` and the contents of `dist/` to `/app/wwwroot/` in
        the ASP.NET Core 10 runtime stage. Run only the API as a non-root user. Target `linux/amd64`
        for the release image, including when developing on an ARM machine.
  - [x] **4.1.4** Bind the container to `0.0.0.0` using the runtime `PORT`. Document a local default and
        [build and run commands](../../README.md#run-the-release-image). Preserve development launch settings.

### Validation and test coverage

- [x] 4.1 — Build from the repository root without local build outputs. Start the same image with the
      default port and a different supplied port. Check the process user and ensure the final image
      excludes Node.js, SDKs, Nginx and source trees.
- [x] 4.1 — Repeat the Phase 3 HTTP checks, live contract and two-player game against the container.
      Restart it and verify the client reports a lost room and allows a new game.

**Local evidence · December 21, 2026** — Tested the Phase 2–4 working tree on top of
`9753358` using Docker Desktop on Apple Silicon. Buildx checks passed without warnings.
All 112 files in the filtered context matched tracked source paths. No local build outputs
were included. The cached SDK was too old for `global.json`, so the build refreshes base
images with `--pull`.

```sh
docker buildx build --platform linux/amd64 --pull --load -t checkers-online:phase-4 .
```

Both runs used local image ID
`sha256:dca3b5b1e5bbbce002237cfba787fc5a954f071e3151348bd4a079ee0fd96ad5`.
With the default port and with `PORT=10000`, Kestrel listened on `0.0.0.0` at 8080
and 10000 respectively. In both containers, `dotnet` ran as PID 1 with UID 1654.
There were no mounts, SDKs, Node.js, Nginx or application source trees.

Both ports passed the Phase 3 HTTP checks, including asset bytes and media types,
cache headers, 304 revalidation and all 13 expected 404s. The client build and 18
offline tests passed. With `VITE_TEST_HUB` set for each container, all 19 tests passed
on each run. Health returned `200 ok` three times while negotiations returned 429.

**Two-player check** — Two macOS in-app browser sessions at 1280 × 720 played through
the default-port container. A reload on turn five and a separate nine-second guest
network interruption preserved the seat, board and turn. The next move applied once.
The 28-turn game, rematch and leave checks passed. Restarting the container during
another game produced a room-closed notice for both players. They started a fresh game,
exchanged moves and left. Both sessions reloaded to empty room forms.

### Completion criteria

- [x] **4.1** — A single non-root image works on either port with no host-mounted files or other
      services. Record the results and stop for review.

## Phase 5 — Test and publish one release image

Extend Phase 1 using the working image from Phase 4. Review 5.1 before enabling the first
registry write in 5.2. Keep Render deployment disabled throughout this phase.

### Summary

- [x] **5.1 Catch packaging failures before release.** GitHub shows whether the actual container can
      serve a game.
- [x] **5.2 Publish the tested image.** Each eligible main branch build produces a verified GHCR
      reference that can be deployed again without recompiling.

### Detailed implementation

- [x] **5.1 Catch packaging failures before release.**
  - [x] **5.1.1** After both source checks pass, build the root Dockerfile once for `linux/amd64`.
        Load the result into the runner's Docker engine and capture its local image ID. Start an
        isolated container from that ID and wait for `/healthz` with a bounded timeout.
  - [x] **5.1.2** Make the job require the HTTP route checks and live contract against that container.
        Fail if the hub URL is missing or the contract is skipped.
  - [x] **5.1.3** Always clean up the test container. Keep the local image on that runner for 5.2.
        Record the commit and local ID. Remove sensitive values from diagnostics.
- [x] **5.2 Publish the tested image.**
  - [x] **5.2.1** Keep pull requests read-only. On a trusted push to `main`, run the same 5.1 steps
        in a job with `contents: read` and `packages: write`. Authenticate to GHCR with the job's
        `GITHUB_TOKEN` only after all checks pass. Keep Render credentials out of this job.
  - [x] **5.2.2** In that same job, tag the tested local ID as
        `ghcr.io/emmanuel-torres/checkers:sha-<full-commit-sha>` and push it. Link the package to
        this repository and verify public visibility. Capture the registry manifest digest from the push.
  - [x] **5.2.3** Log out, pull anonymously by digest and compare the pulled image's local ID
        with the tested ID. Run the HTTP and live checks against the pulled image. Output the
        verified digest reference only on success. Save the commit, digest and workflow run together.
  - [x] **5.2.4** Keep verified images available in GHCR for redeployment. Protect the first candidate
        and, once selected, the configured default, live and rollback digests from cleanup.

### Validation and test coverage

- [x] 5.1 — Run the complete workflow on a clean checkout. Confirm a broken asset, failed startup or
      skipped live contract fails the job. Restore the working inputs and record the passing run.
- [x] 5.1 — Record a two-browser reload against the candidate image. A successful hub contract alone
      does not exercise React routing.
- [x] 5.2 — Confirm a pull request, including a fork, cannot publish. Confirm a failed source or
      container check prevents the push. Inspect a successful `main` run for a single image build,
      a public package and matching local IDs before and after the registry round trip.
- [x] 5.2 — Exercise a missing digest, a mismatched image and a failed post-pull check. Each must
      leave the candidate ineligible for deployment. A registry push alone must never trigger Render.

**5.1 review · December 21, 2026** — On [PR #12](https://github.com/Emmanuel-Torres/Checkers/pull/12),
both source jobs passed but [the missing favicon](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50868378058)
failed the container job at `8d69135`. After restoration, the [read-only run](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50868702403)
at `95dbbe4` passed both source jobs, one AMD64 build, HTTP checks including ten assets
and the live two-client contract. The tested local ID was
`sha256:1281bb5c491a023a991a8c8e5c68f2d967248bd02f36ccb683d56769a771dd8d`.
The [verification script](../../scripts/verify-image.sh) rejected an immediate container exit
and cleaned up. Local checks also rejected a missing hub URL and a skipped live assertion.

**Browser evidence** — The local candidate built from `dd60538` with the same application
files ran on Docker Desktop. Two macOS in-app browser sessions at 1280 × 720 reloaded
`/room` independently after three turns. Both kept their seats, board and turn.
The next move applied once, and both forms cleared after leaving.

**5.2 visibility decision** — The [first main run](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50869644536)
at `ab8ee1e` stopped after the push because the package was public. That version is
unverified. The approved release plan now keeps the [Checkers package](https://github.com/Emmanuel-Torres/Checkers/pkgs/container/checkers)
public and requires an anonymous pull by digest before accepting a candidate.

**5.2 failure checks** — Local Docker and package API doubles exercised the
[publication script](../../scripts/publish-image.sh). A PR, fork, other branch or unexpected
package visibility was rejected before login. Missing and malformed digests, a different pulled ID
and a failed post-pull test all left the verified output empty. Only the passing case
emitted the expected digest. The [retention policy](../release-plan.md#cost-and-registry-access)
keeps all GHCR versions. The Phase 5 workflow neither deleted images nor invoked Render.

**First verified candidate · December 21, 2026** — [PR #13](https://github.com/Emmanuel-Torres/Checkers/pull/13)
[passed read-only checks](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50870620804)
with publication skipped. The fork and branch guards were tested locally. The publishing
job depends on both source jobs and requires the local container checks to pass before login.
[Main run 50870885080](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50870885080)
at `8feeec8db2ad69fcdb86729f5604da0c5eaa0e49` passed 151 API tests and 18 offline client
tests, built one AMD64 image and verified the public package link. The tested and pulled
IDs both matched the following digest. Preserve this version for redeployment.

```text
ghcr.io/emmanuel-torres/checkers@sha256:8f4770857a45518809841bac495fc8c06b66c5f2d6b9ed34a1bae0fcfa27719a
```

Both the local runner image and the anonymous digest pull passed HTTP and live SignalR
checks. A separate anonymous Docker Desktop pull matched the source revision and image ID.
On that exact image, two macOS in-app browser sessions at 1280 × 720 reloaded `/room`
after three turns, retained the same board and turn, played the next move and left.
No Render deployment occurred.

### Completion criteria

- [x] **5.1–5.2** — A successful `main` run produces one tested, pullable image and an unambiguous
      digest. Record the results and stop for review before creating a service.

## Phase 6 — Deploy the verified GHCR image from GitHub Actions

Start after Phase 5 passes and the free-tier preflight below succeeds. Use the assigned service address
only. Keep the public domain unchanged.

### Summary

- [x] **6.1 Launch the first image on Render.** One free service hosts the reviewed game over HTTPS.
- [x] **6.2 Automate subsequent releases.** GitHub Actions deploys the verified image and reports
      whether the new version is live.

### Detailed implementation

- [x] **6.1 Launch the first image on Render.**
  - [x] **6.1.1** Confirm the verified public GHCR digest can still be pulled anonymously.
        Leave Render's registry credential unset. Keep GitHub tokens out of the game environment.
  - [x] **6.1.2** Choose **Existing Image** for one Free web service. Supply the verified Phase 5
        digest reference, production settings, runtime `PORT` and `/healthz`.
        Creation starts the initial deployment. Leave Git source builds and deploy hooks unused.
  - [x] **6.1.3** Record the service ID, assigned URL, region, configured default digest and initial
        deployment ID. Always specify the intended digest for a manual release.
- [x] **6.2 Automate subsequent releases.**
  - [x] **6.2.1** Add a separate deploy job that depends on successful publication and verification
        for a push to `main`. Restrict the GitHub deployment environment to `main`. Store the
        Render service ID as a variable and `RENDER_API_KEY` as an environment secret. Grant no
        package write permission to this job.
  - [x] **6.2.2** Serialize deployments per service. Skip superseded commits before submitting a
        deploy. Reject an empty or malformed digest or a reference outside the Checkers package.
        Provide a switch to pause deployments during cutover or rollback while CI continues.
  - [x] **6.2.3** Use a pinned Render CLI in non-interactive mode. Pass the service ID and verified
        reference to `render deploys create` with `--image` and `--wait`. Bound the wait and treat
        a failed or unconfirmed rollout as a failed release. Never fall back to a tag or a rebuild.
  - [x] **6.2.4** Require the live deployment to match the requested digest and pass health, home
        and room checks. Report the commit, digest, deploy ID and result in GitHub Actions.

### Validation and test coverage

- [x] 6.1 — Before provisioning, confirm the public repository uses standard runners, the current
      GHCR allowance applies and Render offers Free compute for this image. Check billing controls,
      remaining instance hours and bandwidth. Stop if paid resources would be required.
- [x] 6.1 — On the assigned HTTPS address, verify health, assets, direct room navigation, negotiation
      and a secure WebSocket upgrade. Play a two-player game. Record the actual proxy path and available
      evidence for identifying client networks without logging private headers.
- [x] 6.2 — Follow a second successful `main` run through GHCR to Render. Compare the live digest
      with the one tested in 5.2 and confirm Render pulled it without a build. Repeat the HTTP
      and live contract checks on the service address.
- [x] 6.2 — Confirm pull requests, failed checks, paused releases and superseded jobs never request
      a deploy. Check that a rejected pull, timeout or unhealthy rollout cannot report success.

### Evidence

**Local checks · December 21, 2026** — An anonymous AMD64 pull of the Phase 5
digest matched the image ID and source revision `8feeec8db2ad69fcdb86729f5604da0c5eaa0e49`.
The Release API build and 151 tests passed. The client build and 18 offline tests
passed after `npm ci --ignore-scripts`. Running `bash scripts/verify-image.sh` with
that digest passed health, both routes, ten assets, caching, 404s and the live
two-client contract on Docker Desktop. The contract now requires WebSockets after
negotiation. This local run did not test TLS or Render's proxy.

`actionlint` 1.7.12 and all eight tests in `node --test scripts/deploy-render.test.mjs`
passed. The tests cover event and pause gates, invalid inputs, stale commits, service
configuration, timeouts, failed pulls, image mismatches and unhealthy or replaced
deployments. A loopback rehearsal with Render CLI 2.45.0, simulated Render and GitHub
responses and the real local container submitted the exact digest once and checked
the simulated live ID and digest before and after the application tests.

**Preflight · December 21, 2026** — The public repository uses standard runners and the
[registry allowance](../release-plan.md#cost-and-registry-access) applies. The Render
dashboard showed the full monthly Free instance and bandwidth allowances available.
Billing controls were checked and the workspace had no other services.

**[PR #14](https://github.com/Emmanuel-Torres/Checkers/pull/14)** —
[Run 50875238655](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50875238655)
at `ab83aa1f41208d71c6f7dbb56a1b7f1f033063a1` passed the client, API and container
jobs with read-only access. Publication and deployment were skipped. The deploy
job requires a successful publication, which depends on both source checks and
the container checks. The local tests above cover the pause and stale commit paths.

**First Render release · December 21, 2026** — [Checkers Online](https://checkers-online-iult.onrender.com)
runs on one Free instance in Oregon. Service `srv-dcknp38u01pc73fm4n80` uses the
Existing Image runtime with `ASPNETCORE_ENVIRONMENT=Production`, Render's runtime
`PORT` and `/healthz`. Initial deployment `dep-dcknp3gu01pc73fm4o2g` went live
without a build or registry credential. Its resolved digest and the service's
initial configuration both matched the Phase 5 candidate.

```text
ghcr.io/emmanuel-torres/checkers@sha256:8f4770857a45518809841bac495fc8c06b66c5f2d6b9ed34a1bae0fcfa27719a
```

The hosted HTTP checks passed on both routes and ten assets, including caching
and 404s. The two-client SignalR test negotiated WebSockets over HTTPS, exchanged
a move and resumed the session. The health response used HTTP/2 and identified
Cloudflare at the edge and Kestrel as the Render origin. This establishes neither
the proxy hop count nor which client address is trustworthy for Phase 7.

**Hosted browser check** — Two Safari tabs on macOS joined a temporary room at
the assigned HTTPS address. Both showed the same board and turn after reloading
`/room` three turns in. A 23-turn game included multiple captures and promotion
and ended with matching win and loss screens. The rematch restored the initial
board. After one move, the guest navigated away and returned within the recovery
window. Both sessions agreed on the board and turn, the next move succeeded once
and both returned to the join form after leaving.

**Deployment controls** — The GitHub `render` environment allows only the `main`
branch and zero tags. Its `RENDER_API_KEY` secret grants Services Read and Deploys
Run across the Render workspace. Environment variable and secret file access
is disabled. The repository's `RENDER_SERVICE_ID` matches the live service and
`RENDER_DEPLOYS_ENABLED` is `true`. Follow the
[pause procedure](../release-plan.md#enable-or-pause-render-releases) before rollback.

The [final PR checks](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50882184253)
passed for `feef53518787dfa60c698be94a71fa23579e1ffd` with publication and deployment skipped.

**First automated release · December 21, 2026** — [Main run 50886324750](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50886324750)
at `9c28837f9e44ebc22623b499582285f51aea1f71` passed 151 API, 18 offline client
and eight deployment tests. The tested image ID matched the anonymous GHCR pull.
Both copies passed HTTP and live SignalR checks. The deploy job had read-only
repository access and verified the Render CLI checksum before submitting the digest.

```text
ghcr.io/emmanuel-torres/checkers@sha256:b4bfd63a365f2f5095d440498a5f8bdc32aedb7c0f807c9460c52c2ebe146276
```

Render reported `dep-dckoaqmc6qcc73dcc4gg` live with the exact reference and
resolved digest above, no build ID and no registry credential. The service's
`imagePath` also showed the new digest. The previous deployment was deactivated.
Keep both versions and explicitly specify the desired digest on every release.

Actions confirmed the live deployment before and after hosted tests. A separate
run of `node scripts/check-http.mjs` and `bash scripts/check-live.sh` against the
assigned HTTPS address passed health, home, direct room access, ten assets,
caching, 404s and the two-client WebSocket contract. The same deployment remained
live afterward. Phase 7 still needs to establish proxy trust before using forwarded
client addresses for rate limiting.

### Completion criteria

- [x] **6.1–6.2** — Render runs the exact image verified by Actions. Record the
      results and any unresolved proxy trust details for Phase 7. Stop for review.

## Phase 7 — Keep connection limits independent

Release blocker from the [core audit](../core-release-audit.md). Use the actual proxy path observed in
Phase 6. Removing Nginx alone does not resolve it.

### Summary

- [x] **7.1 Apply the connection budget to the correct network.** One busy network cannot prevent
      players elsewhere from joining or resuming.

### Detailed implementation

- [x] **7.1 Apply the connection budget to the correct network.**
  - [x] **7.1.1** Document which proxy supplies the client address, which peers can be trusted and how
        many hops are expected. If this cannot be established safely, pause this phase and review an
        edge-enforced alternative before proceeding.
  - [x] **7.1.2** Apply the reviewed trust configuration before rate limiting in `Program.cs`. Ignore
        untrusted forwarding data. Keep direct local connections working and preserve the existing 60
        starts per minute, established transport behavior and per-connection command limits.

### Validation and test coverage

- [x] 7.1 — Add focused API cases for direct requests, the trusted proxy path and untrusted address
      headers. Run the API suite, including existing 429 and command-limit tests.
- [x] 7.1 — On the isolated service, use two independent networks. Confirm the first receives 429 at the
      configured threshold while the second can join and resume. Verify existing play continues and the
      first network can connect again after the window resets.
- [x] 7.1 — Record the results in the audit. Keep the finding open if the live network checks are
      inconclusive.

**Proxy review · December 21, 2026** — The assigned host has two logical proxy stages
before Kestrel. [Cloudflare supplies the client address](https://render.com/articles/host-pocketbase-on-render#making-pocketbase-see-the-real-client-ip)
and [Render's load balancer](https://render.com/docs/web-services#connecting-from-the-public-internet)
forwards HTTP to the container. The port has no direct public access. The live
service still has one [Free instance](https://render.com/docs/private-network), which
cannot receive private-network connections. This last constraint matters because
private callers bypass Cloudflare. [Cloudflare rejects a caller-supplied header](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1000/).

Use one `CF-Connecting-IP` value for hub starts only. Consume zero entries from
`X-Forwarded-For`, whose length and caller-controlled prefix can vary. No IP range
or guessed internal hop count is trusted. [Program.cs](../../src/checkers-api/Program.cs)
requires Production, Render's [web service markers](https://render.com/docs/environment-variables)
and the exact service ID in `TrustedRenderFreeServiceId`. The [deployment check](../../scripts/deploy-render.mjs)
verifies Free compute before rollout. The process cannot detect a later plan change.
Clear the setting and redeploy **before** enabling private ingress or changing proxies.
Recheck the trust model and repeat both network tests before cutover.

**Local evidence** — The Release API build and all 157 tests passed, including six
[connection cases](../../src/checkers-api.tests/Integration/ConnectionLimitTests.cs)
and the existing command and 429 tests. The client build, 18 offline tests, eight
deployment tests and the live local contract passed. The contract now disconnects
the guest, observes the pause and resumes the same seat on a new WebSocket.

**Hosted evidence · December 21, 2026** — [PR #15](https://github.com/Emmanuel-Torres/Checkers/pull/15)
passed [client, API and container checks](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50889880631).
[Main CI](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50890247180) at
`54d59476e7a7c740d14ae3acbe1265a44e6a4c5d` tested the image before and after
publication. Render reported `dep-dckokfss728c73b3jp00` live with this exact
digest before and after the two-network check. The hosted HTTP and SignalR tests passed.

```text
ghcr.io/emmanuel-torres/checkers@sha256:2914828ad6555af63ac5ccff53f558e6b22eb5bfe45ddb72557a3fe832b4be57
```

| UTC | Observation on the assigned Render hostname |
| --- | --- |
| 20:28:32 | The Mac used two negotiated WebSockets and 58 more negotiations. Start 61 returned 429. The existing guest received the host's move. |
| 20:28:48–51 | [GitHub-hosted runner](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50891921957/job/157090124973) joined, played, disconnected and resumed with the same board and seat on a fresh WebSocket. |
| 20:28:56 and 20:29:14 | A separate negotiation and the script's final probe on the Mac both returned 429. |
| 20:29:24 | A fresh WebSocket connected from the Mac after reset. |

Earlier attempts lacked a second confirmed 429 after the runner finished.
Only the interval above counts toward acceptance. Public DNS stayed unchanged.

**Repeat the isolated check** — Keep the same deployment live throughout. Allow
one idle minute for the first network. Install the client dependencies and run
`node scripts/check-connection-limit.mjs https://checkers-online-iult.onrender.com`
from the root. Dispatch [Check hosted SignalR](../../.github/workflows/check-hosted.yml)
on `main` from Actions as the script approaches start 61. Allow for runner startup
and the existing fixed window, which can reset mid-test. The read-only runner
acts as the second network. Verify its
join, play and resume step falls between the two timestamped 429s. Confirm the
first game's move arrived and a new WebSocket connected after reset. If the times
do not overlap, repeat after another idle minute. Keep the threshold check manual.

### Completion criteria

- [x] **7.1** — The hosted evidence demonstrates independent budgets. Keep public DNS unchanged until
      this passes. Record the results and stop for review.

## Phase 8 — Handle a sleeping service

Use the hosted observations from Phase 6 and the cold-start measurements below before changing client
behavior. Preserve the 30-second seat reservation and protection against stale updates.

### Summary

- [ ] **8.1 Make startup and retry understandable.** Players can reach the room form after the service
      wakes or retry a failed connection.

### Detailed implementation

- [ ] **8.1 Make startup and retry understandable.**
  - [x] **8.1.1** Document the difference between a cold page request, starting Play from an open tab
        and reconnecting to an existing room. Render controls the initial response until React loads.
  - [x] **8.1.2** Use the existing [room hook](../../src/checkers-client/src/hooks/useRoom.ts) and
        [room screens](../../src/checkers-client/src/views/Room/RoomView.tsx) for connecting, offline, Retry
        and expired sessions. If the hosted behavior meets these outcomes, retain the current
        implementation.
  - [x] **8.1.3** Where the observed flow falls short, limit changes to the affected startup or retry
        path. Keep retries bounded and cancel obsolete attempts. Never replay a move or restore a closed
        seat.

**What the player sees** — On [Render Free](https://render.com/docs/free#spinning-down-on-idle),
15 minutes without inbound requests or WebSocket messages can put the instance to sleep.

| Entry point | What controls the wait | Expected result |
| --- | --- | --- |
| Cold visit to `/` | Render handles the first request before the client loads. Home opens without a hub connection. | The player selects Play and reaches the form. |
| Cold visit to `/room` | Render handles the first request. React starts SignalR when the room screen mounts. | A fresh tab opens the form directly after connecting. |
| Play from an idle home tab | React is already running. Navigation starts a hub negotiation that can wake the service. | Connecting leads to the form or Offline with Retry. |
| Existing seat | The client reconnects and requests the current session from the server. | A surviving process can restore the seat within 30 seconds. Expiry or a new process leads to Room closed and a way back to the form. |

### Validation and test coverage

- [x] 8.1 — Measure a cold visit to `/`, a separate cold visit to `/room` and Play from a tab opened
      before sleep. Record the time to a usable form, including any provider loading screen. Exercise a
      failed start followed by Retry.
- [x] 8.1 — Repeat the two-player game on Wi-Fi. Contrast a brief connection loss with a
      process restart. Verify a single live seat after recovery and a clear exit after room loss.
- [ ] 8.1 — Repeat the game on real cellular data. Deferred by agreement. A simulated
      interruption on Wi-Fi does not establish cellular behavior.
- [x] 8.1 — For client changes run the client checks and relevant recovery cases. For layout changes
      check 320 × 568, 390 × 844 and a wider viewport.

**Cold starts · December 21, 2026** — Tested the [assigned hostname](https://checkers-online-iult.onrender.com)
on Wi-Fi using isolated Chromium 151 clients on macOS. Render's runtime logs
confirmed a separate shutdown before each measurement. The [Phase 7 deployment](#phase-7--keep-connection-limits-independent)
`dep-dckokfss728c73b3jp00` at `54d59476e7a7c740d14ae3acbe1265a44e6a4c5d`
stayed live with the same digest.

| Path | Shutdown UTC | Browser observation | Time to usable form |
| --- | --- | --- | ---: |
| Fresh `/` then Play | 20:44:24 | Render loading page at 0.50 s, Home at 13.56 s, Play at 13.63 s | 14.91 s |
| Play from Home left open before sleep | 21:01:36 | Connecting at 0.12 s, negotiation succeeded at 12.55 s | 13.54 s |
| Fresh `/room` | 21:17:36 | Render loading page at 0.62 s, Connecting at 13.93 s | 15.22 s |

Time starts at navigation or the idle Play click and includes typing into the
name field and switching to Create. Each row is one observation at 390 × 844.
On both fresh visits, Render served a temporary HTTP 503 loading document and
then loaded the application with HTTP 200 automatically. All three paths opened
a WebSocket and reached the form without Retry. To repeat, close all room tabs
and wait for a fresh shutdown in Render's logs before each path. For idle Play,
leave Home open through shutdown. Probing the app for readiness would wake it.

**Decision** — Keep the existing client. Render controls the loading page on
fresh visits. Once React is running, the room screen shows progress,
offers Retry after bounded attempts and handles lost seats. No startup, retry,
seat reservation or stale-update behavior needed changing.

**Recovery checks**

- **Hosted Wi-Fi** — Blocking the initial negotiation in the browser produced
  Offline after four attempts, 7.36 seconds from navigation. Once unblocked,
  Retry reached the form in 1.34 seconds. In a game, interrupting the guest's
  WebSocket paused the host. The guest reconnected with the same position and
  took the next turn. Reloading and then replacing the guest tab returned the
  old tab to the form with its recovery token cleared. The replacement retained
  the seat. Both clients finished a 28-turn game, played one rematch turn and
  left with storage clear. The clients sent exactly 29 move commands.
- **Local Release build** — Navigating back canceled a scheduled retry. Keeping
  one guest offline beyond 30 seconds closed the room. Retry could not reclaim
  the seat. In a separate game, terminating Kestrel and restarting on the same
  port while both players were seated produced Room closed on both clients.
  No move was replayed. Both could exit, reload and use the form without a saved
  seat. The restart test ran locally so it would not disrupt hosted games.
- **Regression checks** — `npm run build`, `npm test` (18 offline), the live
  local contract (19 total), the Release API build and all 157 API tests passed.
  Connecting, Offline, Reconnecting and Room closed fit 320 × 568, 390 × 844
  and 1280 × 800 in the browser tests.

### Completion criteria

- [ ] **8.1** — Every startup path reaches a usable form or an actionable recovery screen. Record
      the observed times and whether any client change was needed. Stop for review.

All three startup paths passed. Keep 8.1 open for the deferred real cellular game.
Repeat the Wi-Fi recovery sequence on cellular and record the result before sign-off.

## Phase 9 — Skipped by decision

The release owner waived version rollback for this project. Use a tested fix
through the normal release workflow if the application needs correction.
Keep the ability to pause deployments and review in-flight work.

## Phase 10 — Public launch verified

On December 22, 2026 the owner configured both domains while automatic
deployments were paused. Cloudflare showed two proxied A records targeting
Render. The Render dashboard verified both names and reported both certificates
issued. No paid changes or player announcements were requested.

- [x] Verify TLS through Cloudflare and directly at Render. The root redirects
      to `www.checkersonline.link` with HTTP 301 and preserves `/room`.
- [x] Check both app routes, health, ten referenced assets, caching, missing
      files, successful negotiation and the HTTP 101 WebSocket upgrade.
- [x] Play 28 turns, reconnect, replace a tab, play a rematch turn and leave
      with desktop and mobile-emulated Chromium clients. Real cellular play
      remains deferred under Phase 8.
- [x] From 02:39:31 to 02:54:33 UTC, a separate game completed 11 turns
      and ten health checks without any unexpected reconnects or HTTP 429s.
      The public HTTP and SignalR checks passed again after observation.
- [x] Retain the release and restore `RENDER_DEPLOYS_ENABLED=true` after confirming
      the Phase 7 main revision and deployment were unchanged. The public
      launch used `dep-dckokfss728c73b3jp00` and the Phase 7 digest.

## Phase 11 — Retire the old deployment path

Remove the VM stack and duplicate documents before deploying the cleanup.
Keep the root image, Vite proxy, project guidance, local development commands
and release evidence. Verify the cleaned checkout and its automatic rollout.
External resources and registry images remain outside this cleanup.
