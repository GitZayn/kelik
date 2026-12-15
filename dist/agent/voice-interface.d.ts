/**
 * Kelik AI voice interface (3.20.28).
 *
 * A real interface, not a terminal: `kelik voice-app` opens a page
 * with one big microphone button. The browser listens in English
 * (Web Speech API, en-US), Kelik understands full spoken sentences
 * (not fixed commands), answers out loud (speech synthesis, en-US),
 * and — before it touches the PC — asks permission on screen and
 * by voice. Deny by default, exactly like the PC permission layer
 * it sits on (permissions.ts): nothing runs without a grant.
 *
 * This module is the deterministic brain: intent parsing, the
 * session state machine and the interface page itself. Speech
 * recognition/synthesis live in the page (browser APIs); executing
 * an approved PC action is the host/agent's job — the interface
 * returns an approved action plan and never fakes having run it.
 */
export { parseWorkCommand, runWorkCommand, parseReminder, summarizeFileText, summarizePdf, WorkMemoryStore } from "./work-memory.js";
export { conversationReply } from "./conversation.js";
export { assembleKnowledgeMemoryContext, buildChatContext, isKnowledgeDocsQuestion, knowledgeDocsRoute, knowledgeRoute, longMemoryContextPack, parseRememberCommand, rememberCommandReply, selfKnowledgeRoute, } from "./knowledge-routing.js";
import { type GrantDuration, type PcScope, type PermissionDecision, type PermissionPolicy, type RiskLevel } from "./permissions.js";
export declare const VOICE_INTERFACE_LANG = "en-US";
export type VoiceIntentKind = "greeting" | "help" | "stop" | "status" | "list-permissions" | "revoke-permissions" | "permission-answer" | "create-website" | "edit-website" | "open-app" | "close-app" | "open-website" | "open-browser" | "search-web" | "windows-search" | "read-file" | "write-file" | "delete-file" | "run-command" | "install-software" | "publish" | "use-login" | "make-payment" | "play-song" | "network-devices" | "see-screen" | "mouse" | "keyboard" | "open-and-type" | "conversation" | "question" | "unknown";
export interface VoiceActionPlan {
    kind: VoiceIntentKind;
    /** What the user asked, cleaned up. */
    request: string;
    /** Plain-English summary Kelik speaks back. */
    summary: string;
    /** PC scope needed, absent for talk-only intents. */
    scope?: PcScope;
    risk?: RiskLevel;
    /** App, site, file or command the grant is limited to. */
    target?: string;
    /** Why Kelik needs the scope — shown on the permission card. */
    reason?: string;
}
export interface VoiceSession {
    policy: PermissionPolicy;
    /** Action waiting for the user's yes/no. */
    pending?: VoiceActionPlan;
    /** Approved actions, newest last. The host executes these. */
    approved: VoiceActionPlan[];
    /** "Did you mean…?" waiting for yes/no (3.20.42). */
    pendingClarification?: {
        plan: VoiceActionPlan;
        heard: string;
    };
    log: {
        at: number;
        heard: string;
        reply: string;
    }[];
}
export interface VoiceTurn {
    /** Correction Kelik learned this turn (persist locally). */
    learnedCorrection?: {
        heard: string;
        meant: string;
    };
    session: VoiceSession;
    /** What Kelik says out loud (and shows on screen). */
    reply: string;
    plan: VoiceActionPlan;
    decision?: PermissionDecision;
    /** True when the interface must show the permission card. */
    needsPermission: boolean;
    /** True when the action is approved and ready for the host to run. */
    readyToRun: boolean;
}
export declare function createVoiceSession(policy?: PermissionPolicy): VoiceSession;
/**
 * Zain's rule: search ONLY what he said to search — never his
 * whole prompt. Strip instruction words (search/open/play/
 * chalao…) and destination phrases (in your browser, on
 * YouTube, windows search bar mein…) from every route, while
 * keeping words that are part of the query itself ("how to
 * open paint" keeps "open").
 */
export declare function cleanSearchQuery(text: string): string;
/**
 * "search windows in search bar" = the Windows taskbar search,
 * not Google. Returns the query, or null when this is not a
 * Windows/taskbar search request. A bare "search bar" counts:
 * on Zain's PC that is the taskbar search box.
 */
export declare function parseWindowsSearchQuery(text: string): string | null;
/**
 * "find best hotel" (Zain PC, 3.20.45) was understood as
 * play-song: bare "find" matched no search rule, so Mini
 * guessed play_music and asked "did you mean play a song?".
 * A place/service request is a web search, never a song —
 * deterministic guard before the song rules and before Mini.
 * Returns the search query, or null. No location given ->
 * "near me" is added and Kelik asks which city.
 */
export declare function parsePlaceSearchQuery(text: string): string | null;
/** Roman Urdu markers — reply in the user's own mix. */
export declare function isRomanUrdu(text: string): boolean;
/**
 * Talk like a person, not a template: warm, short, in the
 * user's English/Roman Urdu mix, with a natural follow-up.
 * The executor message stays the factual core.
 */
export declare function conversationalReply(userText: string, ok: boolean, message: string, kind?: string): string;
/** Map a Kelik Mini intent+slots to an executable voice plan. */
export declare function planFromMini(request: string, intent: string, slots: {
    app?: string;
    song?: string;
    query?: string;
    websiteType?: string;
    textToType?: string;
    url?: string;
}): VoiceActionPlan | null;
/**
 * Everyday command? Kelik Mini + executor handle these with no
 * external model key, so servers must NOT send them to a model
 * brain first (that delay/failure was "kar nhi raha").
 */
export declare function isEverydayCommand(raw: string): boolean;
/** Simple maths, answered locally and instantly: "what is 2+2". */
export declare function solveMath(raw: string): string | null;
/** Understand one full spoken English sentence. */
export declare function parseVoiceIntent(raw: string): VoiceActionPlan;
/** Read a spoken yes/no (and for how long) from an answer. */
export declare function parsePermissionAnswer(raw: string): {
    answer: "allow" | "deny";
    duration: GrantDuration;
} | null;
/**
 * One spoken turn. Everyday actions run straight away (Alexa
 * style, no permission card); risky actions end in a permission
 * question (card on screen + spoken) resolved by yes/no.
 */
/**
 * Alexa style: everyday actions run straight away, no permission
 * card. Kelik only asks first for risky actions (delete, run a
 * command, install, publish, screen, mouse/keyboard, logins,
 * payments) — and passwords/payments are still always refused
 * by the executor.
 */
export declare const NO_PERMISSION_KINDS: ReadonlySet<VoiceIntentKind>;
export declare function handleVoiceUtterance(sessionIn: VoiceSession, raw: string, now?: number): VoiceTurn;
/** Resolve the pending permission question (voice or button). */
export declare function answerVoicePermission(sessionIn: VoiceSession, answer: "allow" | "deny", duration?: GrantDuration, now?: number, heard?: string): VoiceTurn;
/** The permission card text for the pending action, if any. */
export declare function pendingPermissionCard(session: VoiceSession): string | null;
/**
 * The voice interface page: one microphone button, English speech
 * in and out, transcript, typed fallback, and a permission card
 * with Allow once / Deny only — permission is once only, Kelik asks again next time. It talks to the
 * local Kelik server (`POST /api/voice`); opened as a plain file it
 * still listens and speaks, and says plainly that PC actions need
 * the local Kelik app running.
 */
export declare function voiceInterfaceHtml(version?: string): string;
