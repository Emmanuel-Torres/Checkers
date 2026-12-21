import type GameInfo from "../game/gameInfo";

export type CommandResult = { success: boolean; errorCode: string | null; currentGame?: GameInfo };

const messages: Record<string, string> = {
    RoomNotFound: "Room not found. Check the code.",
    RoomFull: "This room is full.",
    RoomCodeTaken: "Code taken. Try again.",
    AlreadyInRoom: "Already in a room. Refresh.",
    NotInRoom: "Room closed. Refresh to rejoin.",
    RoomPaused: "Player offline. Try again soon.",
    GuestRequired: "Wait for a guest to join.",
    HostOnly: "Only the host can do that.",
    GameInProgress: "A game is already in progress.",
    GameNotStarted: "Wait for the game to start.",
    GameOver: "The game has ended.",
    NotYourTurn: "Wait for your turn.",
    StaleMove: "Board changed. Choose again.",
    InvalidMove: "Choose a valid move.",
    InvalidName: "Use 1–20 characters for your name.",
    InvalidRoomCode: "Use 5 letters or digits.",
    RateLimited: "Slow down. Try again shortly.",
    SessionExpired: "Your session has expired.",
    UpdateFailed: "Update missed. Refresh the page.",
    ServerError: "Server error. Try again.",
};

export function commandMessage(code?: string | null): string {
    return code && Object.hasOwn(messages, code) ? messages[code] : "Unconfirmed. Refresh the page.";
}
