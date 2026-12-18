/**
 * Kelik Settings (3.20.31): voice, permissions, language, theme,
 * model, shortcut, privacy, backup, history and account — one
 * validated, local-only settings value. A model API key the
 * user pastes is stored only in this file on their own
 * computer: never sent to Kelik, never in a settings backup,
 * and never shown back by the settings API (only "saved" +
 * last 4). Nothing leaves the user's computer.
 */
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { KELIK_SHORTCUT, isValidShortcut } from "./desktop-features.js";
import type { LearnedCorrection, ScreenNote, CommandNote } from "./learning.js";
import { PC_SCOPES, type GrantDuration, type PcScope } from "./permissions.js";
import { normalizeConnectors, type ConnectorsState } from "./connectors.js";
import { defaultLongMemory, normalizeLongMemory, type LongMemoryState } from "./long-memory.js";

export interface KelikSettings {
  version: 1;
  voice: { language: string; rate: number; pitch: number; speakReplies: boolean; microphone: boolean; continuous: boolean; voiceName: string; engine: "auto" | "windows" | "azure"; azureRegion: string; azureVoice: string; azureKey?: string; hearing: "fast" | "balanced" | "accurate" };
  permissions: { defaultDuration: GrantDuration; askEveryTime: boolean; deniedScopes: PcScope[] };
  language: string;
  theme: "dark" | "light" | "system";
  model: { provider: string; name: string; apiKeyReference?: string; apiKey?: string; baseUrl?: string };
  shortcut: string;
  /** Where websites/search/songs open. */
  browser: "kelik" | "chrome" | "edge" | "system";
  privacy: { telemetry: boolean; screenCapture: boolean; saveHistory: boolean; localOnly: true };
  account: { name: string; email: string; accountsUrl?: string };
  history: { at: number; request: string; reply: string }[];
  /** Local learning: your corrections, this PC only. */
  learning: { enabled: boolean; corrections: LearnedCorrection[]; history: CommandNote[];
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
    robotSync: boolean };
  /** Opt-in screen learning, OFF by default. */
  screenLearning: { enabled: boolean; notes: ScreenNote[] };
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
export interface SecretWordHash { algo: "scrypt"; salt: string; hash: string }
export interface SecretWordsStored { yes: SecretWordHash; no: SecretWordHash }

export const SECRET_WORD_MAX_ATTEMPTS = 3;

const SECRET_YES_RE = /\b(haan|han|yes|yeah|yep|approve|approved|allow|ok|okay|sure|ji|kar do|kardo|go ahead)\b/i;
const SECRET_NO_RE = /\b(nahi|nahin|na|no|nope|deny|mat karo|ruk|ruko|stop|cancel|band karo|naa)\b/i;

export function hashSecretWord(word: string, salt: string = randomBytes(16).toString("hex")): SecretWordHash {
  const clean = String(word || "").trim().toLowerCase();
  if (clean.length < 3) throw new Error("secret word too short");
  return { algo: "scrypt", salt, hash: scryptSync(clean, salt, 32).toString("hex") };
}

export function verifySecretWord(word: string, stored: SecretWordHash | null | undefined): boolean {
  if (!stored || !stored.salt || !stored.hash) return false;
  try {
    const got = scryptSync(String(word || "").trim().toLowerCase(), stored.salt, 32);
    const want = Buffer.from(stored.hash, "hex");
    return got.length === want.length && timingSafeEqual(got, want);
  } catch { return false; }
}

export type SecretWordsResult =
  | { ok: true; stored: SecretWordsStored }
  | { ok: false; reason: string };

/** Set from Settings only. Returns hashes — never the plain words. */
export function setSecretWords(input: { yesWord?: string; noWord?: string; via?: string } = {}): SecretWordsResult {
  if (input.via !== "settings")
    return { ok: false, reason: "Secret words can only be set in Settings, never by chat or voice." };
  const yes = String(input.yesWord || "").trim().toLowerCase();
  const no = String(input.noWord || "").trim().toLowerCase();
  if (yes.length < 3 || no.length < 3)
    return { ok: false, reason: "Both secret words must be at least 3 characters." };
  if (yes === no)
    return { ok: false, reason: "The secret yes-word and no-word cannot be the same." };
  if (SECRET_YES_RE.test(yes) || SECRET_NO_RE.test(no) || SECRET_NO_RE.test(yes) || SECRET_YES_RE.test(no))
    return { ok: false, reason: "A secret word cannot be a normal yes/no — choose your own special word." };
  return { ok: true, stored: { yes: hashSecretWord(yes), no: hashSecretWord(no) } };
}

/** Change from Settings only, with a current secret word. */
export function changeSecretWords(input: {
  via?: string; currentWord?: string; secureCardVerified?: boolean;
  stored?: SecretWordsStored | null; newYesWord?: string; newNoWord?: string;
} = {}): SecretWordsResult {
  if (input.via !== "settings")
    return { ok: false, reason: "Secret words can only be changed in Settings, never by chat or voice." };
  const currentOk = Boolean(input.stored
    && (verifySecretWord(input.currentWord || "", input.stored.yes)
      || verifySecretWord(input.currentWord || "", input.stored.no)));
  if (!currentOk && !input.secureCardVerified)
    return { ok: false, reason: "Enter one of your current secret words first to change them." };
  return setSecretWords({ yesWord: input.newYesWord, noWord: input.newNoWord, via: "settings" });
}

function normalizeSecretWordHash(input: unknown): SecretWordHash | undefined {
  const h = input as Record<string, any> | null;
  if (!h || typeof h !== "object" || h.algo !== "scrypt") return undefined;
  if (typeof h.salt !== "string" || !/^[0-9a-f]{16,64}$/i.test(h.salt)) return undefined;
  if (typeof h.hash !== "string" || !/^[0-9a-f]{64}$/i.test(h.hash)) return undefined;
  return { algo: "scrypt", salt: h.salt.toLowerCase(), hash: h.hash.toLowerCase() };
}

export function normalizeSecretWords(input: unknown): SecretWordsStored | undefined {
  const s = input as Record<string, any> | null;
  if (!s || typeof s !== "object") return undefined;
  const yes = normalizeSecretWordHash(s.yes);
  const no = normalizeSecretWordHash(s.no);
  return yes && no ? { yes, no } : undefined;
}

export function defaultSettings(): KelikSettings {
  return {
    version: 1,
    voice: { language: "en-GB", rate: 0.96, pitch: 1, speakReplies: true, microphone: true, continuous: false, voiceName: "", engine: "auto", azureRegion: "", azureVoice: "", hearing: "balanced" },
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

const clamp = (n: unknown, lo: number, hi: number, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;

/** Validate + repair any settings object; unknown fields are dropped. */
export function normalizeSettings(input: unknown): KelikSettings {
  const d = defaultSettings();
  if (!input || typeof input !== "object") return d;
  const s = input as Record<string, any>;
  const v = (s.voice ?? {}) as Record<string, any>;
  const p = (s.permissions ?? {}) as Record<string, any>;
  const m = (s.model ?? {}) as Record<string, any>;
  const pr = (s.privacy ?? {}) as Record<string, any>;
  const a = (s.account ?? {}) as Record<string, any>;
  const durations: GrantDuration[] = ["once", "session", "timed", "always"];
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
      hearing: ["fast", "balanced", "accurate"].includes(v.hearing) ? v.hearing : "balanced",
    },
    permissions: {
      defaultDuration: durations.includes(p.defaultDuration) ? p.defaultDuration : "once",
      askEveryTime: p.askEveryTime !== false,
      deniedScopes: Array.isArray(p.deniedScopes) ? p.deniedScopes.filter((x: unknown) => PC_SCOPES.includes(x as PcScope)) : [],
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
    browser: ["kelik","chrome","edge","system"].includes(s.browser) ? s.browser : "kelik",
    shortcut: typeof s.shortcut === "string" && isValidShortcut(s.shortcut) ? s.shortcut : KELIK_SHORTCUT,
    privacy: { telemetry: pr.telemetry === true, screenCapture: pr.screenCapture === true, saveHistory: pr.saveHistory !== false, localOnly: true },
    account: {
      name: typeof a.name === "string" ? a.name.slice(0, 80) : "",
      email: typeof a.email === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email) ? a.email : "",
      // Optional override for the built-in Kelik Accounts endpoint.
      accountsUrl: typeof a.accountsUrl === "string" && /^https:\/\/[^\s]{3,200}$/.test(a.accountsUrl.trim()) ? a.accountsUrl.trim().replace(/\/$/, "") : undefined,
    },
    learning: {
      enabled: (s.learning as Record<string, any> | undefined)?.enabled !== false,
      shareSignals: (s.learning as Record<string, any> | undefined)?.shareSignals === true,
      shareChats: (s.learning as Record<string, any> | undefined)?.shareChats === true,
      robotSync: (s.learning as Record<string, any> | undefined)?.robotSync === true,
      corrections: Array.isArray((s.learning as Record<string, any> | undefined)?.corrections)
        ? ((s.learning as Record<string, any>).corrections as any[])
            .filter((c) => c && typeof c.heard === "string" && typeof c.meant === "string")
            .slice(0, 200)
            .map((c) => ({ heard: String(c.heard).slice(0, 200), meant: String(c.meant).slice(0, 200), at: Number(c.at) || 0 }))
        : [],
      history: Array.isArray((s.learning as Record<string, any> | undefined)?.history)
        ? ((s.learning as Record<string, any>).history as any[])
            .filter((h) => h && typeof h.heard === "string")
            .slice(0, 200)
            .map((h) => ({ at: Number(h.at) || 0, heard: String(h.heard).slice(0, 200), understood: String(h.understood ?? "").slice(0, 120), result: String(h.result ?? "").slice(0, 200), ok: h.ok === true,
              ...(typeof h.firstKind === "string" && h.firstKind ? { firstKind: h.firstKind.slice(0, 60) } : {}),
              ...(typeof h.alternate === "string" && h.alternate ? { alternate: h.alternate.slice(0, 60) } : {}) }))
        : [],
    },
    screenLearning: {
      enabled: (s.screenLearning as Record<string, any> | undefined)?.enabled === true,
      notes: Array.isArray((s.screenLearning as Record<string, any> | undefined)?.notes)
        ? ((s.screenLearning as Record<string, any>).notes as any[])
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
    // Hashes only: plain yesWord/noWord fields in any input
    // are dropped here, never carried into stored settings.
    secretWords: normalizeSecretWords(s.secretWords),
    history: Array.isArray(s.history)
      ? s.history.filter((h: any) => h && typeof h.request === "string").slice(-200).map((h: any) => ({ at: Number(h.at) || 0, request: String(h.request).slice(0, 500), reply: String(h.reply ?? "").slice(0, 500) }))
      : [],
  };
}

export function updateSettings(current: KelikSettings, patch: Partial<KelikSettings>): KelikSettings {
  return normalizeSettings({ ...current, ...patch,
    voice: { ...current.voice, ...(patch.voice ?? {}) },
    permissions: { ...current.permissions, ...(patch.permissions ?? {}) },
    model: { ...current.model, ...(patch.model ?? {}) },
    privacy: { ...current.privacy, ...(patch.privacy ?? {}) },
    account: { ...current.account, ...(patch.account ?? {}) },
  });
}

export function addHistory(s: KelikSettings, request: string, reply: string, at: number = Date.now()): KelikSettings {
  if (!s.privacy.saveHistory) return s;
  return { ...s, history: [...s.history, { at, request, reply }].slice(-200) };
}
export function clearHistory(s: KelikSettings): KelikSettings { return { ...s, history: [] }; }

/** Backup = one JSON file the user owns. Restore validates everything. */
export function exportSettings(s: KelikSettings): string {
  const clean = normalizeSettings(s);
  // Chat-sharing consent is given on this device only: a
  // backup must never switch it on somewhere else.
  clean.learning.shareChats = false;
  clean.learning.robotSync = false;
  delete clean.model.apiKey; // a backup may be shared; the key never travels
  delete clean.voice.azureKey;
  delete clean.secretWords; // hashes never travel in a backup either
  for (const c of Object.values(clean.connectors)) { if (c) { delete c.accessToken; delete c.refreshToken; } }
  return JSON.stringify({ kelikSettingsBackup: 1, exportedAt: new Date().toISOString(), settings: clean }, null, 2);
}

/** What the settings page/API may see: never the key itself. */
export function redactSettings(s: KelikSettings): Omit<KelikSettings, "secretWords"> & { voiceApproval: { wordsSet: boolean }; model: KelikSettings["model"] & { apiKeySaved: boolean; apiKeyHint?: string }; voice: KelikSettings["voice"] & { azureKeySaved: boolean; azureKeyHint?: string } } {
  const clean = normalizeSettings(s);
  const key = clean.model.apiKey;
  delete clean.model.apiKey;
  const azureKey = clean.voice.azureKey;
  delete clean.voice.azureKey;
  // Secret words: only set / not set ever leaves the server —
  // never the plain word, never the hash, never a hint.
  const secretSet = Boolean(clean.secretWords);
  delete clean.secretWords;
  for (const c of Object.values(clean.connectors)) { if (c) { delete c.accessToken; delete c.refreshToken; } }
  return { ...clean,
    voiceApproval: { wordsSet: secretSet },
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
export function mergeSettingsSave(current: KelikSettings, incoming: unknown): KelikSettings {
  const stored = normalizeSettings(current);
  if (!incoming || typeof incoming !== "object") return stored;
  const inc = incoming as Record<string, any>;
  const merged: Record<string, any> = { ...stored };
  const sections = ["voice", "permissions", "model", "privacy", "account", "learning", "screenLearning", "longMemory"] as const;
  for (const [key, value] of Object.entries(inc)) {
    if (value === undefined || key === "connectors") continue;
    if ((sections as readonly string[]).includes(key) && value && typeof value === "object" && !Array.isArray(value)) {
      const section: Record<string, any> = { ...(stored as Record<string, any>)[key] };
      for (const [field, fieldValue] of Object.entries(value as Record<string, any>)) {
        if (fieldValue !== undefined) section[field] = fieldValue;
      }
      merged[key] = section;
    } else {
      merged[key] = value;
    }
  }
  const next = normalizeSettings(merged);
  next.connectors = stored.connectors;
  const raw = inc.model?.apiKey;
  if (raw === "__REMOVE__") delete next.model.apiKey;
  else if (!next.model.apiKey && stored.model.apiKey) next.model.apiKey = stored.model.apiKey;
  const rawAzure = inc.voice?.azureKey;
  if (rawAzure === "__REMOVE__") delete next.voice.azureKey;
  else if (!next.voice.azureKey && stored.voice.azureKey) next.voice.azureKey = stored.voice.azureKey;
  // Secret words are server-owned like connector tokens: a
  // save may carry NEW plain words typed in Settings
  // (yesWord/noWord, plus currentWord when changing) and
  // they are hashed here before anything is stored; blank
  // fields keep the stored hashes, and hash objects or the
  // redacted { set } shape coming back from a page/backup
  // are ignored, so a save can never plant or wipe hashes.
  next.secretWords = stored.secretWords;
  const sw = inc.secretWords && typeof inc.secretWords === "object" ? inc.secretWords : null;
  const newYes = typeof sw?.yesWord === "string" ? sw.yesWord.trim() : "";
  const newNo = typeof sw?.noWord === "string" ? sw.noWord.trim() : "";
  if (newYes || newNo) {
    if (!newYes || !newNo)
      throw new Error("Enter both secret words — a secret yes-word and a secret no-word.");
    const result = stored.secretWords
      ? changeSecretWords({ via: "settings", stored: stored.secretWords,
          currentWord: typeof sw.currentWord === "string" ? sw.currentWord : "",
          newYesWord: newYes, newNoWord: newNo })
      : setSecretWords({ via: "settings", yesWord: newYes, noWord: newNo });
    if (!result.ok) throw new Error(result.reason);
    next.secretWords = result.stored;
  }
  return next;
}
export function importSettings(json: string): KelikSettings {
  const parsed = JSON.parse(json) as Record<string, any>;
  const restored = normalizeSettings(parsed.settings ?? parsed);
  // Restoring a backup is not consent: chat sharing stays off
  // until the user turns it on themselves in Settings.
  restored.learning.shareChats = false;
  restored.learning.robotSync = false;
  // A backup never carries secret words (export deletes
  // them); a crafted backup cannot plant hashes either.
  delete restored.secretWords;
  return restored;
}

export const SETTINGS_SECTIONS = ["Voice", "Permissions", "Language", "Theme", "Model", "Browser", "Connectors", "Learning", "Learn from my screen", "Shortcut", "Privacy", "Backup", "History", "Account", "About"] as const;
