import Piece from "../../../models/game/piece";
import PieceComponent from "../piece/PieceComponent";
import ValidMoveIndicatorComponent from "../valid-move-indicator/ValidMoveIndicatorComponent";
import styles from "./SquareComponent.module.css";

type Props = {
    position: string;
    dark: boolean;
    piece: Piece | null;
    local: boolean;
    host: boolean;
    selected: boolean;
    selectable: boolean;
    destination: boolean;
    onSquareClicked: () => void;
};

export default function SquareComponent({ position, dark, piece, local, host, selected,
    selectable, destination, onSquareClicked }: Props) {
    const king = piece?.state === "King";
    const label = piece ? `${local ? "Your" : "Opponent's"} ${king ? "king" : "piece"}`
        : destination ? "Move to" : "Empty";

    return (
        <button className={styles.square} data-dark={dark} disabled={!selectable && !destination}
            aria-label={`${label} ${position}`} aria-pressed={piece ? selected : undefined}
            onClick={onSquareClicked}>
            {piece && <PieceComponent host={host} king={king} />}
            {destination && <ValidMoveIndicatorComponent />}
        </button>
    );
}
