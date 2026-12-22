import { HttpTransportType, HubConnectionBuilder, LogLevel, type HubConnection } from "@microsoft/signalr";
import { expect, it } from "vitest";
import { command, listen, type Events } from "./hub-methods";

// Register before invoking. A callback can arrive before the command acknowledgment.
function next<K extends keyof Events>(hub: HubConnection, event: K) {
    return new Promise<Events[K]>(resolve => {
        listen(hub, event, (...args) => {
            hub.off(event);
            resolve(args);
        });
    });
}

const url = import.meta.env.VITE_TEST_HUB;
it.runIf(url)("exchanges every typed command and callback with the checkers API", async () => {
    // Keep negotiation enabled and require the upgrade even if another transport works.
    const connect = () => new HubConnectionBuilder()
        .withUrl(url, HttpTransportType.WebSockets)
        .configureLogging(LogLevel.Warning)
        .build();
    const host = connect();
    const guest = connect();
    const ok = { success: true, errorCode: null };

    try {
        await Promise.all([host.start(), guest.start()]);
        const created = next(host, "SendSessionAsync");
        expect(await command(host, "CreateRoomAsync", "Host", null)).toEqual(ok);
        const [owner] = await created;
        expect(owner.token).toMatch(/^[0-9A-F]{64}$/);
        expect(owner.game).toBeNull();
        expect(owner.room).toEqual({
            roomId: expect.stringMatching(/^[A-Z0-9]{5}$/), roomOwner: owner.player,
            roomGuest: null, revision: expect.any(Number), isPaused: false,
        });

        const joined = next(guest, "SendSessionAsync");
        const updated = next(host, "SendRoomInfoAsync");
        expect(await command(guest, "JoinRoomAsync", owner.room.roomId, "Guest")).toEqual(ok);
        const [visitor] = await joined;
        expect(await updated).toEqual([visitor.room]);
        expect(visitor.room.roomGuest).toEqual({ playerId: expect.any(String), name: "Guest" });
        expect(await command(guest, "StartGameAsync")).toEqual({ success: false, errorCode: "HostOnly" });

        const started = next(guest, "SendGameInfoAsync");
        expect(await command(host, "StartGameAsync")).toEqual(ok);
        const [game] = await started;
        expect(game).toMatchObject({
            roomId: owner.room.roomId, gameId: expect.any(String), revision: expect.any(Number),
            nextPlayerTurn: owner.player, winner: null, isGameOver: false, lastMove: null,
        });
        expect(game.board[2][0]).toEqual({ ownerId: owner.player.playerId, state: "Regular" });
        const source = { row: 2, column: 0 };
        const choices = next(host, "SendValidMovesAsync");
        expect(await command(host, "GetValidMovesAsync", source)).toEqual(ok);
        const [{ gameId, revision, source: origin, choices: moves }] = await choices;
        expect(origin).toEqual(source);
        expect(gameId).toEqual(game.gameId);
        expect(revision).toEqual(game.revision);
        const destination = { row: 3, column: 1 };
        expect(moves).toEqual([{ destination, moveSequence: [{ source, destination }] }]);

        const moved = next(guest, "SendGameInfoAsync");
        const request = { gameId, revision, moves: moves[0].moveSequence };
        expect(await command(host, "MakeMoveAsync", request)).toEqual(ok);
        const [turn] = await moved;
        expect(turn.board[2][0]).toBeNull();
        expect(turn.board[3][1]).toEqual(game.board[2][0]);
        expect(turn.lastMove).toEqual({ moveSequence: request.moves, capturedPieces: [] });
        expect(turn.revision).toBeGreaterThan(game.revision);
        expect(turn.nextPlayerTurn).toEqual(visitor.player);
        expect(await command(host, "MakeMoveAsync", request)).toEqual({
            success: false, errorCode: "StaleMove", currentGame: turn,
        });
        const paused = next(host, "SendRoomInfoAsync");
        await guest.stop();
        expect((await paused)[0].isPaused).toBe(true);
        await guest.start();
        const resumed = next(guest, "SendSessionAsync");
        const reconnected = next(host, "SendRoomInfoAsync");
        expect(await command(guest, "ResumeSessionAsync", visitor.token)).toEqual(ok);
        const [recovered] = await resumed;
        expect(recovered.player).toEqual(visitor.player);
        expect(recovered.room.isPaused).toBe(false);
        expect(recovered.game).toEqual(turn);
        expect(await reconnected).toEqual([recovered.room]);

        const ended = next(guest, "SendSessionEndedAsync");
        const vacant = next(host, "SendRoomInfoAsync");
        expect(await command(host, "KickGuestPlayer")).toEqual(ok);
        expect(await ended).toEqual([visitor.player.playerId, "Kicked"]);
        expect((await vacant)[0].roomGuest).toBeNull();
        expect(await command(host, "LeaveRoomAsync")).toEqual(ok);
    } finally {
        await Promise.all([host.stop(), guest.stop()]);
    }
}, url?.startsWith("https:") ? 45000 : 10000);
