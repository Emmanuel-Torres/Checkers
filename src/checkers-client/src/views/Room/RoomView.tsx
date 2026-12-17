import { useEffect, useRef } from "react";
import styles from "./RoomView.module.css";
import logo from "../../assets/checkers-online.svg";
import WaitingDots from "../../components/ui/waiting-dots/WaitingDots";
import useRoom from "../../hooks/useRoom";
import GameOverView from "../GameOver/GameOverView";
import GameView from "../Game/GameView";
import JoinView from "../Join/JoinView";
import WaitingRoomView from "../WaitingRoom/WaitingRoomView";

export default function RoomView() {
    const room = useRoom();
    const { roomInfo, gameInfo, player, isRoomOwner, startGame, exitGame } = room;

    if (room.status !== "ready") {
        const screens = {
            connecting: { title: "Connecting", message: "Joining the server" },
            reconnecting: { title: "Reconnecting", message: "Trying to restore your connection" },
            offline: { title: "Offline", message: "Check your connection and try again.", label: "Retry", action: room.retry },
            expired: { title: "Room closed", message: "Your previous session is no longer available.", label: "Continue", action: room.dismiss },
            kicked: { title: "Removed", message: "The host removed you from the room.", label: "Continue", action: room.dismiss },
            ended: { title: "Room closed", message: "Your opponent left or lost connection.", label: "Continue", action: room.dismiss },
        };
        const screen = screens[room.status];
        return (
            <main className={styles.container}>
                <div className={styles.content} role="status">
                    <img src={logo + "#pieces"} alt="" draggable={false} />
                    <h1>{screen.title}</h1>
                    <p>{screen.message}{!("action" in screen) && <WaitingDots />}</p>
                    {"action" in screen && <button onClick={screen.action}>{screen.label}</button>}
                </div>
            </main>
        );
    }

    if (!roomInfo) {
        return <JoinView onCreateRoom={room.createRoom} onJoinRoom={room.joinRoom}
            error={room.error} clearError={room.clearError} submitting={room.submitting} />;
    }

    let view;
    if (!gameInfo || !player) {
        view = <WaitingRoomView roomInfo={roomInfo} isRoomOwner={isRoomOwner}
            onStartGame={startGame} onLeave={exitGame} />;
    } else if (gameInfo.winner) {
        view = <GameOverView won={gameInfo.winner.playerId === player.playerId}
            name={player.name} roomId={roomInfo.roomId} isRoomOwner={isRoomOwner}
            onPlayAgain={startGame} onLeave={exitGame} />;
    } else {
        view = <GameView roomInfo={roomInfo} gameInfo={gameInfo} player={player}
            isRoomOwner={isRoomOwner} onLeave={exitGame}
            validMoves={room.validMoves} getValidMoves={room.getValidMoves} makeMove={room.makeMove} />;
    }

    return <>
        {view}
        {roomInfo.isPaused ? <OpponentPausedDialog onLeave={exitGame} error={room.error} /> :
            room.error && <div className={styles.error} role="alert">
                {room.error}
                <button onClick={room.clearError} aria-label="Dismiss error">×</button>
            </div>}
    </>;
}

function OpponentPausedDialog({ onLeave, error }: { onLeave: () => void; error?: string }) {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = ref.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);

    return (
        <dialog ref={ref} className={styles.pause} aria-labelledby="pause-title"
            aria-describedby="pause-message" onCancel={event => event.preventDefault()}>
            <h2 id="pause-title" tabIndex={-1}>Room paused</h2>
            <p id="pause-message">Waiting up to 30 seconds for your opponent to reconnect.</p>
            {error && <p role="alert">{error}</p>}
            <button type="button" onClick={onLeave}>Leave room</button>
        </dialog>
    );
}
