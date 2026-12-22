import { useLanguage } from "../../i18n/LanguageProvider";
import { type ComponentProps, FC, useState } from "react";
import { Link } from "react-router";
import backIcon from "../../assets/back-icon.svg";
import logo from "../../assets/checkers-online.svg";
import RoomForm from "../../components/room/room-form/RoomForm";
import styles from "./JoinView.module.css";

type Props = Omit<ComponentProps<typeof RoomForm>, "mode">;

const JoinView: FC<Props> = (props) => {
    const { t } = useLanguage();
    const [mode, setMode] = useState<"Create" | "Join">(props.initialCode ? "Join" : "Create");

    return (
        <main className={styles.container}>
            <Link to="/" className={styles.back}>
                <img src={backIcon} alt={t.back} draggable={false} />
            </Link>
            <div className={styles.content}>
                <img className={styles.logo} src={logo + "#pieces"} alt="" draggable={false} />
                <h1>{t.playOnline}</h1>
                <div className={styles.modes} role="group" aria-label={t.roomAction}>
                    {(["Create", "Join"] as const).map(action => (
                        <button key={action} type="button" aria-pressed={mode === action}
                            disabled={props.submitting} onClick={() => setMode(action)}>
                            {action === "Create" ? t.create : t.join}
                        </button>
                    ))}
                </div>
                <RoomForm mode={mode} {...props} />
            </div>
        </main>
    );
};

export default JoinView;
