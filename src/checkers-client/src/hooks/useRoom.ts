import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from "@microsoft/signalr";
import { useEffect, useRef, useState } from "react";
import Location from "../models/game/location";
import Move from "../models/game/move";
import HubMethods from "../models/helper/hub-methods";
import RoomInfo from "../models/room/roomInfo";
import GameInfo from "../models/game/gameInfo";
import Player from "../models/game/player";
import ValidMove from "../models/game/validMove";

type Session = { token: string; player: Player; room: RoomInfo; game: GameInfo | null };
type Status = "connecting" | "ready" | "reconnecting" | "offline" | "expired" | "ended";
const sessionKey = "checkers.recovery";
const retryDelays = [0, 1000, 2000, 3000, 4000, 5000, 5000, 5000, 5000];

function readToken() {
    try { return sessionStorage.getItem(sessionKey); }
    catch { return null; }
}

export default function useRoom() {
    const connection = useRef<HubConnection | null>(null);
    const token = useRef<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [status, setStatus] = useState<Status>("connecting");
    const [player, setPlayer] = useState<Player>();
    const [roomInfo, setRoomInfo] = useState<RoomInfo>();
    const [gameInfo, setGameInfo] = useState<GameInfo>();
    const [validMoves, setValidMoves] = useState<ValidMove[]>([]);

    useEffect(() => {
        let disposed = false;
        let timer: number | undefined;
        token.current ??= readToken();
        setStatus(token.current ? "reconnecting" : "connecting");
        const hub = new HubConnectionBuilder()
            .withUrl("/hubs/checkers")
            .withAutomaticReconnect(retryDelays)
            .configureLogging(LogLevel.Warning)
            .build();
        connection.current = hub;

        function remember(value: string | null) {
            token.current = value;
            try {
                if (value) sessionStorage.setItem(sessionKey, value);
                else sessionStorage.removeItem(sessionKey);
            } catch { /* In-memory recovery still works with storage disabled. */ }
        }

        function clearRoom(next: Status) {
            remember(null);
            setPlayer(undefined);
            setRoomInfo(undefined);
            setGameInfo(undefined);
            setValidMoves([]);
            setStatus(next);
        }

        hub.on(HubMethods.sendSession, (session: Session) => {
            if (disposed) return;
            remember(session.token);
            setPlayer(session.player);
            setRoomInfo(session.room);
            setGameInfo(session.game ?? undefined);
            setValidMoves([]);
            setStatus("ready");
        });
        hub.on(HubMethods.sendRoomInfo, (room: RoomInfo) => {
            if (disposed) return;
            setRoomInfo(room);
            setValidMoves([]);
        });
        hub.on(HubMethods.sendGameInfo, (game: GameInfo) => {
            if (disposed) return;
            setGameInfo(game);
            setValidMoves([]);
        });
        hub.on(HubMethods.sendValidMoves, (_source: Location, moves: ValidMove[]) => {
            if (!disposed) setValidMoves(moves);
        });
        hub.on(HubMethods.sendPlayerDisconnected, (_player: Player, local: boolean) => {
            if (!disposed) clearRoom(local ? "ready" : "ended");
        });

        async function restore() {
            if (disposed) return;
            if (!token.current) {
                setStatus("ready");
                return;
            }
            try {
                const resumed = await hub.invoke<boolean>(HubMethods.resume, token.current);
                if (!disposed && !resumed) clearRoom("expired");
            } catch {
                if (!disposed && hub.state === HubConnectionState.Connected) setStatus("offline");
            }
        }

        hub.onreconnecting(() => {
            if (disposed) return;
            setValidMoves([]);
            setStatus("reconnecting");
        });
        hub.onreconnected(restore);
        hub.onclose(() => { if (!disposed) setStatus("offline"); });

        // SignalR automatic reconnect only applies after the first successful start.
        async function start(failures = 0) {
            try {
                await hub.start();
                await restore();
            } catch {
                if (disposed) return;
                if (failures >= 3) setStatus("offline");
                else timer = window.setTimeout(() => start(failures + 1), 1000 * (failures + 1));
            }
        }
        // Let a Strict Mode cleanup cancel the initial start before negotiating.
        timer = window.setTimeout(() => void start(), 0);
        return () => {
            disposed = true;
            window.clearTimeout(timer);
            connection.current = null;
            void hub.stop();
        };
    }, [attempt]);

    const send = async (method: string, ...args: unknown[]) => {
        const hub = connection.current;
        if (status !== "ready" || hub?.state !== HubConnectionState.Connected) return;
        try {
            await hub.send(method, ...args);
        } catch (error) {
            console.error(error);
        }
    };

    return {
        status, retry: () => setAttempt(n => n + 1), dismiss: () => setStatus("ready"),
        player, isRoomOwner: !!player && player.playerId === roomInfo?.roomOwner.playerId,
        roomInfo, gameInfo, validMoves,
        createRoom: (name: string) => send(HubMethods.createRoom, name, null),
        joinRoom: (roomId: string, name: string) => send(HubMethods.joinRoom, roomId, name),
        startGame: () => send(HubMethods.startGame),
        getValidMoves: (source: Location) => send(HubMethods.getValidMoves, source),
        makeMove: (moves: Move[]) => send(HubMethods.makeMove, moves),
        exitGame: () => send(HubMethods.leaveRoom),
    };
}
