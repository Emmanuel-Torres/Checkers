import trophy from "../../assets/game/trophy.png";
import brokenCrown from "../../assets/game/broken-crown.png";
import RoomInfoComponent from "../../components/room/room-info/RoomInfoComponent";
import WaitingDots from "../../components/ui/waiting-dots/WaitingDots";
import styles from "./GameOverView.module.css";

type Props = {
    won: boolean;
    name: string;
    roomId: string;
    isRoomOwner: boolean;
    onPlayAgain: () => void;
    onLeave: () => void;
};

export default function GameOverView({ won, name, roomId, isRoomOwner, onPlayAgain, onLeave }: Props) {
    return (
        <main className={styles.container}>
            <RoomInfoComponent roomId={roomId} isRoomOwner={isRoomOwner} onLeave={onLeave} />
            <div className={styles.result}>
                <img className={won ? styles.trophy : undefined}
                    src={won ? trophy : brokenCrown} draggable={false} alt="" />
                <h1>{won ? "You win!" : "You lose"}</h1>
                <div className={styles.name}>{name}</div>
                {isRoomOwner ? "Host" : "Guest"}
                <div className={styles.action}>
                    {isRoomOwner
                        ? <button onClick={onPlayAgain}>Play again</button>
                        : <span role="status">Waiting for host<WaitingDots /></span>}
                </div>
            </div>
        </main>
    );
}
