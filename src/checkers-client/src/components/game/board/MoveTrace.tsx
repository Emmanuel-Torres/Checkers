import type Move from "../../../models/game/move";
import { disc } from "../piece/PieceComponent";
import { center, isJump, squareId } from "./capturePaths";
import styles from "./MoveTrace.module.css";

type Props = {
    steps: Move[];
    reversed: boolean;
    completed: boolean;
};

export default function MoveTrace({ steps, reversed, completed }: Props) {
    const point = (id: number) => {
        const { x, y } = center(id, reversed);
        return [x * 50, y * 50];
    };
    const start = squareId(steps[0].source);
    const [sx, sy] = point(start);
    const end = squareId(steps[steps.length - 1].destination);

    return <svg className={styles.trace} viewBox="0 0 400 400" aria-hidden="true">
        {completed && start !== end && <path className={styles.origin} d={disc}
            transform={`translate(${sx - 18} ${sy - 18}) scale(1.5)`} />}
        {steps.map((step, i) => {
            const { source, destination } = step;
            const [a, b] = point(squareId(source));
            const [x, y] = point(squareId(destination));
            const jump = isJump(step);
            // Draw down-right in square pixels, then reflect for the other three diagonals.
            return <g key={i}>
                <g transform={`translate(${a} ${b}) scale(${Math.sign(x - a)} ${Math.sign(y - b)})`}>
                    <path d="M17 17h5v5h-5z" />
                    {jump && <>
                        <path d="M24 24h5v5h-5z M31 31h5v5h-5z M65 65h5v5h-5z" />
                        <path className={styles.cross} d="M43 43L57 57M57 43L43 57" />
                    </>}
                    <path transform={jump ? "translate(84 84)" : "translate(34 34)"}
                        d="M0 0H-11V-4H-8V-8H-4V-11H0Z" />
                </g>
                {i < steps.length - 1 && <g transform={`translate(${x} ${y})`}>
                    <rect x="-13" y="-13" width="26" height="26" />
                    <text textAnchor="middle" y="6">{i + 1}</text>
                </g>}
            </g>;
        })}
    </svg>;
}
