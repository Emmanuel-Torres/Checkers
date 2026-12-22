import { en } from "../../i18n/en";
import type GameInfo from "../game/gameInfo";

export type CommandResult = { success: boolean; errorCode: string | null; currentGame?: GameInfo };

export function commandMessage(code?: string | null, t = en): string {
    const messages: Record<string, string> = t.errors;
    return code && Object.hasOwn(messages, code) ? messages[code] : t.unconfirmed;
}
