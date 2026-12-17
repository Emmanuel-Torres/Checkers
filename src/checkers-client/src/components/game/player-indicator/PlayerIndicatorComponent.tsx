import { useId } from "react";
import PieceComponent from "../piece/PieceComponent";
import styles from "./PlayerIndicatorComponent.module.css";

type Props = {
    name: string;
    local: boolean;
    host: boolean;
    active: boolean;
};

export default function PlayerIndicatorComponent({ name, local, host, active }: Props) {
    const id = useId();
    const turn = local ? "Your turn" : "Their turn";

    return (
        <div className={styles.row}>
            <PieceComponent host={host} />
            <button className={styles.name} popoverTarget={id} title={name}>{name}</button>
            <button id={id} popover="auto" popoverTarget={id} popoverTargetAction="hide"
                className={styles.fullName}>{name}</button>
            <span role="status" className={styles.status}>
                {active ? turn : ""}
            </span>
        </div>
    );
}
