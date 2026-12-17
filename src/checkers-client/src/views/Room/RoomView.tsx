import useRoom from "../../hooks/useRoom";
import GameOverView from "../GameOver/GameOverView";
import GameView from "../Game/GameView";
import JoinView from "../Join/JoinView";
import WaitingRoomView from "../WaitingRoom/WaitingRoomView";

export default function RoomView() {
    const room = useRoom();
    const { roomInfo, gameInfo, player, isRoomOwner, startGame, exitGame } = room;

    if (!roomInfo) {
        return <JoinView onCreateRoom={room.createRoom} onJoinRoom={room.joinRoom} />;
    }

    if (!gameInfo || !player) {
        return <WaitingRoomView roomInfo={roomInfo} isRoomOwner={isRoomOwner}
            onStartGame={startGame} onLeave={exitGame} />;
    }

    if (gameInfo.winner) {
        return <GameOverView won={gameInfo.winner.playerId === player.playerId}
            name={player.name} roomId={roomInfo.roomId} isRoomOwner={isRoomOwner}
            onPlayAgain={startGame} onLeave={exitGame} />;
    }

    return <GameView roomInfo={roomInfo} gameInfo={gameInfo} player={player}
        isRoomOwner={isRoomOwner} onLeave={exitGame}
        validMoves={room.validMoves} getValidMoves={room.getValidMoves} makeMove={room.makeMove} />;
}
