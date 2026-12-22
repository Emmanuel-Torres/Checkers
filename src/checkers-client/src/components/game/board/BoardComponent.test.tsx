import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { LanguageProvider } from "../../../i18n/LanguageProvider";
import type Piece from "../../../models/game/piece";
import BoardComponent from "./BoardComponent";

const board = Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null));
board[2][0] = board[2][2] = { ownerId: "host", state: "Regular" };
board[5][1] = { ownerId: "guest", state: "Regular" };
const source = { row: 2, column: 0 };
const destination = { row: 3, column: 1 };
const validMoves = [{ destination, moveSequence: [{ source, destination }] }];

function enabledSquares(yourId: string, currentTurnId?: string) {
    const html = renderToStaticMarkup(<LanguageProvider>
        <BoardComponent board={board} hostId="host" yourId={yourId} isReversed={yourId === "host"}
            currentTurnId={currentTurnId} validMoves={validMoves} makeMove={() => {}} />
    </LanguageProvider>);
    return [...html.matchAll(/<button [^>]*>/g)].map(match => match[0]).filter(button => !button.includes("disabled"));
}

it("only enables sources sent with the board, even when another piece has space to move", () => {
    const enabled = enabledSquares("host", "host");
    expect(enabled).toHaveLength(1);
    expect(enabled[0]).toContain("A6");
});

it("does not enable moves for the waiting player or during a pause", () => {
    expect(enabledSquares("guest", "host")).toEqual([]);
    expect(enabledSquares("host")).toEqual([]);
});
