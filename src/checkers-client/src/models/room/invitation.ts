export function invitationCode(params: URLSearchParams) {
    const code = params.get("code");
    return code && /^[a-zA-Z0-9]{5}$/.test(code) ? code.toUpperCase() : "";
}

export async function shareInvitation(roomId: string, origin: string) {
    const link = new URL("/room", origin);
    link.searchParams.set("code", roomId);
    const data = { url: link.href };

    try {
        if (navigator.share && navigator.canShare?.(data) !== false) {
            await navigator.share(data);
            return "shared";
        }
    } catch (error) {
        // Dismissing the share sheet must not overwrite the clipboard.
        if (error instanceof Error && error.name === "AbortError") return "cancelled";
    }

    try {
        await navigator.clipboard.writeText(link.href);
        return "copied";
    } catch {
        return "unavailable";
    }
}
