import type { HubConnection } from "@microsoft/signalr";
import type GameInfo from "../game/gameInfo";
import type Location from "../game/location";
import type Move from "../game/move";
import type Player from "../game/player";
import type ValidMove from "../game/validMove";
import type RoomInfo from "../room/roomInfo";
import type { CommandResult } from "./commandResult";

export type Session = { token: string; player: Player; room: RoomInfo; game: GameInfo | null };
export type SessionEndReason = "Left" | "OpponentLeft" | "Kicked" | "Replaced";

export type Commands = {
    CreateRoomAsync: [name: string, options: null];
    JoinRoomAsync: [roomId: string, name: string];
    ResumeSessionAsync: [token: string];
    StartGameAsync: [];
    MakeMoveAsync: [moves: Move[]];
    GetValidMovesAsync: [source: Location];
    LeaveRoomAsync: [];
    KickGuestPlayer: [];
};

export type Events = {
    SendSessionAsync: [session: Session];
    SendRoomInfoAsync: [room: RoomInfo];
    SendGameInfoAsync: [game: GameInfo];
    SendValidMovesAsync: [source: Location, moves: ValidMove[]];
    SendSessionEndedAsync: [playerId: string, reason: SessionEndReason];
};

export function command<K extends keyof Commands>(hub: HubConnection, method: K, ...args: Commands[K]) {
    return hub.invoke<CommandResult>(method, ...args);
}

export function listen<K extends keyof Events>(hub: HubConnection, method: K, handler: (...args: Events[K]) => void) {
    hub.on(method, handler);
}
