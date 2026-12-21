# Checkers Online release — implementation checklist

**Status — Ready for review.** All phases are pending. The [release plan](../release-plan.md)
defines the architecture. Its local routing experiment provides baseline evidence only.
This checklist covers delivery of the combined application through the public domain.

## Working through the checklist

- Work in order, one phase at a time. Review each nested change before continuing.
  Stop at the end of each phase and present its evidence before starting the next.
- Mark a nested step complete when its change is in place. Mark the parent in both
  sections only after its validation passes. Record the revision, commands, results
  and any remaining issue under that phase. Keep the evidence through final review.
- Keep implementation on a branch until the deployment trigger in Phase 1 is addressed.
  The [current workflow](../../.github/workflows/deploy.yml) deploys every push to
  `main`, including documentation changes, if its runner is available.
- Phases 1–5 cover the repository and CI. Phases 6–9 use the Render service address.
  Only Phase 10 changes public DNS. Phase 11 retires the old deployment files.
  Listing these steps does not start a deployment or authorize a domain change.

Keep the [local development workflow](../../README.md#local-development), the relative
`/hubs/checkers` URL, the current rules and the [recovery behavior](../core-release-audit.md)
intact. Use one in-memory API instance. Draws, matchmaking, persisted games and
horizontal scaling are outside this release.

## Checks shared across phases

| Check | Procedure |
| --- | --- |
| Client | In `src/checkers-client`, run `npm ci` on a clean checkout, then `npm run build` and `npm test`. |
| API | From the root, run `dotnet build src/checkers-api -c Release` and `dotnet test src/checkers-api.tests` with loopback access. Include the SignalR cases. |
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
  - [ ] **1.1.2** Run checks on pull requests and pushes to `main` using a GitHub-hosted runner. Use
        Node.js 24, the SDK selected by `global.json` and the client lockfile. Give the jobs read-only
        repository access.
  - [ ] **1.1.3** Report separate client and API results using the shared commands above. Leave the
        container contract to Phase 5.

### Validation and test coverage

- [ ] 1.1 — Review the workflow triggers and permissions before the first merge. Run the client and API
      checks and inspect the pull request results.
- [ ] 1.1 — Confirm a failed check reports failure. Confirm the first push to `main` runs checks without
      invoking the VM, Compose or Render.

### Completion criteria

- [ ] **1.1** — Both events produce visible test results and neither deploys the app. Record the results
      and stop for review.

## Phase 2 — Prepare the public client

Keep the existing Home, Create / Join, waiting room and game screens.

### Summary

- [ ] **2.1 Publish the supported routes and metadata.** Players see the Checkers Online name and
      working assets in the browser.

### Detailed implementation

- [ ] **2.1 Publish the supported routes and metadata.**
  - [ ] **2.1.1** Remove the empty `/demo` route from [App.tsx](../../src/checkers-client/src/App.tsx)
        and delete its unused view. Keep `/` and `/room` as the public browser routes.
  - [ ] **2.1.2** Replace the sample names and missing icon references in
        [manifest.json](../../src/checkers-client/public/manifest.json). Use existing, correctly sized assets
        and the application's black background.

### Validation and test coverage

- [ ] 2.1 — Run the client checks. Inspect the built manifest and resolve every listed icon against
      `dist/`. Confirm the browser loads the Home screen and Play opens the room form.
- [ ] 2.1 — Verify both routes still work with Vite's development proxy and there is no remaining demo
      import.

### Completion criteria

- [ ] **2.1** — The client build contains the intended public files and both supported screens open.
      Record the results and stop for review.

## Phase 3 — Serve React and SignalR on one port

Use the Phase 2 build in a temporary publish directory. This phase can be reviewed without Docker.

### Summary

- [ ] **3.1 Serve the game from ASP.NET Core.** A player can visit or reload a room on the same host
      that runs the game.
- [ ] **3.2 Expose a health endpoint.** The hosting service can tell whether the API is responding.

### Detailed implementation

- [ ] **3.1 Serve the game from ASP.NET Core.**
  - [ ] **3.1.1** Enable static file serving from `wwwroot` in
        [Program.cs](../../src/checkers-api/Program.cs). Keep hub routing, the connection policy and
        command limits intact.
  - [ ] **3.1.2** Map only `/` and `/room` to `index.html` without redirecting. Revalidate the HTML on
        navigation. Apply long-lived immutable caching only to fingerprinted assets.
  - [ ] **3.1.3** Document how to place the contents of Vite's `dist/` under the published API's
        `wwwroot/` for local testing. Keep generated assets out of source control.
- [ ] **3.2 Expose a health endpoint.**
  - [ ] **3.2.1** Map `GET /healthz` to a small HTTP 200 response outside the hub policy. Do not
        allocate a room, open a hub connection or expose configuration.

### Validation and test coverage

- [ ] 3.1 — Add API routing coverage. Run the API checks and exercise a Release publish containing real
      client files. Compare HTML for both paths, load the referenced assets and check content types and
      cache headers.
- [ ] 3.1 — Require 404s for missing files, unknown hub and API paths, and requests for private
      configuration. Run the live contract and two-player game against the published API. Keep local
      Vite on 3000 and the API on 5000.
- [ ] 3.2 — Verify that repeated health requests return 200 with the expected body, even when the hub
      connection budget is exhausted.

### Completion criteria

- [ ] **3.1–3.2** — One running API serves both screens, gameplay and health. Refresh preserves the room
      URL and a live seat. Record the results and stop for review.

## Phase 4 — Build one portable Docker image

Use the routing and publish layout from Phase 3. Preserve the existing per-project images for fallback.

### Summary

- [ ] **4.1 Package the complete game.** A clean checkout produces one image that runs the site on a
      chosen port.

### Detailed implementation

- [ ] **4.1 Package the complete game.**
  - [ ] **4.1.1** Use the repository as the Docker context. Extend
        [.dockerignore](../../.dockerignore) to exclude local SDKs, environment files, credentials, dependencies
        and generated output, including `.dotnet/` and `dist/`.
  - [ ] **4.1.2** Add a root `Dockerfile` with separate Node.js 24 client and .NET 10 SDK publish
        stages. Install from the lockfile and publish the API in Release mode.
  - [ ] **4.1.3** Copy published API files to `/app/` and the contents of `dist/` to `/app/wwwroot/` in
        the ASP.NET Core 10 runtime stage. Run only the API as a non-root user.
  - [ ] **4.1.4** Bind the container to `0.0.0.0` using the runtime `PORT`. Document a local default and
        example build and run commands in the README. Preserve development launch settings.

### Validation and test coverage

- [ ] 4.1 — Build from the repository root without local build outputs. Start the same image with the
      default port and a different supplied port. Check the process user and ensure the final image
      excludes Node.js, SDKs, Nginx and source trees.
- [ ] 4.1 — Repeat the Phase 3 HTTP checks, live contract and two-player game against the container.
      Restart it and verify the client reports a lost room and allows a new game.

### Completion criteria

- [ ] **4.1** — A single non-root image works on either port with no host-mounted files or other
      services. Record the results and stop for review.

## Phase 5 — Make the image a required release check

Extend Phase 1 using the working image from Phase 4. Keep deployment disabled.

### Summary

- [ ] **5.1 Catch packaging failures before release.** GitHub shows whether the actual container can
      serve a game.

### Detailed implementation

- [ ] **5.1 Catch packaging failures before release.**
  - [ ] **5.1.1** Add a CI job that builds the root Dockerfile, starts an isolated container and waits
        for `/healthz` with a bounded timeout.
  - [ ] **5.1.2** Make the job require the HTTP route checks and live contract against that container.
        Fail if the hub URL is missing or the contract is skipped.
  - [ ] **5.1.3** Always clean up the container. On failure retain useful diagnostics with sensitive
        values removed. Identify the tested commit in the job results.

### Validation and test coverage

- [ ] 5.1 — Run the complete workflow on a clean checkout. Confirm a broken asset, failed startup or
      skipped live contract fails the job. Restore the working inputs and record the passing run.
- [ ] 5.1 — Record a two-browser reload against the candidate image. A successful hub contract alone
      does not exercise React routing.

### Completion criteria

- [ ] **5.1** — The tested revision has passing client, API and container results. An unusable image
      cannot pass CI. Record the results and stop for review.

## Phase 6 — Deploy the candidate to Render

Start after Phase 5 passes and the free-tier preflight below succeeds. Use the assigned service address
only. Keep the public domain unchanged.

### Summary

- [ ] **6.1 Run one free service.** The reviewed game is reachable over HTTPS for hosted trials.
- [ ] **6.2 Deploy only after CI passes.** Future changes reach the service only after the checks for
      that commit succeed.

### Detailed implementation

- [ ] **6.1 Run one free service.**
  - [ ] **6.1.1** Connect the GitHub repository to one Render Free Docker web service. Use the
        repository root, root Dockerfile, production environment, runtime `PORT` and `/healthz`. Leave
        automatic deployment off for the first candidate.
  - [ ] **6.1.2** Deploy the reviewed commit manually. Record the service address, revision, region and
        non-sensitive settings in the release notes. Keep a single instance and avoid paid add-ons.
- [ ] **6.2 Deploy only after CI passes.**
  - [ ] **6.2.1** Select `main` and Render's **After CI Checks Pass** setting. Keep GitHub Actions
        responsible for checks and Render responsible for deployment.

### Validation and test coverage

- [ ] 6.1 — Before provisioning, confirm Free compute availability, billing controls and remaining
      instance hours, bandwidth and build minutes. Stop if the proposed setup would require paid
      resources.
- [ ] 6.1 — On the assigned HTTPS address, verify health, assets, direct room navigation, negotiation
      and a secure WebSocket upgrade. Play a two-player game. Record the actual proxy path and available
      evidence for identifying client networks without logging private headers.
- [ ] 6.2 — Verify the service waits for CI and the deployed revision matches the passing commit. Repeat
      the HTTP and live checks on Render's separately built image.

### Completion criteria

- [ ] **6.1–6.2** — The service runs the checked commit and deployment waits for CI. Record the
      results and any unresolved proxy trust details for Phase 7. Stop for review.

## Phase 7 — Keep connection limits independent

Release blocker from the [core audit](../core-release-audit.md). Use the actual proxy path observed in
Phase 6. Removing Nginx alone does not resolve it.

### Summary

- [ ] **7.1 Apply the connection budget to the correct network.** One busy network cannot prevent
      players elsewhere from joining or resuming.

### Detailed implementation

- [ ] **7.1 Apply the connection budget to the correct network.**
  - [ ] **7.1.1** Document which proxy supplies the client address, which peers can be trusted and how
        many hops are expected. If this cannot be established safely, pause this phase and review an
        edge-enforced alternative before proceeding.
  - [ ] **7.1.2** Apply the reviewed trust configuration before rate limiting in `Program.cs`. Ignore
        untrusted forwarding data. Keep direct local connections working and preserve the existing 60
        starts per minute, established transport behavior and per-connection command limits.

### Validation and test coverage

- [ ] 7.1 — Add focused API cases for direct requests, the trusted proxy path and untrusted address
      headers. Run the API suite, including existing 429 and command-limit tests.
- [ ] 7.1 — On the isolated service, use two independent networks. Confirm the first receives 429 at the
      configured threshold while the second can join and resume. Verify existing play continues and the
      first network can connect again after the window resets.
- [ ] 7.1 — Record the results in the audit. Keep the finding open if the live network checks are
      inconclusive.

### Completion criteria

- [ ] **7.1** — The hosted evidence demonstrates independent budgets. Keep public DNS unchanged until
      this passes. Record the results and stop for review.

## Phase 8 — Handle a sleeping service

Use the hosted observations from Phase 6 and the cold-start measurements below before changing client
behavior. Preserve the 30-second seat reservation and protection against stale updates.

### Summary

- [ ] **8.1 Make startup and retry understandable.** Players can reach the room form after the service
      wakes or retry a failed connection.

### Detailed implementation

- [ ] **8.1 Make startup and retry understandable.**
  - [ ] **8.1.1** Document the difference between a cold page request, starting Play from an open tab
        and reconnecting to an existing room. Render controls the initial response until React loads.
  - [ ] **8.1.2** Use the existing [room hook](../../src/checkers-client/src/hooks/useRoom.ts) and
        [room screens](../../src/checkers-client/src/views/Room/RoomView.tsx) for connecting, offline, Retry
        and expired sessions. If the hosted behavior meets these outcomes, retain the current
        implementation.
  - [ ] **8.1.3** Where the observed flow falls short, limit changes to the affected startup or retry
        path. Keep retries bounded and cancel obsolete attempts. Never replay a move or restore a closed
        seat.

### Validation and test coverage

- [ ] 8.1 — Measure a cold visit to `/`, a separate cold visit to `/room` and Play from a tab opened
      before sleep. Record the time to a usable form, including any provider loading screen. Exercise a
      failed start followed by Retry.
- [ ] 8.1 — Repeat the two-player game on Wi-Fi and cellular. Contrast a brief connection loss with a
      process restart. Verify a single live seat after recovery and a clear exit after room loss.
- [ ] 8.1 — For client changes run the client checks and relevant recovery cases. For layout changes
      check 320 × 568, 390 × 844 and a wider viewport.

### Completion criteria

- [ ] **8.1** — Every startup path reaches a usable form or an actionable recovery screen. Record
      the observed times and whether any client change was needed. Stop for review.

## Phase 9 — Prepare a reversible release

Use the working service from Phases 6–8. Keep the current public records in place.

### Summary

- [ ] **9.1 Write the cutover and recovery instructions.** The release owner can recover from a failed
      first launch or a later bad deployment.

### Detailed implementation

- [ ] **9.1 Write the cutover and recovery instructions.**
  - [ ] **9.1.1** Record the candidate revision, current DNS targets and TTLs, prior hosting status and
        a known-good combined revision. Store private account details outside the repository.
  - [ ] **9.1.2** Write separate recovery steps for first cutover and later releases. Restore DNS only
        to an operational prior host. If the VM is gone, establish a working Render fallback before
        changing DNS.
  - [ ] **9.1.3** Set rollback triggers for failed HTTPS, missing client assets, repeated negotiation
        failures or an unplayable match. Describe how to stop redeployment of the failed revision and
        resume releases. Include a quiet window, observation period, player notice, tab reload guidance
        and loss of in-memory games.

### Validation and test coverage

- [ ] 9.1 — Rehearse rollback and restoration at the service address. Record both deployment IDs and the
      results of health, static file, WebSocket and two-player checks on the restored candidate.
- [ ] 9.1 — Review free-tier limits, DNS access, the actual fallback target and the evidence for Phases
      6–8. Keep the domain unchanged if any release blocker or fallback remains unresolved.

### Completion criteria

- [ ] **9.1** — The recovery path is usable before the public switch. Record the candidate, evidence
      and rollback instructions. Stop for cutover review.

## Phase 10 — Switch the public domain

Requires the reviewed Phase 9 release window and a decision to go live. Preserve any working prior
deployment.

### Summary

- [ ] **10.1 Route players to the new service.** Players reach Checkers Online at the existing secure
      address.

### Detailed implementation

- [ ] **10.1 Route players to the new service.**
  - [ ] **10.1.1** Use the reviewed window and give players the planned interruption notice. Keep the
        candidate revision stable during the switch.
  - [ ] **10.1.2** Add `www.checkersonline.link` to the Render service. Apply only the assigned DNS
        changes for the site, enable managed TLS and redirect the apex domain to `www`.
  - [ ] **10.1.3** Record the new targets and release time. Follow the Phase 9 recovery instructions if
        health, TLS, assets or two-player play fail.

### Validation and test coverage

- [ ] 10.1 — Verify HTTPS, the apex redirect, `/healthz`, both browser routes and all referenced files
      on the public domain. Check the actual WebSocket upgrade.
- [ ] 10.1 — Repeat the two-player game across desktop and mobile. Review failed negotiations,
      unexpected 429s and disconnects during the agreed observation window. Record the decision to
      retain or roll back the release.

### Completion criteria

- [ ] **10.1** — The public game works on both networks throughout the observation window. A rollback
      leaves this phase pending. Record the results and stop for review.

## Phase 11 — Retire the old deployment path

Begin only after the public release is stable and a usable Render rollback remains available. External
VM, account and runner deletion are outside this checklist.

### Summary

- [ ] **11.1 Remove obsolete deployment files.** The repository describes and builds the release that
      players use.

### Detailed implementation

- [ ] **11.1 Remove obsolete deployment files.**
  - [ ] **11.1.1** Remove the superseded `docker-compose.yml`, both `default.conf` files and per-project
        Dockerfiles once no active workflow depends on them. Preserve the root image and Vite proxy.
  - [ ] **11.1.2** Update the README and [release plan](../release-plan.md) with the delivered
        deployment, local commands, free-tier constraints and recovery instructions. Preserve the final
        evidence with the release record.

### Validation and test coverage

- [ ] 11.1 — Check for stale references and review the removal diff. Run the client, API and image
      checks from a clean checkout. Confirm both local development commands still work.
- [ ] 11.1 — Confirm the remaining CI and Render settings use only the root image. Recheck the live
      service after any resulting deploy.

### Completion criteria

- [ ] **11.1** — The release and rollback no longer depend on the old stack. Record the results and
      stop for final review. Once accepted, retire this checklist and its link from the release plan.
