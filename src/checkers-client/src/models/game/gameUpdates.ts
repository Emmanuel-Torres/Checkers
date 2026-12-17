import type GameInfo from "./gameInfo";
import type RoomInfo from "../room/roomInfo";

export type Membership = { playerId: string; room: RoomInfo; gameRevision: number };

export function acceptGame(active: Membership | null, game: GameInfo): boolean {
    if (!active?.room.roomGuest || active.room.roomId !== game.roomId ||
        game.revision <= active.gameRevision) return false;

    active.gameRevision = game.revision;
    return true;
}
