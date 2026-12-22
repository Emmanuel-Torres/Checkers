import { useLanguage } from "../../../i18n/LanguageProvider";
import { useId } from "react";
import PieceComponent from "../piece/PieceComponent";
import styles from "./PlayerIndicatorComponent.module.css";

type Props = {
    name: string;
    local: boolean;
    host: boolean;
    active: boolean;
    reconnecting?: boolean;
};

export default function PlayerIndicatorComponent({ name, local, host, active, reconnecting }: Props) {
    const { t } = useLanguage();
    const id = useId();
    const turn = local ? t.yourTurn : t.theirTurn;

    return (
        <div className={styles.row}>
            <PieceComponent host={host} />
            <button className={styles.name} popoverTarget={id} title={name}>{name}</button>
            <button id={id} popover="auto" popoverTarget={id} popoverTargetAction="hide"
                className={styles.fullName}>{name}</button>
            {reconnecting ? (
                <span role="status" aria-label={t.reconnecting} className={styles.loader}>
                    <span /><span /><span />
                </span>
            ) : (
                <span role="status" className={styles.status}>{active ? turn : ""}</span>
            )}
        </div>
    );
}
