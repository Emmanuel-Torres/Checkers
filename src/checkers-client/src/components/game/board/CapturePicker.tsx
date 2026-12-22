import { useLanguage } from "../../../i18n/LanguageProvider";
import { useEffect, useLayoutEffect, useRef } from "react";
import type ValidMove from "../../../models/game/validMove";
import { menuPosition } from "./capturePaths";
import styles from "./CapturePicker.module.css";

type Props = {
    paths: ValidMove[];
    preview?: ValidMove;
    reversed: boolean;
    choose: (move?: ValidMove) => void;
    close: () => void;
    confirm: (move: ValidMove) => void;
};

export default function CapturePicker({ paths, preview, reversed, choose, close, confirm }: Props) {
    const { t } = useLanguage();
    const menu = useRef<HTMLDivElement>(null);
    const { left, top, width, height, flip, actionRow } = menuPosition(paths, reversed, preview);
    const index = preview ? paths.indexOf(preview) : -1;
    const single = paths.length === 1;
    const docked = top >= 8;

    useLayoutEffect(() => {
        const element = menu.current!;
        const trigger = document.activeElement;
        element.querySelector("button")?.focus({ preventScroll: true });
        return () => {
            if (trigger instanceof HTMLElement && element.contains(document.activeElement))
                trigger.focus({ preventScroll: true });
        };
    }, []);

    useEffect(() => {
        const outside = (event: PointerEvent) => {
            if (!menu.current?.parentElement?.contains(event.target as Node)) close();
        };
        document.addEventListener("pointerdown", outside);
        return () => document.removeEventListener("pointerdown", outside);
    }, [close]);

    function cancel() {
        if (single || !preview) return close();
        choose(undefined);
        menu.current?.querySelectorAll("button")[index]?.focus({ preventScroll: true });
    }

    return (
        <div className={styles.menu} data-flip={flip} data-docked={docked} ref={menu} role="dialog" aria-label={t.chooseRoute}
            style={{ left: left * 12.5 + "%", top: top * 12.5 + "%",
                width: width * 12.5 + "%", height: height * 12.5 + "%" }}
            onKeyDown={event => { if (event.key === "Escape") cancel(); }}>
            {!single && <div className={styles.paths}>
                {paths.map((path, i) =>
                    <button key={i} aria-pressed={i === index} onClick={() => choose(path)}
                        aria-label={`${t.path(String.fromCharCode(65 + i))}, ${t.captures(path.moveSequence.length)}`}>
                        {t.path(String.fromCharCode(65 + i))}
                    </button>)}
            </div>}
            {preview && <div className={single ? styles.single : styles.actions}
                style={{ top: actionRow * 100 / height + "%" }}>
                <button aria-label={t.confirmCapture} onClick={() => confirm(preview)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 12h4v3h3v-3h3V9h3V6h3V3h4v5h-3v3h-3v3h-3v3h-3v3H7v-2H5v-2H2z"/></svg>
                </button>
                <button aria-label={t.cancelPreview} onClick={cancel}>
                    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 4h4v3h3v3h2V7h3V4h4v4h-3v3h-3v2h3v3h3v4h-4v-3h-3v-3h-2v3H8v3H4v-4h3v-3h3v-2H7V8H4z"/></svg>
                </button>
            </div>}
        </div>
    );
}
