import { FC, useState } from "react";
import SquareComponent from "../square/SquareComponent";
import styles from "./BoardComponent.module.css"
import Piece from "../../../models/game/piece";
import gameService from "../../../services/gameService";
import Location from "../../../models/game/location";
import Move from "../../../models/game/move";
import ValidMove from "../../../models/game/validMove";

type Props = {
    board: (Piece | null)[][];
    isReversed: boolean; //true for room owner
    yourId: string;
    hostId: string;
    currentTurnId?: string;
    validMoves: ValidMove[];
    getValidMoves: (source: Location) => void;
    makeMove: (moves: Move[]) => void;
}

const BoardComponent: FC<Props> = (props) => {
    const [source, setSource] = useState<Location>();

    // Ignore a late reply for a piece that is no longer selected.
    const moves = source ? props.validMoves.filter(({ moveSequence }) => {
        const start = moveSequence[0]?.source;
        return start?.row === source.row && start.column === source.column;
    }) : [];

    // Flip the coordinates so the local side is always at the bottom.
    const order = Array.from({ length: 8 }, (_, i) => props.isReversed ? 7 - i : i);

    return (
        <div className={styles.board} role="group" aria-label="Checkers board">
            {order.flatMap(row => order.map(column => {
                const piece = props.board[row][column];
                const local = piece?.ownerId === props.yourId;
                const selected = source?.row === row && source.column === column;
                const move = moves.find(({ destination }) =>
                    destination.row === row && destination.column === column);
                const selectable = props.currentTurnId === props.yourId && local &&
                    gameService.hasValidMoves(row, column, props.board, props.isReversed);

                function selectSquare() {
                    if (source && move) {
                        props.makeMove(move.moveSequence);
                        setSource(undefined);
                    } else if (selectable) {
                        const location = new Location(row, column);
                        setSource(location);
                        props.getValidMoves(location);
                    }
                }

                return <SquareComponent key={row * 8 + column}
                    position={String.fromCharCode(65 + column) + (8 - row)}
                    dark={row % 2 === column % 2} piece={piece} local={local}
                    host={piece?.ownerId === props.hostId}
                    selected={selected} selectable={selectable} destination={!!move}
                    onSquareClicked={selectSquare} />;
            }))}
        </div>
    );
};

export default BoardComponent;
