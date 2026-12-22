import { afterEach, expect, it, vi } from "vitest";
import { invitationCode, shareInvitation } from "./invitation";

const origin = "https://play.example";
const url = origin + "/room?code=AB123";

afterEach(() => vi.unstubAllGlobals());

it("prefills only complete alphanumeric codes, in uppercase", () => {
    expect(invitationCode(new URLSearchParams("code=ab123"))).toBe("AB123");
    for (const query of ["", "code=", "code=AB12", "code=AB1234", "code=AB-12", "code=AB%2012"])
        expect(invitationCode(new URLSearchParams(query))).toBe("");
});

it("shares the room URL on the current origin without touching the clipboard", async () => {
    const share = vi.fn();
    const writeText = vi.fn();
    vi.stubGlobal("navigator", { share, clipboard: { writeText } });
    expect(await shareInvitation("AB123", origin)).toBe("shared");
    expect(share).toHaveBeenCalledWith({ url });
    expect(writeText).not.toHaveBeenCalled();
});

it("leaves the clipboard alone if the host cancels the share sheet", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("Cancelled", "AbortError"));
    const writeText = vi.fn();
    vi.stubGlobal("navigator", { share, clipboard: { writeText } });
    expect(await shareInvitation("AB123", origin)).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
});

it("copies a usable invitation if native sharing is missing, unsupported or blocked", async () => {
    const share = vi.fn();
    for (const api of [{}, { share, canShare: () => false },
        { share: vi.fn().mockRejectedValue(new DOMException("Denied", "NotAllowedError")) }]) {
        const writeText = vi.fn();
        vi.stubGlobal("navigator", { ...api, clipboard: { writeText } });
        expect(await shareInvitation("AB123", origin)).toBe("copied");
        expect(writeText).toHaveBeenCalledWith(url);
        expect(invitationCode(new URL(writeText.mock.calls[0][0]).searchParams)).toBe("AB123");
    }
    expect(share).not.toHaveBeenCalled();
});

it("reports when the browser cannot share or copy a link", async () => {
    vi.stubGlobal("navigator", {});
    expect(await shareInvitation("AB123", origin)).toBe("unavailable");
});
