import styles from "./WaitingDots.module.css";

export default function WaitingDots() {
    return <span className={styles.dots} aria-hidden="true">...</span>;
}
