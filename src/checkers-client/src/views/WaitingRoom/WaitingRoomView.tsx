import WaitingDots from "../../components/ui/waiting-dots/WaitingDots";
import useRoomCode from "../../hooks/useRoomCode";
import back from "../../assets/back-icon.svg";
import copy from "../../assets/copy.png";
import guest from "../../assets/guest.png";
import host from "../../assets/host.png";
import waiting from "../../assets/waiting.png";
import RoomInfo from "../../models/room/roomInfo";
import styles from "./WaitingRoomView.module.css";

type Props = {
    roomInfo: RoomInfo;
    isRoomOwner: boolean;
    onStartGame: () => void;
    onLeave: () => void;
};

export default function WaitingRoomView({ roomInfo, isRoomOwner, onStartGame, onLeave }: Props) {
    const { roomId, roomOwner, roomGuest } = roomInfo;
    const { feedback, copyCode } = useRoomCode(roomId);

    return (
        <main className={styles.container}>
            <button className={styles.back} onClick={onLeave}>
                <img src={back} alt="Leave room" draggable={false} />
            </button>
            <div className={styles.content}>
                <h1>Waiting Room</h1>
                <div className={styles.players}>
                    <div>
                        <div className={styles.host}>
                            <img src={host} alt="" draggable={false} />
                        </div>
                        <strong>{roomOwner.name}</strong>
                        Host
                    </div>
                    <span className={styles.vs}>VS</span>
                    <div aria-live="polite">
                        <img className={roomGuest ? styles.guest : styles.waiting}
                            src={roomGuest ? guest : waiting} alt="" draggable={false} />
                        <strong>{roomGuest?.name ?? <>Waiting<WaitingDots /></>}</strong>
                        {roomGuest && "Guest"}
                    </div>
                </div>
                {isRoomOwner && (
                    <>
                        Room code
                        <button className={styles.code} onClick={copyCode} aria-label={`Copy room code ${roomId}`}>
                            {roomId}
                            <img src={copy} alt="" draggable={false} />
                        </button>
                        <div className={styles.hint} role="status">
                            {feedback || (roomGuest ? "Tap to copy" : "Tap to copy and send to a friend")}
                        </div>
                    </>
                )}
                {roomGuest && (isRoomOwner
                    ? <button className={styles.start} onClick={onStartGame}>Start Game</button>
                    : <p role="status">Waiting for the host to start<WaitingDots /></p>)}
            </div>
        </main>
    );
}
