import type { ComponentProps } from "react";
import BoardComponent from "../../components/game/board/BoardComponent";
import PlayerIndicatorComponent from "../../components/game/player-indicator/PlayerIndicatorComponent";
import RoomInfoComponent from "../../components/room/room-info/RoomInfoComponent";
import Player from "../../models/game/player";
import GameInfo from "../../models/game/gameInfo";
import RoomInfo from "../../models/room/roomInfo";
import styles from "./GameView.module.css";

type Props = Pick<ComponentProps<typeof BoardComponent>, "validMoves" | "getValidMoves" | "makeMove"> & {
    player: Player;
    roomInfo: RoomInfo;
    gameInfo: GameInfo;
    isRoomOwner: boolean;
    onLeave: () => void;
};

export default function GameView({ roomInfo, gameInfo, player, isRoomOwner,
    onLeave, validMoves, getValidMoves, makeMove }: Props) {
    const opponent = isRoomOwner ? roomInfo.roomGuest : roomInfo.roomOwner;
    const { board } = gameInfo;
    const turn = roomInfo.isPaused ? undefined : gameInfo.nextPlayerTurn?.playerId;

    return (
        <main className={styles.container}>
            <RoomInfoComponent roomId={roomInfo.roomId} isRoomOwner={isRoomOwner} onLeave={onLeave} />
            <div className={styles.game}>
                <PlayerIndicatorComponent name={opponent?.name ?? "Opponent"} local={false} host={!isRoomOwner}
                    reconnecting={roomInfo.isPaused} active={!!turn && turn === opponent?.playerId} />
                <BoardComponent key={gameInfo.gameId + ":" + gameInfo.revision + ":" + turn} currentTurnId={turn}
                    hostId={roomInfo.roomOwner.playerId} yourId={player.playerId} board={board} isReversed={isRoomOwner}
                    validMoves={validMoves} getValidMoves={getValidMoves} makeMove={makeMove} />
                <PlayerIndicatorComponent name={player.name} local host={isRoomOwner}
                    active={turn === player.playerId} />
            </div>
        </main>
    );
}
