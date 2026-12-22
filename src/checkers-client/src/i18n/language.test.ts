import { expect, it } from "vitest";
import { preferredLanguage } from "./LanguageProvider";
import { en } from "./en";
import { es } from "./es";
import { commandMessage } from "../models/helper/commandResult";

it("uses the saved choice before the browser language", () => {
    expect(preferredLanguage("en", "es-HN")).toBe("en");
    expect(preferredLanguage("es", "en-US")).toBe("es");
});

it("recognizes regional Spanish and falls back to English for unsupported languages", () => {
    expect(preferredLanguage(null, "es-HN")).toBe("es");
    expect(preferredLanguage("invalid", "es")).toBe("es");
    expect(preferredLanguage(null, "fr-FR")).toBe("en");
});

it("localizes every command error and never displays an unknown server message", () => {
    for (const code of Object.keys(en.errors)) {
        expect(commandMessage(code, es)).not.toBe(es.unconfirmed);
        expect(commandMessage(code, es)).not.toBe(commandMessage(code, en));
    }
    for (const code of [null, "constructor", "internal detail"])
        expect(commandMessage(code, es)).toBe("No se pudo confirmar la acción. Recarga la página.");
});

it("preserves room codes and board positions in translated accessible labels", () => {
    expect(es.copyCode("AB123")).toBe("Copiar código de sala AB123");
    expect(es.square.theirKing("A1")).toBe("Dama rival en A1");
    expect(es.captures(1)).toBe("1 captura");
    expect(es.captures(3)).toBe("3 capturas");
});
