/**
 * Kelik Settings (3.20.31): voice, permissions, language, theme,
 * model, shortcut, privacy, backup, history and account — one
 * validated, local-only settings value. No secrets are stored:
 * a model API key is only ever a reference name, never the key.
 * Nothing leaves the user's computer.
 */
import { KELIK_SHORTCUT, isValidShortcut } from "./desktop-features.js";
import { PC_SCOPES } from "./permissions.js";
export function defaultSettings() {
    return {
        version: 1,
        voice: { language: "en-US", rate: 1, pitch: 1, speakReplies: true, microphone: true, continuous: true, wakeWord: "Kelik" },
        permissions: { defaultDuration: "once", askEveryTime: true, deniedScopes: [] },
        language: "en",
        theme: "dark",
        model: { provider: "", name: "" },
        shortcut: KELIK_SHORTCUT,
        privacy: { telemetry: false, screenCapture: false, saveHistory: true, localOnly: true },
        account: { name: "", email: "" },
        history: [],
    };
}
const clamp = (n, lo, hi, fallback) => typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
/** Validate + repair any settings object; unknown fields are dropped. */
export function normalizeSettings(input) {
    const d = defaultSettings();
    if (!input || typeof input !== "object")
        return d;
    const s = input;
    const v = (s.voice ?? {});
    const p = (s.permissions ?? {});
    const m = (s.model ?? {});
    const pr = (s.privacy ?? {});
    const a = (s.account ?? {});
    const durations = ["once", "session", "timed", "always"];
    return {
        version: 1,
        voice: {
            language: typeof v.language === "string" && v.language ? v.language : d.voice.language,
            rate: clamp(v.rate, 0.5, 2, 1), pitch: clamp(v.pitch, 0.5, 2, 1),
            speakReplies: v.speakReplies !== false, microphone: v.microphone !== false,
            continuous: v.continuous !== false,
            wakeWord: typeof v.wakeWord === "string" && /^[A-Za-z][A-Za-z ]{1,24}$/.test(v.wakeWord.trim()) ? v.wakeWord.trim() : d.voice.wakeWord,
        },
        permissions: {
            defaultDuration: durations.includes(p.defaultDuration) ? p.defaultDuration : "once",
            askEveryTime: p.askEveryTime !== false,
            deniedScopes: Array.isArray(p.deniedScopes) ? p.deniedScopes.filter((x) => PC_SCOPES.includes(x)) : [],
        },
        language: typeof s.language === "string" && s.language ? s.language : "en",
        theme: ["dark", "light", "system"].includes(s.theme) ? s.theme : "dark",
        model: {
            provider: typeof m.provider === "string" ? m.provider : "",
            name: typeof m.name === "string" ? m.name : "",
            // Only a reference name (e.g. an env var name) — a raw key is refused.
            apiKeyReference: typeof m.apiKeyReference === "string" && /^[A-Z][A-Z0-9_]{2,60}$/.test(m.apiKeyReference) ? m.apiKeyReference : undefined,
        },
        shortcut: typeof s.shortcut === "string" && isValidShortcut(s.shortcut) ? s.shortcut : KELIK_SHORTCUT,
        privacy: { telemetry: pr.telemetry === true, screenCapture: pr.screenCapture === true, saveHistory: pr.saveHistory !== false, localOnly: true },
        account: {
            name: typeof a.name === "string" ? a.name.slice(0, 80) : "",
            email: typeof a.email === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email) ? a.email : "",
        },
        history: Array.isArray(s.history)
            ? s.history.filter((h) => h && typeof h.request === "string").slice(-200).map((h) => ({ at: Number(h.at) || 0, request: String(h.request).slice(0, 500), reply: String(h.reply ?? "").slice(0, 500) }))
            : [],
    };
}
export function updateSettings(current, patch) {
    return normalizeSettings({ ...current, ...patch,
        voice: { ...current.voice, ...(patch.voice ?? {}) },
        permissions: { ...current.permissions, ...(patch.permissions ?? {}) },
        model: { ...current.model, ...(patch.model ?? {}) },
        privacy: { ...current.privacy, ...(patch.privacy ?? {}) },
        account: { ...current.account, ...(patch.account ?? {}) },
    });
}
export function addHistory(s, request, reply, at = Date.now()) {
    if (!s.privacy.saveHistory)
        return s;
    return { ...s, history: [...s.history, { at, request, reply }].slice(-200) };
}
export function clearHistory(s) { return { ...s, history: [] }; }
/** Backup = one JSON file the user owns. Restore validates everything. */
export function exportSettings(s) {
    return JSON.stringify({ kelikSettingsBackup: 1, exportedAt: new Date().toISOString(), settings: normalizeSettings(s) }, null, 2);
}
export function importSettings(json) {
    const parsed = JSON.parse(json);
    return normalizeSettings(parsed.settings ?? parsed);
}
export const SETTINGS_SECTIONS = ["Voice", "Permissions", "Language", "Theme", "Model", "Shortcut", "Privacy", "Backup", "History", "Account"];
//# sourceMappingURL=settings.js.map