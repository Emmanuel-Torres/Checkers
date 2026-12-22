import { useLanguage } from "../../i18n/LanguageProvider";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import styles from "./RoomView.module.css";
import logo from "../../assets/checkers-online.svg";
import WaitingDots from "../../components/ui/waiting-dots/WaitingDots";
import useRoom from "../../hooks/useRoom";
import { invitationCode } from "../../models/room/invitation";
import GameOverView from "../GameOver/GameOverView";
import GameView from "../Game/GameView";
import JoinView from "../Join/JoinView";
import WaitingRoomView from "../WaitingRoom/WaitingRoomView";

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
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const initialCode = invitationCode(params);
    const room = useRoom();
    const { roomInfo, gameInfo, player, isRoomOwner, startGame, exitGame } = room;

    // Once seated, leaving the room should return to a blank form.
    useEffect(() => {
        if (!roomInfo || !params.has("code")) return;
        const next = new URLSearchParams(params);
        next.delete("code");
        setParams(next, { replace: true });
    }, [roomInfo, params, setParams]);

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
        title: t.confirmLeave,
        message: recovering
            ? t.noReconnect
            : gameInfo && !gameInfo.winner
                ? t.endsGame
                : t.leavePrompt,
        label: t.cancel,
        action: cancelLeave,
        onCancel: cancelLeave,
        secondary: {
            label: t.leave,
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

    const leave = recovering ? { label: t.leaveRoom, action: () => setLeaveMode("recovering") } : undefined;
    const screens = {
        connecting: { title: t.connecting, message: t.joiningServer, loading: true },
        reconnecting: { title: t.reconnecting, message: t.restoringConnection, loading: true, ...leave },
        offline: { title: t.offline, message: t.checkConnection, label: t.retry, action: room.retry, secondary: leave },
        expired: { title: t.closed, message: t.expired, label: t.leaveRoom, action: room.dismiss },
        kicked: { title: t.removed, message: t.kicked, label: t.continue, action: room.dismiss },
        ended: { title: t.closed, message: t.opponentLeft, label: t.leaveRoom, action: room.dismiss },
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
        view = <JoinView key={initialCode} initialCode={initialCode} onCreateRoom={room.createRoom} onJoinRoom={room.joinRoom}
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
        title: t.error,
        message: room.error,
        label: t.ok,
        action: room.clearError,
        onCancel: room.clearError,
    } : roomInfo?.isPaused ? {
        title: t.paused,
        message: t.waitingToReconnect,
        label: t.leaveRoom,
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
