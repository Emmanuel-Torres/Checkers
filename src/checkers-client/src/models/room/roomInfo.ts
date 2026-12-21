import type Player from "../game/player";

export default interface RoomInfo {
    readonly roomId: string;
    readonly revision: number;
    readonly isPaused: boolean;
    readonly roomOwner: Player;
    readonly roomGuest: Player | null;
}
