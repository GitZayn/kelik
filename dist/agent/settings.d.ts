import type { LearnedCorrection, ScreenNote, CommandNote } from "./learning.js";
import { type GrantDuration, type PcScope } from "./permissions.js";
import { type ConnectorsState } from "./connectors.js";
import { type LongMemoryState } from "./long-memory.js";
export interface KelikSettings {
    version: 1;
    voice: {
        language: string;
        rate: number;
        pitch: number;
        speakReplies: boolean;
        microphone: boolean;
        continuous: boolean;
        voiceName: string;
        engine: "auto" | "windows" | "azure";
        azureRegion: string;
        azureVoice: string;
        azureKey?: string;
        hearing: "fast" | "balanced" | "accurate";
    };
    permissions: {
        defaultDuration: GrantDuration;
        askEveryTime: boolean;
        deniedScopes: PcScope[];
    };
    language: string;
    theme: "dark" | "light" | "system";
    model: {
        provider: string;
        name: string;
        apiKeyReference?: string;
        apiKey?: string;
        baseUrl?: string;
    };
    shortcut: string;
    /** Where websites/search/songs open. */
    browser: "kelik" | "chrome" | "edge" | "system";
    privacy: {
        telemetry: boolean;
        screenCapture: boolean;
        saveHistory: boolean;
        localOnly: true;
    };
    account: {
        name: string;
        email: string;
        accountsUrl?: string;
    };
    history: {
        at: number;
        request: string;
        reply: string;
    }[];
    /** Local learning: your corrections, this PC only. */
    learning: {
        enabled: boolean;
        corrections: LearnedCorrection[];
        history: CommandNote[];
        /** Explicit consent: share correction/outcome signals (never
         * private chat) with the central Cloudflare dataset so Mini
         * retrains for everyone. Off by default. */
        shareSignals: boolean;
        /** Explicit consent: share masked chat text for Thursday
         * Mini training, deleted after the run (max 14 days).
         * Off by default; off = chats stay on this device. */
        shareChats: boolean;
        /** Explicit consent: robot lesson text labels (action/
         * speech/corrections, never raw video/frames/audio) upload
         * to the central learning dataset. Off by default. */
        robotSync: boolean;
    };
    /** Opt-in screen learning, OFF by default. */
    screenLearning: {
        enabled: boolean;
        notes: ScreenNote[];
    };
    /** Connected apps (Gmail/Calendar/Drive/YouTube/Facebook). Tokens local-only, redacted. */
    connectors: ConnectorsState;
    /** Long-term memory: consent OFF by default, PC only, view/delete anytime. */
    longMemory: LongMemoryState;
    /**
     * Secret yes/no words for guarded voice/chat approval
     * (Zain approved 2026-12-17). Stored HASHED only (scrypt +
     * salt, this computer only): the plain words are never
     * saved, logged, shown back, or put in a backup. The
     * settings API only ever reports set / not set. Absent =
     * not set, and the normal approval flow is unchanged.
     */
    secretWords?: SecretWordsStored;
}
/** One secret word, hashed. Local settings file only. */
export interface SecretWordHash {
    algo: "scrypt";
    salt: string;
    hash: string;
}
export interface SecretWordsStored {
    yes: SecretWordHash;
    no: SecretWordHash;
}
export declare const SECRET_WORD_MAX_ATTEMPTS = 3;
export declare function hashSecretWord(word: string, salt?: string): SecretWordHash;
export declare function verifySecretWord(word: string, stored: SecretWordHash | null | undefined): boolean;
export type SecretWordsResult = {
    ok: true;
    stored: SecretWordsStored;
} | {
    ok: false;
    reason: string;
};
/** Set from Settings only. Returns hashes — never the plain words. */
export declare function setSecretWords(input?: {
    yesWord?: string;
    noWord?: string;
    via?: string;
}): SecretWordsResult;
/** Change from Settings only, with a current secret word. */
export declare function changeSecretWords(input?: {
    via?: string;
    currentWord?: string;
    secureCardVerified?: boolean;
    stored?: SecretWordsStored | null;
    newYesWord?: string;
    newNoWord?: string;
}): SecretWordsResult;
export declare function normalizeSecretWords(input: unknown): SecretWordsStored | undefined;
export declare function defaultSettings(): KelikSettings;
/** Validate + repair any settings object; unknown fields are dropped. */
export declare function normalizeSettings(input: unknown): KelikSettings;
export declare function updateSettings(current: KelikSettings, patch: Partial<KelikSettings>): KelikSettings;
export declare function addHistory(s: KelikSettings, request: string, reply: string, at?: number): KelikSettings;
export declare function clearHistory(s: KelikSettings): KelikSettings;
/** Backup = one JSON file the user owns. Restore validates everything. */
export declare function exportSettings(s: KelikSettings): string;
/** What the settings page/API may see: never the key itself. */
export declare function redactSettings(s: KelikSettings): Omit<KelikSettings, "secretWords"> & {
    voiceApproval: {
        wordsSet: boolean;
    };
    model: KelikSettings["model"] & {
        apiKeySaved: boolean;
        apiKeyHint?: string;
    };
    voice: KelikSettings["voice"] & {
        azureKeySaved: boolean;
        azureKeyHint?: string;
    };
};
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
export declare function mergeSettingsSave(current: KelikSettings, incoming: unknown): KelikSettings;
export declare function importSettings(json: string): KelikSettings;
export declare const SETTINGS_SECTIONS: readonly ["Voice", "Permissions", "Language", "Theme", "Model", "Browser", "Connectors", "Learning", "Learn from my screen", "Shortcut", "Privacy", "Backup", "History", "Account", "About"];
