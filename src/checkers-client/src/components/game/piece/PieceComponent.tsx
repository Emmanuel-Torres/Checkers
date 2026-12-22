import light from "../../../assets/game/light.png";
import lightKing from "../../../assets/game/light-king.png";
import styles from "./PieceComponent.module.css";

// The logo's purple piece on the same 24px grid as the lavender sprites.
export const disc = "M7 0H17V2H20V4H22V7H24V17H22V20H20V22H17V24H7V22H4V20H2V17H0V7H2V4H4V2H7Z";

type Props = {
    host: boolean;
    king?: boolean;
};

export default function PieceComponent({ host, king }: Props) {
    if (!host) {
        return <img className={styles.piece} src={king ? lightKing : light} draggable={false} alt="" />;
    }

    const crown = "M5 9H8V11H9V12H10V7H14V12H15V11H16V9H19V12H18V16H6V12H5Z";
    return (
        <svg className={styles.piece} viewBox="0 0 24 24" shapeRendering="crispEdges" aria-hidden="true">
            <path fill="var(--orchid)" fillRule="evenodd" d={king ? disc + crown : disc} />
            <path fill="var(--violet)" d="M0 15H2V17H0ZM22 15H24V17H22ZM3 17H5V19H7V21H17V19H19V17H21V20H20V22H17V24H7V22H4V20H3Z" />
            <path fill="var(--lavender)" d="M7 2H10V4H7ZM4 4H7V7H4ZM2 7H4V9H2Z" />
        </svg>
    );
}
