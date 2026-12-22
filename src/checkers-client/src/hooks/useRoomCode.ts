import { useLanguage } from "../i18n/LanguageProvider";
import { useEffect, useState } from "react";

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

    return { feedback, copyCode };
}
