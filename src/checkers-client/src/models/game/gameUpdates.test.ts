import { expect, it } from "vitest";
import { acceptGame, acceptRoom, optionsForBoard, PendingSession } from "./gameUpdates";

it("keeps the newest board across duplicate turns and rematches", () => {
    const player = { playerId: "host", name: "Host" };
    const room = {
        roomId: "ROOM1", revision: 2, roomOwner: player, isPaused: false,
        roomGuest: { playerId: "guest", name: "Guest" },
    };
    const active = { playerId: player.playerId, room, gameRevision: room.revision };
    const first = {
        gameId: "first", roomId: room.roomId, revision: 3,
        nextPlayerTurn: player, isGameOver: false, winner: null, board: [],
    };
    const options = { gameId: first.gameId, revision: first.revision, source: { row: 2, column: 0 }, choices: [] };
    expect(optionsForBoard(first, options)).toBe(options);
    expect(optionsForBoard({ ...first, revision: 4 }, options)).toBeUndefined();
    expect(optionsForBoard({ ...first, gameId: "rematch" }, options)).toBeUndefined();
    expect(optionsForBoard(undefined, options)).toBeUndefined();

    expect(acceptGame(active, first)).toBe(true);
    expect(acceptGame(active, first)).toBe(false);
    expect(acceptGame(active, { ...first, gameId: "rematch", revision: 9 })).toBe(true);
    expect(acceptGame(active, { ...first, revision: 8 })).toBe(false);
    expect(acceptGame(active, { ...first, roomId: "OTHER", revision: 10 })).toBe(false);
    expect(active.gameRevision).toBe(9);
});

const host = { playerId: "host", name: "Host" };
const guest = { playerId: "guest", name: "Guest" };
const room = { roomId: "ROOM1", roomOwner: host, roomGuest: guest, revision: 6, isPaused: true };
const game = {
    gameId: "match", roomId: room.roomId, revision: 3, nextPlayerTurn: host,
    isGameOver: false, winner: null, board: [],
};
const session = { token: "guest-token", player: guest, room, game };
const resumed = { ...room, revision: 7, isPaused: false };
const turn = { ...game, revision: 8, nextPlayerTurn: guest };

it("restores the playable turn when both players resume before the guest session arrives", () => {
    const pending = new PendingSession();
    pending.receiveRoom(resumed);
    pending.receiveGame(turn);
    pending.receiveRoom(room);
    pending.receiveGame(game);

    const result = pending.resolve(session);
    expect(result.active?.room).toEqual(resumed);
    expect(result.game).toEqual(turn);
    expect(acceptGame(result.active!, turn)).toBe(false);
    expect(acceptRoom(result.active!, room)).toBeUndefined();
});

it("keeps a turn delivered before the session even if a newer pause arrives first", () => {
    const pending = new PendingSession();
    const pause = { ...room, revision: 9 };
    pending.receiveRoom(pause);
    pending.receiveGame(turn);

    const result = pending.resolve(session);
    expect(result.active?.room).toEqual(pause);
    expect(result.game).toEqual(turn);
    expect(acceptRoom(result.active!, { ...resumed, revision: 10 })).toBe("updated");
    expect(result.active?.gameRevision).toBe(turn.revision);
});

it.each(["OpponentLeft", "Kicked", "Replaced"] as const)(
    "does not restore a seat ended by %s before the session arrives", reason => {
        const pending = new PendingSession();
        pending.receiveEnd(guest.playerId, reason);
        pending.receiveRoom(resumed);
        pending.receiveGame(turn);
        expect(pending.resolve(session)).toEqual({ reason });
    });

it("ignores unrelated events and preserves the original board revision on recovery", () => {
    const pending = new PendingSession();
    pending.receiveEnd(host.playerId, "OpponentLeft");
    pending.receiveRoom({ ...resumed, roomId: "OTHER" });
    pending.receiveGame({ ...turn, roomId: "OTHER" });
    const result = pending.resolve(session);
    expect(result.active?.room).toEqual(room);
    expect(result.game).toEqual(game);
    expect(acceptGame(result.active!, { ...game, revision: room.revision - 1 })).toBe(false);
});

it("discards the previous game if the guest changes during host recovery", () => {
    const pending = new PendingSession();
    pending.receiveGame(turn);
    pending.receiveRoom({ ...resumed, revision: 9, roomGuest: null });
    const result = pending.resolve({ ...session, player: host });
    expect(result.active?.room.roomGuest).toBeNull();
    expect(result.game).toBeUndefined();
    expect(acceptGame(result.active!, turn)).toBe(false);
});
