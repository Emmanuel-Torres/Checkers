import { useLanguage } from "../../i18n/LanguageProvider";
import type { ComponentProps } from "react";
import BoardComponent from "../../components/game/board/BoardComponent";
import PlayerIndicatorComponent from "../../components/game/player-indicator/PlayerIndicatorComponent";
import LeaveRoomButton from "../../components/room/leave-room/LeaveRoomButton";
import Player from "../../models/game/player";
import GameInfo from "../../models/game/gameInfo";
import RoomInfo from "../../models/room/roomInfo";
import styles from "./GameView.module.css";

type Props = Pick<ComponentProps<typeof BoardComponent>, "validMoves" | "getValidMoves" | "makeMove"> & {
    player: Player;
    roomInfo: RoomInfo;
    gameInfo: GameInfo;
    isRoomOwner: boolean;
    closed: boolean;
    reconnecting: boolean;
    onLeave: () => void;
};

export default function GameView({ roomInfo, gameInfo, player, isRoomOwner,
    closed, reconnecting, onLeave, validMoves, getValidMoves, makeMove }: Props) {
    const { t } = useLanguage();
    const opponent = isRoomOwner ? roomInfo.roomGuest : roomInfo.roomOwner;
    const { board } = gameInfo;
    const opponentReconnecting = !closed && !reconnecting && roomInfo.isPaused;
    const turn = closed || reconnecting || opponentReconnecting ? undefined : gameInfo.nextPlayerTurn?.playerId;

    return (
        <main className={styles.container}>
            <LeaveRoomButton onLeave={onLeave} />
            <div className={styles.game}>
                <PlayerIndicatorComponent name={opponent?.name ?? t.opponent} local={false} host={!isRoomOwner}
                    reconnecting={opponentReconnecting} active={!!turn && turn === opponent?.playerId} />
                <BoardComponent key={gameInfo.gameId + ":" + gameInfo.revision + ":" + turn} currentTurnId={turn}
                    hostId={roomInfo.roomOwner.playerId} yourId={player.playerId} board={board} isReversed={isRoomOwner}
                    lastMove={turn === player.playerId ? gameInfo.lastMove : undefined}
                    validMoves={validMoves} getValidMoves={getValidMoves} makeMove={makeMove} />
                <PlayerIndicatorComponent name={player.name} local host={isRoomOwner} reconnecting={reconnecting}
                    active={turn === player.playerId} />
            </div>
        </main>
    );
}
