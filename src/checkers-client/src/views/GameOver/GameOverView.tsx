import { useLanguage } from "../../i18n/LanguageProvider";
import trophy from "../../assets/game/trophy.png";
import brokenCrown from "../../assets/game/broken-crown.png";
import LeaveRoomButton from "../../components/room/leave-room/LeaveRoomButton";
import WaitingDots from "../../components/ui/waiting-dots/WaitingDots";
import styles from "./GameOverView.module.css";

type Props = {
    won: boolean;
    name: string;
    isRoomOwner: boolean;
    onPlayAgain: () => void;
    onLeave: () => void;
};

export default function GameOverView({ won, name, isRoomOwner, onPlayAgain, onLeave }: Props) {
    const { t } = useLanguage();
    return (
        <main className={styles.container}>
            <LeaveRoomButton onLeave={onLeave} />
            <div className={styles.result}>
                <img className={won ? styles.trophy : undefined}
                    src={won ? trophy : brokenCrown} draggable={false} alt="" />
                <h1>{won ? t.win : t.lose}</h1>
                <div className={styles.name}>{name}</div>
                {isRoomOwner ? t.host : t.guest}
                <div className={styles.action}>
                    {isRoomOwner
                        ? <button onClick={onPlayAgain}>{t.playAgain}</button>
                        : <span role="status">{t.waitingForHost}<WaitingDots /></span>}
                </div>
            </div>
        </main>
    );
}
