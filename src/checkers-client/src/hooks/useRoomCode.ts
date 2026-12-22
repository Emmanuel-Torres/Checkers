import { useLanguage } from "../i18n/LanguageProvider";
import { useEffect, useState } from "react";
import { shareInvitation } from "../models/room/invitation";

export default function useRoomCode(roomId: string) {
    const { t } = useLanguage();
    const [feedback, setFeedback] = useState("");

    useEffect(() => {
        if (!feedback) return;
        const timer = window.setTimeout(() => setFeedback(""), 2500);
        return () => window.clearTimeout(timer);
    }, [feedback]);

    async function copyCode() {
        try {
            await navigator.clipboard.writeText(roomId);
            setFeedback(t.copied);
        } catch {
            setFeedback(t.copyUnavailable);
        }
    }

    async function shareLink() {
        setFeedback("");
        const result = await shareInvitation(roomId, window.location.origin);
        if (result === "copied") setFeedback(t.linkCopied);
        if (result === "unavailable") setFeedback(t.shareUnavailable);
    }

    return { feedback, copyCode, shareLink };
}
