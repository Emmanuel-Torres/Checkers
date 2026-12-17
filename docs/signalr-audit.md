# SignalR backend audit and remediation spec

Baseline commit `cd833a9`. The audit covered the ASP.NET Core hub, in-memory
rooms, game rules, React connection lifecycle and backend tests. The target
deployment uses one API instance. Each item closes when its acceptance criteria
are verified. Numbers follow the audit order.

**Status** — 01 through 04 are fixed. All other items remain open, including
the integration test coverage in 07.

The server matches the entire submitted sequence against generated legal moves
using ordered source and destination coordinates. Only the matched server path
is applied. Validation needs neither a temporary game nor a board copy. Winner
detection uses the same move generator. Existing rules still allow partial
capture paths and continued jumps after promotion.

The singleton room manager uses one in-process lock for membership, player
lookups and game transitions. It captures outgoing board state and recipients
before releasing the lock. The hub sends directly to the two connections
afterward, so there is no separate SignalR group membership to synchronize.
This assumes one API instance. Delivery ordering and game revisions remain
part of 11. Atomic removal by player addresses the double-removal case in 06.

### Session recovery

- Create and join assign a stable player ID. Only the caller receives the
  private recovery token in `SendSessionAsync`. The client keeps it in
  session storage for reloads, with an in-memory fallback if storage is blocked.
- When the server detects a disconnect, it reserves that seat for 30 seconds
  and pauses the room. The opponent may leave during the pause.
- After a refresh or SignalR reconnect, `ResumeSessionAsync` checks the token
  and deadline, replaces the prior connection and returns a fresh session
  snapshot via the caller event. The newest connection holds the seat.
  Old disconnects cannot remove it. No move is replayed.
- Explicit departure revokes both tokens immediately. The expiry worker
  checks disconnected seats every second. A late resume fails even before
  the next cleanup pass. Restarting the API clears rooms and sessions.
- Startup failures retry after 1, 2 and 3 seconds. After startup or automatic
  reconnection attempts are exhausted, Retry starts a new connection.

## Critical

| ID | Shortcoming | Acceptance criteria |
| --- | --- | --- |
| 01 | Rejected moves can change the live board. | A rejected sequence preserves every square, owner, piece rank, current turn and winner. Cover a second regular step, a regular step after a jump and a failed continuation after promotion. A legal multi-jump still commits once. |
| 02 | Move generation and validation disagree. | Reject empty turns, friendly captures, repeated captures, switching pieces mid-turn and moves after game over. Accept the exact ordered sequences advertised by the server. Apply the same rules when checking for a winner. |
| 03 | Concurrent joins can admit two guests. | Serialize membership and game transitions. Concurrent joins produce exactly one guest and consistent player mappings. Only the host and accepted guest receive the game. Keep network calls outside locks. |

## High

| ID | Shortcoming | Acceptance criteria |
| --- | --- | --- |
| 04 | A dropped connection destroys the room and leaves stale client state. | Distinguish explicit departure from transport loss. Support a bounded recovery period with a session independent of connection ID. Restore membership and game state on recovery. Handle failed startup, expiry and permanent disconnect in the client. |
| 05 | Hub exceptions are swallowed and client commands use fire-and-forget sends. | Await command results, display actionable errors for expected failures and log unexpected exceptions with context. A missing or full room must produce a visible response. |
| 06 | Concurrent departures can remove the same room twice. | Make cleanup idempotent across leave, kick and disconnect. Skip absent connections and keep state consistent even if notification fails. Define host and guest departure behavior in the lobby and in play. |
| 07 | Unordered board comparisons hide corruption and no tests exercise the hub. | Compare board coordinates strictly. Add multi-client integration coverage for membership, authorization, failure responses, concurrent actions, recovery, synchronized moves and rematches. |

## Medium

| ID | Shortcoming | Acceptance criteria |
| --- | --- | --- |
| 08 | The typed client interface includes server commands and an inconsistent move signature. | Restrict the hub's generic interface to client callbacks. Verify command arguments and event payloads against the TypeScript client. |
| 09 | A kicked guest receives no removal event. | Notify the guest directly, clear their client state and update the host. |
| 10 | The server accepts unchecked names, codes, coordinates and move collections. | Enforce server-side input limits, reject malformed data before board access, restrict custom room IDs and bound connection and command activity. |
| 11 | Game responses reference mutable state and all games share one ID. | Publish immutable snapshots with a distinct game ID per rematch and ordered revisions. Previously issued snapshots must remain unchanged. |
| 12 | Room creation fails on a generated code collision. | Generate five-character codes server-side, retry collisions within a bounded limit and report exhaustion without leaking a room or player mapping. |

## Low

| ID | Shortcoming | Acceptance criteria |
| --- | --- | --- |
| 13 | Debug logging, obsolete code and unfinished matchmaking complicate maintenance. | Use appropriate production log levels and structured exceptions. Remove obsolete code and remove or complete unused matchmaking separately. |

## Verification

Run `./.dotnet/dotnet test src/checkers-api.tests` from the repository root.
For client changes run `npm test` and `npm run build` in `src/checkers-client`.
Verify hub behavior with distinct connections against an isolated API instance.
