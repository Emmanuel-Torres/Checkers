import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from "@microsoft/signalr";
import { useEffect, useRef, useState } from "react";
import Location from "../models/game/location";
import Move from "../models/game/move";
import { commandMessage, type CommandResult } from "../models/helper/commandResult";
import HubMethods from "../models/helper/hub-methods";
import RoomInfo from "../models/room/roomInfo";
import GameInfo from "../models/game/gameInfo";
import Player from "../models/game/player";
import ValidMove from "../models/game/validMove";

type Session = { token: string; player: Player; room: RoomInfo; game: GameInfo | null };
type Status = "connecting" | "ready" | "reconnecting" | "offline" | "expired" | "ended" | "kicked";
type SessionEndReason = "Left" | "OpponentLeft" | "Kicked" | "Replaced";
const sessionKey = "checkers.recovery";
const retryDelays = [0, 1000, 2000, 3000, 4000, 5000, 5000, 5000, 5000];

function readToken() {
    try { return sessionStorage.getItem(sessionKey); }
    catch { return null; }
}

export default function useRoom() {
    const connection = useRef<HubConnection | null>(null);
    const token = useRef<string | null>(null);
    const membership = useRef<{ playerId: string; room: RoomInfo } | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [status, setStatus] = useState<Status>("connecting");
    const [error, setError] = useState<string>();
    const [submitting, setSubmitting] = useState(false);
    const pending = useRef(new Set<string>());
    const [player, setPlayer] = useState<Player>();
    const [roomInfo, setRoomInfo] = useState<RoomInfo>();
    const [gameInfo, setGameInfo] = useState<GameInfo>();
    const [validMoves, setValidMoves] = useState<ValidMove[]>([]);

    function remember(value: string | null) {
        token.current = value;
        try {
            if (value) sessionStorage.setItem(sessionKey, value);
            else sessionStorage.removeItem(sessionKey);
        } catch { /* In-memory recovery still works with storage disabled. */ }
    }

    function clearRoom(next: Status) {
        membership.current = null;
        setError(undefined);
        remember(null);
        setPlayer(undefined);
        setRoomInfo(undefined);
        setGameInfo(undefined);
        setValidMoves([]);
        setStatus(next);
    }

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

        hub.on(HubMethods.sendSession, (session: Session) => {
            if (disposed) return;
            setError(undefined);
            membership.current = { playerId: session.player.playerId, room: session.room };
            remember(session.token);
            setPlayer(session.player);
            setRoomInfo(session.room);
            setGameInfo(session.game ?? undefined);
            setValidMoves([]);
            setStatus("ready");
        });
        hub.on(HubMethods.sendRoomInfo, (room: RoomInfo) => {
            const active = membership.current;
            if (disposed || !active || room.revision <= active.room.revision) return;
            if (active.playerId !== room.roomOwner.playerId && active.playerId !== room.roomGuest?.playerId) return;

            // A delayed pause or vacant-seat update must not replace a newer occupant.
            if (room.roomGuest?.playerId !== active.room.roomGuest?.playerId) setGameInfo(undefined);
            active.room = room;
            setError(undefined);
            setRoomInfo(room);
            setValidMoves([]);
        });
        hub.on(HubMethods.sendGameInfo, (game: GameInfo) => {
            const room = membership.current?.room;
            if (disposed || !room?.roomGuest || room.roomId !== game.roomId) return;
            setError(undefined);
            setGameInfo(game);
            setValidMoves([]);
        });
        hub.on(HubMethods.sendValidMoves, (_source: Location, moves: ValidMove[]) => {
            if (!disposed) setValidMoves(moves);
        });
        hub.on(HubMethods.sendSessionEnded, (playerId: string, reason: SessionEndReason) => {
            if (disposed || membership.current?.playerId !== playerId) return;
            if (reason === "Kicked") clearRoom("kicked");
            else clearRoom(reason === "OpponentLeft" ? "ended" : "ready");
        });

        async function restore() {
            if (disposed) return;
            if (!token.current) {
                setStatus("ready");
                return;
            }
            try {
                const result = await hub.invoke<CommandResult>(HubMethods.resume, token.current);
                if (disposed || result.success) return;
                if (result.errorCode === "SessionExpired") clearRoom("expired");
                else setStatus("offline");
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

    const invoke = async (method: string, ...args: unknown[]) => {
        const hub = connection.current;
        if (status !== "ready" || hub?.state !== HubConnectionState.Connected) return;

        const sender = membership.current?.playerId;
        const form = method === HubMethods.createRoom || method === HubMethods.joinRoom;
        const key = form ? "roomForm" : method;
        // A new selection can request moves while the previous lookup is in flight.
        const track = method !== HubMethods.getValidMoves;
        if (track && pending.current.has(key)) return;
        if (track) pending.current.add(key);
        if (form) setSubmitting(true);
        setError(undefined);

        try {
            const result = await hub.invoke<CommandResult>(method, ...args);
            if (hub !== connection.current || result.success) return;
            if (sender && sender !== membership.current?.playerId) return;
            if (sender && result.errorCode === "NotInRoom") {
                clearRoom(method === HubMethods.leaveRoom ? "ready" : "ended");
                return;
            }
            if (method === HubMethods.leaveRoom && result.errorCode === "UpdateFailed") {
                clearRoom("ready");
                return;
            }
            if (method === HubMethods.makeMove || method === HubMethods.getValidMoves) setValidMoves([]);
            setError(commandMessage(result.errorCode));
        } catch {
            // A lost acknowledgment leaves the outcome unknown. Never replay a command.
            if (hub === connection.current && hub.state === HubConnectionState.Connected)
                setError(commandMessage());
        } finally {
            if (track) pending.current.delete(key);
            if (form) setSubmitting(false);
        }
    };

    return {
        error, submitting, clearError: () => setError(undefined),
        status, retry: () => setAttempt(n => n + 1), dismiss: () => setStatus("ready"),
        player, isRoomOwner: !!player && player.playerId === roomInfo?.roomOwner.playerId,
        roomInfo, gameInfo, validMoves,
        createRoom: (name: string) => invoke(HubMethods.createRoom, name, null),
        joinRoom: (roomId: string, name: string) => invoke(HubMethods.joinRoom, roomId, name),
        startGame: () => invoke(HubMethods.startGame),
        getValidMoves: (source: Location) => invoke(HubMethods.getValidMoves, source),
        makeMove: (moves: Move[]) => invoke(HubMethods.makeMove, moves),
        exitGame: () => invoke(HubMethods.leaveRoom),
    };
}
