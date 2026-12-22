import { useLanguage } from "../i18n/LanguageProvider";
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from "@microsoft/signalr";
import { useEffect, useRef, useState } from "react";
import Location from "../models/game/location";
import Move from "../models/game/move";
import { commandMessage } from "../models/helper/commandResult";
import { command, listen, type Commands, type MoveOptions, type SessionEndReason } from "../models/helper/hub-methods";
import { acceptGame, acceptRoom, optionsForBoard, PendingSession, type Membership } from "../models/game/gameUpdates";
import RoomInfo from "../models/room/roomInfo";
import GameInfo from "../models/game/gameInfo";
import Player from "../models/game/player";

type Status = "connecting" | "ready" | "reconnecting" | "offline";
type RoomExit = "expired" | "ended" | "kicked";
const sessionKey = "checkers.recovery";
const retryDelays = [0, 1000, 2000, 3000, 4000, 5000, 5000, 5000, 5000];

function readToken() {
    try { return sessionStorage.getItem(sessionKey); }
    catch { return null; }
}

export default function useRoom() {
    const { t } = useLanguage();
    const connection = useRef<HubConnection | null>(null);
    const stopConnection = useRef<() => void>(undefined);
    const token = useRef<string | null>(null);
    const membership = useRef<Membership | null>(null);
    const pendingSession = useRef<PendingSession | undefined>(undefined);
    const [hasSession, setHasSession] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [status, setStatus] = useState<Status>("connecting");
    const [roomExit, setRoomExit] = useState<RoomExit>();
    const [error, setError] = useState<string>();
    const [submitting, setSubmitting] = useState(false);
    const pending = useRef(new Set<string>());
    const [player, setPlayer] = useState<Player>();
    const [roomInfo, setRoomInfo] = useState<RoomInfo>();
    const [gameInfo, setGameInfo] = useState<GameInfo>();
    const [moveOptions, setMoveOptions] = useState<MoveOptions>();

    function remember(value: string | null) {
        token.current = value;
        setHasSession(!!value);
        try {
            if (value) sessionStorage.setItem(sessionKey, value);
            else sessionStorage.removeItem(sessionKey);
        } catch { /* In-memory recovery still works with storage disabled. */ }
    }

    function dismiss() {
        setRoomExit(undefined);
        setPlayer(undefined);
        setRoomInfo(undefined);
        setGameInfo(undefined);
    }

    function clearRoom(next: RoomExit | "ready") {
        pendingSession.current = undefined;
        membership.current = null;
        setError(undefined);
        remember(null);
        setMoveOptions(undefined);
        setStatus("ready");

        // Keep the last position visible until the player exits, even if the hub reconnects.
        if (next === "ready" || next === "kicked") dismiss();
        if (next !== "ready") setRoomExit(next);
    }

    function endSession(reason: SessionEndReason) {
        if (reason === "Kicked") clearRoom("kicked");
        else clearRoom(reason === "OpponentLeft" ? "ended" : "ready");
    }

    useEffect(() => {
        let disposed = false;
        let timer: number | undefined;
        token.current ??= readToken();
        setHasSession(!!token.current);
        setStatus(token.current ? "reconnecting" : "connecting");
        const hub = new HubConnectionBuilder()
            .withUrl("/hubs/checkers")
            .withAutomaticReconnect(retryDelays)
            .configureLogging(LogLevel.Warning)
            .build();
        connection.current = hub;

        listen(hub, "SendSessionAsync", (session) => {
            if (disposed || !pendingSession.current) return;
            const { active, game, reason } = pendingSession.current.resolve(session);
            pendingSession.current = undefined;
            if (reason) return endSession(reason);

            setError(undefined);
            membership.current = active;
            remember(session.token);
            setPlayer(session.player);
            setRoomInfo(active.room);
            setGameInfo(game);
            setMoveOptions(undefined);
            setStatus("ready");
        });
        listen(hub, "SendRoomInfoAsync", (room) => {
            if (disposed) return;
            if (pendingSession.current) return pendingSession.current.receiveRoom(room);
            const update = acceptRoom(membership.current, room);
            if (!update) return;
            if (update === "guestChanged") setGameInfo(undefined);
            setRoomInfo(room);
            setMoveOptions(undefined);
        });
        listen(hub, "SendGameInfoAsync", (game) => {
            if (disposed) return;
            if (pendingSession.current) return pendingSession.current.receiveGame(game);
            if (!acceptGame(membership.current, game)) return;
            setGameInfo(game);
            setMoveOptions(undefined);
        });
        listen(hub, "SendValidMovesAsync", options => {
            if (!disposed) setMoveOptions(options);
        });
        listen(hub, "SendSessionEndedAsync", (playerId, reason) => {
            if (disposed) return;
            if (pendingSession.current) return pendingSession.current.receiveEnd(playerId, reason);
            if (membership.current?.playerId === playerId) endSession(reason);
        });

        async function restore() {
            if (disposed) return;
            if (!token.current) {
                setStatus("ready");
                return;
            }
            const recovery = new PendingSession();
            pendingSession.current = recovery;
            try {
                const result = await command(hub, "ResumeSessionAsync", token.current);
                // A delivered snapshot or a new connection supersedes this acknowledgment.
                if (disposed || pendingSession.current !== recovery) return;
                if (result.errorCode === "SessionExpired") clearRoom("expired");
                else setStatus("offline");
            } catch {
                if (!disposed && pendingSession.current === recovery && hub.state === HubConnectionState.Connected)
                    setStatus("offline");
            } finally {
                if (pendingSession.current === recovery) pendingSession.current = undefined;
            }
        }

        hub.onreconnecting(() => {
            if (disposed) return;
            pendingSession.current = undefined;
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
        function stop() {
            if (disposed) return;
            disposed = true;
            pendingSession.current = undefined;
            window.clearTimeout(timer);
            connection.current = null;
            void hub.stop();
        }
        stopConnection.current = stop;
        return stop;
    }, [attempt]);

    const invoke = async <K extends keyof Commands>(method: K, ...args: Commands[K]) => {
        const hub = connection.current;
        if (roomExit || status !== "ready" || hub?.state !== HubConnectionState.Connected) return;

        const sender = membership.current?.playerId;
        const form = method === "CreateRoomAsync" || method === "JoinRoomAsync";
        const key = form ? "roomForm" : method;
        // A new selection can request moves while the previous lookup is in flight.
        const track = method !== "GetValidMovesAsync";
        if (track && pending.current.has(key)) return;
        if (track) pending.current.add(key);
        const joining = form ? new PendingSession() : undefined;
        if (joining) {
            pendingSession.current = joining;
            setSubmitting(true);
        }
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
            setError(commandMessage(result.errorCode, t));
        } catch {
            // A lost acknowledgment leaves the outcome unknown. Never replay a command.
            if (hub === connection.current && hub.state === HubConnectionState.Connected)
                setError(t.unconfirmed);
        } finally {
            if (joining && pendingSession.current === joining) pendingSession.current = undefined;
            if (track) pending.current.delete(key);
            if (form) setSubmitting(false);
        }
    };

    // Keep the click handler and displayed choices bound to the same server response.
    const options = optionsForBoard(gameInfo, moveOptions);
    return {
        error, submitting, clearError: () => setError(undefined),
        status: roomExit ?? status, retry: () => setAttempt(n => n + 1), dismiss,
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
        hasSession,
        abandonSession: () => {
            // Ignore any in-flight resume reply before removing the recovery token.
            stopConnection.current?.();
            clearRoom("ready");
        },
    };
}
