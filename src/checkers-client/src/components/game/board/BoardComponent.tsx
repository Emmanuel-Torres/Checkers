import { useLanguage } from "../../../i18n/LanguageProvider";
import { FC, useMemo, useState } from "react";
import SquareComponent from "../square/SquareComponent";
import styles from "./BoardComponent.module.css";
import Piece from "../../../models/game/piece";
import type Location from "../../../models/game/location";
import Move from "../../../models/game/move";
import ValidMove from "../../../models/game/validMove";
import type { LastMove } from "../../../models/game/gameInfo";

import CapturePicker from "./CapturePicker";
import MoveTrace from "./MoveTrace";
import { captureSquares, indexMoves } from "./capturePaths";

type Props = {
    board: (Piece | null)[][];
    isReversed: boolean; //true for room owner
    yourId: string;
    hostId: string;
    currentTurnId?: string;
    lastMove?: LastMove | null;
    validMoves: ValidMove[];
    makeMove: (moves: Move[]) => void;
}

const position = ({ row, column }: Location) => String.fromCharCode(65 + column) + (8 - row);

const BoardComponent: FC<Props> = (props) => {
    const { t } = useLanguage();
    const [source, setSource] = useState<number>();
    const [picker, setPicker] = useState<{ choices: ValidMove[]; preview?: ValidMove }>();
    const moves = useMemo(() => indexMoves(props.validMoves), [props.validMoves]);
    const destinations = source === undefined ? undefined : moves.get(source);
    const lastMove = source === undefined ? props.lastMove : undefined;
    const trace = picker?.preview ?? lastMove;
    const captured = trace ? captureSquares(trace) : [];
    const route = lastMove && [lastMove.moveSequence[0].source, ...lastMove.moveSequence.map(step => step.destination)];

    function submit(move: ValidMove) {
        setPicker(undefined);
        setSource(undefined);
        props.makeMove(move.moveSequence);
    }

    // Flip the coordinates so the local side is always at the bottom.
    const order = Array.from({ length: 8 }, (_, i) => props.isReversed ? 7 - i : i);

    return (
        <div className={styles.board} role="group"
            aria-label={route ? `${t.board}. ${t.lastMove(route.map(position).join(" → "))}` : t.board}
            onKeyDown={event => { if (event.key === "Escape" && !picker) setSource(undefined); }}>
            <div className={styles.grid}>
                {order.flatMap(row => order.map(column => {
                    const piece = props.board[row][column];
                    const local = piece?.ownerId === props.yourId;
                    const id = row * 8 + column;
                    const selected = source === id;
                    const captureIndex = captured.indexOf(id);
                    // Previews still have the piece on the board. Completed moves retain a snapshot.
                    const ghost = captureIndex < 0 ? undefined : (lastMove?.capturedPieces[captureIndex] ?? piece);
                    const choices = destinations?.get(id);
                    const localTurn = props.currentTurnId === props.yourId && local;
                    const selectable = localTurn && moves.has(id);

                    function selectSquare() {
                        if (picker) return;
                        if (choices) {
                            if (choices.length === 1 && !selected) submit(choices[0]);
                            else setPicker({ choices, preview: choices.length === 1 ? choices[0] : undefined });
                        } else if (selected) {
                            setSource(undefined);
                        } else if (selectable) {
                            setSource(id);
                        }
                    }

                    return <SquareComponent key={id}
                        position={position({ row, column })}
                        dark={row % 2 === column % 2} piece={piece} local={local}
                        host={(piece ?? ghost)?.ownerId === props.hostId}
                        selected={selected} selectable={selectable && !picker}
                        dimmed={localTurn && !selectable}
                        ghost={ghost}
                        destination={picker ? choices === picker.choices : !!choices}
                        onSquareClicked={selectSquare} />;
                }))}
                {trace && <MoveTrace steps={trace.moveSequence} reversed={props.isReversed} completed={!!lastMove} />}
                {picker && <>
                    <div className={styles.backdrop} onClick={() => setPicker(undefined)} />
                    <CapturePicker paths={picker.choices} preview={picker.preview} reversed={props.isReversed}
                        close={() => setPicker(undefined)} choose={preview => setPicker({ ...picker, preview })}
                        confirm={submit} />
                </>}
            </div>
        </div>
    );
};

export default BoardComponent;
