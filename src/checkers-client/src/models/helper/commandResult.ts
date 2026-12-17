export type CommandResult = { success: boolean; errorCode?: string | null };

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
    InvalidMove: "Choose a valid move.",
    InvalidName: "Enter your name.",
    SessionExpired: "Your session has expired.",
    UpdateFailed: "Update missed. Refresh the page.",
    ServerError: "Server error. Try again.",
};

export function commandMessage(code?: string | null): string {
    return code && Object.hasOwn(messages, code) ? messages[code] : "Unconfirmed. Refresh the page.";
}
