import type Location from "../../../models/game/location";
import type Move from "../../../models/game/move";
import type ValidMove from "../../../models/game/validMove";

export const squareId = ({ row, column }: Location) => row * 8 + column;

export function indexMoves(moves: ValidMove[]) {
    const bySource = new Map<number, Map<number, ValidMove[]>>();
    for (const move of moves) {
        const source = squareId(move.moveSequence[0].source);
        const destination = squareId(move.destination);
        if (!bySource.has(source)) bySource.set(source, new Map());
        const destinations = bySource.get(source)!;
        if (!destinations.has(destination)) destinations.set(destination, []);
        destinations.get(destination)!.push(move);
    }
    return bySource;
}

export const isJump = ({ source, destination }: Move) => Math.abs(source.row - destination.row) === 2;

export function captureSquares(move: Pick<ValidMove, "moveSequence">) {
    return move.moveSequence.filter(isJump)
        .map(({ source, destination }) => (squareId(source) + squareId(destination)) / 2);
}

export function center(id: number, reversed: boolean) {
    const index = reversed ? 63 - id : id;
    return { x: index % 8 + 0.5, y: Math.floor(index / 8) + 0.5 };
}

type Rect = { left: number; top: number; width: number; height: number };

function routeSquares(path: ValidMove) {
    return [squareId(path.moveSequence[0].source), ...captureSquares(path),
        ...path.moveSequence.map(step => squareId(step.destination))];
}

// Work in displayed squares. The list occupies two columns and the actions
// occupy one, leaving space beside the shorter action column for the route.
export function menuPosition(paths: ValidMove[], reversed: boolean, preview?: ValidMove) {
    const end = center(squareId(paths[0].destination), reversed);
    const single = paths.length === 1;
    const width = single ? 2 : 3;
    const height = single ? 1 : Math.min(paths.length, 4);
    const actionRow = !preview || single ? 0 :
        Math.round((height - 2) * paths.indexOf(preview) / (paths.length - 1));
    const start = squareId(paths[0].moveSequence[0].source);
    const required = preview ? routeSquares(preview) : [start, squareId(paths[0].destination)];
    const avoid = new Set(required.map(id => reversed ? 63 - id : id));
    const other = new Set(paths.flatMap(routeSquares).map(id => reversed ? 63 - id : id));

    let best: (Rect & { flip: boolean; actionRow: number }) | undefined;
    let lowest = Infinity;
    for (let top = 0; top <= 8 - height; top++) {
        for (let left = 0; left <= 8 - width; left++) {
            for (const flip of [false, true]) {
                let score = Math.hypot(end.x - left - width / 2, end.y - top - height / 2);
                for (let y = 0; y < height; y++) {
                    for (let x = 0; x < width; x++) {
                        const actionColumn = !single && x === (flip ? 0 : 2);
                        if (preview && actionColumn && (y < actionRow || y >= actionRow + 2)) continue;
                        const id = (top + y) * 8 + left + x;
                        if (avoid.has(id)) score = Infinity;
                        else if (other.has(id)) score += 10;
                    }
                }
                if (score < lowest) {
                    best = { left, top, width, height, flip, actionRow };
                    lowest = score;
                }
            }
        }
    }
    // No collision-free location. Reserve a row below the board.
    return best ?? { left: 0, top: 8.3, width: 8, height: 1, flip: false, actionRow: 0 };
}
