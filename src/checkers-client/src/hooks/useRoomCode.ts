import { useEffect, useState } from "react";

export default function useRoomCode(roomId: string) {
    const [feedback, setFeedback] = useState("");

    useEffect(() => {
        if (!feedback) return;
        const timer = window.setTimeout(() => setFeedback(""), 2500);
        return () => window.clearTimeout(timer);
    }, [feedback]);

    async function copyCode() {
        try {
            await navigator.clipboard.writeText(roomId);
            setFeedback("Code copied!");
        } catch {
            setFeedback("Copy unavailable. Share the code above.");
        }
    }

    return { feedback, copyCode };
}
