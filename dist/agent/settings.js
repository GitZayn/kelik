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
import { normalizeConnectors } from "./connectors.js";
import { defaultLongMemory, normalizeLongMemory } from "./long-memory.js";
export function defaultSettings() {
    return {
        version: 1,
        voice: { language: "en-GB", rate: 0.96, pitch: 1, speakReplies: true, microphone: true, continuous: false, voiceName: "", engine: "auto", azureRegion: "", azureVoice: "" },
        permissions: { defaultDuration: "once", askEveryTime: true, deniedScopes: [] },
        language: "en",
        theme: "dark",
        model: { provider: "", name: "" },
        shortcut: KELIK_SHORTCUT,
        browser: "kelik",
        privacy: { telemetry: false, screenCapture: false, saveHistory: true, localOnly: true },
        account: { name: "", email: "" },
        history: [],
        learning: { enabled: true, corrections: [], history: [], shareSignals: false, shareChats: false, robotSync: false },
        screenLearning: { enabled: false, notes: [] },
        connectors: {},
        longMemory: defaultLongMemory(),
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
            rate: clamp(v.rate, 0.5, 2, 0.96), pitch: clamp(v.pitch, 0.5, 2, 1),
            speakReplies: v.speakReplies !== false, microphone: v.microphone !== false,
            // Listening starts only from the call button; there is no
            // always-listening / wake-word mode to restore.
            continuous: false,
            voiceName: typeof v.voiceName === "string" ? v.voiceName.trim().slice(0, 120) : "",
            engine: ["auto", "windows", "azure"].includes(v.engine) ? v.engine : "auto",
            azureRegion: typeof v.azureRegion === "string" && /^[a-z0-9-]{2,40}$/i.test(v.azureRegion.trim()) ? v.azureRegion.trim().toLowerCase() : "",
            azureVoice: typeof v.azureVoice === "string" && /^[A-Za-z]{2}-[A-Za-z]{2}-[A-Za-z]+Neural$/.test(v.azureVoice.trim()) ? v.azureVoice.trim() : "",
            // User's own Azure Speech key, local file only; redacted by
            // the settings API and deleted from backups, like the model key.
            azureKey: typeof v.azureKey === "string" && v.azureKey.trim().length >= 8 ? v.azureKey.trim().slice(0, 200) : undefined,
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
            // Optional override for the built-in Kelik Accounts endpoint.
            accountsUrl: typeof a.accountsUrl === "string" && /^https:\/\/[^\s]{3,200}$/.test(a.accountsUrl.trim()) ? a.accountsUrl.trim().replace(/\/$/, "") : undefined,
        },
        learning: {
            enabled: s.learning?.enabled !== false,
            shareSignals: s.learning?.shareSignals === true,
            shareChats: s.learning?.shareChats === true,
            robotSync: s.learning?.robotSync === true,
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
                    .map((h) => ({ at: Number(h.at) || 0, heard: String(h.heard).slice(0, 200), understood: String(h.understood ?? "").slice(0, 120), result: String(h.result ?? "").slice(0, 200), ok: h.ok === true,
                    ...(typeof h.firstKind === "string" && h.firstKind ? { firstKind: h.firstKind.slice(0, 60) } : {}),
                    ...(typeof h.alternate === "string" && h.alternate ? { alternate: h.alternate.slice(0, 60) } : {}) }))
                : [],
        },
        screenLearning: {
            enabled: s.screenLearning?.enabled === true,
            notes: Array.isArray(s.screenLearning?.notes)
                ? s.screenLearning.notes
                    .filter((n) => n && typeof n.text === "string")
                    .slice(0, 200)
                    .map((n) => ({ at: Number(n.at) || 0, text: String(n.text).slice(0, 300), windowTitle: typeof n.windowTitle === "string" ? n.windowTitle.slice(0, 120) : undefined,
                    app: typeof n.app === "string" ? n.app.slice(0, 40) : undefined,
                    action: typeof n.action === "string" ? n.action.slice(0, 60) : undefined,
                    result: typeof n.result === "string" ? n.result.slice(0, 200) : undefined,
                    ok: typeof n.ok === "boolean" ? n.ok : undefined,
                    screenshot: n.screenshot === true ? true : undefined }))
                : [],
        },
        connectors: normalizeConnectors(s.connectors),
        longMemory: normalizeLongMemory(s.longMemory),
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
    // Chat-sharing consent is given on this device only: a
    // backup must never switch it on somewhere else.
    clean.learning.shareChats = false;
    clean.learning.robotSync = false;
    delete clean.model.apiKey; // a backup may be shared; the key never travels
    delete clean.voice.azureKey;
    for (const c of Object.values(clean.connectors)) {
        if (c) {
            delete c.accessToken;
            delete c.refreshToken;
        }
    }
    return JSON.stringify({ kelikSettingsBackup: 1, exportedAt: new Date().toISOString(), settings: clean }, null, 2);
}
/** What the settings page/API may see: never the key itself. */
export function redactSettings(s) {
    const clean = normalizeSettings(s);
    const key = clean.model.apiKey;
    delete clean.model.apiKey;
    const azureKey = clean.voice.azureKey;
    delete clean.voice.azureKey;
    for (const c of Object.values(clean.connectors)) {
        if (c) {
            delete c.accessToken;
            delete c.refreshToken;
        }
    }
    return { ...clean,
        model: { ...clean.model, apiKeySaved: Boolean(key), ...(key ? { apiKeyHint: `••••${key.slice(-4)}` } : {}) },
        voice: { ...clean.voice, azureKeySaved: Boolean(azureKey), ...(azureKey ? { azureKeyHint: `••••${azureKey.slice(-4)}` } : {}) } };
}
/**
 * Merge a settings save with what is stored. Only fields the
 * save actually carries change: a field ABSENT from the save
 * keeps its stored value, so a partial save (one section, a
 * page that has not loaded every field, a field the page has
 * no control for like account.accountsUrl) can never wipe the
 * rest back to defaults. A field present but blank is an
 * intentional clear and does clear — except the two secret
 * keys, where blank keeps the saved key and "__REMOVE__"
 * deletes it. Connector state is server-owned (connect /
 * disconnect have their own routes and tokens never round-trip
 * through the page), so a save never resurrects a disconnected
 * connector or drops a stored token.
 */
export function mergeSettingsSave(current, incoming) {
    const stored = normalizeSettings(current);
    if (!incoming || typeof incoming !== "object")
        return stored;
    const inc = incoming;
    const merged = { ...stored };
    const sections = ["voice", "permissions", "model", "privacy", "account", "learning", "screenLearning", "longMemory"];
    for (const [key, value] of Object.entries(inc)) {
        if (value === undefined || key === "connectors")
            continue;
        if (sections.includes(key) && value && typeof value === "object" && !Array.isArray(value)) {
            const section = { ...stored[key] };
            for (const [field, fieldValue] of Object.entries(value)) {
                if (fieldValue !== undefined)
                    section[field] = fieldValue;
            }
            merged[key] = section;
        }
        else {
            merged[key] = value;
        }
    }
    const next = normalizeSettings(merged);
    next.connectors = stored.connectors;
    const raw = inc.model?.apiKey;
    if (raw === "__REMOVE__")
        delete next.model.apiKey;
    else if (!next.model.apiKey && stored.model.apiKey)
        next.model.apiKey = stored.model.apiKey;
    const rawAzure = inc.voice?.azureKey;
    if (rawAzure === "__REMOVE__")
        delete next.voice.azureKey;
    else if (!next.voice.azureKey && stored.voice.azureKey)
        next.voice.azureKey = stored.voice.azureKey;
    return next;
}
export function importSettings(json) {
    const parsed = JSON.parse(json);
    const restored = normalizeSettings(parsed.settings ?? parsed);
    // Restoring a backup is not consent: chat sharing stays off
    // until the user turns it on themselves in Settings.
    restored.learning.shareChats = false;
    restored.learning.robotSync = false;
    return restored;
}
export const SETTINGS_SECTIONS = ["Voice", "Permissions", "Language", "Theme", "Model", "Browser", "Connectors", "Learning", "Learn from my screen", "Shortcut", "Privacy", "Backup", "History", "Account", "About"];
//# sourceMappingURL=settings.js.map