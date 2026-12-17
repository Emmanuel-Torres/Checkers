import back from "../../../assets/back-icon.svg";
import copy from "../../../assets/copy.png";
import useRoomCode from "../../../hooks/useRoomCode";
import styles from "./RoomInfoComponent.module.css";

type Props = {
    roomId: string;
    isRoomOwner: boolean;
    onLeave: () => void;
};

export default function RoomInfoComponent({ roomId, isRoomOwner, onLeave }: Props) {
    const { feedback, copyCode } = useRoomCode(roomId);

    return (
        <header className={styles.header}>
            <button onClick={onLeave}>
                <img src={back} alt="Leave game" draggable={false} />
            </button>
            {isRoomOwner && (
                <>
                    <button onClick={copyCode} aria-label={`Copy room code ${roomId}`}>
                        {roomId}
                        <img className={styles.copy} src={copy} alt="" draggable={false} />
                    </button>
                    <span role="status">{feedback}</span>
                </>
            )}
        </header>
    );
}
