import type GameInfo from "./gameInfo";
import type { MoveOptions, Session, SessionEndReason } from "../helper/hub-methods";
import type RoomInfo from "../room/roomInfo";

export type Membership = { playerId: string; room: RoomInfo; gameRevision: number };

export function acceptRoom(active: Membership | null, room: RoomInfo) {
    if (!active || room.roomId !== active.room.roomId || room.revision <= active.room.revision) return;
    if (active.playerId !== room.roomOwner.playerId && active.playerId !== room.roomGuest?.playerId) return;

    const changedGuest = room.roomGuest?.playerId !== active.room.roomGuest?.playerId;
    if (changedGuest) active.gameRevision = room.revision;
    active.room = room;
    return changedGuest ? "guestChanged" : "updated";
}

export function acceptGame(active: Membership | null, game: GameInfo): boolean {
    if (!active?.room.roomGuest || active.room.roomId !== game.roomId ||
        game.revision <= active.gameRevision) return false;

    active.gameRevision = game.revision;
    return true;
}

// A connection holds one seat. Keep only the newest snapshot of each kind
// while the server is sending the initial session for that seat.
export class PendingSession {
    private room?: RoomInfo;
    private game?: GameInfo;
    private end?: { playerId: string; reason: SessionEndReason };

    receiveRoom(room: RoomInfo) {
        if (!this.room || room.revision > this.room.revision) this.room = room;
    }

    receiveGame(game: GameInfo) {
        if (!this.game || game.revision > this.game.revision) this.game = game;
    }

    receiveEnd(playerId: string, reason: SessionEndReason) {
        this.end = { playerId, reason };
    }

    resolve(session: Session) {
        const playerId = session.player.playerId;
        if (this.end?.playerId === playerId) return { reason: this.end.reason };

        const active = { playerId, room: session.room, gameRevision: session.room.revision };
        let game = session.game ?? undefined;
        // A pause can be newer than the last turn. Only a guest change
        // invalidates that turn, regardless of callback delivery order.
        if (this.room && acceptRoom(active, this.room) === "guestChanged") game = undefined;
        if (this.game && acceptGame(active, this.game)) game = this.game;
        return { active, game };
    }
}

export function optionsForBoard(game: GameInfo | undefined, options: MoveOptions | undefined) {
    if (!game || !options || game.gameId !== options.gameId || game.revision !== options.revision)
        return undefined;
    return options;
}
