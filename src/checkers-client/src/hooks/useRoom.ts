import { HubConnection, HubConnectionBuilder, LogLevel } from "@microsoft/signalr";
import { useEffect, useState } from "react";
import Location from "../models/game/location";
import Move from "../models/game/move";
import HubMethods from "../models/helper/hub-methods";
import RoomInfo from "../models/room/roomInfo";
import GameInfo from "../models/game/gameInfo";
import Player from "../models/game/player";
import ValidMove from "../models/game/validMove";

export default function useRoom() {
    const [connection, setConnection] = useState<HubConnection>();
    const [player, setPlayer] = useState<Player>();
    const [isRoomOwner, setIsRoomOwner] = useState<boolean>(false);
    const [roomInfo, setRoomInfo] = useState<RoomInfo>();
    const [gameInfo, setGameInfo] = useState<GameInfo>();
    const [validMoves, setValidMoves] = useState<ValidMove[]>([]);

    useEffect(() => {
        const newConnection = new HubConnectionBuilder()
            .withUrl("/hubs/checkers")
            .withAutomaticReconnect()
            .configureLogging(LogLevel.Debug)
            .build();
        setConnection(newConnection);
    }, [])

    useEffect(() => {
        if (connection) {
            connection
                .start()
                .then(() => {
                    console.log("Connection Succeeded");
                }).catch(err => {
                    console.error("Connection failed: ", err);
                });

            connection.on(HubMethods.sendPlayerInfo, (player: Player, isRoomOwner: boolean) => {
                setPlayer(player);
                setIsRoomOwner(isRoomOwner);
            });

            connection.on(HubMethods.sendRoomInfo, (roomInfo: RoomInfo) => {
                setRoomInfo(roomInfo);
            });

            connection.on(HubMethods.sendGameInfo, (gameInfo: GameInfo) => {
                setGameInfo(gameInfo);
                setValidMoves([]);
            });

            connection.on(HubMethods.sendValidMoves, (source: Location, validMoves: ValidMove[]) => {
                setValidMoves(validMoves);
            });

            connection.on(HubMethods.sendPlayerDisconnected, (disconnectedPlayer: Player, youDisconnected: boolean) => {
                if (!youDisconnected) {
                    window.alert(`Player ${disconnectedPlayer.name} disconnected from the game`);
                }

                setPlayer(undefined);
                setRoomInfo(undefined);
                setGameInfo(undefined);
                setIsRoomOwner(false);
                setValidMoves([]);
            });
            return () => { void connection.stop(); };
        }
    }, [connection])

    const send = async (method: string, ...args: unknown[]) => {
        try {
            await connection?.send(method, ...args);
        } catch (error) {
            console.error(error);
        }
    };

    return {
        player, isRoomOwner, roomInfo, gameInfo, validMoves,
        createRoom: (name: string) => send(HubMethods.createRoom, name, null),
        joinRoom: (roomId: string, name: string) => send(HubMethods.joinRoom, roomId, name),
        startGame: () => send(HubMethods.startGame),
        getValidMoves: (source: Location) => send(HubMethods.getValidMoves, source),
        makeMove: (moves: Move[]) => send(HubMethods.makeMove, moves),
        exitGame: () => send(HubMethods.leaveRoom),
    };
}
