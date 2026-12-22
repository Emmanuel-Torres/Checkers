import { useLanguage } from "../../i18n/LanguageProvider";
import WaitingDots from "../../components/ui/waiting-dots/WaitingDots";
import useRoomCode from "../../hooks/useRoomCode";
import LeaveRoomButton from "../../components/room/leave-room/LeaveRoomButton";
import copy from "../../assets/copy-icon.svg";
import share from "../../assets/share-icon.svg";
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
    const { t } = useLanguage();
    const { roomId, roomOwner, roomGuest } = roomInfo;
    const { feedback, copyCode, shareLink } = useRoomCode(roomId);

    return (
        <main className={styles.container}>
            <LeaveRoomButton onLeave={onLeave} />
            <div className={styles.content}>
                <h1>{t.waitingRoom}</h1>
                <div className={styles.players}>
                    <div>
                        <div className={styles.host}>
                            <img src={host} alt="" draggable={false} />
                        </div>
                        <strong>{roomOwner.name}</strong>
                        {t.host}
                    </div>
                    <span className={styles.vs}>VS</span>
                    <div aria-live="polite">
                        <img className={roomGuest ? styles.guest : styles.waiting}
                            src={roomGuest ? guest : waiting} alt="" draggable={false} />
                        <strong>{roomGuest?.name ?? <>{t.waiting}<WaitingDots /></>}</strong>
                        {t.guest}
                    </div>
                </div>
                <div className={styles.action}>
                    {!isRoomOwner ? (
                        <p role="status">{t.waitingToStart}<WaitingDots /></p>
                    ) : roomGuest ? (
                        <button className={styles.start} onClick={onStartGame}>{t.startGame}</button>
                    ) : (
                        <>
                            {t.roomCode}
                            <div className={styles.invite}>
                                <button className={styles.code} onClick={copyCode} aria-label={t.copyCode(roomId)}>
                                    {roomId}
                                    <img src={copy} alt="" draggable={false} />
                                </button>
                                <button className={styles.share} onClick={shareLink} aria-label={t.shareLink} title={t.shareLink}>
                                    <img src={share} alt="" draggable={false} />
                                </button>
                            </div>
                            <div className={styles.hint} role="status">
                                {feedback || t.copyHint}
                            </div>
                        </>
                    )}
                </div>
            </div>
        </main>
    );
}
