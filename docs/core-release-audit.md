# Checkers Online core release audit

Reviewed December 18, 2026 at `4b51cf0`, including the uncommitted room and
leave-flow changes. The target is private two-player rooms on one in-memory
API instance, as described in the [previous audit](signalr-audit.md).

**Both high-priority findings are resolved for the Render release.** Recovery
ordering passed local tests and the hosted connection check passed across two
networks. Public DNS cutover remains a separate release step.

## 1. Resolved · A late session snapshot could leave both players waiting

[RoomManager.Resume](../src/checkers-api/Services/RoomManager/RoomManager.cs#L123)
makes the new connection eligible for updates before
[CheckersHub](../src/checkers-api/Hubs/CheckersHub.cs#L95) sends its initial
snapshot. Other players can act during that interval. Previously, a fresh
page dropped early events and an automatic reconnect could overwrite newer
state with the delayed snapshot.

[useRoom](../src/checkers-client/src/hooks/useRoom.ts#L87) now starts a
[pending session](../src/checkers-client/src/models/game/gameUpdates.ts#L27)
for each create, join or resume. It keeps the latest room and game revisions
separately until the session arrives. A matching departure takes precedence
before the client saves the token or enables play. A new connection discards
the previous attempt. The API and its locking behavior are unchanged.

### Original reproduction

In an isolated API copy, delay the guest's in-game resume by 2.2 seconds
immediately before the caller send in `SendSessionAsync`. This widens the
interval after the room lock is released. Use two browser sessions and the
unchanged client. Start a game with the host to move.

| During the guest's return to /room | Observed in WebKit | Expected |
| --- | --- | --- |
| Both players disconnect. Guest returns first. Host returns and plays C6 to B5 before the guest snapshot is sent. | Host saw “Their turn”. Guest saw “Room paused”. Neither board had an enabled move. Reloading the guest restored “Your turn” with four selectable pieces. | Both see the new position and the guest can play immediately. |
| Only the guest disconnects. Host leaves via the pause dialog while the guest resumes. | Host returned to the form. Guest saw “Their turn” and retained recovery storage until refresh revealed the closed room. | Guest sees the closure and clears recovery storage immediately. |

**Verification after the fix** — A temporary API copy held the guest's
session until the host moved or left. Both scenarios passed in WebKit on
fresh page loads and automatic SignalR reconnects. After the host moved,
the guest played B3 to A4 and the host could move again. After departure,
the guest saw the closure and returned to the form with no saved token.
Neither case required another refresh. Seven [regression cases](../src/checkers-client/src/models/game/gameUpdates.test.ts)
cover reconciliation. The production client build, 19 client tests including
the live contract, and 136 backend tests passed.

## 2. Resolved on Render · Shared connection budget

The original VM path is [SWAG](../default.conf#L16) to
[client Nginx](../src/checkers-client/default.conf#L18) to
[Kestrel](../src/checkers-api/Program.cs). Under that topology the API keys
its 60 starts per minute on the immediate peer address. With the supplied
Compose configuration, players behind
the same Nginx peer share that allowance. New sessions and reconnects can
receive HTTP 429 together, potentially outlasting the 30-second recovery
window. Existing game moves do not consume this budget.

**Phase 7 · December 21, 2026** — On the [reviewed Free service](Implementation/render-release.md#phase-7--keep-connection-limits-independent),
[the limiter](../src/checkers-api/Hubs/ConnectionNetwork.cs) uses one Cloudflare
client address. Missing, malformed or repeated values fall back to the socket
peer. Direct connections ignore forwarding headers. IPv4 and its IPv6-mapped
form share a budget. Players sharing a public address still share 60 starts
per minute. The existing 40 commands per five seconds remain per connection.

**Verified on Render** — Local Kestrel tests accepted 60 starts, rejected the
next with 429 and admitted another simulated address. On `54d5947`, the Mac
received 429 on start 61 at 20:28:32 UTC and the existing guest received a move.
An independent [GitHub runner](https://github.com/Emmanuel-Torres/Checkers/actions/runs/50891921957/job/157090124973)
joined, played and resumed over a new WebSocket at 20:28:48–51. The Mac still
received 429 at 20:28:56 and 20:29:14, then connected again at 20:29:24.
Reassess before a plan or ingress change. The original VM path remains unverified.

## Release checklist

- Include both files in [leave-room](../src/checkers-client/src/components/room/leave-room/)
  with the view changes. They were untracked during the audit. Committing
  only tracked changes would leave unresolved imports. Build the candidate
  from a clean checkout.
- The original workflow ran Compose on a push to main without tests.
  [Phase 1](Implementation/render-release.md#phase-1--replace-automatic-vm-deployment-with-ci)
  replaces that step with client and API checks. Verify both on GitHub.
  Phases 5 and 6 cover the live hub contract and hosted two-player checks.
- Release the API and client together. Plan for existing tabs to reload and
  for active rooms to close when the in-memory API restarts. Test rollback
  with the matching pair of builds.

## Lower-priority items

| Area | Observation and suggested action |
| --- | --- |
| Leaving a paused game | [RoomView](../src/checkers-client/src/views/Room/RoomView.tsx#L117) calls leave directly while the opponent reconnects. One tap ends the match for both players. Reuse the active-game confirmation unless immediate exit is intentional. |
| Rules and draws | [Game](../src/checkers-api/Models/GameLogic/Game.cs#L60) allows optional and partial captures and continued jumps after promotion. The rules are consistent with the existing implementation. Explain them to players. Repeated king moves can continue indefinitely. Decide whether to offer an agreed draw or leave that for a later version. |
| Browser metadata and navigation | [Phase 2](Implementation/render-release.md#phase-2--prepare-the-public-client) corrected the manifest and removed the blank demo. [Phase 3](Implementation/render-release.md#phase-3--serve-react-and-signalr-on-one-port) serves `/` and `/room` as browser routes and returns 404 for unknown paths. |

## Original audit verification

| Check | Result |
| --- | --- |
| .NET 10 API Release build, existing restore | Passed with zero warnings and errors |
| Backend suite including multi-client SignalR | 136 passed, zero skipped |
| Client production build | TypeScript and Vite passed |
| Client suite | 11 passed with the live test skipped by default. All 12 passed with a local API and `VITE_TEST_HUB` set |
| WebKit with Vite and the unmodified local API | Create, join, cancel leave, 28 turns including promotion and multi-jumps, guest reload after turn 5, matching win/loss, rematch, guest leave, host closure and cleared session storage all passed |
| WebKit viewport checks | Form tabs and full-code entry stayed aligned at 320 × 568, 390 × 844 and 1180 × 800. The two phone-sized boards fit without overflow |
| Delayed recovery on a temporary API copy | Both cases in finding 1 reproduced |
| Compose configuration and whitespace | `docker compose config -q` passed with an obsolete version warning. `git diff --check` passed |

The WebKit checks used isolated desktop web views sized to the listed
viewports. Physical devices, production traffic, TLS and a live container
rollout were outside this local audit.
