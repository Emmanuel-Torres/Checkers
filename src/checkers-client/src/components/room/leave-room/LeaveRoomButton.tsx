import { useLanguage } from "../../../i18n/LanguageProvider";
import styles from "./LeaveRoomButton.module.css";

export default function LeaveRoomButton({ onLeave }: { onLeave: () => void }) {
    const { t } = useLanguage();
    return <button type="button" className={styles.leave} onClick={onLeave}
        aria-haspopup="dialog" aria-label={t.leaveRoom} title={t.leaveRoom} />;
}
