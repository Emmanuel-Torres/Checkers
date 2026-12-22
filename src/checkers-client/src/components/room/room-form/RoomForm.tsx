import { useLanguage } from "../../../i18n/LanguageProvider";
import { FC, FormEvent, useState } from "react";
import styles from "./RoomForm.module.css";

const maxNameLength = 20;

// Match the server's UTF-16 limit without splitting a pasted surrogate pair.
function limitName(value: string) {
    return value.slice(0, maxNameLength).replace(/[\uD800-\uDBFF]$/, "");
}

type Props = {
    mode: "Create" | "Join";
    initialCode: string;
    submitting: boolean;
    onJoinRoom: (roomId: string, name: string) => void;
    onCreateRoom: (name: string) => void;
};

const RoomForm: FC<Props> = ({ mode, initialCode, onJoinRoom, onCreateRoom, submitting }) => {
    const { t } = useLanguage();
    const [name, setName] = useState("");
    const [code, setCode] = useState(initialCode);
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
        <form className={styles.form} onSubmit={submit} aria-busy={submitting} noValidate>
            <div>
                <label htmlFor="name">{t.yourName}</label>
                <input id="name" value={name} maxLength={maxNameLength} readOnly={submitting} autoComplete="nickname" placeholder={t.nameExample}
                    required aria-invalid={nameTouched && invalidName} aria-describedby="name-error"
                    onChange={event => setName(limitName(event.target.value))} onBlur={() => setNameTouched(true)} />
                <div id="name-error" role="alert">
                    {nameTouched && invalidName && t.enterName}
                </div>
            </div>
            <div className={styles.details}>
                <div className={joining ? undefined : styles.hidden}>
                    <label htmlFor="room-code">{t.roomCode}</label>
                    <div className={styles.code}>
                        {Array.from({ length: 5 }, (_, i) => <span key={i} aria-hidden="true" />)}
                        <input id="room-code" value={code} placeholder="AB123" autoComplete="off"
                            autoCapitalize="characters" spellCheck={false} disabled={!joining} readOnly={submitting} required={joining} maxLength={5}
                            aria-invalid={codeTouched && invalidCode} aria-describedby="code-error"
                            onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                            onBlur={() => setCodeTouched(true)} />
                    </div>
                    <div id="code-error" role="alert">
                        {codeTouched && invalidCode && t.enterCode}
                    </div>
                </div>
                {!joining && <p>{t.shareCode}</p>}
            </div>
            <button type="submit" disabled={submitting}>{joining ? t.joinRoom : t.createRoom}</button>
        </form>
    );
};

export default RoomForm;
