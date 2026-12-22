import { useLanguage } from "../../../i18n/LanguageProvider";
import { FC, useState } from "react";
import SquareComponent from "../square/SquareComponent";
import styles from "./BoardComponent.module.css";
import Piece from "../../../models/game/piece";
import gameService from "../../../services/gameService";
import Location from "../../../models/game/location";
import Move from "../../../models/game/move";
import ValidMove from "../../../models/game/validMove";

import CapturePicker from "./CapturePicker";
import { captureSquares, groupDestinations } from "./capturePaths";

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
    const { t } = useLanguage();
    const [source, setSource] = useState<Location>();
    const [picker, setPicker] = useState<{ choices: ValidMove[]; preview?: ValidMove }>();
    const groups = groupDestinations(source, props.validMoves);
    const active = picker && props.validMoves.includes(picker.choices[0]) ? picker : undefined;
    const captured = active?.preview ? captureSquares(active.preview) : [];

    function submit(move: ValidMove) {
        setPicker(undefined);
        setSource(undefined);
        props.makeMove(move.moveSequence);
    }

    // Flip the coordinates so the local side is always at the bottom.
    const order = Array.from({ length: 8 }, (_, i) => props.isReversed ? 7 - i : i);

    return (
        <div className={styles.board} role="group" aria-label={t.board}>
            <div className={styles.grid}>
                {order.flatMap(row => order.map(column => {
                    const piece = props.board[row][column];
                    const local = piece?.ownerId === props.yourId;
                    const selected = source?.row === row && source.column === column;
                    const id = row * 8 + column;
                    const choices = groups.get(id);
                    const selectable = props.currentTurnId === props.yourId && local &&
                        gameService.hasValidMoves(row, column, props.board, props.isReversed);

                    function selectSquare() {
                        if (active) return;
                        if (choices) {
                            if (choices.length === 1 && !selected) submit(choices[0]);
                            else setPicker({ choices, preview: choices.length === 1 ? choices[0] : undefined });
                        } else if (selectable) {
                            const location = new Location(row, column);
                            setSource(location);
                            props.getValidMoves(location);
                        }
                    }

                    return <SquareComponent key={id}
                        position={String.fromCharCode(65 + column) + (8 - row)}
                        dark={row % 2 === column % 2} piece={piece} local={local}
                        host={piece?.ownerId === props.hostId}
                        selected={selected} selectable={selectable && !active}
                        captured={captured.includes(id)}
                        destination={active ? choices?.[0] === active.choices[0] : !!choices}
                        onSquareClicked={selectSquare} />;
                }))}
                {active && <>
                    <div className={styles.backdrop} onClick={() => setPicker(undefined)} />
                    <CapturePicker paths={active.choices} preview={active.preview} reversed={props.isReversed}
                        close={() => setPicker(undefined)} choose={preview => setPicker({ ...active, preview })}
                        confirm={submit} />
                </>}
            </div>
        </div>
    );
};

export default BoardComponent;
