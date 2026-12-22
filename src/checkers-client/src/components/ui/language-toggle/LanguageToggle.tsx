import { useLanguage } from "../../../i18n/LanguageProvider";
import us from "../../../assets/us.svg";
import hn from "../../../assets/hn.svg";
import styles from "./LanguageToggle.module.css";

export default function LanguageToggle() {
    const { language, t, toggleLanguage } = useLanguage();
    return (
        <button className={styles.toggle} type="button" onClick={toggleLanguage}
            aria-label={t.switchLanguage} title={t.switchLanguage}>
            <img src={language === "en" ? us : hn} width="34" height="23" alt="" draggable={false} />
        </button>
    );
}
