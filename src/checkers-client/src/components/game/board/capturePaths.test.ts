import { expect, it } from "vitest";
import { captureSquares, center, indexMoves, menuPosition } from "./capturePaths";

const square = (id: number) => ({ row: Math.floor(id / 8), column: id % 8 });
function path(...ids: number[]) {
    return {
        destination: square(ids[ids.length - 1]),
        moveSequence: ids.slice(1).map((id, i) => ({ source: square(ids[i]), destination: square(id) })),
    };
}
const loops = [
    path(43, 25, 11, 29, 43),
    path(43, 29, 47, 61, 43),
    path(43, 25, 11, 29, 47, 61, 43),
];

it("keeps all paths to a landing separate from another piece's routes", () => {
    const short = [path(43, 25, 11), path(43, 29, 11)];
    const moves = [...loops, ...short, path(43, 25), path(29, 11)];
    const index = indexMoves(moves);
    const groups = index.get(43)!;
    expect(groups.get(43)).toEqual(loops);
    expect(groups.get(11)).toEqual(short);
    expect(groups.get(25)).toHaveLength(1);
    expect(index.get(29)?.get(11)).toEqual([path(29, 11)]);
    expect(captureSquares(loops[2])).toEqual([34, 18, 20, 38, 54, 52]);
});

it("only enables sources in the current turn, including the corner at index zero", () => {
    const first = indexMoves([path(0, 9), path(18, 9)]);
    expect(first.get(0)?.get(9)).toEqual([path(0, 9)]);
    expect(first.get(18)?.get(9)).toEqual([path(18, 9)]);
    expect(first.has(9)).toBe(false);
    expect(indexMoves([]).size).toBe(0);
});

it.each([true, false])("keeps the picker off the king and the three loops when reversed=%s", reversed => {
    const { left, top, width, height } = menuPosition(loops, reversed);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(left + width).toBeLessThanOrEqual(8);
    expect(top + height).toBeLessThanOrEqual(8);
    for (const route of loops) {
        for (const id of [...captureSquares(route), 43, 25, 11, 29, 47, 61]) {
            const { x, y } = center(id, reversed);
            expect(x < left || x > left + width || y < top || y > top + height).toBe(true);
        }
    }
});

const regular = [path(52, 38, 20), path(52, 34, 20)];
const king = [
    path(43, 29, 11),
    path(43, 29, 47, 61, 43, 25, 11),
    path(43, 25, 11),
    path(43, 61, 47, 29, 11),
];

it.each([true, false])("keeps every preview clear of both controls when reversed=%s", reversed => {
    for (const paths of [regular, king, loops, [loops[0]]]) {
        for (const preview of paths) {
            const box = menuPosition(paths, reversed, preview);
            expect(box.top + box.height).toBeLessThanOrEqual(8);
            const ids = [...captureSquares(preview),
                ...preview.moveSequence.flatMap(step => [step.source, step.destination])
                    .map(p => p.row * 8 + p.column)];
            for (const id of ids) {
                const { x, y } = center(id, reversed);
                const dx = x - box.left;
                const dy = y - box.top;
                const inList = dx >= (box.flip ? 1 : 0) && dx < (box.flip ? 3 : 2)
                    && dy >= 0 && dy < box.height;
                const inActions = Math.floor(dx) === (box.flip ? 0 : 2)
                    && dy >= box.actionRow && dy < box.actionRow + 2;
                expect(inList || (paths.length > 1 && inActions)).toBe(false);
            }
        }
    }
});

it("docks below the board if the route leaves no space for the menu", () => {
    const dense = path(0, 18, 36, 50, 32, 18, 4, 22, 36, 54);
    const paths = [dense, path(0, 18, 36, 54), path(0, 18, 4, 22, 36, 54), path(0, 18, 32, 50, 36, 54)];
    expect(menuPosition(paths, false, dense).top).toBeGreaterThan(8);
});
