import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";
import useRoom from "../../hooks/useRoom";
import { LanguageProvider } from "../../i18n/LanguageProvider";
import RoomView from "./RoomView";

vi.mock("../../hooks/useRoom");

const roomInfo = {
    roomId: "AB123", roomOwner: { playerId: "host", name: "Bob" },
    roomGuest: null, revision: 1, isPaused: false,
};

function renderRoom(room: Partial<ReturnType<typeof useRoom>>) {
    vi.mocked(useRoom, { partial: true }).mockReturnValue(room);
    return renderToStaticMarkup(
        <MemoryRouter><LanguageProvider><RoomView /></LanguageProvider></MemoryRouter>
    );
}

it.each(["connecting", "offline", "reconnecting", "expired", "ended", "kicked"] as const)(
    "keeps the logo on the full-screen %s notice", status => {
        const html = renderRoom({ status });
        expect(html).toContain('role="status"');
        expect(html).toContain("checkers-online.svg#pieces");
    }
);

it.each([
    { status: "offline", roomInfo },
    { status: "reconnecting", roomInfo },
    { status: "expired", roomInfo },
    { status: "ended", roomInfo },
    { status: "ready", roomInfo: { ...roomInfo, isPaused: true } },
    { status: "ready", error: "Room not found" },
] as const)("omits the logo from room dialogs ($status, case %#)", room => {
    const dialog = renderRoom(room).match(/<dialog\b[^>]*>[\s\S]*?<\/dialog>/)?.[0];
    expect(dialog).toBeDefined();
    expect(dialog).not.toContain("checkers-online.svg");
});
