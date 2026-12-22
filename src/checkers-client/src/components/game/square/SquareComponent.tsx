import { useLanguage } from "../../../i18n/LanguageProvider";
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
    captured: boolean;
    onSquareClicked: () => void;
};

export default function SquareComponent({ position, dark, piece, local, host, selected,
    selectable, destination, captured, onSquareClicked }: Props) {
    const { t } = useLanguage();
    const king = piece?.state === "King";
    const square = t.square;
    const label = selected && destination ? square.returnTo
        : !piece ? (destination ? square.moveTo : square.empty)
        : local ? (king ? square.yourKing : square.yourPiece)
        : (king ? square.theirKing : square.theirPiece);

    return (
        <button className={styles.square} data-dark={dark} data-captured={captured} disabled={!selectable && !destination}
            aria-label={label(position)} aria-pressed={piece ? selected : undefined}
            onClick={onSquareClicked}>
            {piece && <PieceComponent host={host} king={king} />}
            {destination && (selected
                ? <svg className={styles.return} viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20 4v9h-9l3.5-3.5A5 5 0 1 0 16 15h4a9 9 0 1 1-3-8z" />
                  </svg>
                : <ValidMoveIndicatorComponent />)}
        </button>
    );
}
