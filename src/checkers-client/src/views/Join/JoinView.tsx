import { FC, useState } from "react";
import { Link } from "react-router";
import backIcon from "../../assets/back-icon.svg";
import logo from "../../assets/checkers-online.svg";
import RoomForm from "../../components/room/room-form/RoomForm";
import styles from "./JoinView.module.css";

type Props = {
    onJoinRoom: (roomId: string, name: string) => void;
    onCreateRoom: (name: string) => void;
};

const JoinView: FC<Props> = (props) => {
    const [mode, setMode] = useState<"Create" | "Join">("Join");

    return (
        <main className={styles.container}>
            <Link to="/" className={styles.back}>
                <img src={backIcon} alt="Back to home" draggable={false} />
            </Link>
            <div className={styles.content}>
                <img className={styles.logo} src={logo + "#pieces"} alt="" draggable={false} />
                <h1>Play Online</h1>
                <div className={styles.modes} role="group" aria-label="Room action">
                    {(["Create", "Join"] as const).map(action => (
                        <button key={action} type="button" aria-pressed={mode === action}
                            onClick={() => setMode(action)}>
                            {action}
                        </button>
                    ))}
                </div>
                <RoomForm mode={mode} {...props} />
            </div>
        </main>
    );
};

export default JoinView;
