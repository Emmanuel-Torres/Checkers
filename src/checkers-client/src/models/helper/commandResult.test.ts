import { expect, it } from "vitest";
import { commandMessage } from "./commandResult";

it("distinguishes a missing room from a full one", () => {
    expect(commandMessage("RoomNotFound")).toContain("Check the code");
    expect(commandMessage("RoomFull")).toContain("full");
});

it("does not display unknown server content or suggest replaying unconfirmed commands", () => {
    for (const code of [undefined, "UpdateFailed", "internal detail", "constructor"]) {
        expect(commandMessage(code)).toContain("Refresh");
        expect(commandMessage(code)).not.toContain("internal detail");
    }
});
