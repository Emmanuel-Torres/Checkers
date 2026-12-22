import type Piece from "./piece";
import type Player from "./player";
import type Move from "./move";
import type ValidMove from "./validMove";

export interface LastMove {
    readonly moveSequence: Move[];
    readonly capturedPieces: Piece[];
}

export default interface GameInfo {
    readonly roomId: string;
    readonly gameId: string;
    readonly revision: number;
    readonly isGameOver: boolean;
    readonly nextPlayerTurn: Player;
    readonly board: (Piece | null)[][];
    readonly validMoves: ValidMove[];
    readonly lastMove?: LastMove | null;
    readonly winner: Player | null;
}
