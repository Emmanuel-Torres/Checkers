import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { LanguageProvider } from "../../../i18n/LanguageProvider";
import type { LastMove } from "../../../models/game/gameInfo";
import type Piece from "../../../models/game/piece";
import GameView from "../../../views/Game/GameView";
import { disc } from "../piece/PieceComponent";
import { captureSquares } from "./capturePaths";
import MoveTrace from "./MoveTrace";

const host = { playerId: "host", name: "Bob" };
const guest = { playerId: "guest", name: "Jo" };
const square = (id: number) => ({ row: Math.floor(id / 8), column: id % 8 });
const step = (from: number, to: number) => ({ source: square(from), destination: square(to) });
const capture = {
    moveSequence: [step(20, 34), step(34, 52)],
    capturedPieces: [{ ownerId: "guest", state: "Regular" }, { ownerId: "guest", state: "King" }],
};

function renderGame(lastMove: LastMove | null, player = guest) {
    const board = Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null));
    if (lastMove) {
        const { row, column } = lastMove.moveSequence.at(-1)!.destination;
        board[row][column] = { ownerId: "host", state: "Regular" };
    }
    return renderToStaticMarkup(<LanguageProvider>
        <GameView player={player} isRoomOwner={player === host} closed={false} reconnecting={false}
            roomInfo={{ roomId: "room", roomOwner: host, roomGuest: guest, revision: 1, isPaused: false }}
            gameInfo={{ roomId: "room", gameId: "game", revision: 2, board, lastMove,
                nextPlayerTurn: guest, winner: null, isGameOver: false }}
            validMoves={[]} getValidMoves={() => {}} makeMove={() => {}} onLeave={() => {}} />
    </LanguageProvider>);
}

it("shows a completed route only to the next player, keeping captured squares empty and disabled", () => {
    const html = renderGame(capture);
    expect(html).toContain("E6 → C4 → E2");
    expect(html.match(/data-captured="true" disabled/g)).toHaveLength(2);
    expect(html).toContain("Empty D5");
    expect(html).toContain("Empty D3");
    expect(html).toContain("light-king.png");
    expect(html).not.toContain('role="dialog"');
    expect(renderGame(capture, host)).not.toContain('data-captured="true"');
    expect(renderGame(null)).not.toContain('viewBox="0 0 400 400"');
});

it("shows the origin of a regular move without a ghost, cross or step number", () => {
    const move = { moveSequence: [step(20, 27)], capturedPieces: [] };
    expect(captureSquares(move)).toEqual([]);
    const html = renderGame(move);
    expect(html).toContain(`d="${disc}" transform=`);
    expect(html).not.toContain('data-captured="true"');
    expect(html).not.toContain("<text");
});

it.each([true, false])("reuses the preview trace and leaves a returning king visible (reversed=%s)", reversed => {
    const steps = [...capture.moveSequence, step(52, 38), step(38, 20)];
    const render = (completed: boolean) => renderToStaticMarkup(
        <MoveTrace steps={steps} reversed={reversed} completed={completed} />);
    expect(render(true)).toBe(render(false));
    expect(render(true)).not.toContain(disc);
    expect(render(true).match(/<text /g)).toHaveLength(3);
});
