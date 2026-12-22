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

function squares(yourId: string, currentTurnId?: string) {
    const html = renderToStaticMarkup(<LanguageProvider>
        <BoardComponent board={board} hostId="host" yourId={yourId} isReversed={yourId === "host"}
            currentTurnId={currentTurnId} validMoves={validMoves} makeMove={() => {}} />
    </LanguageProvider>);
    return [...html.matchAll(/<button [^>]*>/g)].map(match => match[0]);
}

it("dims only local pieces without a legal move on your turn", () => {
    const buttons = squares("host", "host");
    const enabled = buttons.filter(button => !button.includes("disabled"));
    expect(enabled).toHaveLength(1);
    expect(enabled[0]).toContain("A6");
    expect(enabled[0]).toContain('aria-pressed="false"');
    const dimmed = buttons.filter(button => button.includes('data-dimmed="true"'));
    expect(dimmed).toHaveLength(1);
    expect(dimmed[0]).toContain("C6");
});

it("keeps pieces disabled and undimmed while waiting or paused", () => {
    for (const buttons of [squares("guest", "host"), squares("host")]) {
        expect(buttons.every(button => button.includes("disabled"))).toBe(true);
        expect(buttons.join("")).not.toContain('data-dimmed="true"');
    }
});
