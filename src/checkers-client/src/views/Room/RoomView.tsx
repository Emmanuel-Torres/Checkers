import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import styles from "./RoomView.module.css";
import logo from "../../assets/checkers-online.svg";
import WaitingDots from "../../components/ui/waiting-dots/WaitingDots";
import useRoom from "../../hooks/useRoom";
import GameOverView from "../GameOver/GameOverView";
import GameView from "../Game/GameView";
import JoinView from "../Join/JoinView";
import WaitingRoomView from "../WaitingRoom/WaitingRoomView";

const leaveRoomLabel = "Leave room";

type Notice = {
    title: string;
    message: string;
    label?: string;
    action?: () => void;
    onCancel?: () => void;
    secondary?: { label: string; action: () => void };
    loading?: boolean;
};

export default function RoomView() {
    const navigate = useNavigate();
    const room = useRoom();
    const { roomInfo, gameInfo, player, isRoomOwner, startGame, exitGame } = room;

    const [leaveMode, setLeaveMode] = useState<"connected" | "recovering">();
    const requestLeave = () => setLeaveMode("connected");
    const cancelLeave = () => setLeaveMode(undefined);

    const closed = room.status === "ended" || room.status === "expired";
    const reconnecting = room.status === "reconnecting" || room.status === "offline";
    const recovering = reconnecting && room.hasSession;
    const canLeave = !!roomInfo && room.status === "ready" && !roomInfo.isPaused && !room.error;

    // Keep confirmation open across retry attempts, but discard it if the session changes.
    useEffect(() => {
        setLeaveMode(undefined);
    }, [canLeave, recovering, gameInfo?.gameId, gameInfo?.winner?.playerId]);

    const confirmingLeave = recovering ? leaveMode === "recovering" : canLeave && leaveMode === "connected";
    const confirm: Notice | undefined = confirmingLeave ? {
        title: "Leave room?",
        message: recovering
            ? "You won’t be able to reconnect to this room."
            : gameInfo && !gameInfo.winner
                ? "Leaving ends the game for both players."
                : "Are you sure you want to leave this room?",
        label: "Cancel",
        action: cancelLeave,
        onCancel: cancelLeave,
        secondary: {
            label: "Leave",
            action: () => {
                cancelLeave();
                if (recovering) {
                    room.abandonSession();
                    navigate("/", { replace: true });
                } else {
                    void exitGame();
                }
            },
        },
    } : undefined;

    const leave = recovering ? { label: leaveRoomLabel, action: () => setLeaveMode("recovering") } : undefined;
    const screens = {
        connecting: { title: "Connecting", message: "Joining the server", loading: true },
        reconnecting: { title: "Reconnecting", message: "Trying to restore your connection", loading: true, ...leave },
        offline: { title: "Offline", message: "Check your connection and try again.", label: "Retry", action: room.retry, secondary: leave },
        expired: { title: "Room closed", message: "Your previous session is no longer available.", label: leaveRoomLabel, action: room.dismiss },
        kicked: { title: "Removed", message: "The host removed you from the room.", label: "Continue", action: room.dismiss },
        ended: { title: "Room closed", message: "Your opponent left or lost connection.", label: leaveRoomLabel, action: room.dismiss },
    };
    const screen: Notice | undefined = room.status === "ready" ? undefined : screens[room.status];

    // A page reload has no room snapshot to display behind the dialog.
    if (screen && !roomInfo) {
        return (
            <main className={styles.container}>
                <div className={styles.content} role="status">
                    <img src={logo + "#pieces"} alt="" draggable={false} />
                    <h1>{screen.title}</h1>
                    <p>{screen.message}{screen.loading && <WaitingDots />}</p>
                    <NoticeActions notice={screen} />
                </div>
                {confirm && <RoomDialog notice={confirm} />}
            </main>
        );
    }

    let view;
    if (!roomInfo) {
        view = <JoinView onCreateRoom={room.createRoom} onJoinRoom={room.joinRoom}
            submitting={room.submitting} />;
    } else if (!gameInfo || !player) {
        view = <WaitingRoomView roomInfo={roomInfo} isRoomOwner={isRoomOwner}
            onStartGame={startGame} onLeave={requestLeave} />;
    } else if (gameInfo.winner) {
        view = <GameOverView won={gameInfo.winner.playerId === player.playerId}
            name={player.name} isRoomOwner={isRoomOwner}
            onPlayAgain={startGame} onLeave={requestLeave} />;
    } else {
        view = <GameView closed={closed} reconnecting={reconnecting} roomInfo={roomInfo} gameInfo={gameInfo} player={player}
            isRoomOwner={isRoomOwner} onLeave={requestLeave}
            validMoves={room.validMoves} getValidMoves={room.getValidMoves} makeMove={room.makeMove} />;
    }

    const notice: Notice | undefined = confirm ?? screen ?? (room.error ? {
        title: "Error",
        message: room.error,
        label: "OK",
        action: room.clearError,
        onCancel: room.clearError,
    } : roomInfo?.isPaused ? {
        title: "Room paused",
        message: "Waiting up to 30 seconds for your opponent to reconnect.",
        label: leaveRoomLabel,
        action: exitGame,
    } : undefined);

    return <>
        {view}
        {notice && <RoomDialog key={notice.title} notice={notice} />}
    </>;
}

function RoomDialog({ notice }: { notice: Notice }) {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = ref.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);

    return (
        <dialog ref={ref} className={styles.dialog} aria-labelledby="room-title"
            aria-describedby="room-message" onCancel={event => {
                event.preventDefault();
                notice.onCancel?.();
            }}>
            <h2 id="room-title" tabIndex={notice.onCancel ? undefined : -1}>{notice.title}</h2>
            <p id="room-message">{notice.message}{notice.loading && <WaitingDots />}</p>
            <NoticeActions notice={notice} />
        </dialog>
    );
}

function NoticeActions({ notice }: { notice: Notice }) {
    if (!notice.action) return null;
    return (
        <div className={styles.actions}>
            <button type="button" onClick={notice.action}>{notice.label}</button>
            {notice.secondary && <button type="button" onClick={notice.secondary.action}>{notice.secondary.label}</button>}
        </div>
    );
}
