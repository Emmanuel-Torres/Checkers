import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from "@microsoft/signalr";
import { useEffect, useRef, useState } from "react";
import Location from "../models/game/location";
import Move from "../models/game/move";
import { commandMessage } from "../models/helper/commandResult";
import { command, listen, type Commands, type MoveOptions } from "../models/helper/hub-methods";
import { acceptGame, optionsForBoard, type Membership } from "../models/game/gameUpdates";
import RoomInfo from "../models/room/roomInfo";
import GameInfo from "../models/game/gameInfo";
import Player from "../models/game/player";

type Status = "connecting" | "ready" | "reconnecting" | "offline" | "expired" | "ended" | "kicked";
const sessionKey = "checkers.recovery";
const retryDelays = [0, 1000, 2000, 3000, 4000, 5000, 5000, 5000, 5000];

function readToken() {
    try { return sessionStorage.getItem(sessionKey); }
    catch { return null; }
}

export default function useRoom() {
    const connection = useRef<HubConnection | null>(null);
    const token = useRef<string | null>(null);
    const membership = useRef<Membership | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [status, setStatus] = useState<Status>("connecting");
    const [error, setError] = useState<string>();
    const [submitting, setSubmitting] = useState(false);
    const pending = useRef(new Set<string>());
    const [player, setPlayer] = useState<Player>();
    const [roomInfo, setRoomInfo] = useState<RoomInfo>();
    const [gameInfo, setGameInfo] = useState<GameInfo>();
    const [moveOptions, setMoveOptions] = useState<MoveOptions>();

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
        setMoveOptions(undefined);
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

        listen(hub, "SendSessionAsync", (session) => {
            if (disposed) return;
            setError(undefined);
            membership.current = { playerId: session.player.playerId, room: session.room, gameRevision: session.room.revision };
            remember(session.token);
            setPlayer(session.player);
            setRoomInfo(session.room);
            setGameInfo(session.game ?? undefined);
            setMoveOptions(undefined);
            setStatus("ready");
        });
        listen(hub, "SendRoomInfoAsync", (room) => {
            const active = membership.current;
            if (disposed || !active || room.revision <= active.room.revision) return;
            if (active.playerId !== room.roomOwner.playerId && active.playerId !== room.roomGuest?.playerId) return;

            // A delayed pause or vacant-seat update must not replace a newer occupant.
            if (room.roomGuest?.playerId !== active.room.roomGuest?.playerId) {
                active.gameRevision = room.revision;
                setGameInfo(undefined);
            }
            active.room = room;
            setError(undefined);
            setRoomInfo(room);
            setMoveOptions(undefined);
        });
        listen(hub, "SendGameInfoAsync", (game) => {
            if (disposed || !acceptGame(membership.current, game)) return;
            setError(undefined);
            setGameInfo(game);
            setMoveOptions(undefined);
        });
        listen(hub, "SendValidMovesAsync", options => {
            if (!disposed) setMoveOptions(options);
        });
        listen(hub, "SendSessionEndedAsync", (playerId, reason) => {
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
                const result = await command(hub, "ResumeSessionAsync", token.current);
                if (disposed || result.success) return;
                if (result.errorCode === "SessionExpired") clearRoom("expired");
                else setStatus("offline");
            } catch {
                if (!disposed && hub.state === HubConnectionState.Connected) setStatus("offline");
            }
        }

        hub.onreconnecting(() => {
            if (disposed) return;
            setMoveOptions(undefined);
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

    const invoke = async <K extends keyof Commands>(method: K, ...args: Commands[K]) => {
        const hub = connection.current;
        if (status !== "ready" || hub?.state !== HubConnectionState.Connected) return;

        const sender = membership.current?.playerId;
        const form = method === "CreateRoomAsync" || method === "JoinRoomAsync";
        const key = form ? "roomForm" : method;
        // A new selection can request moves while the previous lookup is in flight.
        const track = method !== "GetValidMovesAsync";
        if (track && pending.current.has(key)) return;
        if (track) pending.current.add(key);
        if (form) setSubmitting(true);
        setError(undefined);

        try {
            const result = await command(hub, method, ...args);
            if (hub !== connection.current || result.success) return;
            if (sender && sender !== membership.current?.playerId) return;
            if (sender && result.errorCode === "NotInRoom") {
                clearRoom(method === "LeaveRoomAsync" ? "ready" : "ended");
                return;
            }
            if (method === "LeaveRoomAsync" && result.errorCode === "UpdateFailed") {
                clearRoom("ready");
                return;
            }
            if (result.errorCode === "StaleMove" && result.currentGame) {
                // A newer broadcast may already have arrived while we waited for the reply.
                if (acceptGame(membership.current, result.currentGame)) setGameInfo(result.currentGame);
            }
            if (method === "MakeMoveAsync" || method === "GetValidMovesAsync") setMoveOptions(undefined);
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

    // Keep the click handler and displayed choices bound to the same server response.
    const options = optionsForBoard(gameInfo, moveOptions);
    return {
        error, submitting, clearError: () => setError(undefined),
        status, retry: () => setAttempt(n => n + 1), dismiss: () => setStatus("ready"),
        player, isRoomOwner: !!player && player.playerId === roomInfo?.roomOwner.playerId,
        roomInfo, gameInfo, validMoves: options?.choices ?? [],
        createRoom: (name: string) => invoke("CreateRoomAsync", name, null),
        joinRoom: (roomId: string, name: string) => invoke("JoinRoomAsync", roomId, name),
        startGame: () => invoke("StartGameAsync"),
        getValidMoves: (source: Location) => invoke("GetValidMovesAsync", source),
        makeMove: (moves: Move[]) => {
            if (!options) return;
            return invoke("MakeMoveAsync", { gameId: options.gameId, revision: options.revision, moves });
        },
        exitGame: () => invoke("LeaveRoomAsync"),
    };
}
