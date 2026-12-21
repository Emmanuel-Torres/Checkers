import styles from "./LeaveRoomButton.module.css";

export default function LeaveRoomButton({ onLeave }: { onLeave: () => void }) {
    return <button type="button" className={styles.leave} onClick={onLeave}
        aria-haspopup="dialog" aria-label="Leave room" title="Leave room" />;
}
