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
import { type LearnedCorrection } from "./learning.js";
export { alternatePlanFor, applyLearned, applyLearnedRoute, isReplayRequest, learnCorrection, learnedRouteFor, parseCorrection, runWithAlternateRetry, shouldRetryAlternate, workflowToRepeat, type LearnedCorrection, } from "./learning.js";
export { transferGuidance, transferReply } from "./transfer-learning.js";
export { conversationUnderstandingGuidance, understandMessage, understoodReply } from "./conversation-understanding.js";
export { parse2048Command, scoreBoardDetection } from "./game-2048.js";
import { type RouteDecision } from "./decision-router.js";
export { routeDecision, routeLogLine, type RouteDecision, type RouteSurface } from "./decision-router.js";
export { WORK_TABS, WORK_TAB_LABELS, WORK_TAB_HINTS, HEALING_BY_TAB, HEALING_HARD_STOPS, tabForPlan, tabForRequest, tabForSurface, type WorkTab } from "./work-tabs.js";
export { understandIntent, normalizeIntentText, type UnderstoodIntent, type IntentOutcome } from "./intent-understanding.js";
export { parseLiveModeCommand, partialIntentSafe } from "./skydive.js";
export { parseWordGameCommand } from "./game-words.js";
export { parsePaintCommand } from "./painting.js";
export { parseWorkCommand, runWorkCommand, parseReminder, summarizeFileText, summarizePdf, WorkMemoryStore } from "./work-memory.js";
export { parseLeadsCommand, leadsPlan, runLeadsResearch, formatLeadsReport, loadLeadsMemory, saveLeadsMemory, setLeadStatus, canSend } from "./leads-research.js";
export { conversationReply } from "./conversation.js";
export { assembleKnowledgeMemoryContext, buildChatContext, isKnowledgeDocsQuestion, knowledgeDocsRoute, knowledgeRoute, durableMemoryReply, longMemoryContextPack, parseRememberCommand, rememberCommandReply, selfKnowledgeRoute, } from "./knowledge-routing.js";
import { type GrantDuration, type PcScope, type PermissionDecision, type PermissionPolicy, type RiskLevel } from "./permissions.js";
export declare const VOICE_INTERFACE_LANG = "en-US";
export type VoiceIntentKind = "greeting" | "help" | "stop" | "status" | "list-permissions" | "revoke-permissions" | "permission-answer" | "create-website" | "edit-website" | "open-app" | "close-app" | "open-website" | "open-browser" | "search-web" | "windows-search" | "read-file" | "write-file" | "delete-file" | "run-command" | "pc-terminal" | "install-software" | "publish" | "use-login" | "make-payment" | "play-song" | "play-game" | "live-mode" | "network-devices" | "see-screen" | "mouse" | "keyboard" | "open-and-type" | "fill-form" | "gmail-compose" | "facebook-post" | "read-page" | "chrome-downloads" | "register-account" | "paint" | "canva-design" | "robot" | "library" | "conversation" | "question" | "unknown";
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
    /**
     * Where a browser action should happen. Zain 2026-12-15:
     * "kisi bhi message main chrome ka nam lo to sirf chrome
     * kholta hai" — a Chrome mention is the DESTINATION, never
     * the action. "chrome" = do the other action in the user's
     * Chrome (extension); if that is not connected the executor
     * does it in Kelik Browser and says so honestly. Only an
     * explicit whole command ("open chrome", "chrome kholo")
     * opens Chrome itself.
     */
    destination?: "chrome" | "kelik-browser";
    /** Decision routing: where this runs + why (Zain 2026-12-17). */
    route?: RouteDecision;
}
/** Chrome named as a place ("in my chrome", "mere chrome pe",
 * "chrome mein …"), or named at all alongside another action. */
export declare function chromeDestination(text: string): boolean;
/** Stamp destination="chrome" on a browser plan whose request
 * names Chrome as the place; never turn it into open-Chrome. */
export declare function applyChromeDestination(plan: VoiceActionPlan): VoiceActionPlan;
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
    /** Conversation state machine (Zain): site/account/task/step
     * remembered across turns; short follow-ups continue it. */
    taskContext?: {
        site?: string;
        account?: string;
        task?: string;
        step?: string;
        lastPlan?: VoiceActionPlan;
    };
    log: {
        at: number;
        heard: string;
        reply: string;
    }[];
    /**
     * Corrections learned on this PC (host seeds these from
     * Settings; a correction made in this session is added here
     * too). Applied to every later utterance, so the learning
     * list changes what Kelik does — not just what Settings shows.
     */
    learnedCorrections?: LearnedCorrection[];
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
export declare function createVoiceSession(policy?: PermissionPolicy, learnedCorrections?: LearnedCorrection[]): VoiceSession;
/**
 * Website build ask in either word order (Zain PC 2026-12-17:
 * "Karachi Biryani House London ki website banao. Phone…
 * Chicken biryani 9 pound… Pages: Home, Menu… Laal aur
 * sunahra rang" reached the model brain, which asked him to
 * open Notepad). Roman Urdu puts the noun first ("website
 * banao"); English puts the verb first ("build a website").
 * Both are a chat build — never the brain, never Notepad,
 * never Studio. Search/open/how-to/negated asks are not builds.
 */
export declare function isWebsiteBuildRequest(raw: string): boolean;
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
 * Combined open+play/search command (real Kelik app test,
 * 2026-12-15): "Open YouTube and play Odnogo song" routed to
 * open-website only and Kelik falsely said the page was open,
 * want anything else — the song never played. An open clause
 * plus a play/search clause is ONE step-by-step play flow
 * (open home direct, then cursor search/click/play). Pure
 * "open YouTube" / "YouTube kholo" stays open-website.
 * Returns the song query, or null when not combined.
 */
export declare function parseCombinedPlayQuery(text: string): string | null;
/**
 * Combined site+action, general: "Open YouTube and subscribe",
 * "YouTube kholo aur sign in click karo", "Open YouTube and
 * type dhoom in search", "search mein dhoom likho" with an open
 * clause. Returns the action plan piece; executor opens the
 * named site first (direct), then visible cursor steps.
 * Gmail/register/form/search/play have their own step flows
 * and are handled by their detectors, not here.
 */
export declare function parseCombinedSiteAction(text: string): {
    kind: VoiceIntentKind;
    target: string;
} | null;
/**
 * "search windows in search bar" = the Windows taskbar search,
 * not Google. Returns the query, or null when this is not a
 * Windows/taskbar search request. A bare "search bar" counts:
 * on Zain's PC that is the taskbar search box.
 */
export declare function parseWindowsSearchQuery(text: string): string | null;
/**
 * Negated command: "don't play pasoori", "pasoori mat chalao",
 * "payment mat karo", "never buy this". The action word is
 * present but the user said NOT to do it — running it anyway
 * is the worst misroute. Returns true only for a clear
 * negation tied to an action verb (EN or Roman Urdu).
 */
export declare function isNegatedCommand(text: string): boolean;
/**
 * How-to / explanation question about an action: "how to pay
 * the bill", "payment kaise karun", "pasoori kaise chalate
 * hain", "tell me how to play guitar". Asking HOW is a
 * question to answer, never the action itself — "how to pay"
 * must not pay and "how to play" must not play. An explicit
 * command verb first ("search how to pay", "play …") keeps
 * its command route; long build specs are not how-tos.
 */
export declare function isHowToQuestion(text: string): boolean;
/**
 * Type into the search box on the page: "type pasoori in the
 * search box", "search box mein pasoori likho", "pasoori
 * search box mein likho", "youtube search box mein pasoori
 * likho", "click the search box". This is a page action with
 * the query only — never a Windows search, never the whole
 * prompt as the query.
 */
export declare function parseSearchBoxCommand(text: string): {
    kind: VoiceIntentKind;
    target: string;
} | null;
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
export declare function composeInAppText(genre: string, topic: string): string;
/**
 * "type about Kelik" is a TOPIC ask, not exact text (Zain PC
 * 3.20.78 screenshot: "open notepad and type about kelik"
 * typed the literal words "about Kelik" into Notepad).
 * Compose a short piece about the topic instead. Exact text
 * stays exact when the user marks it: "type: about Kelik"
 * (colon) or quoted text is typed literally.
 */
export declare function composeAboutText(topic: string): string;
/** Topic of an "about X" typing ask, or null for exact text. */
export declare function aboutTopicOf(words: string): {
    topic: string;
    genre?: string;
} | null;
export declare function parseWriteInApp(text: string): {
    app: string;
    text: string;
    genre?: string;
} | null;
/**
 * Exact text to type (Zain PC 3.20.72): "Open Notepad on my PC
 * and type: Kelik is working" typed "hello" — the colon after
 * "type" broke the old regex and the fallback defaulted to
 * "hello". The requested text is extracted exactly (after
 * type:/likho:, quotes stripped) and NEVER defaulted.
 */
export declare function parseOpenAndType(text: string): {
    app: string;
    text: string;
} | null;
/** Exact text after type:/likho: in any phrasing, or null. */
export declare function extractTypedText(text: string): string | null;
/** Map a Kelik Mini intent+slots to an executable voice plan. */
/**
 * Explicit action command (Zain PC 3.20.71): "Vercel kholo aur
 * kelik project kholo" was saved as a project note, and an
 * English open/click prompt got a physics-pipe analogy / robot
 * turn. An action verb aimed at a site/page/control executes
 * in the browser — analogy, memory/note and robot routes must
 * never swallow it. Robot only when robot/avatar/simulator is
 * explicitly named (or a bare body command); memory only on an
 * explicit remember/note ask with no action clause.
 */
export declare function isExplicitActionCommand(raw: string): boolean;
export declare function isExplicitRobotCommand(raw: string): boolean;
/** Library from chat (Zain PC screenshot 2026-12-17): "Library
 * kholo" became a generic open-app, failed, and recovery opened
 * a random library website in Chrome. Library is Kelik's own
 * in-app tab (sent + received images): the plan kind "library"
 * makes the chat page open that gallery itself — never Chrome,
 * never a website search, never a PC program. An explicitly
 * external library (Chrome/website/public/school...) is not
 * hijacked. */
export declare function parseLibraryCommand(request: string): VoiceActionPlan | null;
/** Robot action from chat (Zain PC 2026-12-17): "Robot ko hath
 * hilane ko kaho" only got told to open the sidebar himself.
 * The plan kind "robot" makes the chat page open the Robot
 * Simulator screen itself and run the action there. */
export declare function robotActionPlan(request: string, action: string): VoiceActionPlan;
/** Deterministic robot command, no Mini guess needed. Needs an
 * explicit robot/avatar/simulator word, or a bare body command,
 * plus an action word actually spoken. */
export declare function parseRobotCommand(request: string): VoiceActionPlan | null;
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
/** Understand one full spoken sentence. Chrome named in the
 * message is stamped as the destination of the real action —
 * it never replaces the action with "open Chrome". */
/**
 * SCOPE LOCK (Zain, 3.20.51): Kelik stays inside the Kelik app
 * and Chrome/Kelik Browser. Installed-app/PC commands
 * (Notepad/notebook, other PC apps, files outside the browser,
 * shell, Windows search, PC keyboard) do not run in this
 * version — honest next-update reply in the user's language,
 * never a fake-open. Chrome itself and web destinations still
 * work. The executor (desktop/execute.cjs) enforces the same
 * gate, so no route (voice, Mini, brain, replay) can spawn one.
 */
export declare function nextUpdateReply(request: string): string;
export declare function pcScopeBlockedReply(plan: VoiceActionPlan): string | null;
export declare function parseVoiceIntent(raw: string): VoiceActionPlan;
/** Continuous reels watch (Zain PC 3.20.76, TikTok open):
 *  "now show me reels until i stop you scroll after one video
 *  ends" became a generic pointer click. Keep in sync with
 *  desktop/reels-watch.cjs isReelsWatchRequest. */
export declare function isReelsWatchRequest(text: string): boolean;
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
/**
 * Song-change follow-up (Zain PC 2026-12-17): Pasoori was
 * playing, "song change kardo" was not recognised (kardo, one
 * word), Kelik asked "Which song would you like to play
 * instead?", and the bare name "dilan teer bijan" then got
 * "Please tell me the song name" / generic fail. A bare song
 * name right after a song is playing, a song-change ask, or
 * Kelik asking which song IS the answer: play that song.
 * Returns the song name, or null when there is no song
 * context or the text is a real command/question/talk.
 */
export declare function songNameFollowUp(session: VoiceSession, raw: string, recentTurns?: {
    role?: string;
    text?: string;
}[]): string | null;
export declare function handleVoiceUtterance(sessionIn: VoiceSession, raw: string, now?: number, recentTurns?: {
    role?: string;
    text?: string;
}[]): VoiceTurn;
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
