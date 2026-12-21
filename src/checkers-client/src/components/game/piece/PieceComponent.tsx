import light from "../../../assets/game/light.png";
import lightKing from "../../../assets/game/light-king.png";
import purple from "../../../assets/game/purple.png";
import purpleKing from "../../../assets/game/purple-king.png";
import styles from "./PieceComponent.module.css";

type Props = {
    host: boolean;
    king?: boolean;
};

export default function PieceComponent({ host, king }: Props) {
    const sprite = host ? (king ? purpleKing : purple) : (king ? lightKing : light);
    return <img className={styles.piece} src={sprite} draggable={false} alt="" />;
}
