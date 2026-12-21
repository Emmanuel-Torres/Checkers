// Manual Phase 7 check on an isolated service. This uses a whole network's allowance.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";

const require = createRequire(new URL("../src/checkers-client/package.json", import.meta.url));
const { HubConnectionBuilder, HttpTransportType, LogLevel } = require("@microsoft/signalr");
const base = process.argv[2];
assert.ok(base === "https://checkers-online-iult.onrender.com" || /^http:\/\/127\.0\.0\.1:\d+$/.test(base),
  "Pass the isolated Checkers origin or a loopback origin");
const url = base + "/hubs/checkers";
const connect = () => new HubConnectionBuilder().withUrl(url, HttpTransportType.WebSockets)
  .configureLogging(LogLevel.None).build();
const host = connect();
const guest = connect();
const report = message => console.log(new Date().toISOString(), message);
const next = (hub, name) => new Promise(resolve => hub.on(name, value => {
  hub.off(name);
  resolve(value);
}));
async function command(hub, method, ...args) {
  assert.ok((await hub.invoke(method, ...args)).success);
}
async function negotiate(expected) {
  const response = await fetch(url + "/negotiate?negotiateVersion=1", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
  });
  await response.body.cancel();
  assert.equal(response.status, expected);
}

let stage = "opening game";
const deadline = setTimeout(() => {
  report("Timed out during " + stage);
  process.exit(1);
}, 100000);
try {
  await Promise.all([host.start(), guest.start()]);
  const started = Date.now();
  const created = next(host, "SendSessionAsync");
  await command(host, "CreateRoomAsync", "Host", null);
  await command(guest, "JoinRoomAsync", (await created).room.roomId, "Guest");
  const opening = next(guest, "SendGameInfoAsync");
  await command(host, "StartGameAsync");
  const { gameId, revision } = await opening;
  // The two negotiated WebSockets already used starts 1 and 2.
  for (let i = 3; i <= 60; i++) {
    stage = "start " + i;
    await negotiate(200);
  }
  stage = "start 61";
  await negotiate(429);
  report("60 starts accepted, 61 returned 429. Run Check hosted SignalR now.");
  stage = "existing game";
  const moved = next(guest, "SendGameInfoAsync");
  await command(host, "MakeMoveAsync", {
    gameId, revision, moves: [{ source: { row: 2, column: 0 }, destination: { row: 3, column: 1 } }],
  });
  const turn = await moved;
  assert.ok(turn.gameId === gameId && turn.revision > revision && turn.board[2][0] === null);
  report("Guest received the move over the existing WebSocket.");
  await command(host, "LeaveRoomAsync");
  await Promise.all([host.stop(), guest.stop()]);
  stage = "end of test interval";
  await wait(Math.max(0, started + 53000 - Date.now()));
  await negotiate(429);
  report("Still receiving 429. Confirm the second network ran inside this interval.");
  stage = "window reset";
  await wait(Math.max(0, started + 62000 - Date.now()));
  await guest.start();
  report("New WebSocket connected after reset.");
} catch {
  // Transport errors can include connection tokens.
  report("Check failed during " + stage);
  process.exitCode = 1;
} finally {
  await Promise.allSettled([host.stop(), guest.stop()]);
  clearTimeout(deadline);
}
