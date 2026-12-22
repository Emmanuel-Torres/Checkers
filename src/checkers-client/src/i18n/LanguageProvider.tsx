import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { en } from "./en";
import { es } from "./es";

const translations = { en, es };
type Language = keyof typeof translations;
const storageKey = "checkers.language";

export function preferredLanguage(saved: string | null, browser: string): Language {
    if (saved === "en" || saved === "es") return saved;
    return browser.toLowerCase().split("-")[0] === "es" ? "es" : "en";
}

function initialLanguage() {
    let saved = null;
    try { saved = localStorage.getItem(storageKey); }
    catch { /* Storage may be disabled. */ }
    return preferredLanguage(saved, navigator.language);
}

const LanguageContext = createContext<{
    language: Language;
    t: typeof en;
    toggleLanguage: () => void;
} | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
    const [language, setLanguage] = useState(initialLanguage);
    const t = translations[language];

    useLayoutEffect(() => {
        document.documentElement.lang = language;
        document.querySelector('meta[name="description"]')?.setAttribute("content", t.description);
        document.querySelector('link[rel="manifest"]')?.setAttribute("href",
            language === "es" ? "/manifest.es.json" : "/manifest.json");
    }, [language, t]);

    function toggleLanguage() {
        const next = language === "en" ? "es" : "en";
        setLanguage(next);
        try { localStorage.setItem(storageKey, next); }
        catch { /* Keep the in-memory choice for this visit. */ }
    }

    return <LanguageContext.Provider value={{ language, t, toggleLanguage }}>
        {children}
    </LanguageContext.Provider>;
}

export function useLanguage() {
    const value = useContext(LanguageContext);
    if (!value) throw new Error("LanguageProvider is missing");
    return value;
}
