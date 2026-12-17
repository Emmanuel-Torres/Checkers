import { FC, FormEvent, useState } from "react";
import styles from "./RoomForm.module.css";

type Props = {
    mode: "Create" | "Join";
    error?: string;
    submitting: boolean;
    clearError: () => void;
    onJoinRoom: (roomId: string, name: string) => void;
    onCreateRoom: (name: string) => void;
};

const RoomForm: FC<Props> = ({ mode, onJoinRoom, onCreateRoom, error, submitting, clearError }) => {
    const [name, setName] = useState("");
    const [code, setCode] = useState("");
    const [nameTouched, setNameTouched] = useState(false);
    const [codeTouched, setCodeTouched] = useState(false);
    const joining = mode === "Join";
    const invalidName = !name.trim();
    const invalidCode = code.length !== 5;

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setNameTouched(true);
        if (joining) setCodeTouched(true);
        if (invalidName || (joining && invalidCode)) return;

        if (joining) onJoinRoom(code, name.trim());
        else onCreateRoom(name.trim());
    }

    return (
        <form className={styles.form} onSubmit={submit} onChange={clearError} aria-busy={submitting} noValidate>
            <div>
                <label htmlFor="name">Your name</label>
                <input id="name" value={name} readOnly={submitting} autoComplete="nickname" placeholder="e.g. Sally"
                    required aria-invalid={nameTouched && invalidName} aria-describedby="name-error"
                    onChange={event => setName(event.target.value)} onBlur={() => setNameTouched(true)} />
                <div id="name-error" role="alert">
                    {nameTouched && invalidName && "Enter your name."}
                </div>
            </div>
            <div className={styles.details}>
                <div className={joining ? undefined : styles.hidden}>
                    <label htmlFor="room-code">Room code</label>
                    <div className={styles.code}>
                        {Array.from({ length: 5 }, (_, i) => <span key={i} aria-hidden="true" />)}
                        <input id="room-code" value={code} placeholder="AB123" autoComplete="off"
                            autoCapitalize="characters" spellCheck={false} disabled={!joining} readOnly={submitting} required={joining} maxLength={5}
                            aria-invalid={codeTouched && invalidCode} aria-describedby="code-error"
                            onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                            onBlur={() => setCodeTouched(true)} />
                    </div>
                    <div id="code-error" role="alert">
                        {codeTouched && invalidCode ? "Enter all 5 characters." : joining && error}
                    </div>
                </div>
                {!joining && (error ? <p role="alert">{error}</p> : <p>You’ll get a code to share with a friend.</p>)}
            </div>
            <button type="submit" disabled={submitting}>{mode} Room</button>
        </form>
    );
};

export default RoomForm;
