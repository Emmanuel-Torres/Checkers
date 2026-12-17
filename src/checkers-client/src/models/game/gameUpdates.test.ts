import { expect, it } from "vitest";
import { acceptGame, optionsForBoard } from "./gameUpdates";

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
