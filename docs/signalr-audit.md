# SignalR backend audit and remediation spec

Baseline commit `cd833a9`. The audit covered the ASP.NET Core hub, in-memory
rooms, game rules, React connection lifecycle and backend tests. The target
deployment uses one API instance. Each item closes when its acceptance criteria
are verified. Numbers follow the audit order.

**Status** — All 13 audit items are closed.

The server matches the entire submitted sequence against generated legal moves
using ordered source and destination coordinates. Only the matched server path
is applied. Validation needs neither a temporary game nor a board copy. Winner
detection uses the same move generator. Existing rules still allow partial
capture paths and continued jumps after promotion.

The singleton room manager uses one in-process lock for membership, player
lookups and game transitions. It captures outgoing board state and recipients
before releasing the lock. The hub sends directly to the two connections
afterward, so there is no separate SignalR group membership to synchronize.
This assumes one API instance. Atomic removal by player addresses the
double-removal case in 06.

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
- Explicit departure revokes the departing player's token immediately. The expiry worker
  checks disconnected seats every second. A late resume fails even before
  the next cleanup pass. Restarting the API clears rooms and sessions.
- Startup failures retry after 1, 2 and 3 seconds. After startup or automatic
  reconnection attempts are exhausted, Retry starts a new connection.

### Departures and cleanup

| Event | Lobby | Game or rematch screen |
| --- | --- | --- |
| Connection drops | Reserve the seat for 30 seconds. | Pause play and reserve the seat for 30 seconds. |
| Host leaves or times out | Close the room. | Close the room. |
| Guest leaves or times out | Keep the host and code. Free the guest seat. | Close the room. |
| Host removes the guest | Free the guest seat. | End the game and return the host to the same lobby. |

Closing a room revokes both tokens. Removing only the guest preserves the
host's session and any existing host recovery deadline. Both seats expiring
in the same sweep produces one closure. A repeated cleanup cannot remove
the same seat again.

Cleanup completes under the room manager lock before either notification.
Online recipients are notified independently. A removed guest receives
`Kicked` and clears the local session. The client checks the player ID on
session-end events and ignores older room snapshots.

### Game updates

Each start and rematch receives a fresh game ID. Room and game snapshots
share an increasing room counter. The game revision advances on start and
accepted turns and stays unchanged during recovery. Board rows are read-only
collections of immutable piece values. A later promotion cannot alter a
previous response.

The client tracks game and membership revisions separately so a pause cannot
hide an in-flight board update. Recovery and guest changes establish a new
minimum revision for incoming boards. Duplicate and older turns are ignored,
including turns from a previous match.

### Move submissions

The server returns `SendValidMovesAsync({ gameId, revision, source, choices })`.
The client shows choices only for the displayed game and board revision.
It sends `MakeMoveAsync({ gameId, revision, moves })` with the version from
those choices. A resumed game retains its board revision even when the
room membership revision changes.

The room checks both values under the same lock as turn validation and
execution. A delayed move can still be legal two turns later or on the
opening board of a rematch. A version mismatch returns `StaleMove` and
`currentGame` to the caller alone. It leaves the turn and revision unchanged.
The client clears the choices, accepts the snapshot only if newer and
asks the player to choose again. It never resubmits automatically.

Deploy the API and client together. Older clients using the array-only
move format need a page reload after deployment.

### Limits and room allocation

Names must contain non-whitespace text, contain no control characters and
fit in 20 UTF-16 code units before trimming. Join codes accept five ASCII
letters or digits and normalize to uppercase. Public creation rejects custom
codes. Under the room lock, the server tries up to ten random codes before
returning `RoomCodeTaken`. Only a successful reservation registers a seat.

A turn has 1–12 steps. All sources and destinations must provide both
coordinates in 0–7 before the server reads the board. SignalR limits
incoming messages to 4 KiB and serializes commands per connection.
Each connection can send 40 commands per five-second window. Excess calls
return `RateLimited` without changing state. Transport or JSON binding
failures can occur before command handling.

The API allows 60 connection starts per minute per remote IP, including
negotiations and direct WebSocket starts. Excess starts receive HTTP 429.
Kestrel caps ordinary and upgraded connections at 512 each. These are
single-instance defaults. Check the remote address seen by the API behind
a reverse proxy, where multiple players may share a budget.

### Command acknowledgments

The client awaits `invoke` for each command, including session recovery.
Room, game and session events still carry authoritative state. The result
acknowledges completion of the server operation and its SignalR sends.
It does not guarantee that another browser rendered the update.

| Result | Meaning | Client behavior |
| --- | --- | --- |
| `success: true` | The command and notification calls completed. | Keep the state received through events. |
| `success: false` with a rule error such as `RoomFull` | The server rejected the request. | Show a local message. Keep the form values or board. |
| `SessionExpired` during resume | The seat is unavailable. | Clear the saved session and show the closed-room screen. |
| `ServerError` | An unexpected exception occurred during execution. | Show a generic failure. Exception details stay in server logs. |
| `UpdateFailed` | The operation completed but a notification failed. | Refresh to recover state. Never replay a move automatically. |
| No acknowledgment | The client cannot confirm the outcome. | Recover the session on reconnect or prompt the player to refresh. |

The hub callback interface now contains only server-to-client events.
The React hook uses typed argument tuples for commands and events. The
live TypeScript test exchanges all eight commands and five events with
the API, including a complete move sequence and guest removal.

### SignalR integration tests

Each case starts an isolated API on a temporary loopback port. Independent
.NET SignalR clients connect over WebSockets and check command replies and
the order of events received by each player. The suite covers competing joins,
room permissions, private move options, rejected turns, kicks and concurrent
departures. A controllable clock lets the real expiry worker handle abandoned
sessions in the lobby and during play. Recovery tests also check that a late
disconnect from an old connection leaves the replacement session intact.

Board assertions preserve coordinate order. A complete game compares both
players' snapshots after each turn and verifies the winner and a host-initiated
rematch.

### Logging and backend cleanup

Production defaults to Information and development enables Debug. ASP.NET
Core logs start at Warning in both environments. Unexpected command errors
and failed notifications preserve the exception, command and connection ID.
A notification failure after a committed command logs a warning. Expected
rule rejections go back to the caller without error logs. Keep player names,
command payloads and recovery tokens out of log templates.

The API exposes the SignalR hub at `/hubs/checkers`. The sample `/test`
controller, MVC registration and Swagger tooling were removed.

### Matchmaking decision

Players create private rooms and share codes. The unregistered matchmaking
prototype had no client or hub entry point, no cancellation implementation
and no atomic handoff from the queue to room creation. It was removed along
with its interface and event helper.

Automatic pairing is a separate feature. If introduced, coordinate queue
membership with the room manager so a player can occupy only one queue
position or room seat. Define cancellation, disconnect and recovery behavior
before exposing a command. Test concurrent cancellation, manual joins and
failed pairing so neither player loses their place or receives two matches.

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
To run only the integration cases, append `--filter TestCategory=SignalR`.
For client changes run `npm test` and `npm run build` in `src/checkers-client`.
With the development API running, use
`VITE_TEST_HUB=http://localhost:5000/hubs/checkers npm test` to include
the TypeScript contract test. It creates and closes a temporary room.
