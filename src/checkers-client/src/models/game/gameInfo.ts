import type Piece from "./piece";
import type Player from "./player";

export default interface GameInfo {
    readonly roomId: string;
    readonly gameId: string;
    readonly revision: number;
    readonly isGameOver: boolean;
    readonly nextPlayerTurn: Player;
    readonly board: (Piece | null)[][];
    readonly winner: Player | null;
}
