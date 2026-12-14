/**
 * Kelik Settings (3.20.31): voice, permissions, language, theme,
 * model, shortcut, privacy, backup, history and account — one
 * validated, local-only settings value. A model API key the
 * user pastes is stored only in this file on their own
 * computer: never sent to Kelik, never in a settings backup,
 * and never shown back by the settings API (only "saved" +
 * last 4). Nothing leaves the user's computer.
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
        browser: "kelik",
        privacy: { telemetry: false, screenCapture: false, saveHistory: true, localOnly: true },
        account: { name: "", email: "" },
        history: [],
        learning: { enabled: true, corrections: [], history: [] },
        screenLearning: { enabled: false, notes: [] },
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
            apiKeyReference: typeof m.apiKeyReference === "string" && /^[A-Z][A-Z0-9_]{2,60}$/.test(m.apiKeyReference) ? m.apiKeyReference : undefined,
            // The user's own key, local file only (see header). The
            // settings API redacts it; backups never contain it.
            baseUrl: typeof m.baseUrl === "string" && /^https?:\/\/[^\s]{3,200}$/.test(m.baseUrl.trim()) ? m.baseUrl.trim().replace(/\/$/, "") : undefined,
            apiKey: typeof m.apiKey === "string" && /^[\x21-\x7e]{8,300}$/.test(m.apiKey.trim()) ? m.apiKey.trim() : undefined,
        },
        browser: ["kelik", "chrome", "edge", "system"].includes(s.browser) ? s.browser : "kelik",
        shortcut: typeof s.shortcut === "string" && isValidShortcut(s.shortcut) ? s.shortcut : KELIK_SHORTCUT,
        privacy: { telemetry: pr.telemetry === true, screenCapture: pr.screenCapture === true, saveHistory: pr.saveHistory !== false, localOnly: true },
        account: {
            name: typeof a.name === "string" ? a.name.slice(0, 80) : "",
            email: typeof a.email === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email) ? a.email : "",
        },
        learning: {
            enabled: s.learning?.enabled !== false,
            corrections: Array.isArray(s.learning?.corrections)
                ? s.learning.corrections
                    .filter((c) => c && typeof c.heard === "string" && typeof c.meant === "string")
                    .slice(0, 200)
                    .map((c) => ({ heard: String(c.heard).slice(0, 200), meant: String(c.meant).slice(0, 200), at: Number(c.at) || 0 }))
                : [],
            history: Array.isArray(s.learning?.history)
                ? s.learning.history
                    .filter((h) => h && typeof h.heard === "string")
                    .slice(0, 200)
                    .map((h) => ({ at: Number(h.at) || 0, heard: String(h.heard).slice(0, 200), understood: String(h.understood ?? "").slice(0, 120), result: String(h.result ?? "").slice(0, 200), ok: h.ok === true }))
                : [],
        },
        screenLearning: {
            enabled: s.screenLearning?.enabled === true,
            notes: Array.isArray(s.screenLearning?.notes)
                ? s.screenLearning.notes
                    .filter((n) => n && typeof n.text === "string")
                    .slice(0, 200)
                    .map((n) => ({ at: Number(n.at) || 0, text: String(n.text).slice(0, 300), windowTitle: typeof n.windowTitle === "string" ? n.windowTitle.slice(0, 120) : undefined }))
                : [],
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
    const clean = normalizeSettings(s);
    delete clean.model.apiKey; // a backup may be shared; the key never travels
    return JSON.stringify({ kelikSettingsBackup: 1, exportedAt: new Date().toISOString(), settings: clean }, null, 2);
}
/** What the settings page/API may see: never the key itself. */
export function redactSettings(s) {
    const clean = normalizeSettings(s);
    const key = clean.model.apiKey;
    delete clean.model.apiKey;
    return { ...clean, model: { ...clean.model, apiKeySaved: Boolean(key), ...(key ? { apiKeyHint: `••••${key.slice(-4)}` } : {}) } };
}
/**
 * Merge a settings-page save with what is stored: a blank key
 * field keeps the saved key, "__REMOVE__" deletes it, a pasted
 * key replaces it.
 */
export function mergeSettingsSave(current, incoming) {
    const next = normalizeSettings(incoming);
    const raw = incoming?.model?.apiKey;
    if (raw === "__REMOVE__")
        delete next.model.apiKey;
    else if (!next.model.apiKey && current.model.apiKey)
        next.model.apiKey = current.model.apiKey;
    return next;
}
export function importSettings(json) {
    const parsed = JSON.parse(json);
    return normalizeSettings(parsed.settings ?? parsed);
}
export const SETTINGS_SECTIONS = ["Voice", "Permissions", "Language", "Theme", "Model", "Shortcut", "Privacy", "Backup", "History", "Account"];
//# sourceMappingURL=settings.js.map