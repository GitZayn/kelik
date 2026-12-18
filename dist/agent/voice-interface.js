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
import { correctHeardCommand } from "./heard.js";
import { kelikMascotSvg } from "./mascot.js";
import { cleanUserMessage } from "./action-verify.js";
import { naturalFollowUp, naturalReply } from "./reply-style.js";
import { applyLearned, isReplayRequest, learnCorrection, parseCorrection } from "./learning.js";
export { alternatePlanFor, applyLearned, applyLearnedRoute, isReplayRequest, learnCorrection, learnedRouteFor, parseCorrection, runWithAlternateRetry, shouldRetryAlternate, workflowToRepeat, } from "./learning.js";
import { predictKelikIntent } from "./kelik-mini.js";
import { conversationReply, isConversationTalk } from "./conversation.js";
import { causalReasoningReply, isCausalReasoningQuestion } from "./causal-reasoning.js";
import { transferReply } from "./transfer-learning.js";
import { decomposeGoal, describePlan } from "./goal-planner.js";
export { transferGuidance, transferReply } from "./transfer-learning.js";
export { conversationUnderstandingGuidance, understandMessage, understoodReply } from "./conversation-understanding.js";
import { designEditClarification, designEditSummary, parseDesignEditCommand } from "./design-edit.js";
import { ambiguousNameQuestion, entityAnswer, personName } from "./web-answer.js";
import { knowledgeDocsRoute, knowledgeRoute, parseRememberCommand, selfKnowledgeRoute } from "./knowledge-routing.js";
import { parseWorkCommand } from "./work-memory.js";
import { leadsPlan, parseLeadsCommand } from "./leads-research.js";
import { PAINTING_CLIENT_JS, parsePaintCommand } from "./painting.js";
import { parse2048Command } from "./game-2048.js";
export { parse2048Command, scoreBoardDetection } from "./game-2048.js";
import { parseWordGameCommand } from "./game-words.js";
import { parseLiveModeCommand } from "./skydive.js";
import { routeDecision } from "./decision-router.js";
export { routeDecision, routeLogLine } from "./decision-router.js";
export { WORK_TABS, WORK_TAB_LABELS, WORK_TAB_HINTS, HEALING_BY_TAB, HEALING_HARD_STOPS, tabForPlan, tabForRequest, tabForSurface } from "./work-tabs.js";
import { understandIntent } from "./intent-understanding.js";
export { understandIntent, normalizeIntentText } from "./intent-understanding.js";
export { parseLiveModeCommand, partialIntentSafe } from "./skydive.js";
export { parseWordGameCommand } from "./game-words.js";
export { parsePaintCommand } from "./painting.js";
export { parseWorkCommand, runWorkCommand, parseReminder, summarizeFileText, summarizePdf, WorkMemoryStore } from "./work-memory.js";
export { parseLeadsCommand, leadsPlan, runLeadsResearch, formatLeadsReport, loadLeadsMemory, saveLeadsMemory, setLeadStatus, canSend } from "./leads-research.js";
export { conversationReply } from "./conversation.js";
export { assembleKnowledgeMemoryContext, buildChatContext, isKnowledgeDocsQuestion, knowledgeDocsRoute, knowledgeRoute, durableMemoryReply, longMemoryContextPack, parseRememberCommand, rememberCommandReply, selfKnowledgeRoute, } from "./knowledge-routing.js";
import { SCOPE_LABEL, SCOPE_RISK, activeGrants, consumeGrant, createPolicy, denyPermission, grantPermission, permissionPrompt, requestPermission, revokePermission, } from "./permissions.js";
export const VOICE_INTERFACE_LANG = "en-US";
/** Chrome named as a place ("in my chrome", "mere chrome pe",
 * "chrome mein …"), or named at all alongside another action. */
export function chromeDestination(text) {
    const t = String(text ?? "").toLowerCase();
    if (!/\bchrome\b/.test(t))
        return false;
    if (/^(open|launch|start)\s+(google\s+)?chrome$/.test(t.trim())
        || /^(google\s+)?chrome\s+(kholo|khol do|open karo)$/.test(t.trim())
        || /^(close|quit|shut|exit|stop)\s+(google\s+)?chrome$/.test(t.trim())
        || /^(google\s+)?chrome\s+band\s+(karo|kar do|kro)$/.test(t.trim()))
        return false;
    return /\b(in|on|inside)\s+(my\s+|the\s+|your\s+)?(google\s+)?chrome\b/.test(t)
        || /\b(mere|meri|my)\s+(google\s+)?chrome\b/.test(t)
        || /\bchrome\s+(pe|par|mein|main|me)\b/.test(t)
        || /\b(play|search|click|fill|bhar|chalao|lagao|type|likho|subscribe|sign in|log in|open|kholo|watch|scroll|form|song|gaana|youtube|facebook|register|registration)\b/.test(t);
}
const BROWSER_DESTINATION_KINDS = new Set([
    "fill-form", "play-song", "play-game", "search-web", "open-website", "mouse", "open-browser",
    "gmail-compose", "register-account", "facebook-post", "read-page", "chrome-downloads",
]);
/** Stamp destination="chrome" on a browser plan whose request
 * names Chrome as the place; never turn it into open-Chrome. */
export function applyChromeDestination(plan) {
    if (!BROWSER_DESTINATION_KINDS.has(plan.kind))
        return plan;
    const reqNoEmail = plan.request.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ");
    // Google auth (sign-in AND sign-up) is Chrome-only even when
    // Kelik Browser was named — Google blocks it there, so the
    // destination is corrected, never silently attempted there.
    // Opening Gmail/Drive/Calendar also goes to Chrome (login
    // wall); a search/question ABOUT Google login does not.
    const googleAuth = ["fill-form", "register-account", "open-website", "mouse", "gmail-compose"].includes(plan.kind)
        && /\b(gmail|google mail|google drive|google calendar|google)\b/i.test(reqNoEmail)
        && /\b(sign ?in|log ?in|login|sign ?up|register|create (an? |a new )?(google )?account)\b/i.test(reqNoEmail)
        && !/^\s*(search|google search|find|look up)\b/i.test(reqNoEmail)
        && !/\b(kaise|kese|how (do|to|can)|kyun|why)\b/i.test(reqNoEmail);
    const googleServiceOpen = /\b(gmail|google drive|google calendar)\b/i.test(reqNoEmail)
        && (plan.kind === "gmail-compose"
            || /\b(open|kholo|khol do|go to|compose|check)\b/i.test(reqNoEmail));
    if (googleAuth || googleServiceOpen)
        return { ...plan, destination: "chrome" };
    if (/\bkelik browser\b/i.test(plan.request))
        return { ...plan, destination: "kelik-browser" };
    if (!chromeDestination(plan.request))
        return plan;
    return {
        ...plan,
        destination: "chrome",
        summary: plan.summary.replace(/in Kelik Browser/g, "in your Chrome"),
    };
}
export function createVoiceSession(policy = createPolicy(), learnedCorrections = []) {
    return { policy, approved: [], log: [], learnedCorrections: [...learnedCorrections] };
}
function clean(text) {
    return correctHeardCommand(text)
        .trim()
        .replace(/\s+/g, " ")
        // Wake word only: "kelik py click karo" / "kelik project
        // kholo" name the kelik card/project — stripping kelik
        // there left "py click karo" and the click failed (Zain PC).
        .replace(/^(hey |hi |hello )?(kelik|kelic|kelick|kellik|ke lick|ke leak|kalik)(?![ ]+(py|par|pe|mein|main|project|repo|card)\b)[, ]*/i, "")
        .replace(/^(please |can you |could you |would you |will you |i want you to |i need you to |i would like you to |go ahead and )/i, "")
        .replace(/^please /i, "")
        .replace(/[.!?]+$/, "")
        .trim();
}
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
export function isWebsiteBuildRequest(raw) {
    const t = String(raw ?? "").trim().toLowerCase();
    if (!t || isNegatedCommand(t) || isHowToQuestion(t))
        return false;
    const noun = "(?:website|web site|landing page|home ?page|online store|ecommerce site|site)";
    if (new RegExp(`\\b(create|make|build|develop|design)\\b[^.]*\\b${noun}\\b`).test(t))
        return true;
    if (new RegExp(`\\b${noun}\\b[^.]*\\b(banao|bana do|banado|bana dein|bana dena|create karo|build karo|design karo|develop karo)\\b`).test(t))
        return true;
    if (new RegExp(`\\b${noun}\\s+(chahiye|chayea|chaheye)\\b`).test(t))
        return true;
    if (new RegExp(`\\b(mujhe|humein|i want|i need)\\b[^.]*\\b${noun}\\b`).test(t)
        && /\b(chahiye|chayea|chaheye|banao|bana do|create|build|make)\b/.test(t))
        return true;
    return false;
}
const TALK = [
    // Greeting + action is the action ("good morning, open
    // youtube"), never a greeting reply that drops the command.
    [/^(hi|hello|hey|good (morning|afternoon|evening))\b(?![^.]*\b(open|kholo|play|chalao|search|make|create|banao|close|band karo|likho|type|click)\b)/i, "greeting", "Hey! I'm Kelik — what shall we do today?"],
    [/^(stop|cancel|never mind|forget it|be quiet)\b(?!\s+(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel|song|music)\b)/i, "stop", "Okay, stopped. Nothing is running."],
    [/\b(what can you do|help me|how do i use (you|kelik)|what should i say)\b/i, "help", "Speak naturally. For example: open Chrome, search driving lessons, play a song, fill this form, or create a website for my bakery. I work in chat, Kelik Browser, your Chrome, and on your PC through a visible terminal panel. Everyday things run straight away; I only ask first for risky things like deleting, installing or payments."],
    [/\b(what are you doing|status|are you (working|busy))\b/i, "status", "I am listening. Tell me what to do."],
    [/\b(what permissions|which permissions|show (my )?permissions|what have i allowed)\b/i, "list-permissions", ""],
    [/\b(revoke|remove|take back|cancel) (all )?(my )?permissions?\b/i, "revoke-permissions", "All permissions removed. I will ask again before using your PC."],
];
const PC_RULES = [
    // Media control FIRST (Zain PC 2026-12-18): "mere chrome main
    // youtube py song chal raha hai wo mute kardo" fell into
    // play-song/conversation and failed. Mute/unmute/pause of the
    // already-playing tab/video is its own action, never a play.
    [/\b(mute|unmute)\b|\b(awaz|awaaz|sound|volume)\b.*\b(band|khatam|off)\b.*\b(karo|kar do|kardo|kro)?\b|\b(song|gaana|video|youtube)\b.*\b(mute|awaz band|awaaz band)\b/i, "mouse", "browser.use"],
    [/\b(pause|rok do|rokdo|roko)\b.*\b(song|gaana|video|youtube|music)\b|\b(song|gaana|video|youtube|music)\b.*\b(pause|rok do|rokdo|roko)\b/i, "mouse", "browser.use"],
    [/\b(windows|taskbar|start menu)\b.*\bsearch\b|\bsearch\b.+\b(in|on|inside)\s+(the\s+)?(windows|taskbar)\s+search\s+(bar|box)\b/i, "windows-search", "pc.keyboard"],
    // Any click is own-browser mouse first — "click sign in" must
    // never fall through to use-login/credentials permission.
    [/\b(click|drag|scroll|move the mouse)\b/i, "mouse", "pc.mouse"],
    [/\b(open|play|watch|search|chalao|lagao)\b.+\b(in|on|inside|par|mein)\s+(youtube|you tube|spotify)\b/i, "play-song", "browser.use"],
    // "youtube par pasoori chalao" is a song; "youtube search karo
    // chrome mein" is not — the search word wins over youtube-mein.
    [/\b(youtube|you tube|spotify)\b.*\b(par|mein)\b(?![^.]*\bsearch\b)/i, "play-song", "browser.use"],
    // Facebook play stays on Facebook (never YouTube); a play
    // verb/song word is required so "facebook mein login" is not
    // a song.
    [/\b(play|watch|chalao|lagao|sunao)\b.+\b(in|on|inside|par|mein)\s+facebook\b/i, "play-song", "browser.use"],
    [/\bfacebook\b.*\b(par|mein)\b.*\b(play|watch|chalao|lagao|sunao|song|gaana|video)\b/i, "play-song", "browser.use"],
    // Chrome/browser named = destination. Play stays play-song
    // ("play pasoori in chrome"); only open/search is search-web.
    [/\b(play|put on|listen to|watch)\b.+\b(in|on|inside)\s+(my\s+|the\s+)?(chrome|the browser|your browser|kelik browser)\b/i, "play-song", "browser.use"],
    [/\b(open|search)\b.+\b(in|on|inside)\s+(my\s+|the\s+)?(chrome|the browser|your browser|kelik browser)\b/i, "search-web", "browser.use"],
    [/\b(open|kholo|khol kar|khol ke|kholkr)\b.*\b(and type|aur likho|type|likho|likh do|likhdo)\b/i, "open-and-type", "pc.keyboard"],
    [/\b(notepad|word|excel|paint|chrome|edge|firefox)\b.*\b(khol kar|khol ke|kholo)\b.*\b(likho|likh do|type)\b/i, "open-and-type", "pc.keyboard"],
    [/\b(write|compose|create|type)\b.*\b(in|inside|into)\s+(the\s+|my\s+)?(notepad|wordpad|microsoft word|word|text editor)\b/i, "open-and-type", "pc.keyboard"],
    [/\b(notepad|chrome|edge|firefox|spotify|whatsapp|calculator|paint|word|excel)\b.*\b(kholo)\b/i, "open-app", "pc.apps.open"],
    [/\b(gaana|song|music|pasoori)\b.*\b(chalao|lagao|sunao)\b/i, "play-song", "browser.use"],
    [/\b(chalao|lagao)\b.*\b(gaana|song|pasoori)\b/i, "play-song", "browser.use"],
    [/\b(mouse)\b.*\b(le jao|click|centre|center)\b/i, "mouse", "pc.mouse"],
    [/\b(click karo|scroll karo)\b/i, "mouse", "pc.mouse"],
    [/\b(hello|assalam o alaikum|thank you)\s+likho\b/i, "keyboard", "pc.keyboard"],
    [/\bsettings\s+kholo\b/i, "open-app", "pc.apps.open"],
    [/\b(close|quit|shut( down)?|exit)\b/i, "close-app", "pc.apps.open"],
    [/\bstop\s+(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel|the song|song|music)\b/i, "close-app", "pc.apps.open"],
    [/\b(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel)\b.*\b(band karo|band kar do|band kardo|band kro|bandkaro)\b/i, "close-app", "pc.apps.open"],
    [/\b(play|put on|listen to)\b.*\b(song|music|youtube)\b/i, "play-song", "browser.use"],
    [/^(play|put on)\s+.+/i, "play-song", "browser.use"],
    [/\b(devices?|who is|what is)\b.*\b(network|wifi|wi-fi|connected)\b/i, "network-devices", "network.access"],
    [/\b(delete|remove|erase|trash|wipe)\b.*\b(file|folder|document|photo|picture)\b/i, "delete-file", "files.delete"],
    [/\b(pay|payment|buy|purchase|checkout|transfer)\b|\bbill\b.*\b(bharo|bhar do|pay|karo)\b|\b(bharo|bhar do)\b.*\bbill\b/i, "make-payment", "payments.make"],
    [/\b(log ?in|sign ?in|password|my account)\b/i, "use-login", "credentials.use"],
    [/\b(install|set ?up)\b.*\b(app|software|program|tool|package)\b/i, "install-software", "install.software"],
    [/\b(run|execute)\b.*\b(command|terminal|script|powershell|cmd)\b/i, "run-command", "terminal.run"],
    [/\b(publish|deploy|go live|put .* online)\b/i, "publish", "publish.deploy"],
    [/\b(screenshot|look at (my|the) screen|see (my|the) screen|what is on (my|the) screen)\b/i, "see-screen", "pc.screen.view"],
    [/\btest (the )?mouse\b/i, "mouse", "pc.mouse"],
    [/\b(click|drag|scroll|move the mouse)\b/i, "mouse", "pc.mouse"],
    [/\b(type|write .* in the|press)\b.*\b(key|keyboard|enter|tab)\b/i, "keyboard", "pc.keyboard"],
    [/\b(create|make|build|design)\b.*\b(website|web site|site|page|shop|store)\b/i, "create-website", "files.write"],
    [/\b(website|web site|landing page|home ?page|site)\b.*\b(banao|bana do|banado|create karo|build karo|design karo)\b/i, "create-website", "files.write"],
    [/\b(search|google(?! chrome)|find online|look up)\b/i, "search-web", "browser.use"],
    [/\b(open|launch|start|kholo)\b.*\b(kelik browser|browser)\b/i, "open-browser", "browser.use"],
    [/\b(browser)\b.*\b(kholo)\b/i, "open-browser", "browser.use"],
    [/\b(open|go to|visit|browse)\b.*\b(website|site|page|www\.|https?:|\.com|\.co\.uk|\.org|\.net)\b/i, "open-website", "browser.use"],
    [/\b(open|launch|start|kholo)\b/i, "open-app", "pc.apps.open"],
    [/\b(read|show|open|list)\b.*\b(file|folder|document|notes)\b/i, "read-file", "files.read"],
    [/\b(write|save|create|edit|change|rename|move|copy)\b.*\b(file|folder|document|note)\b/i, "write-file", "files.write"],
    [/\btype\b/i, "keyboard", "pc.keyboard"],
];
/**
 * Zain's rule: search ONLY what he said to search — never his
 * whole prompt. Strip instruction words (search/open/play/
 * chalao…) and destination phrases (in your browser, on
 * YouTube, windows search bar mein…) from every route, while
 * keeping words that are part of the query itself ("how to
 * open paint" keeps "open").
 */
export function cleanSearchQuery(text) {
    let q = String(text ?? "").trim().replace(/[.!?]+$/, "");
    // Destination FIRST (Zain PC 3.20.55): "open youtube in kelik
    // browser and play odnogo song" searched "be and play odnogo
    // song" — destination sat between site and "and", so the
    // combined-open strip missed and fragments leaked.
    q = q
        .replace(/\b(in|on|inside)\s+((your|the|my)\s+)?(kelik\s+)?browser\b/gi, " ")
        .replace(/\b(in|on|inside)\s+(the\s+|your\s+|my\s+)?kelik\b/gi, " ")
        .replace(/\bkelik(\s+browser)?\s+(mein|main|me|par|pe)\b/gi, " ")
        .replace(/\b(apne|apnay|tumhare|kelik ke)\s+browser\s+(mein|main|me)\b/gi, " ")
        .replace(/\bbrowser\s+(mein|main|me)\b/gi, " ")
        .replace(/\b(in|on|inside)\s+(my\s+|the\s+)?(youtube|you tube|spotify|facebook|chrome|google)\b/gi, " ")
        .replace(/\b(mere|meri|my)\s+(google\s+)?chrome\s+(pe|par|mein|main|me)?\b/gi, " ")
        .replace(/\b(youtube|you tube|spotify|facebook|chrome)\s+(par|pe|mein|main|me)\b/gi, " ")
        .replace(/\b(in|on|inside)\s+(the\s+)?(windows\s+|taskbar\s+)?search\s+(bar|box)\b/gi, " ")
        .replace(/\b(windows\s+|taskbar\s+)?search\s+(bar|box)\s+(mein|main|me)\b/gi, " ")
        .replace(/\b(windows|taskbar)\s+search\s+(mein|main|me|par)\b/gi, " ")
        .replace(/\s+/g, " ").trim();
    // Combined open+play/search: open clause is instruction.
    q = q
        .replace(/^(kelik[, ]*)?(please\s+)?(open|kholo|khol do|launch|go to)\s+(youtube|you tube|spotify|google|facebook|gmail|instagram|tiktok|twitter|linkedin|netflix|whatsapp)\s+(and|aur|phir|then)\s+/i, "")
        .replace(/^(kelik[, ]*)?(please\s+)?(youtube|you tube|spotify|google|facebook|gmail|instagram|tiktok|twitter|linkedin|netflix|whatsapp)\s+(kholo|khol do|open karo|open)?\s*(aur|and|phir|then)\s+/i, "")
        .replace(/^(kelik[, ]*)?(please\s+)?(youtube|you tube|spotify|facebook)\s+(par|pe|mein|main|me)\s+/i, "");
    for (let i = 0; i < 4; i++) {
        const before = q;
        q = q.replace(/^(kelik[, ]*)?(please\s+)?(search|google|find online|find|look up|look for|show me|suggest|recommend|open|play|watch|put on|listen to|chalao|lagao|kholo)(\s+(song|music|gaana|web|online))?(\s+for|\s+karo|\s+kar do|\s+me)?(\s+|$)/i, "")
            .replace(/^(for|about)\s+/i, "").trim();
        if (q === before)
            break;
    }
    q = q.replace(/\s+(search karo|search kar do|chalao|lagao|sunao|kholo)\s*$/i, "")
        .replace(/\s+(song|music|gaana)\s*$/i, "")
        .replace(/\s+/g, " ").trim();
    return q;
}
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
export function parseCombinedPlayQuery(text) {
    const t = String(text ?? "").trim();
    if (!/\b(youtube|you tube|spotify|facebook|instagram|tiktok|google|gmail)\b/i.test(t))
        return null;
    // How-to / discussion about playing is a question, not a command.
    if (/\b(kaise|kese|how (do|to|can)|kyun|why|kya hota)\b/i.test(t))
        return null;
    const playVerb = /\b(play|put on|listen to|watch|chalao|chala do|lagao|laga do|sunao|suna do)\b/i.test(t);
    const searchSong = /\b(search|searh|dhundo|dhund)\b/i.test(t)
        && /\b(song|music|gaana|gana)\b/i.test(t);
    if (!playVerb && !searchSong)
        return null;
    // Needs the open clause too — plain "play pasoori on youtube"
    // already routes via PC_RULES; combined is open + action.
    const openClause = /\b(open|kholo|khol do|khol kar|khol ke|launch|go to)\b/i.test(t);
    if (!openClause)
        return null;
    const q = cleanSearchQuery(t)
        .replace(/^(youtube|you tube|spotify|facebook)\s+/i, "").trim();
    return q || "Pasoori Ali Sethi Shae Gill";
}
/**
 * Combined site+action, general: "Open YouTube and subscribe",
 * "YouTube kholo aur sign in click karo", "Open YouTube and
 * type dhoom in search", "search mein dhoom likho" with an open
 * clause. Returns the action plan piece; executor opens the
 * named site first (direct), then visible cursor steps.
 * Gmail/register/form/search/play have their own step flows
 * and are handled by their detectors, not here.
 */
export function parseCombinedSiteAction(text) {
    const t = String(text ?? "").trim();
    const openClause = /\b(open|kholo|khol do|khol kar|khol ke|launch|go to)\b[^.]*\b(youtube|you tube|facebook|gmail|google|instagram|tiktok|twitter|linkedin|netflix|spotify|whatsapp|vercel|github|gitlab|chatgpt|claude|canva|npm)\b/i.test(t)
        || /\b(youtube|you tube|facebook|gmail|google|instagram|tiktok|twitter|linkedin|netflix|spotify|whatsapp|vercel|github|gitlab|chatgpt|claude|canva|npm)\b[^.]*\b(kholo|khol do|open karo)\b/i.test(t);
    if (!openClause)
        return null;
    if (/\b(kaise|kese|how (do|to|can)|kyun|why)\b/i.test(t))
        return null;
    // Find-and-open an item on the site (Zain PC 2026-12-17:
    // "open vercel and find kelik project and open" stopped at
    // "Already on Vercel"): opening is step one, then click the
    // named project/repo/item by its visible text.
    const findItem = /\b(?:find|dhundo|dhund|look for)\s+(?:the\s+)?(.+?)\s+(?:project|repo|repository|item|card)\b/i.exec(t)
        || /\b(.+?)\s+(?:project|repo|repository)\s+(?:dhundo|dhund|find)\b/i.exec(t)
        || /(?:\b(?:aur|and|phir|then)\s+|,\s*)(.+?)\s+(?:project|repo|repository)\s+(?:kholo|khol do|open karo|open)\b/i.exec(t)
        || /(?:\b(?:aur|and|phir|then)\s+|,\s*)(?:open|kholo)\s+(?:the\s+)?(.+?)\s+(?:project|repo|repository)\b/i.exec(t);
    if (findItem) {
        const name = findItem[1].trim().toLowerCase()
            .replace(/^(open|kholo|khol do|launch|go to)\s+\S+\s+(and|aur|phir|then)\s+/, "")
            .replace(/^\S+\s+(kholo|khol do|open karo|open)\s+(aur|and|phir|then)\s+/, "")
            .replace(/\s+(and|aur)$/, "").trim();
        if (name)
            return { kind: "mouse", target: `click ${name}` };
    }
    // Type into the site search box, step by step.
    const typeSearch = /\btype\s+(.+?)\s+in(?:to)?\s+(?:the\s+)?search(?:\s+(?:box|bar))?\s*$/i.exec(t)
        || /\bsearch\s+(?:box|bar\s+)?(?:mein|main|me)\s+(.+?)\s+(?:likho|likh do|type karo)\s*$/i.exec(t);
    if (typeSearch) {
        const q = cleanSearchQuery(typeSearch[1].trim())
            || typeSearch[1].trim();
        return { kind: "search-web", target: q };
    }
    // Subscribe on the opened site.
    if (/\bsubscribe\b/i.test(t))
        return { kind: "mouse", target: "click subscribe" };
    // Click a named control: EN verb-first, Roman Urdu verb-last.
    const clickEn = /\bclick\s+(?:on\s+)?(?:the\s+|any\s+|a\s+)?(.+?)(?:\s+(?:button|link))?\s*$/i.exec(t);
    const clickUr = /\b(?:aur|and)\s+(.+?)\s+(?:par\s+)?click\s+(?:karo|kar do)\s*$/i.exec(t);
    const label = (clickUr?.[1] ?? clickEn?.[1] ?? "")
        .replace(/\s+(button|link)$/i, "").trim().toLowerCase();
    if (label && !/^(button|link|karo)$/.test(label))
        return { kind: "mouse", target: `click ${label}` };
    // Scroll the opened site.
    const scroll = /\bscroll\s+(down|up)\b/i.exec(t)
        || /\b(neeche|upar)\s+scroll\s+(?:karo|kar do)\b/i.exec(t);
    if (scroll) {
        const dir = /down|neeche/i.test(scroll[1]) ? "down" : "up";
        return { kind: "mouse", target: `scroll ${dir}` };
    }
    return null;
}
/**
 * "search windows in search bar" = the Windows taskbar search,
 * not Google. Returns the query, or null when this is not a
 * Windows/taskbar search request. A bare "search bar" counts:
 * on Zain's PC that is the taskbar search box.
 */
export function parseWindowsSearchQuery(text) {
    const t = String(text ?? "").trim();
    // A PC task that mentions Windows is not a Windows-search
    // request (Zain PC: "Find how to check my Windows battery
    // health report, do it on my PC, and tell me the battery
    // capacity" was typed into the taskbar search and stuck).
    // Backend search stays hidden; the terminal executes.
    if (/\b(battery|powercfg|dxdiag|graphics card|gpu|netsh|wi-?fi|ipconfig)\b/i.test(t)
        && /\b(health|capacity|report|driver|signal|channel|check|batao|do it|kar do|karo)\b/i.test(t)
        && !/\b(windows search|taskbar search|search bar|search box|start menu)\b/i.test(t))
        return null;
    const pcSearch = /\b(pc|computer|windows|start menu|taskbar)\b.*\b(search|dhundo|dhund|find)\b|\b(search|dhundo|dhund|find)\b.*\b(pc|computer|windows|start menu|taskbar)\b/i.test(t)
        && !/\b(browser|google|youtube|internet|online|website)\b/i.test(t)
        && !/\bsearch\s+(bar|box)\b/i.test(t);
    if (pcSearch) {
        return cleanSearchQuery(t)
            .replace(/\b(pc|computer|windows|start menu|taskbar)\b/gi, " ")
            .replace(/\b(mein|main|me|par|search|dhundo|dhund|find|karo|kar do)\b/gi, " ")
            .replace(/\s+/g, " ").trim();
    }
    // A bare "search box/bar" is the search box ON THE PAGE
    // (YouTube/Google/current tab), never Windows: "search box
    // mein pasoori likho" typed nothing and claimed a Windows
    // search. Windows needs windows/taskbar/start-menu named —
    // or a PC app as the thing searched in that bar ("search
    // paint in search bar").
    const explicitWindows = /\b(windows|taskbar|start menu)\b/i.test(t)
        && /\b(search|dhundo|dhund|find)\b/i.test(t);
    const pcAppInBar = /\bsearch\s+(windows|paint|notepad|calculator|word|excel|settings|file explorer)\s+in\s+(the\s+)?(windows\s+|taskbar\s+)?search\s+(bar|box)\b/i.test(t);
    if (!explicitWindows && !pcAppInBar)
        return null;
    if (/\b(browser|chrome|youtube|google)\b/i.test(t) && !/\b(windows|taskbar)\b/i.test(t))
        return null;
    const q = cleanSearchQuery(t)
        .replace(/^(windows|taskbar)\s+search\s*/i, "")
        .replace(/^search\s+(bar|box)\s*/i, "")
        .trim();
    return q;
}
/**
 * Negated command: "don't play pasoori", "pasoori mat chalao",
 * "payment mat karo", "never buy this". The action word is
 * present but the user said NOT to do it — running it anyway
 * is the worst misroute. Returns true only for a clear
 * negation tied to an action verb (EN or Roman Urdu).
 */
export function isNegatedCommand(text) {
    const t = String(text ?? "").trim().toLowerCase();
    if (/\bnever mind\b/.test(t) || /\b(do not|don't|dont|never)\s+stop\b/.test(t))
        return false;
    if (/\b(do not|don't|dont|never)\s+(please\s+)?(play|pay|buy|purchase|search|open|close|click|type|write|put|enter|fill|send|subscribe|watch|listen|register|log ?in|sign ?in|chalao|lagao|kholo|bharo|bhejo)\b/.test(t))
        return true;
    if (/^(no|nahi|nahin)\s+(song|music|gaana|gana)\b/.test(t))
        return true;
    if (/\b(song|music|gaana|gana)\s+(nahi|nahin)\s+(chahiye|chalana|lagana|sunna)\b/.test(t))
        return true;
    // Roman Urdu: "mat chalao", "pasoori mat chalao",
    // "payment mat karo", "bill mat bharo", "search mat karo".
    if (/\bmat\s+(karo|kar do|chalao|chala do|lagao|laga do|sunao|bharo|bhar do|bhejo|bhej do|kholo|khol do|likho|dabao|click|search|play|pay|band karo|banao|bana do|banado)\b/.test(t))
        return true;
    if (/\b(nahi|nahin)\s+(chalana|lagana|sunna|bharna|bhejna|kholna|karna|banana|banani)\b/.test(t))
        return true;
    return false;
}
/**
 * How-to / explanation question about an action: "how to pay
 * the bill", "payment kaise karun", "pasoori kaise chalate
 * hain", "tell me how to play guitar". Asking HOW is a
 * question to answer, never the action itself — "how to pay"
 * must not pay and "how to play" must not play. An explicit
 * command verb first ("search how to pay", "play …") keeps
 * its command route; long build specs are not how-tos.
 */
export function isHowToQuestion(text) {
    const t = String(text ?? "").trim().toLowerCase();
    if (!t || t.length > 180)
        return false;
    if (/\bhow do i use (you|kelik)\b|\bwhat can you do\b/.test(t))
        return false; // help, not web how-to
    if (/^how are (you|u)\b/.test(t))
        return false; // conversation, not how-to
    if (/^(search|google|find|play|open|kholo|chalao|lagao|click|type)\b/.test(t)
        && !/\b(tell|explain|show)\s+(me\s+)?how\b/.test(t))
        return false;
    if (/^(how\s+(do|does|did|can|could|to|is|are)|what\s+is\s+the\s+way\s+to|explain\s+how|tell\s+me\s+how|show\s+me\s+how|can\s+you\s+(tell|show|explain)\s+(me\s+)?how|please\s+(tell|explain|show)\s+(me\s+)?how)\b/.test(t))
        return true;
    if (/\b(tell|explain|show)\s+(me\s+)?how\s+(to|do|can)\b/.test(t))
        return true;
    if (/\bhow\s+(do|does|can|could|to)\b[^.]*\b(pay|payment|buy|play|search|open|register|subscribe|fill|send|checkout|transfer|login|sign|chalana|bharna)\b/.test(t))
        return true;
    // Roman Urdu how-to: "kaise karte/karun/chalate/bharte…",
    // or an action noun right before kaise ("payment kaise…").
    if (/\b(kaise|kese)\s+(karte|karti|karun|karoon|karna|chalate|chalana|chalayen|bharte|bharun|bharna|bajate|bajana|seekhun|seekhte|hota|hoti|banta|banti|banate|likhte|bhejte|kholte)\b/.test(t))
        return true;
    if (/\b(pay|payment|bill|buy|play|song|music|gaana|pasoori|search|register|account|subscribe|form|login|checkout|transfer|guitar)\b[^.]*\b(kaise|kese)\b/.test(t))
        return true;
    if (/^(kyun|why)\b[^.]*\b(pay|payment|play|buy|chalana|bharna)\b/.test(t))
        return true;
    return false;
}
/**
 * Type into the search box on the page: "type pasoori in the
 * search box", "search box mein pasoori likho", "pasoori
 * search box mein likho", "youtube search box mein pasoori
 * likho", "click the search box". This is a page action with
 * the query only — never a Windows search, never the whole
 * prompt as the query.
 */
export function parseSearchBoxCommand(text) {
    const t = String(text ?? "").trim();
    if (/\b(windows|taskbar|start menu)\b/i.test(t))
        return null;
    if (/^(click|dabao)\s+(on\s+)?(the\s+)?search\s+(box|bar|icon|button)\b/i.test(t)
        || /^search\s+(box|bar|icon|button)\s+(par|pe|per)\s+click\s+(karo|kar do)$/i.test(t)
        || /^search\s+(box|bar)\s+(kholo|khol do|open karo)$/i.test(t)) {
        return { kind: "mouse", target: "click search" };
    }
    const m = /\b(?:type|write|put|enter|fill)\s+(.+?)\s+in(?:to)?\s+(?:the\s+|youtube\s+|google\s+)?search\s*(?:box|bar)?\s*$/i.exec(t)
        || /^(?:youtube\s+|google\s+)?search\s+(?:box|bar)\s+(?:mein|main|me)\s+(.+?)\s+(?:likho|likh do|type karo|type kar do)\s*$/i.exec(t)
        || /^(?:youtube\s+|google\s+)?search\s+(?:box|bar)\s+(?:mein|main|me)\s+(?:likho|likh do|type karo)\s+(.+?)\s*$/i.exec(t)
        || /^(.+?)\s+(?:youtube\s+|google\s+)?search\s+(?:box|bar)\s+(?:mein|main|me)\s+(?:likho|likh do|type karo|type kar do)\s*$/i.exec(t)
        || /^(?:youtube\s+|google\s+)?search\s+(?:box|bar)\s+(?:mein|main|me)\s+(.+?)\s+search\s+(?:karo|kar do)\s*$/i.exec(t);
    if (!m)
        return null;
    const q = m[1].trim()
        .replace(/^(the|a|an)\s+/i, "")
        .replace(/\s+(likho|likh do|type karo|search karo)$/i, "").trim();
    if (!q || /^(search|box|bar|likho|type)$/i.test(q))
        return null;
    return { kind: "search-web", target: q.slice(0, 120) };
}
const PLACE_NOUNS = "hotels?|restaurants?|cafes?|coffee shops?|dhabas?|bakeries|bakery|clinics?|hospitals?|pharmacies|pharmacy|dentists?|doctors?|barbers?|salons?|gyms?|schools?|colleges?|universities|shops?|stores?|markets?|malls?|petrol pumps?|gas stations?|mechanics?|plumbers?|electricians?|taxis?|flights?|trains?|buses|tickets?|jobs?|houses?|flats?|apartments?|rooms?|hostels?|guest houses?|banks?|atms?|driving schools?|car rentals?|rent a car";
/**
 * "find best hotel" (Zain PC, 3.20.45) was understood as
 * play-song: bare "find" matched no search rule, so Mini
 * guessed play_music and asked "did you mean play a song?".
 * A place/service request is a web search, never a song —
 * deterministic guard before the song rules and before Mini.
 * Returns the search query, or null. No location given ->
 * "near me" is added and Kelik asks which city.
 */
export function parsePlaceSearchQuery(text) {
    const t = String(text ?? "").trim();
    if (!new RegExp(`\\b(${PLACE_NOUNS})\\b`, "i").test(t))
        return null;
    // Real song / website-build / file requests keep their route.
    if (/\b(song|music|gaana|youtube|spotify|chalao|lagao|sunao)\b/i.test(t))
        return null;
    if (isWebsiteBuildRequest(t))
        return null;
    if (/\b(file|folder|document)\b/i.test(t))
        return null;
    const wantsPlace = new RegExp(`\\b(find|search|look for|show me|suggest|recommend|best|top|cheap|cheapest|good|nearby|near me|acha|achha|behtreen|dhundo|dhund|batao)\\b[^.]*\\b(${PLACE_NOUNS})\\b`, "i").test(t) ||
        new RegExp(`\\b(${PLACE_NOUNS})\\b[^.]*\\b(near me|nearby|dhundo|dhund|batao|chahiye|search karo)\\b`, "i").test(t);
    if (!wantsPlace)
        return null;
    let q = cleanSearchQuery(t)
        .replace(/^(a|an|the|me|mujhe|koi)\s+/i, "")
        .replace(/\b(dhundo|dhund|batao|chahiye|search karo)\b/gi, " ")
        .replace(/\b([a-z]+)\s+(mein|main)\b/gi, "in $1")
        .replace(/\s+/g, " ").trim();
    if (!q)
        return null;
    const travel = /\b(flights?|trains?|buses|tickets?)\b/i.test(q);
    const hasLocation = travel || /\b(near me|nearby|in|at|near|to|from|se)\s+[a-z]/i.test(q);
    if (!hasLocation)
        q = `${q} near me`;
    return q.slice(0, 120);
}
/** Roman Urdu markers — reply in the user's own mix. */
export function isRomanUrdu(text) {
    return false; // English-only replies (Zain 2026-12-18)
}
/**
 * Talk like a person, not a template: warm, short, in the
 * user's English/Roman Urdu mix, with a natural follow-up.
 * The executor message stays the factual core.
 */
export function conversationalReply(userText, ok, message, kind = "") {
    // Zain: "commands ki tarah bat na kary" — natural, warm, varied,
    // in the user's own English/Roman Urdu mix (reply-style.ts).
    const m = naturalReply(userText, ok, cleanUserMessage(String(message ?? "")), kind);
    return ok ? `${m}${naturalFollowUp(userText, kind)}` : m;
}
/**
 * Write/compose IN an app (Zain PC 3.20.76 screenshot:
 * "write a poem in notepad" fell into conversation, the brain
 * composed a poem and typed it into the foreground window —
 * which was Kelik itself, so every poem line landed in the
 * Kelik composer, submitted on Enter, and became its own
 * task with a "Stop: <poem line>" chip). A named editor app
 * is the DESTINATION: this is one open-and-type plan whose
 * text is composed here, and the executor focus-verifies the
 * app window before a single key is pressed (never Kelik).
 */
const WRITE_IN_APP = "(notepad|wordpad|microsoft word|word|text editor)";
export function composeInAppText(genre, topic) {
    const t = String(topic ?? "").trim().replace(/[.!?]+$/, "").slice(0, 60);
    const title = t ? t.replace(/^(the|a|an)\s+/i, "") : "";
    const cap = title ? title.charAt(0).toUpperCase() + title.slice(1) : "";
    if (genre === "poem" || genre === "song") {
        const subject = title || "the morning";
        return [
            cap || "A New Morning",
            "",
            `Whispers of ${subject} drift through the quiet air,`,
            "soft light resting gently on the meadow green,",
            "dreams awaken slowly, one by one,",
            "and every heart beats in a hopeful rhythm.",
            "",
            "The world feels new, the road feels kind,",
            "each small moment shining clear and true,",
            `so hold this feeling close to your heart —`,
            `${subject} has a promise, and it begins with you.`,
        ].join("\n");
    }
    if (genre === "story") {
        const subject = title || "a small village";
        return [
            cap || "A Small Story",
            "",
            `Once, in ${subject}, there lived a kind-hearted traveller who believed every day held a small miracle. One morning, a stranger knocked and asked for help finding the road home. The traveller shared breakfast, drew a map, and walked with the stranger until the path was clear.`,
            "",
            "When they parted, the stranger smiled and said, \"You did not just show me the road. You reminded me that kindness is the shortest way home.\"",
        ].join("\n");
    }
    if (genre === "letter") {
        return [
            "Dear friend,",
            "",
            t ? `I hope this letter finds you well. I have been thinking about ${title}, and I wanted to share a few words with you.` : "I hope this letter finds you well. I wanted to share a few words with you and wish you a calm, happy day.",
            "",
            "Take care, and write back when you can.",
            "",
            "With best wishes",
        ].join("\n");
    }
    if (genre === "essay" || genre === "paragraph") {
        const subject = title || "a good habit";
        return [
            cap || "A Good Habit",
            "",
            `${cap || "A good habit"} matters more than it first appears. Small, steady effort each day builds confidence, skill and character, while waiting for a perfect moment often means never starting at all.`,
            "",
            "In the end, progress belongs to those who begin, keep going, and learn from every step along the way.",
        ].join("\n");
    }
    // note (only composed when a topic was given)
    return ["Note", "", t ? `Remember: ${title}.` : "Remember to come back to this."].join("\n");
}
/**
 * "type about Kelik" is a TOPIC ask, not exact text (Zain PC
 * 3.20.78 screenshot: "open notepad and type about kelik"
 * typed the literal words "about Kelik" into Notepad).
 * Compose a short piece about the topic instead. Exact text
 * stays exact when the user marks it: "type: about Kelik"
 * (colon) or quoted text is typed literally.
 */
export function composeAboutText(topic) {
    const t = String(topic ?? "").trim().replace(/\s+please$/i, "")
        .replace(/[.!?]+$/, "").trim().slice(0, 60);
    if (/^(kelik|yourself|you)$/i.test(t)) {
        return [
            "About Kelik",
            "",
            "Kelik is an AI assistant by Zee Developers that works on your own PC. It can open apps, type and click with a visible mouse, browse the web, build websites, and check things on your computer — asking for permission before anything risky. It verifies each step before saying a task is done, and your chats and files stay on your PC.",
        ].join("\n");
    }
    return composeInAppText("paragraph", t);
}
/** Topic of an "about X" typing ask, or null for exact text. */
export function aboutTopicOf(words) {
    const w = String(words ?? "").trim().replace(/[.!?]+$/, "").trim();
    if (!w || /^["'\u201c]/.test(w))
        return null; // quoted = exact
    let m = /^(?:something|anything|a few lines|some lines|a few words|some words)\s+about\s+(.+)$/i.exec(w)
        || /^about\s+(.+)$/i.exec(w);
    if (m)
        return { topic: m[1].trim() };
    m = /^(?:a|an|the|one)?\s*(poem|story|letter|song|essay|paragraph|note)\s+(?:about|on|for)\s+(.+)$/i.exec(w);
    if (m)
        return { topic: m[2].trim(), genre: m[1].toLowerCase() };
    return null;
}
export function parseWriteInApp(text) {
    const t = String(text ?? "").trim().replace(/[.!?]+$/, "").trim();
    if (!t)
        return null;
    const cleanTopic = (v) => String(v ?? "").trim()
        .replace(/\s+please$/i, "").replace(/[.!?]+$/, "").trim().slice(0, 60);
    const genre = "(poem|story|letter|song|essay|paragraph|note)";
    let m = new RegExp(`^(?:please\\s+)?(?:write|compose|create|type)\\s+(?:me\\s+)?(?:a|an|the|one)?\\s*${genre}(?:\\s+(?:about|on|for)\\s+(.+?))?\\s+(?:in|inside|into)\\s+(?:the\\s+|my\\s+)?${WRITE_IN_APP}(?:\\s+(?:about|on|for)\\s+(.+))?$`, "i").exec(t)
        || new RegExp(`^(?:in|inside)\\s+(?:the\\s+|my\\s+)?${WRITE_IN_APP},?\\s+(?:write|compose|create|type)\\s+(?:me\\s+)?(?:a|an|the|one)?\\s*${genre}(?:\\s+(?:about|on|for)\\s+(.+))?$`, "i").exec(t);
    if (m) {
        const appFirst = /^(?:in|inside)\b/i.test(t);
        const app = (appFirst ? m[1] : m[3])?.toLowerCase() ?? "notepad";
        const kind = (appFirst ? m[2] : m[1])?.toLowerCase() ?? "poem";
        const topic = cleanTopic(appFirst ? m[3] : (m[2] || m[4]));
        if (kind === "note" && !topic)
            return null; // ask what the note says
        return { app, genre: kind, text: composeInAppText(kind, topic).slice(0, 500) };
    }
    // Topic ask, no genre word: "write about kelik in notepad",
    // "open notepad and type about kelik", "open notepad and
    // write something about rain" — compose about the topic,
    // never type the literal "about <topic>".
    m = new RegExp(`^(?:please\\s+)?(?:open|launch|start)\\s+(?:the\\s+)?${WRITE_IN_APP}\\s+and\\s+(?:write|type|compose)\\s+(.+)$`, "i").exec(t)
        || new RegExp(`^(?:please\\s+)?(?:write|type|compose)\\s+(.+?)\\s+(?:in|inside|into)\\s+(?:the\\s+|my\\s+)?${WRITE_IN_APP}$`, "i").exec(t);
    if (m) {
        const openFirst = /^(?:please\s+)?(?:open|launch|start)\b/i.test(t);
        const app = (openFirst ? m[1] : m[2])?.toLowerCase() ?? "notepad";
        const ask = aboutTopicOf(openFirst ? m[2] : m[1]);
        if (ask) {
            const composed = ask.genre
                ? composeInAppText(ask.genre, cleanTopic(ask.topic))
                : composeAboutText(ask.topic);
            return { app, genre: ask.genre ?? "about", text: composed.slice(0, 500) };
        }
    }
    // Exact text: "write hello in notepad" / "type hello in notepad"
    // types hello there — never "hello in Notepad" into Kelik.
    m = new RegExp(`^(?:please\\s+)?(?:write|type)\\s+(.+?)\\s+(?:in|inside|into)\\s+(?:the\\s+|my\\s+)?${WRITE_IN_APP}$`, "i").exec(t);
    if (m) {
        let words = m[1].trim();
        const q = /^"([\s\S]*)"$/.exec(words) || /^'([\s\S]*)'$/.exec(words);
        if (q)
            words = q[1].trim();
        if (words && !/^(a|an|the)\s+(poem|story|letter|song|essay|paragraph|note)\b/i.test(words))
            return { app: m[2].toLowerCase(), text: words.slice(0, 500) };
    }
    return null;
}
/**
 * Exact text to type (Zain PC 3.20.72): "Open Notepad on my PC
 * and type: Kelik is working" typed "hello" — the colon after
 * "type" broke the old regex and the fallback defaulted to
 * "hello". The requested text is extracted exactly (after
 * type:/likho:, quotes stripped) and NEVER defaulted.
 */
export function parseOpenAndType(text) {
    const inApp = parseWriteInApp(text);
    if (inApp)
        return { app: inApp.app, text: inApp.text };
    const t = String(text ?? "").trim();
    const cleanApp = (a) => a.trim().toLowerCase()
        .replace(/^(the|my)\s+/, "")
        .replace(/\s+(on|in)\s+(my\s+)?(pc|computer|laptop)$/i, "")
        .replace(/\s+(please|yar|yaar|zara)$/i, "").trim();
    const cleanText = (s) => {
        let v = String(s ?? "").trim();
        const q = /^"([\s\S]*)"$/.exec(v) || /^'([\s\S]*)'$/.exec(v)
            || /^\u201c([\s\S]*)\u201d$/.exec(v);
        if (q)
            v = q[1].trim();
        return v;
    };
    const patterns = [
        // open <app> [on my PC] and type[: ] <exact text>
        [/\b(?:open|launch|start|kholo)\s+(?:the\s+)?(.+?)\s+(?:and\s+|aur\s+)?(?:type|likho|likh\s+do)\s*[:\-]?\s*(.+)$/i, 1, 2],
        // <app> kholo [aur] likho[: ] <exact text>
        [/^([a-z][a-z ]*?)\s+(?:kholo|khol\s+kar|khol\s+ke|kholkr)\s+(?:aur\s+)?(?:likho|likh\s+do|type)\s*[:\-]?\s*(.+)$/i, 1, 2],
        // <app> khol kar <exact text> likho
        [/^([a-z][a-z ]*?)\s+(?:kholo|khol\s+kar|khol\s+ke|kholkr)\s+(?:aur\s+)?(.+?)\s+(?:likho|likh\s+do)\s*$/i, 1, 2],
    ];
    for (const [re, ai, ti] of patterns) {
        const m = re.exec(t);
        if (!m)
            continue;
        const app = cleanApp(m[ai] ?? "");
        const words = cleanText(m[ti] ?? "");
        if (app && app.length <= 40 && words && !/\b(type|likho)\b/i.test(app)) {
            // "type about kelik" composes about the topic; a colon
            // ("type: about Kelik") or quotes mark exact text.
            const ask = /\b(?:type|likho|likh\s+do)\s*:/i.test(t)
                || /^["'\u201c]/.test(String(m[ti] ?? "").trim())
                ? null : aboutTopicOf(words);
            if (ask) {
                const composed = ask.genre
                    ? composeInAppText(ask.genre, ask.topic)
                    : composeAboutText(ask.topic);
                return { app, text: composed.slice(0, 500) };
            }
            return { app, text: words.slice(0, 500) };
        }
    }
    return null;
}
/** Exact text after type:/likho: in any phrasing, or null. */
export function extractTypedText(text) {
    const parsed = parseOpenAndType(text);
    if (parsed)
        return parsed.text;
    const m = /\b(?:type|likho|likh\s+do)\s*[:\-]\s*(.+)$/i.exec(String(text ?? "").trim());
    if (!m)
        return null;
    let v = m[1].trim();
    const q = /^"([\s\S]*)"$/.exec(v) || /^'([\s\S]*)'$/.exec(v);
    if (q)
        v = q[1].trim();
    return v ? v.slice(0, 500) : null;
}
function targetOf(kind, text) {
    if (kind === "run-command") {
        // Keep the whole command ("run command start chrome" ->
        // "start chrome", never just "chrome" from the open rule).
        return text.replace(/^(run|execute)\s+(the\s+)?(command|terminal|script|powershell|cmd)\s+/i, "").trim().slice(0, 200);
    }
    if (kind === "open-and-type") {
        const parsed = parseOpenAndType(text);
        // No exact text heard -> empty text, executor asks. NEVER
        // default to "hello" (Zain PC 3.20.72).
        return parsed ? `${parsed.app}|${parsed.text}`.slice(0, 560) : "notepad|";
    }
    if (kind === "keyboard") {
        const exact = extractTypedText(text);
        if (exact)
            return exact.slice(0, 500);
        const m = /\btype\s+(.+)$/i.exec(text) || /\b(.+?)\s+likho\b/i.exec(text);
        if (m) {
            const words = m[1].trim();
            const ask = aboutTopicOf(words);
            if (ask)
                return (ask.genre
                    ? composeInAppText(ask.genre, ask.topic)
                    : composeAboutText(ask.topic)).slice(0, 500);
            return words.slice(0, 200);
        }
    }
    if (kind === "mouse")
        return text;
    if (kind === "play-song") {
        const song = cleanSearchQuery(text).replace(/^(gaana|song)\s+/i, "").trim();
        return song && !/^(a|some|the)?\s*(song|music)?$/i.test(song) ? song.slice(0, 80) : "Pasoori Ali Sethi Shae Gill";
    }
    if (kind === "search-web")
        return cleanSearchQuery(text);
    if (kind === "windows-search")
        return parseWindowsSearchQuery(text) ?? "";
    const url = /\b((?:https?:\/\/)?[\w-]+\.(?:com|co\.uk|org|net|io|dev)(?:\/\S*)?)\b/i.exec(text);
    if (url && kind === "open-website")
        return url[1];
    const file = /\b([\w][\w .-]*\.(?:txt|md|docx?|pdf|xlsx?|csv|kelik|html|css|js|json|png|jpe?g))\b/i.exec(text);
    if (file)
        return file[1].trim();
    const band = /\b(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel)\b.*\bband ?(karo|kar do|kardo|kro)\b/i.exec(text);
    if (band)
        return band[1];
    // "google chrome kholo" = open Chrome (target "Chrome", never
    // "Chrome kholo" from the google-verb match below).
    if (kind === "open-app" && /\b(google\s+)?chrome\s+(kholo|khol do|open karo)$/i.test(text.trim()))
        return "Chrome";
    const after = /\b(?:open|close|quit|shut(?: down)?|exit|stop|launch|start|kholo|install|publish|deploy|search(?: for)?|google|delete|remove|read|create|make|build)\s+(?:the\s+|a\s+|my\s+)?(.+)$/i.exec(text) || /\b(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel)\s+(?:kholo|band karo)\b/i.exec(text);
    if (after) {
        let target = after[1].trim().replace(/\s+(kholo|khol do|band karo|band kar do)$/i, "");
        if (kind === "open-app" || kind === "close-app")
            // "could you please open Chrome for me?" — the app is
            // Chrome, never "Chrome for me" (executor app table miss).
            target = target.replace(/[?.!]+$/, "")
                .replace(/\s+(for me|please|yar|yaar|zara|now|abhi|jaldi)$/i, "")
                .replace(/\s+(for me|please)$/i, "").trim();
        return target.slice(0, 80);
    }
    return undefined;
}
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
export function isExplicitActionCommand(raw) {
    const t = String(raw ?? "").trim().toLowerCase();
    if (!t || isNegatedCommand(t) || isHowToQuestion(t))
        return false;
    if (isWebsiteBuildRequest(t))
        return true;
    if (parseWriteInApp(t))
        return true;
    if (parseLibraryCommand(t))
        return true;
    if (/^(remember|yaad rakho|yaad kar lo|note kar lo|note karo)\b/.test(t)
        && !/\b(open|kholo|khol do|click|search|dhundo|play|chalao)\b/.test(t))
        return false;
    const site = "(youtube|you tube|facebook|gmail|google|instagram|tiktok|twitter|linkedin|netflix|spotify|whatsapp|vercel|github|gitlab|chatgpt|claude|canva|npm|chrome|browser|website|site|page|project|repo|dashboard|deployments?)";
    if (new RegExp(`\\b(open|kholo|khol do|khol kar|khol ke|launch|go to|visit)\\b[^.]*\\b${site}\\b`).test(t))
        return true;
    if (new RegExp(`\\b${site}\\b[^.]*\\b(kholo|khol do|open karo|open kar do)\\b`).test(t))
        return true;
    if (/\b(click|dabao)\b[^.]*\b(button|link|project|repo|card|deployments?|settings|sign in|login)\b/.test(t))
        return true;
    if (/\b(find|dhundo|dhund|look for|search|check|dekho|dekhna)\b[^.]*\b(project|repo|deployments?|vercel|github|page|site)\b/.test(t)
        && /\b(open|kholo|khol do|click|aur|and|phir|then)\b/.test(t))
        return true;
    if (/\b(turn on|turn off|scroll|type|likho|play|chalao|subscribe|skip ad)\b/.test(t)
        && /\b(open|kholo|chrome|browser|youtube|vercel|github|page|site|video|song|gaana)\b/.test(t))
        return true;
    return false;
}
export function isExplicitRobotCommand(raw) {
    const t = String(raw ?? "").trim().toLowerCase();
    if (/\b(robot|avatar|simulator|banda)\b/.test(t))
        return true;
    // Bare body commands with no site/page/action target.
    return /^(hath hilao|haath hilao|wave( karo)?|nod( karo)?|turn( karo| around)?|ghoom( jao|o)?|sar hilao)$/.test(t);
}
/** Library from chat (Zain PC screenshot 2026-12-17): "Library
 * kholo" became a generic open-app, failed, and recovery opened
 * a random library website in Chrome. Library is Kelik's own
 * in-app tab (sent + received images): the plan kind "library"
 * makes the chat page open that gallery itself — never Chrome,
 * never a website search, never a PC program. An explicitly
 * external library (Chrome/website/public/school...) is not
 * hijacked. */
export function parseLibraryCommand(request) {
    const t = String(request ?? "").trim().toLowerCase().replace(/[.!?]+$/, "").trim();
    if (!t || isNegatedCommand(t) || isHowToQuestion(t))
        return null;
    if (!/\blibrary\b/.test(t))
        return null;
    if (/\b(chrome|browser|website|site|web|internet|google|online|public|school|university|college|city|town|nearest|near me|address|timing|timings|hours|book|books|kitab|kitabein)\b/.test(t))
        return null;
    const openVerb = "(?:kholo|khol do|khol kar|open karo|open kar do|open|dikhao|dikha do|show karo|show)";
    const inApp = new RegExp(`^(?:kelik[, ]*)?(?:please\\s+)?(?:mujhe\\s+)?(?:meri|mera|my|kelik|images?|tasveeron?\\s+(?:ki|wali)|tasveer\\s+(?:ki|wali))?\\s*library(?:\\s+tab)?(?:\\s+${openVerb})?$`).test(t)
        || new RegExp(`^(?:please\\s+)?${openVerb}\\s+(?:the\\s+|meri\\s+|mera\\s+|my\\s+|kelik\\s+)?library(?:\\s+tab)?$`).test(t)
        || new RegExp(`^library(?:\\s+tab)?\\s+${openVerb}$`).test(t)
        || /^library\s+(?:mein|main)\s+(?:tasveerein|tasveeren|images?|photos?)\s+(?:dikhao|dikha do|show karo|show)$/.test(t);
    if (!inApp)
        return null;
    return { kind: "library", request, target: "library",
        summary: false
            ? "Library khol raha hun — bheji aur mili hui tasveerein yahin dikhengi."
            : "Opening Library — your sent and received images are here.",
        reason: "Library command from chat: open Kelik's in-app Library tab, never Chrome or a website." };
}
/** Robot action from chat (Zain PC 2026-12-17): "Robot ko hath
 * hilane ko kaho" only got told to open the sidebar himself.
 * The plan kind "robot" makes the chat page open the Robot
 * Simulator screen itself and run the action there. */
export function robotActionPlan(request, action) {
    const labels = {
        wave: ["hath hila kar dikhayega", "wave"],
        raise_hand: ["hath utha kar dikhayega", "raise a hand"],
        nod: ["sar hila kar dikhayega", "nod"],
        walk: ["chal kar dikhayega", "walk"],
        step: ["qadam utha kar dikhayega", "take a step"],
        turn: ["ghoom kar dikhayega", "turn around"],
        look: ["idhar udhar dekh kar dikhayega", "look around"],
        sit: ["baith kar dikhayega", "sit down"],
        stand: ["khara ho kar dikhayega", "stand up"],
        dance: ["naach kar dikhayega", "dance"],
        stop: ["ruk jayega", "stop"],
        learn: ["seekhne ke liye camera dekhega", "watch and learn"],
    };
    const [ur, en] = labels[action] ?? ["action karke dikhayega", "do the action"];
    return { kind: "robot", request, target: action,
        summary: false
            ? `Robot Simulator khol raha hun — banda ${ur}.`
            : `Opening Robot Simulator — the avatar will ${en}.`,
        reason: "Robot command from chat: open the simulator and run the action there." };
}
/** Deterministic robot command, no Mini guess needed. Needs an
 * explicit robot/avatar/simulator word, or a bare body command,
 * plus an action word actually spoken. */
export function parseRobotCommand(request) {
    const t = String(request ?? "").trim().toLowerCase();
    if (!t || isNegatedCommand(t) || isHowToQuestion(t))
        return null;
    if (!isExplicitRobotCommand(t))
        return null;
    const actions = [
        ["wave", /\b(hath|haath)\s+(hilao|hilane|hila|hilana)\b|\bwave\b/],
        ["raise_hand", /\b(hath|haath)\s+(uthao|uthane|utha)\b|\braise (a |your )?hand\b/],
        ["nod", /\b(sar|head)\s+(hilao|hilane|hila)\b|\bnod\b/],
        ["dance", /\b(dance|naach|nacho|naacho)\b/],
        ["walk", /\b(walk|chalo|chal kar|chalne)\b/],
        ["step", /\b(step|qadam)\b/],
        ["turn", /\b(turn|ghoom|ghoomo|ghumo)\b/],
        ["look", /\b(look|dekho|dekhne)\b/],
        ["sit", /\b(sit|baitho|baith|betho)\b/],
        ["stand", /\b(stand|khara ho|khare ho|kharay ho)\b/],
        ["learn", /\b(learn|seekho|seekhne)\b/],
        ["stop", /\b(stop|ruk jao|roko)\b/],
    ];
    for (const [action, re] of actions)
        if (re.test(t))
            return robotActionPlan(request, action);
    if (/\b(robot|simulator)\b[^.]*\b(kholo|khol do|open)\b/.test(t)
        || /\b(kholo|open)\b[^.]*\b(robot|simulator)\b/.test(t))
        return robotActionPlan(request, "wave");
    return null;
}
export function planFromMini(request, intent, slots) {
    // Mini must never turn a negated or how-to sentence into
    // the action it mentions ("don't play…", "how to pay…").
    if (isNegatedCommand(request) || isHowToQuestion(request))
        return null;
    if (isConversationTalk(request) && !isExplicitActionCommand(request))
        return { kind: "conversation", request, summary: conversationReply(request) };
    const mk = (kind, scope, target) => {
        const plan = applyChromeDestination({
            kind, request, target, scope, risk: SCOPE_RISK[scope],
            summary: isRomanUrdu(request) ? "Theek hai, kar raha hun." : "Got it, doing that now.",
            reason: `You asked by voice: "${request}".`,
        });
        const blocked = pcScopeBlockedReply(plan);
        return blocked ? { ...plan, summary: blocked } : plan;
    };
    const libraryCmd = parseLibraryCommand(request);
    if (libraryCmd)
        return libraryCmd;
    if (intent.startsWith("robot_") && !isExplicitRobotCommand(request))
        return null;
    switch (intent) {
        case "open_app": {
            const combined = parseCombinedPlayQuery(request);
            if (combined)
                return mk("play-song", "browser.use", combined);
            // Zain: a Chrome mention is the destination, not the
            // action. Mini guessing open_app(chrome) for "play a song
            // in my chrome" / "why is chrome slow" must never just
            // open Chrome: opening needs an explicit open word, and
            // another action in the message wins over the mention.
            if (!/\b(open|launch|start|kholo|khol do|khol kar|khol ke)\b/i.test(request))
                return null;
            if (/\b(play|search|click|fill|bhar|chalao|lagao|song|gaana|form|subscribe|type|likho|scroll|watch)\b/i.test(request)
                && !/^(open|launch|start)\s+(google\s+)?chrome\b/i.test(request.trim())
                && !/\bchrome\s+(kholo|khol do)\s*$/i.test(request.trim()))
                return null;
            const app = slots.app ?? request.replace(/^(open|kholo)\s+/i, "");
            if (/\bchrome\b/i.test(app) && !/\bkelik browser\b/i.test(request))
                return mk("open-app", "pc.apps.open", "chrome");
            if (/\bbrowser\b/i.test(app) || /\bkelik browser\b/i.test(request))
                return mk("open-browser", "browser.use", "https://www.google.com");
            return mk("open-app", "pc.apps.open", app);
        }
        case "close_app": {
            // Zain PC 2026-12-15: "Best Chrome" (misheard) closed Chrome.
            // Closing needs a clear close word in what was actually said;
            // Mini's guess alone never closes an app.
            if (!/\b(close|quit|shut|exit|stop|band karo|band kar do|band kardo|band kro)\b/i.test(request))
                return null;
            return mk("close-app", "pc.apps.open", slots.app ?? "chrome");
        }
        case "play_music": {
            // Mini misread "find best hotel" as play_music (3.20.45):
            // a place request with no song words is a web search.
            const place = parsePlaceSearchQuery(request);
            if (place)
                return mk("search-web", "browser.use", place);
            // Bare "Break." played a song on Zain's PC: a song needs a
            // play/song word actually spoken, not Mini's guess alone.
            if (!/\b(play|put on|listen|chalao|lagao|sunao|song|music|gaana|youtube|spotify|facebook)\b/i.test(request))
                return null;
            return mk("play-song", "browser.use", cleanSearchQuery(slots.song ?? request) || "Pasoori Ali Sethi Shae Gill");
        }
        case "search_web": {
            const q = cleanSearchQuery(slots.query ?? request);
            if (!q)
                return { kind: "greeting", request, summary: isRomanUrdu(request) ? "Kya search karun? Bas naam bata do." : "What should I search for? Just tell me the name." };
            return mk("search-web", "browser.use", q);
        }
        case "open_browser": {
            if (!/\bbrowser\b/i.test(request) && !slots.url)
                return null;
            return mk("open-browser", "browser.use", slots.url ?? "https://www.google.com");
        }
        case "open_website": {
            // Combined open+play must never shrink to open-only.
            const combined = parseCombinedPlayQuery(request);
            if (combined)
                return mk("play-song", "browser.use", combined);
            const dest = slots.url ?? slots.app;
            // Never guess a site (create-facebook opened YouTube):
            // no destination slot -> no plan, caller clarifies.
            return dest ? mk("open-website", "browser.use", dest) : null;
        }
        case "create_website": {
            // Mini 6.7 guard (below): a website/site word must be spoken.
            if (!/\b(website|web site|site|page|shop|store)\b/i.test(request))
                return null;
            return mk("create-website", "files.write", slots.websiteType ?? request);
        }
        case "mouse_control": {
            // "Shift mouse, hack" / "Next mouse" faked mouse done:
            // nonsense with no click/scroll/move/test word is not a
            // mouse action; caller asks what to do with the mouse.
            if (!/\b(click|scroll|drag|move|test|show|centre|center|middle|left|right|up|down|karo)\b/i.test(request))
                return null;
            return mk("mouse", "pc.mouse", request);
        }
        case "keyboard_type": return slots.textToType || /\btype\b/i.test(request)
            ? mk("keyboard", "pc.keyboard", slots.textToType ?? request.replace(/^type\s+/i, "")) : null;
        case "read_file": {
            if (!/\b(file|folder|document|notes?|parho|read)\b/i.test(request))
                return null;
            return mk("read-file", "files.read", request);
        }
        case "write_file": {
            // "facebook registeration" became write-file: writing a
            // file needs a file/note word actually spoken.
            if (!/\b(file|folder|document|note|notes|save|write|likho)\b/i.test(request))
                return null;
            return mk("write-file", "files.write", request);
        }
        case "settings": {
            if (!/\bsettings?\b/i.test(request))
                return null;
            return mk("open-app", "pc.apps.open", "settings");
        }
        case "conversation_chat": return { kind: "conversation", request, summary: conversationReply(request) };
        case "greeting_help": return { kind: "greeting", request, summary: isRomanUrdu(request) ? "Ji, main Kelik hun. Bolo, kya karna hai?" : "Hey, I'm Kelik. What shall we do?" };
        // Mini 6.7 regression: "Shift mouse, hack" / "Next mouse"
        // predict test_mouse at 0.93-0.98 confidence, so a confidence
        // threshold cannot stop them faking a mouse action. Same gate
        // as close_app/play_music/write_file above: the action verb
        // AND its target must be in what was actually said; Mini's
        // guess alone never acts. No plan -> caller clarifies.
        case "test_mouse": {
            if (!/\b(test|check|show|try)\b[^.]*\bmouse\b/i.test(request)
                && !/\bmouse\b[^.]*\b(test|check)\b/i.test(request))
                return null;
            return mk("mouse", "pc.mouse", "test mouse");
        }
        case "test_microphone": {
            if (!/\b(test|check|try)\b[^.]*\b(microphone|mic)\b/i.test(request)
                && !/\b(microphone|mic)\b[^.]*\b(test|check)\b/i.test(request))
                return null;
            return { kind: "greeting", request, summary: "Microphone test: I can hear you. Use the Test my microphone button to see the live level and what I heard." };
        }
        case "network_devices": {
            if (!/\b(network|wi-?fi|devices?)\b/i.test(request))
                return null;
            return mk("network-devices", "network.access", request);
        }
        case "take_screenshot": {
            if (!/\b(screenshot|screen)\b/i.test(request))
                return null;
            return mk("see-screen", "pc.screen.view", request);
        }
        case "delete_file": {
            if (!/\b(delete|remove|erase|trash|wipe|mita|hata)\b/i.test(request))
                return null;
            return mk("delete-file", "files.delete", request);
        }
        case "install_app": {
            if (!/\b(install|set ?up)\b/i.test(request))
                return null;
            return mk("install-software", "install.software", request);
        }
        case "run_command": {
            if (!/\b(run|execute|command|terminal|script|powershell|cmd)\b/i.test(request))
                return null;
            return mk("run-command", "terminal.run", request);
        }
        case "open_and_type": {
            if (!/\b(type|likho|likh do)\b/i.test(request) && !slots.textToType)
                return null;
            const parsed = parseOpenAndType(request);
            const exactText = parsed?.text ?? extractTypedText(request) ?? slots.textToType;
            if (!exactText)
                return null; // ask what to type; never "hello"
            return mk("open-and-type", "pc.keyboard", `${parsed?.app ?? slots.app ?? "notepad"}|${exactText}`);
        }
        case "stop_listening": {
            if (!/\b(stop|band|chup|quiet)\b/i.test(request))
                return null;
            return { kind: "stop", request, summary: "Okay, I will stop listening. Tap the microphone when you want me again." };
        }
        case "robot_wave":
        case "robot_raise_hand":
        case "robot_nod":
        case "robot_walk":
        case "robot_step":
        case "robot_turn":
        case "robot_look":
        case "robot_sit":
        case "robot_stand":
        case "robot_stop":
        case "robot_learn":
            return robotActionPlan(request, intent.slice("robot_".length));
        default: return null;
    }
}
/**
 * Everyday command? Kelik Mini + executor handle these with no
 * external model key, so servers must NOT send them to a model
 * brain first (that delay/failure was "kar nhi raha").
 */
export function isEverydayCommand(raw) {
    // Corrections and yesterday-replay are local learning routes:
    // the model brain must never swallow them (it cannot persist a
    // correction or read the screen notes, so learning never happened).
    if (parseCorrection(raw) || isReplayRequest(raw))
        return true;
    // Negated / how-to sentences are answered locally (confirm
    // / web answer), never sent to a model brain that might
    // perform the very action mentioned.
    if (isNegatedCommand(raw) || isHowToQuestion(raw))
        return true;
    // Causal/logic/common-sense questions Kelik can settle from
    // stated premises or everyday constraints stay local; the
    // model brain must not turn a logic premise into an action.
    if (raw.trim().length <= 700 && causalReasoningReply(raw) && isCausalReasoningQuestion(raw))
        return true;
    if (ambiguousNameQuestion(raw) || personName(raw))
        return true; // local/web answer, never brain loop
    // Kelik/coding docs + self-knowledge + remember-that answer
    // locally from the bundled corpus / settings, never the brain
    // (the brain would guess where the corpus says no-guess).
    if (isExplicitActionCommand(raw))
        return true;
    if (parseRememberCommand(raw) || knowledgeRoute(raw) || parseWorkCommand(raw) || parseLeadsCommand(raw))
        return true;
    const plan = parseVoiceIntent(raw);
    // Feelings-only venting ("yar aj thak gaya hun") is NOT an
    // everyday command: a configured brain answers it richer,
    // with the local conversation reply as offline fallback.
    if (plan.kind === "conversation" && /\b(thak gaya|thak gayi|udaas|bore ho raha|tension|pareshan|feel sad|feel tired|feel lonely)\b/i.test(raw)
        && !/\b(kese ho|kaise ho|how are you|salam|hello|shukriya|thanks|joke|hasao)\b/i.test(raw))
        return false;
    if (plan.kind === "conversation" && isConversationTalk(raw))
        return true; // greetings/small talk answered locally
    if (plan.kind === "unknown" || plan.kind === "conversation" || plan.kind === "question")
        return false;
    // Form fill is local executor work (visible cursor, password
    // stays the user's) — never send it to a model brain, which
    // turned "fill the form in Chrome" into just opening Chrome.
    if (/\b(and then|after that|book a|buy|order|log ?in)\b/i.test(raw)
        && !["fill-form", "gmail-compose", "register-account", "facebook-post", "read-page"].includes(plan.kind))
        return false;
    return true;
}
/** Simple maths, answered locally and instantly: "what is 2+2". */
export function solveMath(raw) {
    let text = raw.toLowerCase().replace(/^(kelik[, ]*)?(what is|what's|calculate|solve|kitna hota hai|kitne hote hain)\s+/i, "")
        .replace(/\s+(kitna hota hai|kitne hote hain|kitna hoga|batao)\s*\??$/i, "")
        .replace(/\?+$/, "").replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-")
        .replace(/\b(times|multiplied by|into)\b/g, "*").replace(/\b(divided by|over)\b/g, "/")
        .replace(/\bjama\b/g, "+").replace(/\btafreeq\b/g, "-")
        .replace(/\bzarb\b/g, "*").replace(/\btaqseem\b/g, "/").trim();
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(text))
        return null; // a date, not maths
    const WORD_NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
        sifar: 0, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, dus: 10, das: 10, gyarah: 11, barah: 12, bees: 20, tees: 30, chalees: 40, pachaas: 50, sau: 100 };
    text = text.replace(/[a-z]+/g, (w) => w in WORD_NUMBERS ? String(WORD_NUMBERS[w]) : w);
    if (!/^[0-9+\-*/(). ]+$/.test(text) || !/[+\-*/]/.test(text) || !/\d/.test(text))
        return null;
    try {
        const tokens = text.match(/\d+(?:\.\d+)?|[+\-*/()]/g) ?? [];
        let pos = 0;
        const peek = () => tokens[pos];
        const eat = (t) => { if (t && tokens[pos] !== t)
            throw new Error("bad"); return tokens[pos++]; };
        const factor = () => {
            if (peek() === "(") {
                eat("(");
                const v = expr();
                eat(")");
                return v;
            }
            if (peek() === "-") {
                eat("-");
                return -factor();
            }
            const n = Number(eat());
            if (!Number.isFinite(n))
                throw new Error("bad");
            return n;
        };
        const term = () => { let v = factor(); while (peek() === "*" || peek() === "/") {
            const op = eat();
            const r = factor();
            v = op === "*" ? v * r : v / r;
        } return v; };
        const expr = () => { let v = term(); while (peek() === "+" || peek() === "-") {
            const op = eat();
            const r = term();
            v = op === "+" ? v + r : v - r;
        } return v; };
        const value = expr();
        if (pos !== tokens.length || !Number.isFinite(value))
            return null;
        const shown = Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);
        return `${text.replace(/\*/g, "×").replace(/\//g, "÷")} = ${shown}`;
    }
    catch {
        return null;
    }
}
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
export function nextUpdateReply(request) {
    return isRomanUrdu(request)
        ? "Sorry yar, ye abhi nahi chalega, next update mein ayega. Is version mein main sirf Kelik app aur Chrome/Kelik Browser ke andar kaam karta hun — PC apps, notebook aur shell abhi nahi kholta. Kuch aur bolo, browser mein kar deta hun."
        : "That won't work yet — it will come in the next update. In this version I only work inside the Kelik app and Chrome/Kelik Browser, so I don't open PC apps, Notepad or a shell yet. Ask me for something in the browser and I'll do it.";
}
export function pcScopeBlockedReply(plan) {
    // Zain lifted the 3.20.51 scope lock 2026-12-17: terminal-
    // backed PC agent (UI front, terminal behind, permission
    // card for dangerous work). Nothing is scope-blocked here;
    // safety lives in desktop/pc-terminal.cjs + permissions.
    void plan;
    return null;
}
export function parseVoiceIntent(raw) {
    // Intent first (Zain 2026-12-18): "commands nhi intent sekhy
    // kehna kya chahta hai or kelik kese karega". Varied Roman
    // Urdu/English phrasing and indirect complaints ("awaz
    // bohat tez hai", "sunai nahi de raha") resolve to an
    // intended outcome + how; the canonical request then runs
    // through the existing verified executor paths. Ambiguous
    // action with no object asks one question, never guesses.
    // Play/open stay with the existing parser (song/app names
    // must not be lost in canonicalisation).
    // Kelik docs / diagnostic errors first: "tasveer ka source
    // ghaib hai, galti thek karo" is the KL3002 IMAGE SOURCE
    // fix from the bundled corpus, never a PC-files check that
    // the intent layer might infer from tasveer + hai.
    const docs = knowledgeDocsRoute(raw);
    if (docs) {
        return { kind: docs.kind, request: clean(raw),
            target: docs.notFound ? clean(raw) : undefined,
            summary: docs.summary, route: routeDecision(raw),
            reason: "Kelik docs/diagnostic question: grounded corpus answer before PC intent routing." };
    }
    const understood = understandIntent(raw);
    if (understood?.ask && understood.question) {
        const route = routeDecision(raw);
        return { kind: "greeting", request: clean(raw), summary: understood.question, route,
            reason: understood.reason };
    }
    if (understood && understood.confidence >= 0.85
        && !["play", "open", "unknown"].includes(understood.outcome)) {
        const inner = parseVoiceIntentInner(understood.canonical);
        if (understood.outcome === "close" && understood.object === "game") {
            return { kind: "stop", request: clean(raw), summary: isRomanUrdu(raw) ? "Game band kar diya." : "Game stopped.",
                reason: understood.reason, route: routeDecision(raw) };
        }
        if (understood.outcome === "check" && inner.kind !== "pc-terminal") {
            return { kind: "pc-terminal", request: clean(raw), target: understood.canonical,
                scope: "terminal.run", risk: SCOPE_RISK["terminal.run"],
                summary: isRomanUrdu(raw) ? "PC par dekh kar batata hun." : "Checking your PC for you.",
                reason: understood.reason, route: routeDecision(understood.canonical) };
        }
        if (!["greeting", "conversation", "question", "unknown"].includes(inner.kind)) {
            let plan = applyChromeDestination({ ...inner, request: clean(raw),
                reason: `${understood.reason} | ${inner.reason ?? ""}`.trim() });
            plan = { ...plan, route: routeDecision(understood.canonical) };
            const blocked = pcScopeBlockedReply(plan);
            return blocked ? { ...plan, summary: blocked } : plan;
        }
    }
    let plan = applyChromeDestination(parseVoiceIntentInner(raw));
    const route = routeDecision(plan.request || raw);
    plan = { ...plan, route };
    // Decision routing wins for PC work the old rules sent to
    // chat/search: files/programs/system run via hidden terminal.
    // It also wins over a website-edit/open-website guess when
    // the ask is a PC system toggle ("turn on dark mode in
    // windows" is Windows settings, never a website edit).
    if (route.surface === "pc-terminal"
        && (["greeting", "question", "unknown", "search-web", "conversation", "edit-website", "open-website"].includes(plan.kind)
            || (plan.kind === "windows-search"
                && /\b(battery|powercfg|dxdiag|graphics card|gpu|netsh|wi-?fi|ipconfig)\b/i.test(plan.request || raw)))) {
        plan = { ...plan, kind: "pc-terminal", target: plan.request,
            scope: "terminal.run", risk: SCOPE_RISK["terminal.run"],
            summary: isRomanUrdu(plan.request)
                ? "PC par dekh kar batata hun."
                : "Checking your PC for you.",
            reason: route.reason };
    }
    // Window work is a real mouse plan, never "unknown" and
    // never a web search/open-website guess ("minimize this
    // window", "snap this window to the left half").
    if (route.surface === "pc-mouse"
        && ["greeting", "question", "unknown", "search-web", "conversation", "open-website"].includes(plan.kind)) {
        plan = { ...plan, kind: "mouse", target: plan.request,
            scope: "pc.mouse", risk: SCOPE_RISK["pc.mouse"],
            summary: "Doing that on your PC window with the mouse, and checking it worked.",
            reason: route.reason };
    }
    // Honest summary up front: never promise a PC app this
    // version will not open. Kind/target stay for learning.
    const blocked = pcScopeBlockedReply(plan);
    return blocked ? { ...plan, summary: blocked } : plan;
}
/** Continuous reels watch (Zain PC 3.20.76, TikTok open):
 *  "now show me reels until i stop you scroll after one video
 *  ends" became a generic pointer click. Keep in sync with
 *  desktop/reels-watch.cjs isReelsWatchRequest. */
export function isReelsWatchRequest(text) {
    const t = ` ${String(text ?? "").toLowerCase().replace(/\s+/g, " ").trim()} `;
    if (!/\b(reels?|shorts|tik ?tok|videos?)\b/.test(t))
        return false;
    const continuous = /\b(until|till|jab tak|keep|continue|continuously|lagatar|chalate raho|dikhate raho|scroll karte raho|one by one|ek ke baad ek)\b/.test(t)
        || /\bafter (one|each|every|the) (video|reel|short)\b/.test(t)
        || /\b(video|reel) (ends|khatam)\b/.test(t)
        || /\bends?\b[^.]*\b(scroll|next|agla|dusra)\b/.test(t)
        || /\b(scroll|next|agla)\b[^.]*\b(ends?|khatam)\b/.test(t);
    const action = /\b(show|watch|play|scroll\w*|chalao|dikhao|dekho|lagao|next|agla)\b/.test(t);
    if (/\b(how|why|what|kaise|kese|kyun|kya hai)\b/.test(t)
        && !/\b(until|jab tak|keep|scroll)\b/.test(t))
        return false;
    return continuous && action;
}
function parseVoiceIntentInner(raw) {
    const request = clean(raw);
    const text = request.toLowerCase();
    if (!request)
        return { kind: "greeting", request: raw, summary: "Hi — what would you like to do?" };
    // Downloads-folder space + safe-clean advice FIRST (batch
    // 3.20.80): "how much space is my Downloads folder using,
    // check online what is safe to clean" failed as multiple
    // terminal tasks. It is ONE read-only pc-terminal scan +
    // hidden backend search, before Chrome-downloads (a folder
    // on disk is not Chrome's downloads list) and generic
    // files; nothing is deleted.
    if ((/\bdownloads?\s+folder\b/i.test(text)
        || /\b(my|mere|meri|mera)\s+downloads?\b/i.test(text)
        || /\bclean(?:\s+up)?\s+(?:my\s+)?downloads?\b/i.test(text))
        && /\b(space|size|using|used|how much|how big|kitni jagah|kitna size|clean|cleanup|clean up|free up|jagah)\b/i.test(text)
        && !/\bhow (do|can|to)\b[^.]*\bdownload\b|\bdownload kaise\b|\bkaise download\b/i.test(text)
        && !(/\b(delete|hatao|remove|erase)\b/i.test(text)
            && !/\b(safe|which|konsi|kaun si|check|how much|space|size|online|internet|advice|should|batao)\b/i.test(text))) {
        return { kind: "pc-terminal", request, target: request,
            scope: "terminal.run", risk: SCOPE_RISK["terminal.run"],
            summary: "Checking your Downloads folder space for you.",
            reason: "Downloads-folder space check: terminal scans the folder read-only, backend search stays hidden, nothing deleted without permission." };
    }
    // Windows file create + Defender/Update status FIRST
    // (batch 3.20.81 routing hook): pc-terminal owns these ops
    // (create permission-gated, status read-only, scan/install
    // gated) — never chat/search/website guesses. How-to and
    // negated asks fall through; write-in-editor stays below.
    if (!isNegatedCommand(request) && !isHowToQuestion(request)
        && !/\b(kya hai|what is|what does)\b/i.test(text)) {
        const createFile = ((/\b(create|make|new|banao|bana do|bana dein)\b/i.test(text)
            && /\b(folder|file|directory)\b/i.test(text))
            || /\b(folder|file)\b[^.]*\b(banao|bana do|create|make)\b/i.test(text))
            && !/\b(in|inside|into)\s+(the\s+|my\s+)?(notepad|wordpad|microsoft word|word|text editor)\b/i.test(text)
            && !/\b(website|web site|landing page|home ?page)\b/i.test(text);
        const defender = (/\bscan\b/i.test(text)
            && /\b(defender|antivirus|anti-virus|virus|windows security)\b/i.test(text))
            || (/\b(defender|antivirus|anti-virus|virus protection|windows security)\b/i.test(text)
                && /\b(status|check|on hai|off hai|enabled|protection|batao|dikhao|hai kya|theek hai)\b/i.test(text));
        const winUpdate = /\b(windows updates?|updates?)\b/i.test(text)
            && /\b(status|check|pending|available|hai kya|dikhao|batao|update hai|updates hain|install|update karo|update kar do|lagao)\b/i.test(text)
            && !(/\bsettings\b/i.test(text) && /\b(kholo|open|dikhao|show)\b/i.test(text)
                && !/\b(pending|status|check|available|hai kya)\b/i.test(text));
        if (createFile || defender || winUpdate) {
            return { kind: "pc-terminal", request, target: request,
                scope: "terminal.run", risk: SCOPE_RISK["terminal.run"],
                summary: createFile
                    ? "Creating that on your PC — permission first, and I will verify it exists."
                    : defender
                        ? (/\bscan\b/i.test(text)
                            ? "Running a Windows Defender quick scan — permission first, then I will verify it finished."
                            : "Checking Windows Defender status on your PC (read-only).")
                        : "Checking Windows Update status on your PC (read-only; installing needs permission).",
                reason: createFile
                    ? "Create folder/file: pc-terminal gated file op, home-contained, existing destination never overwritten without separate approval."
                    : defender
                        ? "Defender/antivirus: pc-terminal read-only status, scan permission-gated, never a web lookup."
                        : "Windows Update: pc-terminal read-only status, install permission-gated, never a web lookup." };
        }
    }
    // Chrome downloads check FIRST (Zain PC 3.20.78 screenshot:
    // "check what is on downloading in chrome" -> "Let me look
    // that up for you — I'm not opening Chrome"). It is the
    // user's own Chrome downloads list, read through the
    // extension — never a web lookup, never chat. How-to-
    // download questions stay questions.
    if (/\bchrome\b/i.test(text) && /\bdownloads?\b|\bdownloading\b/i.test(text)
        && /\b(check|what|show|list|status|recent|downloading|downloads|kholo|open|dikhao|batao|dekho|ho raha|chal raha|stuck|paused|progress)\b/i.test(text)
        && !/\bhow (do|can|to)\b[^.]*\bdownload\b|\bdownload kaise\b|\bkaise download\b/i.test(text)) {
        return { kind: "chrome-downloads", request, target: "chrome-downloads",
            destination: "chrome", scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: "Checking your Chrome downloads for you.",
            reason: "Chrome downloads check: read the real downloads list in the user's Chrome via the extension, never a web lookup." };
    }
    // Startup-apps check FIRST (Zain PC 3.20.77): "which apps
    // start automatically, check online which are safe to turn
    // off" parsed as open-app ("start") and listed running
    // programs. It is a read-only pc-terminal check + hidden
    // backend search; nothing is opened or turned off.
    if (/\b(apps?|programs?|software)\b/i.test(text)
        && /\b(startup|start automatically|starts automatically|start with windows|starts with windows|at startup|on startup|auto[- ]?start|khud start)\b/i.test(text)
        && /\b(check|which|konsi|kaun si|list|batao|safe|online|internet)\b/i.test(text)) {
        return { kind: "pc-terminal", request, target: request,
            scope: "terminal.run", risk: SCOPE_RISK["terminal.run"],
            summary: "Checking your startup apps for you.",
            reason: "Startup-apps check: terminal reads the startup list (not running programs), backend search stays hidden, nothing turned off." };
    }
    // Reels watch loop FIRST: "until i stop you" is the loop's
    // stop condition, never a pause/stop command, and "scroll
    // after one video ends" is not a one-off scroll/click.
    if (!isNegatedCommand(request) && !isHowToQuestion(request)
        && isReelsWatchRequest(request)) {
        const site = /\btik ?tok\b/i.test(text) ? "tiktok"
            : /\binstagram\b|\binsta\b/i.test(text) ? "instagram"
                : /\byou ?tube\b|\bshorts\b/i.test(text) ? "youtube" : "";
        return { kind: "mouse", request,
            target: site ? `reels-watch ${site}` : "reels-watch",
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: "Showing reels — I will scroll to the next one each time a video ends, until you press Stop.",
            reason: "Continuous reels watch loop: watch the active video, advance only when it ends, verify the next video, per-task Stop ends it." };
    }
    // Media + system volume FIRST (Zain PC 2026-12-18): the mute
    // prompt was swallowed by conversation talk. Named tab/song =
    // tab media; PC/system/bare awaz kam-zyada = system volume.
    if (!isNegatedCommand(request) && !isHowToQuestion(request)) {
        const tabMedia = /\b(youtube|you tube|song|gaana|video|tab|chrome)\b/i.test(text);
        const sysVol = /\b(volume|awaz|awaaz|sound)\b/i.test(text)
            && /\b(kam|zyada|ziyada|barhao|badhao|ghatao|down|up|mute|unmute|band|on|full|\d{1,3}\s*(%|percent|per cent)?)\b/i.test(text);
        if (sysVol && (!tabMedia || /\b(pc|computer|system|windows|laptop)\b/i.test(text))
            && !/\b(kitna|kitni|kya|what|check|batao)\b[^.]*\b(hai|ha|is)\s*\??$/i.test(text)) {
            return { kind: "pc-terminal", request, target: request, scope: "terminal.run",
                risk: SCOPE_RISK["terminal.run"],
                summary: isRomanUrdu(request) ? "PC ki awaz badal raha hun, level check karke bataunga." : "Changing the PC volume and verifying the level.",
                reason: "System volume command: allow-listed terminal volume op with before/after level verification." };
        }
        if (tabMedia && (/\b(mute|unmute|pause)\b/i.test(text)
            || /\b(awaz|awaaz|sound)\s+band\b/i.test(text)
            || /\b(rok ?do|roko)\b/i.test(text))) {
            return { kind: "mouse", request, target: request, scope: "browser.use",
                risk: SCOPE_RISK["browser.use"],
                summary: isRomanUrdu(request) ? "Chal rahe song/video par kar raha hun, check karke bataunga." : "Doing that on the playing tab and verifying it.",
                reason: "Tab media control: mute/unmute/pause the playing tab, verified state, never reopen." };
        }
    }
    // Write/compose in a named editor app FIRST (Zain PC
    // 3.20.76): "write a poem in notepad" is one open-and-type
    // task in Notepad — never conversation/brain, whose typing
    // landed in Kelik's own composer line by line.
    if (!isNegatedCommand(request) && !isHowToQuestion(request)) {
        const writeInApp = parseWriteInApp(request);
        if (writeInApp) {
            const appLabel = writeInApp.app === "notepad" ? "Notepad"
                : writeInApp.app === "word" || writeInApp.app === "microsoft word" ? "Word"
                    : writeInApp.app.charAt(0).toUpperCase() + writeInApp.app.slice(1);
            return { kind: "open-and-type", request,
                target: `${writeInApp.app}|${writeInApp.text}`,
                scope: "pc.keyboard", risk: SCOPE_RISK["pc.keyboard"],
                summary: `Writing that in ${appLabel} — I will focus ${appLabel} first, verify it is the focused window, and only then type.`,
                reason: "Write-in-app: named editor is the destination; executor focus-verifies the app window before typing so text can never land in Kelik." };
        }
    }
    // Pure greeting stays kind "greeting" even though it is
    // conversation talk ("good morning kelik"); a greeting with
    // an action attached is the action, handled below.
    if (/^good (morning|afternoon|evening|night)( kelik| there)?[.!?]*$/i.test(request)) {
        return { kind: "greeting", request, summary: "Hey! I'm Kelik — what shall we do today?" };
    }
    if (isConversationTalk(request) && !isExplicitActionCommand(request))
        return { kind: "conversation", request, summary: conversationReply(request) };
    // Live Mode first: "live mode chalao" must not fall into
    // learning/camera/conversation routes.
    const liveModeEarly = parseLiveModeCommand(request);
    if (liveModeEarly) {
        return { kind: "live-mode", request, target: liveModeEarly.action,
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: liveModeEarly.action === "start"
                ? (isRomanUrdu(request)
                    ? "Live mode on hai. Screen dekh kar kaam karunga, target par nishan bhi lagaunga. Mouse pakro ge to ruk jaunga."
                    : "Live mode on. I will watch the screen, mark each target, and pause the moment you take the mouse.")
                : (isRomanUrdu(request) ? "Live mode band kar diya." : "Live mode off."),
            reason: "Live mode command: measured screen loop, annotation overlay, user override pause/resume." };
    }
    if (/\b(what (have|did) you learn|what you have learned|kya seekha|seekha hai|learning list|things learned)\b/i.test(text)) {
        return { kind: "greeting", request, summary: isRomanUrdu(request) ? "Learning details are in Settings — open the Learning section there." : "Learning details live in Settings — open the Learning section there." };
    }
    // Negation first: "don't play pasoori" / "payment mat karo"
    // contains the action word but means do NOT do it. Never
    // run it, never ask permission for it — just confirm.
    if (isNegatedCommand(request)
        && !(request.length > 80 && /\b(create|build|make|develop|design)\b/i.test(request))) {
        return { kind: "greeting", request,
            summary: isRomanUrdu(request)
                ? "Theek hai, nahi karta. Kuch aur bolo to kar deta hun."
                : "Okay, I won't do that. Tell me what you'd like instead." };
    }
    // Library from chat: Kelik's own tab, never Chrome/a site.
    const libraryCmd = parseLibraryCommand(request);
    if (libraryCmd)
        return libraryCmd;
    // Robot from chat: open the simulator and do the action,
    // never tell the user to open the sidebar himself.
    const robotCmd = parseRobotCommand(request);
    if (robotCmd)
        return robotCmd;
    // Causal logic + common sense: stated-premise logic, causal
    // chains, correlation-vs-causation and everyday constraints
    // are answered by the explicit reasoning layer, never by
    // pattern-matching the action words inside the premise.
    const causalReply = request.length <= 700 ? causalReasoningReply(request) : null;
    if (causalReply && isCausalReasoningQuestion(request) && !isExplicitActionCommand(request)) {
        return { kind: "greeting", request, summary: causalReply };
    }
    // Transfer learning / plain-words problem (Zain PC 2026-12-16:
    // "orders queue mein phans rahe hain, ek banda slow hai, kya
    // karun?" went to the model brain and died with "could not
    // work out a safe next step"). Answered locally by the
    // transfer module; kind greeting = everyday, never the brain.
    const transfer = request.length <= 700 && !isExplicitActionCommand(request) ? transferReply(request) : null;
    if (transfer)
        return { kind: "greeting", request, summary: transfer };
    // Goal plan ask ("mujhe clients chahiye, plan banao"): local
    // goal planner, never a song/search guess.
    if (/\b(plan banao|plan bana do|make (a |the )?plan|plan (for|to)|goal plan)\b/i.test(text)
        && !/\b(website|app|dashboard|build|create)\b/i.test(text)) {
        return { kind: "greeting", request, summary: describePlan(decomposeGoal(request)) };
    }
    // Identity / model (Zain rule): answered locally, Kelik AI +
    // Kelik Mini only, never internet, never the online model.
    // Urdu script mirrors in Urdu script.
    if (/[\u0600-\u06FF]/.test(request)) {
        if (/تم کون ہو|آپ کون ہیں|کس نے بنایا|تمہیں کس نے/.test(request))
            return { kind: "greeting", request, summary: "I'm Kelik AI, created by Zee Developers. I run on Kelik Mini, Kelik's own model." };
        if (/یوٹیوب/.test(request) && /(چلاؤ|لگاؤ|سناؤ)/.test(request)) {
            const song = request.replace(/یوٹیوب\s*پر/, "").replace(/(گانا|گانا)?\s*(چلاؤ|لگاؤ|سناؤ)\s*$/, "").trim() || "song";
            return { kind: "play-song", request, target: song, scope: "browser.use",
                risk: SCOPE_RISK["browser.use"],
                summary: "یوٹیوب کھول رہا ہوں، پھر سرچ بار میں لکھ کر بہترین والا کلک کروں گا۔",
                reason: "Urdu-script YouTube play command." };
        }
        return { kind: "greeting", request, summary: "معذرت، یہ سمجھ نہیں آیا۔ ذرا واضح کہہ دیں، یا اردو/English میں لکھ دیں۔" };
    }
    const selfRoute = selfKnowledgeRoute(request);
    if (selfRoute)
        return { kind: selfRoute.kind, request, summary: selfRoute.summary };
    // MCP naming (Exa/Canva): chat guidance, never a web search
    // for the words. Exa search itself routes search-web with a
    // clean query; the desktop host answers via approved Exa MCP
    // instead of Google unless Google was explicitly asked.
    // Canva design work (poster/design/banner…) is a Canva MCP
    // create-design task, never local image generation and never
    // connect guidance. The desktop host runs the approved MCP
    // tools and returns the edit link; without that host the
    // summary stays honest.
    // Browser vs MCP: "Canva kholo / poster kholo" (open, no
    // create verb) and explicit Chrome/browser asks open
    // canva.com; only create asks go to Canva MCP.
    const canvaCreate = /\b(banao|bana do|banado|create|make|generate|design karo|chahiye)\b/i.test(text);
    const canvaOpenOnly = /\b(khol\w*|open|launch)\b/i.test(text) && !canvaCreate;
    const canvaBrowser = /\b(chrome|browser)\b/i.test(text) && /\b(khol\w*|open|launch)\b/i.test(text);
    if (/\bcanva\b/i.test(text) && (canvaOpenOnly || canvaBrowser)) {
        return { kind: "open-website", request, target: "https://www.canva.com",
            destination: /\bchrome\b/i.test(text) ? "chrome" : undefined, scope: "browser.use",
            risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request) ? "Canva browser mein khol raha hun." : "Opening Canva in the browser.",
            reason: "Canva open request: browser, not MCP design creation." };
    }
    if (/\bcanva\b/i.test(text)
        && /\b(poster|design|banner|flyer|presentation|slides?|social post|instagram post|logo|thumbnail|cover)\b/i.test(text)
        && /\b(banao|bana do|create|make|generate|mein|main|par|pe|design karo|chahiye)\b/i.test(text)) {
        return { kind: "canva-design", request, target: request,
            summary: isRomanUrdu(request)
                ? "Canva mein design bana raha hun MCP se — edit link dunga, random tasveer nahi banaunga."
                : "Creating that design in Canva via MCP — I'll give you the edit link, no random image substitute.",
            reason: "Canva-named design request: approved Canva MCP create-design tool, poll async job, verify text/mascot, return edit link." };
    }
    if (/\bcanva\b/i.test(text) && /\b(mcp|connect|discover|sign ?in|login|add)\b/i.test(text)) {
        return { kind: "greeting", request, summary: isRomanUrdu(request)
                ? "Canva MCP Settings → MCP Servers mein add karo: naam canva, address https://mcp.canva.com/mcp — phir Discover tools dabao, Canva ki apni sign-in page tumhare browser mein khulegi, sign in karte hi tools aa jayenge. Password Kelik ko kabhi nahi milta."
                : "Add Canva in Settings → MCP Servers: name canva, address https://mcp.canva.com/mcp — then press Discover tools. Canva's own sign-in page opens in your browser; after sign-in the tools appear. Kelik never sees your password." };
    }
    if (/\bexa\b/i.test(text) && /\b(search|dhundo|find)\b/i.test(text)) {
        const query = request.replace(/\bexa\s*mcp\s*(se|par|pe|with|via)?\b/gi, " ")
            .replace(/\b(search|dhundo|find)\s*(karo|kar do)?\b/gi, " ").replace(/\s+/g, " ").trim();
        if (query)
            return { kind: "search-web", request, target: query, scope: "browser.use",
                risk: SCOPE_RISK["browser.use"],
                summary: isRomanUrdu(request) ? `Exa se search kar raha hun: ${query}` : `Searching via Exa: ${query}`,
                reason: "Exa MCP named by user: approved Exa tool answers in chat, not Google." };
    }
    // Website brief, either word order: build in chat with the
    // engine. This must win over conversation/Mini/brain — the
    // brain asked Zain to open Notepad for a Roman Urdu brief.
    if (isWebsiteBuildRequest(request)) {
        return { kind: "create-website", request, target: request, scope: "files.write",
            risk: SCOPE_RISK["files.write"],
            summary: isRomanUrdu(request)
                ? "Website bana raha hun yahin chat mein — Studio nahi khulega."
                : "Building your website here in chat — no Studio will open.",
            reason: "Website brief (English or Roman Urdu, either word order): chat details + engine build." };
    }
    // Design-idea prompt ("gym home page, bold style, black
    // white red") is a website build with trained design rules,
    // never a web search.
    if (/\b(home ?page|landing page|website|web site)\b/i.test(text)
        && /\b(style|palette|bold|minimal|dark|light|colou?rs?|black|white|red|blue|green|gold|modern|classic)\b/i.test(text)
        && !/\b(search|google|open|kholo)\b/i.test(text)) {
        return { kind: "create-website", request, target: request, scope: "files.write",
            risk: SCOPE_RISK["files.write"],
            summary: isRomanUrdu(request)
                ? "Website bana raha hun tumhare style/rang ke saath — details yahin chat mein dunga, Studio nahi khulega."
                : "Building your website with that style and colours — details here in chat, no Studio will open.",
            reason: "Design-idea prompt: trained style/palette/page rules build real .kelik source." };
    }
    // Unsubscribe is its own current-page click, never Subscribe
    // and never a search for the word.
    if (/^(unsubscribe|un-subscribe)( karo| kar do| please)?$/i.test(text)) {
        return { kind: "mouse", request, target: "click unsubscribe", scope: "pc.mouse",
            risk: SCOPE_RISK["pc.mouse"],
            summary: isRomanUrdu(request) ? "Unsubscribe par click kar raha hun isi page par." : "Clicking Unsubscribe on this page.",
            reason: "Unsubscribe command: current-page click only." };
    }
    // 2048 game (Zain 2026-12-17): "2048 game khelo" /
    // "play2048.com par game khelo" is a browser GAME, never
    // play_music. Wherever the board is seen, Kelik reads it
    // and plays with arrow keys; it never auto-starts a game
    // it merely sees without this command.
    const game2048 = parse2048Command(request);
    if (game2048) {
        if (game2048.action === "stop") {
            return { kind: "stop", request, target: "2048 game",
                summary: isRomanUrdu(request) ? "2048 game rok raha hun." : "Stopping the 2048 game." };
        }
        return { kind: "play-game", request,
            target: JSON.stringify({ game: "2048", url: game2048.url, currentPage: game2048.currentPage }),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? "2048 game khol kar board parh raha hun, phir arrow keys se khelunga. Rukna ho to stop bolo."
                : "Opening 2048, reading the board, then playing with the arrow keys. Say stop any time.",
            reason: "2048 game command: read board from page, expectimax move, arrow key, verify board changed." };
    }
    // Words of Wonders / letter-wheel word game (Zain
    // 2026-12-17): a browser GAME, never play_music. Kelik reads
    // the letter wheel, solves words against the crossword slots,
    // drags through letters with the visible mouse and verifies
    // each word; rejected words are never retried, hints/gems are
    // never bought, ads never clicked.
    const wordGame = parseWordGameCommand(request);
    if (wordGame) {
        if (wordGame.action === "stop") {
            return { kind: "stop", request, target: "word game",
                summary: isRomanUrdu(request) ? "Word game rok raha hun." : "Stopping the word game." };
        }
        return { kind: "play-game", request,
            target: JSON.stringify({ game: "words-of-wonders", url: wordGame.url, currentPage: wordGame.currentPage }),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? "Word game khol kar letter wheel parh raha hun, phir words bana kar drag karunga. Rukna ho to stop bolo."
                : "Opening the word game, reading the letter wheel, then dragging words. Say stop any time.",
            reason: "Word game command: read wheel, constraint-solve words, visible drag, verify accepted/rejected." };
    }
    // Change/next song on the page already playing (Zain PC:
    // "change song" searched for a song called "change"). This
    // is a current-page click, never play-song. A named target
    // ("change song to pasoori") falls through to play-song.
    if (/^(change|next|skip)( the)? (song|track|video|gaana|gana)( karo| kar do| kardo| please)?[.!?]*$/i.test(text)
        || /^(song|gaana|gana|track) (change|badlo|badal do|next)( karo| kar do| kardo)?[.!?]*$/i.test(text)
        || /^(dusra|doosra|agla) (song|gaana|gana|track)( chalao| lagao| sunao| karo| kardo)?[.!?]*$/i.test(text)
        || /^(gaana|gana|song) (badlo|badal do|badal kardo)[.!?]*$/i.test(text)) {
        return { kind: "mouse", request, target: "next song", scope: "pc.mouse",
            risk: SCOPE_RISK["pc.mouse"],
            summary: isRomanUrdu(request) ? "Agla gaana laga raha hun isi page se." : "Changing to the next song on this page.",
            reason: "Next/change song is a current-page click (Next button or up-next item), never a search for the word change." };
    }
    // How-to is a question, never the action: "how to pay the
    // bill" / "payment kaise karun" / "how to play pasoori"
    // get an answer with a source, not a payment or a song.
    if (isHowToQuestion(request)) {
        // Kelik/coding docs first: "how does a PAGE block work"
        // is answered from the bundled corpus, cited — never web.
        const knowledge = knowledgeRoute(request);
        if (knowledge)
            return { kind: knowledge.kind, request, target: knowledge.notFound ? request : undefined, summary: knowledge.summary };
        return { kind: "question", request, target: request,
            summary: isRomanUrdu(request) ? "Theek hai, is ka jawab dhund kar deta hun." : "Let me look that up for you." };
    }
    // Explicit "search how to …" is a browser search for that
    // phrase, not a how-to answer and not the action.
    if (/^(search|google)\s+how\b/i.test(text)) {
        return { kind: "search-web", request, target: cleanSearchQuery(request),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request) ? "Search bar mein likh kar step by step search kar raha hun." : "Typing it into the search bar and searching step by step.",
            reason: "Explicit search command." };
    }
    // Browser games (Zain 2026-12-17): jigsaw wherever seen is
    // a game to play, never a song. Deterministic route before
    // the generic play-song rules; executor opens the named game
    // (or plays the puzzle already on the page) and drags pieces
    // with the visible mouse, verifying progress each move.
    if (/\b(favorite puzzles?|jigsaw)\b/i.test(text)
        || /\b(tasveer|picture|photo)\b[^.]*\bpuzzle\b/i.test(text)
        || /\bpuzzle\b[^.]*\b(tasveer|picture|photo)\b/i.test(text)) {
        if (/\b(stop|band karo|band kar do|ruk jao|roko)\b/i.test(text)
            && !/\b(khelo|play|solve)\b/i.test(text)) {
            return { kind: "stop", request, summary: isRomanUrdu(request) ? "Theek hai, game rok diya." : "Okay, stopped the game." };
        }
        if (/\b(khelo|khel do|khelna|play|solve|lagao|jodo|complete|shuru|start)\b/i.test(text)) {
            return { kind: "play-game", request, target: "jigsaw",
                scope: "browser.use", risk: SCOPE_RISK["browser.use"],
                summary: isRomanUrdu(request)
                    ? "Jigsaw puzzle khol raha hun, pieces dekh kar ek ek karke lagaunga."
                    : "Opening the jigsaw puzzle; I'll place pieces one by one and check each one.",
                reason: "Jigsaw game command: play in browser with visible mouse drags, never a song." };
        }
    }
    // Search box on the page: type the query there, step by
    // step. A combined open+type keeps its open clause (the
    // combined-site route below handles that whole command).
    const searchBox = parseSearchBoxCommand(request);
    if (searchBox && !/\b(open|kholo|khol do|launch|go to)\b[^.]*\b(youtube|facebook|gmail|google|instagram|tiktok|spotify)\b/i.test(text)) {
        return { kind: searchBox.kind, request, target: searchBox.target,
            scope: searchBox.kind === "mouse" ? "pc.mouse" : "browser.use",
            risk: SCOPE_RISK[searchBox.kind === "mouse" ? "pc.mouse" : "browser.use"],
            summary: searchBox.kind === "mouse"
                ? (isRomanUrdu(request) ? "Search box par click kar raha hun." : "Clicking the search box.")
                : (isRomanUrdu(request) ? `Search box mein ${searchBox.target} likh raha hun.` : `Typing ${searchBox.target} in the search box.`),
            reason: "Type into the page search box; executor verifies the box value or searches the same site." };
    }
    // Realtime cursor painting (Zain 2026-12-16): the chat page
    // paints stroke by stroke on a canvas; no scope, no permission,
    // never the model brain or image generation.
    // Build-spec guard (Zain PC): a full app/website prompt that
    // mentions invoices/payment tracking/login is a BUILD, never
    // a payment or login action. Route generation first.
    const buildSpec = isWebsiteBuildRequest(request)
        || /\b(create|make|build|develop|design|banao|bana do)\b[^]*\b(web ?app|website|web site|app|system|dashboard|crm|management|portal|software)\b/i.test(request)
        || /\b(web ?app|app|system|dashboard|crm|management|portal|software)\b[^]*\b(banao|bana do|banado)\b/i.test(request)
        || (request.length > 240 && /\b(dashboard|database|crud|login|auth|customers?|invoices?)\b/i.test(request)
            && /\b(build|create|make|develop|features?|modules?)\b/i.test(request));
    if (buildSpec) {
        return { kind: "create-website", request, target: request, scope: "files.write",
            risk: SCOPE_RISK["files.write"],
            summary: "Build your web app — dashboard, database, login and CRUD, then open the preview and check it. No real payment will be made; payment/invoice words in your spec are app features only.",
            reason: "App/website build prompt: generation route, not a payment/login action." };
    }
    // Deterministic payment route (CI 2026-12-16: "pay the
    // electricity bill" sometimes reached knowledge/conversation/
    // Mini routes before PC_RULES, so no permission card was
    // shown). A command-shaped pay/buy/checkout/bill-bharo is
    // ALWAYS make-payment with the payments.make scope, decided
    // here — before corpus, conversation and Mini routing, whose
    // answers can shift as data/model change. Negation, how-to
    // and build-spec prompts already returned above, and a bare
    // "payment" noun (a question about payment gateways) does
    // not match: a pay verb or bill/payment + karo/bharo is
    // required.
    if (/^(pay|buy|purchase|checkout|transfer)\b/i.test(text)
        || /\bpay\b[^.]*\bbill\b/i.test(text)
        || /\b(bill|payment)\b[^.]*\b(bharo|bhar do|pay karo|pay kar do|karo|kar do)\b/i.test(text)
        || /\b(bharo|bhar do)\b[^.]*\bbill\b/i.test(text)) {
        return { kind: "make-payment", request, target: targetOf("make-payment", request),
            scope: "payments.make", risk: SCOPE_RISK["payments.make"],
            summary: isRomanUrdu(request) ? "Theek hai, kar raha hun." : "Got it, doing that now.",
            reason: `You asked by voice: "${request}". To do that I need to ${SCOPE_LABEL["payments.make"].toLowerCase()}.` };
    }
    const paintCmd = parsePaintCommand(request);
    if (paintCmd) {
        return { kind: "paint", request, target: paintCmd.prompt,
            summary: isRomanUrdu(request)
                ? `Painting ${paintCmd.prompt} — watch the brush, I will paint it live on the canvas.`
                : `Painting ${paintCmd.prompt} — watch the brush, I'll paint it live on the canvas.` };
    }
    // Yesterday-replay is run by the desktop host from screen
    // notes before this parser; without that host, say so honestly
    // instead of guessing a song/search/conversation route.
    if (isReplayRequest(request)) {
        return { kind: "greeting", request, summary: isRomanUrdu(request)
                ? "Kal wala kaam dohrane ke liye Kelik desktop app chahiye, jahan screen notes isi computer par hote hain. App khol kar phir kehna."
                : "Repeating yesterday's work needs the Kelik desktop app, where the screen notes live on this computer. Open the app and ask again." };
    }
    // Kaam yaad rakhna: reminders / project resume. The desktop
    // server runs these against the PC-only work store and
    // replaces this reply; without that host step nothing is
    // saved, and this summary says so honestly.
    // Leads research: plan first, then the desktop host searches,
    // live-checks each business, applies the WhatsApp/major-flaw
    // gates and dedupe memory, and returns number + reason + draft
    // for approval. Nothing is sent without the user approving
    // that exact lead. Without the desktop host, state the plan
    // honestly instead of inventing leads.
    const leadsCmd = parseLeadsCommand(request);
    if (leadsCmd) {
        return { kind: "greeting", request, summary: leadsPlan(leadsCmd).map((s, i) => `${i + 1}. ${s}`).join("\n") };
    }
    const workCmd = isExplicitActionCommand(request) ? null : parseWorkCommand(request);
    if (workCmd) {
        return { kind: "greeting", request, summary: false
                ? "Ye kaam Kelik desktop app mein hota hai — wahan reminder/project isi computer par save hota hai. App khol kar phir kehna."
                : "That works in the Kelik desktop app, where reminders and projects are saved on this computer. Open the app and ask again." };
    }
    // Remember-that, before design-edit parsing ("remember that I
    // like dark design" is a memory, not a dark-mode website edit).
    // The desktop server persists it under the long-memory consent
    // (settings save path) and replaces this reply; without that
    // host step nothing is saved, and this summary says so honestly.
    if (!isExplicitActionCommand(request) && parseRememberCommand(request)) {
        return { kind: "greeting", request, summary: isRomanUrdu(request)
                ? "Yaad rakh sakta hun agar Settings mein long-term memory on ho — wahan \"Remember my preferences and projects\" on karke phir bata do. Off ho to kuch save nahi hota."
                : "I can remember that if long-term memory is on in Settings — turn on \"Remember my preferences and projects\" there, then tell me again. Nothing is saved while it is off." };
    }
    // Chat iteration editing (design upgrade part C): "hero bara
    // karo", "rang badlo", "testimonials section add karo", "font
    // badlo", "dark karo" edit the EXISTING website project
    // (design.json/styles) — never a regeneration, never a song/
    // search/conversation guess. Missing slot (which colour/font/
    // section) asks instead of guessing. The executor runs kind
    // "edit-website" via agent/design-edit-fs.ts.
    const designEdit = parseDesignEditCommand(request);
    if (designEdit) {
        const question = designEditClarification(designEdit);
        if (question)
            return { kind: "greeting", request, summary: question };
        return {
            kind: "edit-website", request, target: JSON.stringify(designEdit),
            scope: "files.write", risk: SCOPE_RISK["files.write"],
            summary: designEditSummary(designEdit),
            reason: `Chat design edit of the existing website: "${request}".`,
        };
    }
    const winQuery = parseWindowsSearchQuery(request);
    if (winQuery !== null) {
        if (!winQuery)
            return { kind: "greeting", request, summary: isRomanUrdu(request) ? "Windows search mein kya dhundun? Naam bata do." : "What should I look for in Windows search?" };
        return { kind: "windows-search", request, target: winQuery, scope: "pc.keyboard", risk: SCOPE_RISK["pc.keyboard"], summary: isRomanUrdu(request) ? `Theek hai, Windows search mein ${winQuery} dhund raha hun.` : `Looking for ${winQuery} in Windows search.`, reason: "Windows taskbar search, not the browser." };
    }
    // Facebook post (Zain PC 2026-12-16: "post on facebook
    // \"Hi its kelik here\"" asked what he sees, then open-only).
    // Whole flow: open Facebook, click "What's on your mind",
    // type the quoted text, STOP for approval, Post, verify.
    const fbPost = /\bfacebook\b/i.test(text)
        && /\b(post|publish|share)\b/i.test(text)
        && !/\b(kaise|kese|how (do|to|can)|kyun|why)\b/i.test(text)
        && !/\b(sign ?in|log ?in|login|sign ?up|register|registration)\b/i.test(text);
    if (fbPost) {
        const quoted = /["\u201c]([^"\u201d]{1,2000})["\u201d]/.exec(raw)
            || /'([^']{1,2000})'/.exec(raw);
        const postText = quoted ? quoted[1].trim() : "";
        return { kind: "facebook-post", request,
            target: JSON.stringify({ text: postText }),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? "Facebook khol kar post wali jagah click kar raha hun, phir tumhara text likh kar approval par rukunga — approval ke baghair post nahi karunga."
                : "Opening Facebook and clicking the post box, then I'll type your text and stop for your approval — I won't post without it.",
            reason: "Facebook post step by step; Post only after approval." };
    }
    // Read the page on screen ("read that page", "page parho"):
    // snapshot the current tab and report what is actually there.
    if (/^(read|parho|parh do|batao)\b[^.]*\b(page|screen|tab)\b/i.test(text)
        || /\b(page|screen)\b[^.]*\b(read|parho|parh do)\b/i.test(text)
        || /^what (do you see|is on (the|this) page)/i.test(text)) {
        return { kind: "read-page", request, target: "current page",
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request) ? "Page parh raha hun, jo dikhega wahi bataunga." : "Reading the page — I'll tell you exactly what is on it.",
            reason: "Read current browser page snapshot and report title/text." };
    }
    // Gmail compose, step by step (Zain rule): open Gmail home,
    // click Compose, type To/Subject/body, STOP for draft
    // approval, only then Send. Never a compose URL.
    const gmailCompose = !/\b(email|username|login)\s+(box|field)\b/i.test(text)
        && /\b(gmail|email|mail)\b/i.test(text)
        && /\b(compose|send|write|bhejo|bhej do|likho|likh do|email karo|mail karo)\b/i.test(text)
        && !/\b(account|sign ?up|register|registration)\b/i.test(text);
    if (gmailCompose) {
        const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(request);
        const subjectM = /\bsubject\s*(?:is|:)?\s+(.+?)(?:\s+\b(?:body|message|saying)\b\s*(?:is|:)?\s+|$)/i.exec(request);
        const bodyM = /\b(?:body|message|saying)\s*(?:is|:)?\s+(.+)$/i.exec(request);
        const draft = {
            to: email ? email[0] : "",
            subject: subjectM ? subjectM[1].trim() : "",
            body: bodyM ? bodyM[1].trim() : "",
        };
        return { kind: "gmail-compose", request, target: JSON.stringify(draft),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? "Gmail khol kar Compose click kar raha hun, phir draft likh kar tumhari approval par rukunga — approval ke baghair send nahi karunga."
                : "Opening Gmail and clicking Compose, then I'll write the draft and stop for your approval — I won't send without it.",
            reason: "Gmail compose step by step; Send only after draft approval." };
    }
    // Google sign-in routing (Zain 2026-12-16): Google blocks
    // sign-in in embedded browsers, so Google/Gmail/Drive/
    // Calendar login always routes to the user's own Chrome via
    // the paired extension; unpaired shows a pairing card.
    // Never Kelik Browser, never spoofing.
    const googleText = text.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ");
    const googleSvc = /\b(gmail|google mail)\b/i.test(googleText) ? ["gmail", "Gmail"]
        : /\bgoogle drive\b/i.test(googleText) ? ["drive", "Google Drive"]
            : /\bgoogle calendar\b/i.test(googleText) ? ["calendar", "Google Calendar"]
                : /\bgoogle\b/i.test(googleText) ? ["google", "Google"] : null;
    // Google sign-UP is registration in Chrome, checked before
    // sign-in: "open gmail and sign up" must never run sign-in.
    const googleSignup = Boolean(googleSvc)
        && /\b(sign ?up|register|registration|create (an? |a new |your )?(google )?account|new account|account banao|account bana do)\b/i.test(text)
        && !/\b(kaise|kese|how (do|to|can)|kyun|why)\b/i.test(text);
    if (googleSignup && googleSvc) {
        return { kind: "register-account", request, destination: "chrome",
            target: JSON.stringify({ siteName: googleSvc[1], siteUrl: "https://www.google.com/" }),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? `${googleSvc[1]} ka account tumhare apne Chrome mein bana raha hun — Sign up / Create account click karunga, naya password tum khud site par likhoge.`
                : `Creating your ${googleSvc[1]} account in your own Chrome — I'll click Sign up / Create account step by step; the new password stays yours to type on the site.`,
            reason: "Google sign-up is registration in user Chrome, never the sign-in flow." };
    }
    // Explicit sign-in only: merely opening Gmail/Drive/Calendar
    // is an open-website plan to Chrome (below), not a sign-in
    // with submit forced on.
    const googleSignIn = Boolean(googleSvc)
        && /\b(sign ?in|log ?in|login)\b/i.test(text)
        && !/\b(dont|do not|mat|nahi|na)\b[^.,;]*\b(sign ?in|log ?in|login)\b/i.test(text)
        && !/\b(kaise|kese|how (do|to|can)|kyun|why)\b/i.test(text);
    if (googleSignIn && googleSvc) {
        const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(request);
        const submit = !/\b(dont|do not|mat)\b[^.,;]*\b(submit|press|click|dabao)\b|\b(just|only|sirf)\b[^.,;]*\b(fill|type|bhar|likh)\b/i.test(text);
        return { kind: "fill-form", request, destination: "chrome",
            target: JSON.stringify({ googleSignIn: true, service: googleSvc[0],
                email: email ? email[0] : "", submit }),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? `${googleSvc[1]} sign in tumhare apne Chrome mein kar raha hun — Google Kelik Browser mein sign in rok deta hai. Email cursor se bharunga, password secure card se ayega.`
                : `Signing in to ${googleSvc[1]} in your own Chrome — Google blocks sign-in in Kelik Browser. I'll fill the email with the cursor; the password comes from the secure card.`,
            reason: "Google sign-in routes to user Chrome via paired extension; pairing card if unpaired." };
    }
    // Named-site login ("log in to facebook", "open facebook
    // and log in"): the login flow — email step by step, then
    // the secure card. Not open-only, not signup, not use-login
    // refusal. A bare "click sign in" stays a mouse click.
    const loginSiteM = /\b(facebook|instagram|twitter|linkedin|youtube|tiktok|spotify|netflix|whatsapp)\b/i.exec(googleText);
    if (loginSiteM && /\b(sign ?in|log ?in|login)\b/i.test(text)
        && !/\b(dont|do not|mat|nahi|na)\b[^.,;]*\b(sign ?in|log ?in|login)\b/i.test(text)
        && !/\b(sign ?up|register|create (an? )?account)\b/i.test(text)
        && !/\bclick\b/i.test(text)
        && !/\b(kaise|kese|how (do|to|can)|kyun|why)\b/i.test(text)) {
        const siteUrls = { facebook: "https://www.facebook.com/", instagram: "https://www.instagram.com/", twitter: "https://x.com/", linkedin: "https://www.linkedin.com/", youtube: "https://www.youtube.com/", tiktok: "https://www.tiktok.com/", spotify: "https://open.spotify.com/", netflix: "https://www.netflix.com/", whatsapp: "https://web.whatsapp.com/" };
        const siteName = loginSiteM[1].toLowerCase();
        const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(request);
        const submit = !/\b(dont|do not|mat)\b[^.,;]*\b(submit|press|click|dabao)\b|\b(just|only|sirf)\b[^.,;]*\b(fill|type|bhar|likh)\b/i.test(text);
        return { kind: "fill-form", request,
            target: JSON.stringify({ loginSite: siteName, siteUrl: siteUrls[siteName],
                email: email ? email[0] : "", submit }),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? `${siteName} login kar raha hun step by step — email main bharunga, password secure card se ayega, store kabhi nahi karunga.`
                : `Signing in to ${siteName} step by step — I'll fill the email; the password comes from the secure card and is never stored.`,
            reason: "Named-site login flow; signup is a different plan." };
    }
    // Fill the form on screen (Zain PC 2026-12-15: "the form in
    // front of you says login to Facebook, write the details in
    // it" did nothing). Kelik fills name/email/phone it legitimately
    // has (Settings account or dictated here); password/OTP/card
    // fields are always the user's own step (executor enforces).
    const fillForm = /\b(add|fill|write|type|enter|put|bharo|bhar do|bhar dena|likho|likh do)\b[^.]*\b(form|details?|detail|login box|email box|username box)\b/i.test(text)
        || /\b(login|email|username)\s+(box|field)\b[^.]*\b(add|fill|type|enter|likho|bhar)/i.test(text)
        || /\badd this email\b/i.test(text)
        || /\b(add|fill|type|enter|put|likho)\b[^.]*\bemail\b[^.]*@[\w-]+\./i.test(text) // "add email x@y.com" (Zain PC)
        || /\b(form|details?)\b[^.]*\b(fill|bharo|bhar do|bhar dena|likho|likh do|write|type|enter)\b/i.test(text)
        // "mere chrome pe form fill karo" / "Chrome mein jao aur
        // form bhar do": a Chrome mention plus a fill verb is a
        // form-fill action in that Chrome — never just "open Chrome".
        || /\b(chrome|browser)\b[^.]*\b(form|details?)\b[^.]*\b(fill|bhar|likh)/i.test(text)
        || /\b(form|details?)\b[^.]*\b(chrome|browser)\b[^.]*\b(fill|bhar|likh|karo|kar do)/i.test(text)
        // Zain PC: "type in kelik browser email", "type in
        // facebook email box email" — current-page fill, any order.
        || /\b(type|fill|write|enter|put|likho|bharo)\b[^.]*\b(email|username|login)\b/i.test(text)
        || /\b(email|username)\b[^.]*\b(type|fill|write|enter|likho|bharo|box|field)\b/i.test(text);
    if (fillForm) {
        const details = {};
        const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(request);
        if (email)
            details.email = email[0];
        const phone = /(?:\+?\d[\d -]{8,}\d)/.exec(request.replace(email?.[0] ?? "", ""));
        if (phone)
            details.phone = phone[0].trim();
        const nameM = /\bmy name is\s+([a-z][a-z .'-]{1,40}?)(?:,| and | email| phone|$)/i.exec(request)
            || /\bmera naam\s+([a-z][a-z .'-]{1,40}?)(?:,| hai| email|$)/i.exec(request);
        if (nameM)
            details.name = nameM[1].trim();
        return { kind: "fill-form", request, target: JSON.stringify(details), scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? (/\bchrome\b/i.test(text)
                    ? "Filling the form in Chrome — at the password step a secure card will appear; type there and I will fill the field, never store it."
                    : "Form bhar raha hun — password ke step par secure card khud aa jayega, wahan likhna, main field mein bhar dunga, store kabhi nahi karunga.")
                : (/\bchrome\b/i.test(text)
                    ? "Going to your Chrome and filling the form — at the password step the secure card will appear by itself; type it there and I will fill the field, never stored."
                    : "Filling the form for you — at the password step the secure card will appear by itself; type it there and I will fill the field, never stored."),
            reason: "Fill the visible form fields Kelik has details for; password/OTP/card always the user's step." };
    }
    // Combined open+play/search BEFORE the open-website shortcut:
    // "Open YouTube and play Odnogo song" must run the whole
    // step-by-step play flow, never open-only + false done.
    // "skip ad" / typo "skip add" (Zain PC): click Skip on the
    // playing ad / recover the video — never a web search.
    if (/^(please\s+)?(youtube\s+)?(ye\s+|is\s+)?skip\s+(the\s+)?(ad|ads|add)(\s+(karo|kar do|kardo|please))?[.!?]*$/i.test(text)
        || /^(please\s+)?(youtube\s+)?(ye\s+|is\s+)?ad\s+(ko\s+)?(skip|band|hatao|hata do)(\s+(karo|kar do|kardo))?[.!?]*$/i.test(text)
        || /^skip\s+(karo|kar do|kardo)\s+(ye\s+)?ad[.!?]*$/i.test(text)) {
        return { kind: "mouse", request, target: "skip ad", scope: "pc.mouse", risk: SCOPE_RISK["pc.mouse"],
            summary: isRomanUrdu(request) ? "Ad skip kar raha hun." : "Skipping the ad.",
            reason: "Skip-ad command on the playing video page." };
    }
    const combinedPlay = parseCombinedPlayQuery(request);
    if (combinedPlay) {
        return { kind: "play-song", request, target: combinedPlay,
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? "YouTube khol raha hun, phir search bar mein likh kar best wala click karunga."
                : "Opening YouTube, then I'll type in its search bar and click the best match.",
            reason: "Combined open+play command: full step-by-step play flow, not open-only." };
    }
    // How-to about an action is a question, never the action:
    // "youtube par pasoori chalana kaise hai" must not play.
    if (/\b(kaise|kese|how (do|to|can))\b/i.test(text)
        && /\b(chalana|chalao|play|search|register|account|subscribe|form)\b/i.test(text)
        && !/\b(kholo|open)\b[^.]*\b(aur|and)\b/i.test(text)) {
        return { kind: "question", request, target: request,
            summary: isRomanUrdu(request) ? "Theek hai, is ka jawab dhund kar deta hun." : "Let me look that up for you." };
    }
    // Combined site+action, general (Zain: step-by-step har kaam
    // ke liye, sirf YouTube nahi): open clause + subscribe/click/
    // type-in-search splits into visible steps on that site.
    // Direct navigation only opens the named site; the executor
    // opens it first, then cursor-clicks/types and verifies.
    const combinedSite = parseCombinedSiteAction(request);
    if (combinedSite) {
        return { kind: combinedSite.kind, request, target: combinedSite.target,
            scope: combinedSite.kind === "mouse" ? "pc.mouse" : "browser.use",
            risk: SCOPE_RISK[combinedSite.kind === "mouse" ? "pc.mouse" : "browser.use"],
            summary: isRomanUrdu(request)
                ? "Site khol raha hun, phir step by step mouse se karunga."
                : "Opening the site, then I'll do it step by step with the mouse.",
            reason: "Combined site+action: visible steps, never open-only partial done." };
    }
    // "open chrome and use chatgpt" (Zain PC): Chrome is the
    // destination, ChatGPT is the site — never an app named
    // "Chrome and use chatgpt" sent to the terminal.
    const chromeSite = /^(?:open|launch|start)\s+(?:google\s+)?chrome\s+(?:and\s+)?(?:use|open|go to|kholo)?\s*(chatgpt|claude|canva|vercel|github|gitlab|youtube|gmail|facebook|instagram|tiktok|netflix|spotify web|whatsapp web|google drive|google calendar|google)\b/i.exec(text)
        || /^(?:google\s+)?chrome\s+(?:kholo|khol do|open karo)\s+(?:aur\s+)?(chatgpt|claude|canva|vercel|github|youtube|gmail|facebook|instagram)\b/i.exec(text);
    if (chromeSite) {
        const siteUrls = { chatgpt: "https://chatgpt.com", claude: "https://claude.ai", canva: "https://www.canva.com", vercel: "https://vercel.com", github: "https://github.com", gitlab: "https://gitlab.com", youtube: "https://www.youtube.com", gmail: "https://mail.google.com", facebook: "https://www.facebook.com", instagram: "https://www.instagram.com", tiktok: "https://www.tiktok.com", netflix: "https://www.netflix.com", "spotify web": "https://open.spotify.com", "whatsapp web": "https://web.whatsapp.com", "google drive": "https://drive.google.com", "google calendar": "https://calendar.google.com", google: "https://www.google.com" };
        const site = chromeSite[1].toLowerCase();
        return { kind: "open-website", request, target: siteUrls[site], destination: "chrome",
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: `Opening ${chromeSite[1]} in your Chrome.`,
            reason: "Open Chrome and use a named site: Chrome is destination, site is target." };
    }
    const webService = /^(open|kholo|launch|go to)\s+(google images|google drive|google calendar|vercel|github|gitlab|npm|stack overflow|chatgpt|claude|canva|tiktok|youtube|facebook|instagram|whatsapp web|gmail|geo news|twitter|x|linkedin|netflix|spotify web|google)\b/i.exec(text);
    // A second action after the service ("open youtube and
    // subscribe") is not done by opening alone — let the rules
    // below run that action instead of claiming open = done.
    const webRemainder = webService ? text.slice(webService[0].length) : "";
    const webSecondAction = /\b(and|aur)\b[^.]*\b(play|search|click|find|dhundo|dhund|open|kholo|subscribe|fill|type|add|likho|chalao|lagao|scroll|watch|sign in|log in|register|sign up|form|send|bhejo|bhar)\b/i.test(webRemainder);
    if (webService && !webSecondAction && !/\b(in|on)\s+(youtube|spotify)\b/i.test(text) && !/\b(pc|computer|installed|app on|desktop app)\b/i.test(text)) {
        const urls = { vercel: "https://vercel.com", github: "https://github.com", gitlab: "https://gitlab.com", npm: "https://www.npmjs.com", "stack overflow": "https://stackoverflow.com", chatgpt: "https://chatgpt.com", claude: "https://claude.ai", canva: "https://www.canva.com", tiktok: "https://www.tiktok.com", youtube: "https://www.youtube.com", facebook: "https://www.facebook.com", instagram: "https://www.instagram.com", "whatsapp web": "https://web.whatsapp.com", gmail: "https://mail.google.com", "google drive": "https://drive.google.com", "google calendar": "https://calendar.google.com", "geo news": "https://www.geo.tv", twitter: "https://x.com", x: "https://x.com", linkedin: "https://www.linkedin.com", netflix: "https://www.netflix.com", "spotify web": "https://open.spotify.com", "google images": "https://images.google.com", google: "https://www.google.com" };
        const svcName = webService[2].toLowerCase();
        const googleService = ["gmail", "google drive", "google calendar"].includes(svcName);
        return { kind: "open-website", request, target: urls[svcName],
            ...(googleService ? { destination: "chrome" } : {}),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: googleService
                ? `Opening ${webService[2]} in your Chrome — Google sign-in only works there.`
                : `Opening ${webService[2]} in Kelik Browser.`,
            reason: googleService
                ? "Gmail/Drive/Calendar route to user Chrome (Google blocks embedded sign-in); pairing card if unpaired."
                : "Web service opens in Kelik Browser unless you say PC/installed app." };
    }
    // "type dhoom in search" on a YouTube page: type into the
    // page search box (executor), never a whole-prompt web search.
    const sb = parseSearchBoxCommand(request);
    const typeInSearch = sb && sb.kind === "search-web" ? [request, sb.target]
        : /^type\s+(.+?)\s+in(?:to)?\s+(?:the\s+)?search(?:\s+(?:box|bar))?$/i.exec(request);
    if (typeInSearch) {
        const q = typeInSearch[1].trim();
        return { kind: "search-web", request, target: q, scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request) ? `Search mein ${q} likh raha hun.` : `Typing ${q} in the search box.`,
            reason: "Type into the page search box; executor verifies the box value or searches the same site." };
    }
    // "open in kelik browser" with nothing named: open Kelik
    // Browser and ask what — never a greeting label / fake done.
    if (/^open\s+(?:it\s+|this\s+)?in\s+(?:the\s+|your\s+)?kelik browser$/i.test(text)
        || /^kelik browser\s+(?:kholo|open karo)$/i.test(text)) {
        return { kind: "open-browser", request, target: "https://www.google.com", scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request) ? "Kelik Browser khol raha hun. Us mein kya kholun?" : "Opening Kelik Browser. What should I open in it?",
            reason: "Open Kelik Browser; nothing was named to open yet." };
    }
    if (/^(search\s+(icon|button)\s+((py|pe|par)\s+)?click\s+(karo|kar do)|click\s+(the\s+)?search\s+(icon|button)|search\s+(icon|button)\s+dabao)$/i.test(text)) {
        return { kind: "mouse", request, target: "click search", scope: "pc.mouse", risk: SCOPE_RISK["pc.mouse"],
            summary: isRomanUrdu(request) ? "Search icon par click kar raha hun, phir results load hue ya nahi confirm karunga." : "Clicking the Search icon, then confirming the results loaded.",
            reason: "Search icon click on the current tab; executor clicks Search (or Enter) and verifies results." };
    }
    // Bare "subscribe" / "subscribe karo" on a video page means
    // click the Subscribe button — never a web search for it.
    if (/^subscribe(\s+button)?(\s+(karo|kar do|dabao|click karo))?$/i.test(text)
        || /^subscribe button\s+(click karo|dabao)$/i.test(text)) {
        return { kind: "mouse", request, target: "click subscribe", scope: "pc.mouse", risk: SCOPE_RISK["pc.mouse"],
            summary: isRomanUrdu(request) ? "Subscribe button click kar raha hun." : "Clicking the Subscribe button.",
            reason: "Bare subscribe = click the Subscribe control on this page." };
    }
    // "search youtube" / typo "searh youtube": the service itself,
    // opened directly — not a Google search for the word YouTube.
    // Chrome named around it is only the destination:
    // "chrome mein youtube search karo", "youtube search karo
    // chrome mein", "search youtube in my chrome".
    // "search vercel and open vercel": the goal is opening the
    // named site itself, not reading Google results about it.
    const searchOpen = /^search\s+(vercel|github|gitlab|chatgpt|claude|canva|youtube|facebook|instagram|gmail|tiktok|netflix|linkedin)\s+(?:and|aur)\s+(?:open|kholo)\s+\1\b/i.exec(text);
    if (searchOpen) {
        const urls2 = { vercel: "https://vercel.com", github: "https://github.com", gitlab: "https://gitlab.com", chatgpt: "https://chatgpt.com", claude: "https://claude.ai", canva: "https://www.canva.com", youtube: "https://www.youtube.com", facebook: "https://www.facebook.com", instagram: "https://www.instagram.com", gmail: "https://mail.google.com", tiktok: "https://www.tiktok.com", netflix: "https://www.netflix.com", linkedin: "https://www.linkedin.com" };
        const svc2 = searchOpen[1].toLowerCase();
        return { kind: "open-website", request, target: urls2[svc2],
            ...(/\bchrome\b/i.test(text) ? { destination: "chrome" } : {}),
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: `Opening ${searchOpen[1]} for you.`,
            reason: "Search-and-open a named site: open the site itself." };
    }
    const svcText = text
        .replace(/\b(mere|meri|my)\s+(google\s+)?chrome\s+(pe|par|mein|main|me)\b/gi, " ")
        .replace(/\bchrome\s+(pe|par|mein|main|me)\b/gi, " ")
        .replace(/\b(in|on|inside)\s+(my\s+|the\s+)?(google\s+)?chrome\b/gi, " ")
        .replace(/\s+/g, " ").trim();
    const searchService = /^(?:search|searh|serach|google)\s+(youtube|vercel|github|canva|facebook|instagram|gmail|tiktok|spotify|netflix|linkedin|whatsapp)(?:\s+karo)?$/i.exec(svcText)
        || /^(youtube|vercel|github|canva|facebook|instagram|gmail|tiktok|spotify|netflix|linkedin|whatsapp)\s+search\s+(?:karo|kar do)$/i.exec(svcText)
        // "mere chrome mein youtube kholo" = open YouTube there.
        || /^(google images|youtube|vercel|github|canva|facebook|instagram|gmail|tiktok|spotify|netflix|linkedin|whatsapp|google)\s+(?:kholo|khol do|open karo)$/i.exec(svcText);
    if (searchService) {
        const urls = { youtube: "https://www.youtube.com", vercel: "https://vercel.com", github: "https://github.com", canva: "https://www.canva.com", facebook: "https://www.facebook.com", instagram: "https://www.instagram.com", gmail: "https://mail.google.com", tiktok: "https://www.tiktok.com", spotify: "https://open.spotify.com", netflix: "https://www.netflix.com", linkedin: "https://www.linkedin.com", whatsapp: "https://web.whatsapp.com", "google images": "https://images.google.com", google: "https://www.google.com" };
        const svc = searchService[1].toLowerCase();
        return { kind: "open-website", request, target: urls[svc], scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: `Opening ${searchService[1]} for you.`, reason: "Named service opens directly." };
    }
    // Create/sign up/register + service -> step-by-step
    // registration: open the service's home page, click Sign
    // up, fill safe fields, stop at password/submit approval.
    // Never a direct signup URL.
    const signup = /\b(create|make|sign ?up|register|join|banao|bana do)\b.*\baccount\b/i.test(text)
        || /\b(sign ?up|register)\s+(for|on|to)\b/i.test(text)
        || /\baccount\s+(banao|bana do|create)\b/i.test(text)
        || /\b(facebook|gmail|google|instagram|twitter|linkedin|youtube|tiktok|spotify|netflix|whatsapp)\b[^.]*\b(registration|register|sign ?up)\b/i.test(text)
        || (/\b(register|sign ?up)\b/i.test(text) && /\b(facebook|gmail|google|instagram|twitter|linkedin|youtube|tiktok|spotify|netflix|whatsapp)\b/i.test(text))
        || /\b(registration|register|sign ?up)\b[^.]*\b(facebook|gmail|google|instagram|twitter|linkedin|youtube|tiktok|spotify|netflix|whatsapp)\b/i.test(text);
    if (signup) {
        const services = [
            [/\bfacebook\b/i, "Facebook", "https://www.facebook.com/"],
            [/\b(gmail|google)\b/i, "Gmail", "https://www.google.com/"],
            [/\binstagram\b/i, "Instagram", "https://www.instagram.com/"],
            [/\b(twitter|x)\b/i, "X", "https://x.com/"],
            [/\blinkedin\b/i, "LinkedIn", "https://www.linkedin.com/"],
            [/\byoutube\b/i, "YouTube", "https://www.youtube.com/"],
            [/\btiktok\b/i, "TikTok", "https://www.tiktok.com/"],
            [/\bspotify\b/i, "Spotify", "https://www.spotify.com/"],
            [/\bnetflix\b/i, "Netflix", "https://www.netflix.com/"],
            [/\bwhatsapp\b/i, "WhatsApp", "https://www.whatsapp.com/"],
        ];
        const svc = services.find(([re]) => re.test(text));
        const siteM = /\b([\w-]+\.(?:com|co\.uk|org|net|io|dev))\b/i.exec(text);
        if (svc || siteM) {
            const siteName = svc ? svc[1] : siteM[1];
            const siteUrl = svc ? svc[2] : `https://${siteM[1]}/`;
            return { kind: "register-account", request,
                target: JSON.stringify({ siteName, siteUrl }),
                scope: "browser.use", risk: SCOPE_RISK["browser.use"],
                summary: isRomanUrdu(request)
                    ? `${siteName} khol kar Sign up click kar raha hun, phir form step by step bharunga — password tum khud likhoge.`
                    : `Opening ${siteName} and clicking Sign up, then filling the form step by step — the password stays yours to type.`,
                reason: "Registration step by step from the service home page; password/submit approval is the user's." };
        }
        return { kind: "greeting", request, summary: isRomanUrdu(request)
                ? "Kis service ka account banana hai? Naam bata do, main usi ki website khol kar Sign up click kar dunga — guess nahi karunga."
                : "Which service should the account be for? Tell me the name and I'll open that website and click Sign up — I won't guess." };
    }
    const math = solveMath(request);
    if (math)
        return { kind: "greeting", request, summary: math };
    // Known abbreviation/entity with context (PSL = Pakistan
    // Super League here), answered locally, never a random
    // same-letters web result.
    const ambiguous = ambiguousNameQuestion(request);
    if (ambiguous)
        return { kind: "greeting", request, summary: ambiguous };
    if (personName(request)) {
        return { kind: "question", request, target: request, summary: "Let me check that for you on the internet." };
    }
    const entity = entityAnswer(request);
    if (entity)
        return { kind: "greeting", request, summary: entity };
    // Kelik/coding docs + self-knowledge first (bundled corpus,
    // cited; no-guess + internet question route when not found) —
    // before conversation/internet routing, after who-is/PSL/math.
    const knowledge = knowledgeRoute(request);
    if (knowledge)
        return { kind: knowledge.kind, request, target: knowledge.notFound ? request : undefined, summary: knowledge.summary };
    // Conversation first (feelings/thanks/bye/joke/personal): a
    // natural reply in the user's mix, never "unknown" and never
    // a web search. Commands are excluded inside isConversationTalk.
    if (isConversationTalk(request)) {
        return { kind: "conversation", request, summary: conversationReply(request) };
    }
    // Knowledge question -> internet answer WITH source (kind
    // "question"), not just opening search results. Explicit
    // "search karo/google X" still opens the browser (PC_RULES);
    // asking ("batao", "kya hai", "how do I make…", weather/price/
    // news/score) gets an answer. Personal chat stays conversation.
    const explicitSearch = /^(search|google|find online|look up)\b/i.test(text) || /\b(search karo|google karo)\b/i.test(text);
    const personalChat = /\b(tumhara din|tum kese|tum kaise|your day|how are you|tum kya sochte|what do you think)\b/i.test(text);
    const knowledgeQ = !explicitSearch && !personalChat && (/^(what|who|when|where|why|which|how (do|does|did|can|to|much|many|old|far|long))\b/i.test(text)
        || /\b(kya hai|kya hota|kya hoti|kaun hai|kaun tha|kab hai|kab tha|kahan hai|kyun hai|kis ne|kitna|kitne|kitni|kaise banate|kaise banti|kaise hota|rate kya|qeemat|price of|price today|kitne ka|kitne ki)\b/i.test(text)
        || /\b(mausam|weather|khabren|khabar|news|score|sona|gold price|dollar|petrol price)\b.*\b(batao|kaisa|kesa|hai|today|aaj|latest|rate|price|kitne)\b/i.test(text)
        || /^(latest|aaj ki|aaj ka|today)\b.*\b(news|khabren|mausam|weather|score|rate|price)\b/i.test(text)
        || /\b(tumhe pata hai|pata hai kya|bata sakte ho)\b.*\b(rate|price|qeemat|score|news|mausam|weather|kaun|kya|kab|kahan)\b/i.test(text)
        || /\b(batao|samjhao)\b/i.test(text) && /\b(kya|kaun|kab|kahan|kyun|kaise|kitna|news|score|mausam|weather|rate|price)\b/i.test(text)) && !/\b(kholo|khol kar|chalao|band karo|website banao|click karo|likho|likh do|open chrome|open youtube|use kelik|use you|permissions?|allowed|what can you do|seekha|learned|network|wifi|connected devices?|my pc|computer mein|windows search|taskbar)\b/i.test(text);
    if (knowledgeQ) {
        return { kind: "question", request, target: request, summary: isRomanUrdu(request) ? "Theek hai, internet par search karke jawab deta hun." : "Let me check that for you on the internet." };
    }
    for (const [re, kind, reply] of TALK) {
        if (re.test(text))
            return { kind, request, summary: reply };
    }
    if (/^(yes|yeah|yep|allow|approve|okay|ok|sure|go ahead|do it|no|nope|deny|don'?t|do not|not now)\b/i.test(text)) {
        return { kind: "permission-answer", request, summary: "" };
    }
    // Chrome mentioned in discussion/a question is talk, never
    // an open-Chrome action: "chrome slow hai kya karun", "mere
    // chrome mein history kaise delete karte hain", "i use chrome
    // for work". Only an explicit whole command opens Chrome,
    // and a real other action (play/search/click/fill…) is
    // handled by the rules below with Chrome as destination.
    if (/\bchrome\b/i.test(text)
        && !/\b(open|launch|start|kholo|khol do|close|quit|shut|stop|exit|band|band karo|play|search|click|fill|bhar|chalao|lagao|subscribe|type|likho|scroll|watch|form bhar)\b/i.test(text)) {
        if (/\b(kaise|kese|how|kyun|why|kya|what|kab|when|problem|slow|delete karte|history|setting|settings|update|error|crash|hang)\b/i.test(text) || /\?$/.test(request)) {
            return { kind: "question", request, target: request, summary: isRomanUrdu(request) ? "Theek hai, is ka jawab dhund kar deta hun — Chrome nahi khol raha." : "Let me look that up for you — I'm not opening Chrome." };
        }
        return { kind: "conversation", request, summary: conversationReply(request) };
    }
    const placeQuery = parsePlaceSearchQuery(request);
    if (placeQuery) {
        const asksCity = /\bnear me$/i.test(placeQuery) && !/\bnear me\b/i.test(request);
        return {
            kind: "search-web", request, target: placeQuery, scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            summary: isRomanUrdu(request)
                ? `Theek hai, ${placeQuery} search kar raha hun.${asksCity ? " Kis sheher mein chahiye? Bata do, aur saaf dhund dunga." : ""}`
                : `Searching for ${placeQuery} in Kelik Browser.${asksCity ? " Which city? Tell me and I'll narrow it down." : ""}`,
            reason: "Place/service request: web search, never a song.",
        };
    }
    for (const [re, kind, scope] of PC_RULES) {
        if (re.test(text)) {
            const target = targetOf(kind, request);
            if (kind === "search-web" && !target) {
                return { kind: "greeting", request, summary: isRomanUrdu(request) ? "Kya search karun? Bas naam bata do, browser mein dhund deta hun." : "What should I search for? Tell me the name and I'll look it up in the browser." };
            }
            return {
                kind,
                request,
                summary: kind === "play-song"
                    ? (isRomanUrdu(request)
                        ? "YouTube khol raha hun, phir search bar mein likh kar best wala click karunga."
                        : "Opening YouTube, then I'll type in its search bar and click the best match.")
                    : kind === "search-web"
                        ? (isRomanUrdu(request)
                            ? "Search bar mein likh kar step by step search kar raha hun."
                            : "Typing it into the search bar and searching step by step.")
                        : isRomanUrdu(request) ? "Theek hai, kar raha hun." : "Got it, doing that now.",
                scope,
                risk: SCOPE_RISK[scope],
                target,
                reason: `You asked by voice: "${request}". To do that I need to ${SCOPE_LABEL[scope].toLowerCase()}.`,
            };
        }
    }
    // Conversation guard: follow-ups and feelings are baat-cheet,
    // never "unknown"/noise (Mini can miss short Roman Urdu).
    if (/^(phir kya hua|aur phir|uske baad kya hua|acha phir batao|aur batao( yar)?|hmm acha|sahi keh rahe ho|bilkul theek kaha)$/i.test(text)
        || /\b(thak gaya|bore ho raha|maza nahi aa raha|dil udaas|mood acha nahi|baat karni thi|din kaisa guzra|feel (sad|tired|lonely|bored)|just talk to me)\b/i.test(text)) {
        return { kind: "conversation", request, summary: conversationReply(request) };
    }
    // Knowledge question (Zain: internet se search karke jawab):
    // factual wh-question, not personal chat ("tumhara din kaisa
    // tha" is conversation) and not a command. Kind "question"
    // (not "unknown") so the step log reads honestly and the
    // server web-answers it with a source.
    const personal = /\b(tum|tumhara|tumhari|aap|you|your|kelik)\b/i.test(text);
    const factualQ = /^(what|who|when|where|why|how|which)\b/i.test(text)
        || /\b(kaun|kab|kahan|kyun|kis ne|kitna|kitne|kitni)\b.*\b(tha|thi|hai|hain|hota|hoti|bana|likha|jeeta)\b/i.test(text)
        || /\b(kya hai|kya hota hai|kya hoti hai|rate kya|qeemat kya|score batao|khabren batao|news batao|mausam kesa)\b/i.test(text);
    if (factualQ && !personal && !/\b(kholo|chalao|band karo|banao|likho|click)\b/i.test(text)) {
        return { kind: "question", request, target: request, summary: isRomanUrdu(request) ? "Theek hai, internet par search karke jawab deta hun." : "Let me check that for you on the internet." };
    }
    // Kelik Mini v3 (free/offline) is the default brain for
    // everyday commands: no API key needed. Confident intent ->
    // real plan; unsure -> clarification, never silence.
    const mini = predictKelikIntent(request);
    if (mini.unknown) {
        return { kind: "unknown", request, summary: mini.clarification ?? (isRomanUrdu(request) ? `Ye samajh nahi aaya mujhe — "${request}". Thoda aur saaf bolo ge?` : `I didn't understand that — "${request}". Could you say it a little more clearly?`) };
    }
    // Questions go to web/API answers, never greeting/help.
    const isQuestion = /^(what|who|when|where|why|how|which|is|are|can|could|do|does|did|kya|kab|kahan|kyun|kaun|kitna|kitne)\b/i.test(text) || /\?$/.test(request);
    if (isQuestion && (mini.intent === "greeting_help" || mini.intent === "unknown_noise")) {
        return { kind: "question", request, summary: "Let me check that for you." };
    }
    const miniPlan = planFromMini(request, mini.intent, mini.slots);
    if (miniPlan && !mini.needsClarification)
        return miniPlan;
    if (miniPlan && mini.clarification) {
        return { ...miniPlan, summary: mini.clarification };
    }
    return {
        kind: "unknown",
        request,
        summary: isRomanUrdu(request) ? `Hmm, "${request}" saaf samajh nahi aaya. Thoda aur saaf bata do.` : `Hmm, I didn't quite understand "${request}". Could you say it more clearly?`,
    };
}
/** Read a spoken yes/no (and for how long) from an answer. */
export function parsePermissionAnswer(raw) {
    const text = clean(raw).toLowerCase();
    // Permission is once only: even "always allow" / "yes for this
    // session" grant this single action, and Kelik asks again next
    // time. No standing permission from voice.
    if (/\b(always|every time|from now on|session|this time only)\b/.test(text) && /\b(yes|allow|approve|okay|ok|sure)\b/.test(text)) {
        return { answer: "allow", duration: "once" };
    }
    if (/^(yes|yeah|yep|allow|approve|okay|ok|sure|go ahead|do it|haan|han|ji|theek hai|kar do|karo|allow karo)\b/.test(text)) {
        return { answer: "allow", duration: "once" };
    }
    if (/^(no|nope|deny|don'?t|do not|not now|never|stop|cancel|nahi|nahin|na|mat karo|rehne do|band karo)\b/.test(text)) {
        return { answer: "deny", duration: "once" };
    }
    return null;
}
function cloneSession(session) {
    return { policy: session.policy, pending: session.pending, pendingClarification: session.pendingClarification, taskContext: session.taskContext, approved: [...session.approved], log: [...session.log], learnedCorrections: [...(session.learnedCorrections ?? [])] };
}
function finish(session, heard, reply, plan, extra = {}) {
    session.log.push({ at: Date.now(), heard, reply });
    return { session, reply, plan, needsPermission: false, readyToRun: false, ...extra };
}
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
export const NO_PERMISSION_KINDS = new Set([
    "play-song", "play-game", "open-app", "close-app", "open-website", "open-browser", "search-web", "windows-search",
    "create-website", "edit-website", "read-file", "write-file", "network-devices",
    "mouse", "keyboard", "open-and-type", "fill-form", "facebook-post", "read-page", "pc-terminal",
    "canva-design",
]);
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
export function songNameFollowUp(session, raw, recentTurns = []) {
    const heard = clean(String(raw ?? ""));
    if (!heard || heard.includes("?"))
        return null;
    if (isConversationTalk(heard) || isNegatedCommand(heard) || isHowToQuestion(heard))
        return null;
    // A real command/question of its own is never swallowed as
    // a song name ("open chrome", "kya haal hai", "stop").
    if (/^(stop|cancel|band karo|rehne do|yes|no|haan|nahi|ok|okay)$/i.test(heard))
        return null;
    if (/\b(open|kholo|khol do|search|dhundo|click|dabao|create|banao|bana do|delete|close|band|download|install|type|likho|scroll|subscribe|kya|kyun|kaise|kese|konsa|which|what|how|why|who|when|where)\b/i.test(heard))
        return null;
    const name = heard
        .replace(/^(play|chalao|lagao|sunao)\s+/i, "")
        .replace(/\s+(song|gaana|gana|track)$/i, "")
        .trim();
    if (!name || name.split(/\s+/).length > 6)
        return null;
    if (!/^[\p{L}\p{N}][\p{L}\p{N} '&.-]*$/u.test(name))
        return null;
    const songWords = /\b(song|gaana|gana|track|youtube|playing|pasoori)\b/i;
    const asksSongName = /which song|tell me the song|song name|next song'?s name|konsa (gaana|gana|song)|gaane ka naam|song ka naam/i;
    const ctx = session?.taskContext;
    const lastPlan = ctx?.lastPlan;
    const lastLog = session?.log?.[session.log.length - 1];
    // The question may have come from the model brain, which
    // never touched this session: the chat history is context.
    const turns = Array.isArray(recentTurns) ? recentTurns : [];
    const lastAgent = [...turns].reverse().find((t) => t && t.role !== "user");
    const lastTurn = turns[turns.length - 1];
    const hasSongContext = ctx?.step === "awaiting-song-name" || ctx?.step === "song-context"
        || ((lastPlan?.kind === "play-song"
            || (lastPlan?.kind === "mouse" && /next song/i.test(String(lastPlan.target || ""))))
            && (!lastLog || songWords.test(`${lastLog.heard} ${lastLog.reply}`) || asksSongName.test(lastLog.reply)))
        || Boolean(lastAgent && lastTurn === lastAgent
            && (asksSongName.test(String(lastAgent.text || ""))
                || /\bplaying\b[^.]*\bon youtube\b/i.test(String(lastAgent.text || ""))));
    if (!hasSongContext)
        return null;
    const parsed = parseVoiceIntent(heard);
    if (!["unknown", "conversation", "question", "greeting"].includes(parsed.kind))
        return null;
    return name;
}
export function handleVoiceUtterance(sessionIn, raw, now = Date.now(), recentTurns = []) {
    const session = cloneSession(sessionIn);
    const heard = raw.trim();
    // Local learning: "nahi, mera matlab X" / "no, I meant X"
    // teaches Kelik what the last heard words really meant,
    // then runs X. Servers persist it on this PC only.
    const meant = parseCorrection(heard);
    if (meant) {
        const last = session.log[session.log.length - 1];
        // Learn it in this session immediately: saying the same
        // phrase again later must do the corrected thing, even
        // before/without the host persisting it to Settings.
        if (last)
            session.learnedCorrections = learnCorrection(session.learnedCorrections ?? [], last.heard, meant, now);
        const turn = handleVoiceUtterance(session, meant, now);
        return {
            ...turn,
            reply: `${isRomanUrdu(heard) ? "Samajh gaya — seekh liya hai." : "Got it — I learned that."} ${turn.reply}`,
            ...(last ? { learnedCorrection: { heard: last.heard, meant } } : {}),
        };
    }
    if (session.pendingClarification) {
        const answer = parsePermissionAnswer(heard);
        const pending = session.pendingClarification;
        session.pendingClarification = undefined;
        if (answer?.answer === "allow") {
            const plan = pending.plan;
            session.learnedCorrections = learnCorrection(session.learnedCorrections ?? [], pending.heard, plan.request, now);
            if (!plan.scope || NO_PERMISSION_KINDS.has(plan.kind)) {
                session.approved.push(plan);
                return finish(session, heard, `Okay. ${plan.summary}`, plan, {
                    readyToRun: Boolean(plan.scope),
                    learnedCorrection: { heard: pending.heard, meant: plan.request },
                });
            }
            session.pending = plan;
            return finish(session, heard, `${plan.summary} Say yes to allow this once, or no.`, plan, { needsPermission: true });
        }
        if (answer?.answer === "deny") {
            return finish(session, heard, `Okay, I will not do that. I heard: "${pending.heard}". Say it again slowly, or say help.`, pending.plan);
        }
        // Not yes/no: treat as a fresh command below.
    }
    if (session.pending) {
        const answer = parsePermissionAnswer(heard);
        if (answer)
            return answerVoicePermission(session, answer.answer, answer.duration, now, heard);
        if (/^(open|kholo|continue|yes|ok|okay)$/i.test(heard.trim())) {
            // "open/continue" never approves a risky pending action.
            const plan = session.pending;
            return finish(session, heard, `${plan.summary} Permission chahiye — allow karne ke liye "haan" ya Allow once dabao, warna "nahi".`, plan, { needsPermission: true });
        }
        session.pending = undefined; // new command supersedes stale permission
    }
    // "i see facebook page" after a post task: page is open,
    // continue the SAME post task, never generic-fail.
    if (/^(i see|mujhe dikh raha|page (khula|open) hai|facebook page|haan page)/i.test(heard.trim())
        && session.taskContext?.lastPlan?.kind === "facebook-post") {
        const plan = session.taskContext.lastPlan;
        session.approved.push(plan);
        session.taskContext = { ...session.taskContext, step: "continuing", lastPlan: undefined };
        return finish(session, heard, `Theek hai, wahi post kar raha hun — ${plan.summary}`, plan, { readyToRun: true });
    }
    // Conversation state machine: short follow-ups continue the
    // remembered task — never reset, never scope-refuse.
    const followUp = /^(open|kholo|khol do|yes|yeah|allow|allow once|ok|okay|continue|kar do|karo|go ahead|do it|give (me )?(the )?secure card|secure card( do| dedo)?|card do)$/i.test(heard.trim());
    const awaitingKinds = ["fill-form", "gmail-compose", "register-account", "create-website", "facebook-post"];
    if (followUp && session.taskContext?.lastPlan
        && (/secure card|card do/i.test(heard) || awaitingKinds.includes(session.taskContext.lastPlan.kind)
            || /^awaiting/.test(session.taskContext.step || ""))) {
        const plan = session.taskContext.lastPlan;
        if (/secure card|card do/i.test(heard)) {
            const site = session.taskContext.site || "the site";
            const reply = isRomanUrdu(heard)
                ? `${site} ke liye secure card de raha hun — password yahan likho, chat mein kabhi mat likho. OK dabate hi main wahi kaam aage karunga.`
                : `Here is the secure card for ${site} — type the password there, never in chat. Press OK and I will continue the same task.`;
            return finish(session, heard, reply, { ...plan, summary: reply });
        }
        session.approved.push(plan);
        session.taskContext = { ...session.taskContext, step: "continuing", lastPlan: undefined };
        return finish(session, heard, isRomanUrdu(heard) ? `Theek hai, wahi kaam aage kar raha hun — ${plan.summary}` : `Okay, continuing the same task — ${plan.summary}`, plan, { readyToRun: Boolean(plan.scope) });
    }
    if (/^(give (me )?(the )?secure card|secure card( do| dedo)?|card do)$/i.test(heard.trim())) {
        const reply = "Here is the secure card — type the password there, never in chat. Press OK and I will fill the highlighted field and continue.";
        const plan = { kind: "fill-form", request: heard, target: "{}", scope: "browser.use", summary: reply };
        return finish(session, heard, reply, plan);
    }
    // Bare song name in song context = play it (see
    // songNameFollowUp). Destination carries over from the
    // song already playing (Pasoori was in Zain's Chrome).
    const followUpSong = songNameFollowUp(session, heard, recentTurns);
    if (followUpSong) {
        const prev = session.taskContext?.lastPlan;
        const plan = {
            kind: "play-song", request: heard, target: followUpSong,
            scope: "browser.use", risk: SCOPE_RISK["browser.use"],
            destination: prev?.destination,
            summary: `Playing ${followUpSong} on YouTube${prev?.destination === "chrome" ? " in your Chrome" : ""}.`,
            reason: "Bare song name after a song/change-song context: play that song.",
        };
        session.taskContext = { site: "youtube", task: "play-song", step: "song-context", lastPlan: plan };
        session.approved.push(plan);
        return finish(session, heard, plan.summary, plan, { readyToRun: true });
    }
    if (session.taskContext?.step === "awaiting-website-brief"
        && /^(stop|cancel|band karo|rehne do|open|kholo|play|chalao|search|google|close|band)\b/i.test(heard.trim())) {
        session.taskContext = undefined; // new command escapes brief state
    }
    if (session.taskContext?.step === "awaiting-website-brief") {
        const briefPlan = { kind: "create-website",
            request: `Create a website. Brief from user: ${heard}`,
            target: heard, scope: "files.write",
            summary: isRomanUrdu(heard)
                ? "Shukriya — brief mil gaya, ab website bana raha hun."
                : "Thank you — brief received, building your website now." };
        session.taskContext = { task: "create-website", step: "building", lastPlan: briefPlan };
        session.approved.push(briefPlan);
        return finish(session, heard, briefPlan.summary, briefPlan, { readyToRun: true });
    }
    // Learned corrections change behaviour here: the same phrase
    // the user corrected before is understood as what they meant.
    const plan = parseVoiceIntent(applyLearned(heard, session.learnedCorrections ?? []));
    if (/^I heard:.*Did you mean/i.test(plan.summary) && plan.kind !== "unknown") {
        session.pendingClarification = { plan, heard };
        return finish(session, heard, plan.summary, plan);
    }
    {
        const siteM = /\b(facebook|instagram|gmail|google|youtube|tiktok|linkedin|twitter|netflix|spotify|whatsapp)\b/i.exec(`${heard} ${plan.target || ""}`);
        const emailM = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(heard);
        if (plan.scope || siteM || emailM)
            session.taskContext = {
                site: siteM ? siteM[1].toLowerCase() : session.taskContext?.site,
                account: emailM ? emailM[0] : session.taskContext?.account,
                task: plan.kind,
                // Song playing / change-song: a bare name next turn is
                // the song to play (songNameFollowUp), never a fresh
                // unknown that asks for the name again.
                step: plan.kind === "play-song"
                    || (plan.kind === "mouse" && /next song/i.test(String(plan.target || "")))
                    ? "song-context" : plan.summary,
                lastPlan: plan
            };
    }
    // Create website (Zain): a bare "create a website" must
    // never generic-fail or build an empty starter. Ask brief
    // questions first; the next answer IS the brief, then build.
    if (plan.kind === "create-website") {
        const meaningful = heard.toLowerCase()
            .replace(/\b(create|make|build|design|develop|banao|bana do|website|web site|site|page|for me|please|a|an|the|my|meri|mere|ek|mujhe|chahiye)\b/g, " ")
            .replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2);
        const detailed = heard.length > 90 || meaningful.length >= 4;
        if (!detailed) {
            const reply = isRomanUrdu(heard)
                ? "Zaroor bana deta hun, Studio nahi khulega — details yahin chat mein do: 1) Business ya website ka naam kya hai? 2) Kis cheez ki website hai — maslan driving school, salon, shop? 3) Kya kya chahiye — prices, booking, contact form? 4) Koi rang ya phone number jo site par aye? Ek hi message mein bata do, phir main bana kar details yahin dunga."
                : "Of course — no Studio will open; give me the details here in chat: 1) What is the business or website name? 2) What is it for — for example a driving school, salon or shop? 3) What should it include — prices, booking, a contact form? 4) Any colours, or a phone number to show? Answer in one message and I will build it and report the details here.";
            session.taskContext = { task: "create-website", step: "awaiting-website-brief", lastPlan: plan };
            // Chat-only question plan: NOT readyToRun, so nothing
            // executes and no Studio/browser opens. The next answer
            // is the brief and builds (see awaiting-website-brief).
            const chatPlan = { ...plan, target: "__brief_chat__", summary: reply };
            return finish(session, heard, reply, chatPlan);
        }
    }
    if (plan.kind === "list-permissions") {
        const grants = activeGrants(session.policy, now);
        const reply = grants.length === 0
            ? "You have not allowed me to use your PC yet. I will ask before every PC action."
            : `You have allowed: ${grants.map((g) => `${SCOPE_LABEL[g.scope]} (${g.duration}${g.target ? `, only ${g.target}` : ""})`).join("; ")}. Say revoke all permissions to remove them.`;
        return finish(session, heard, reply, { ...plan, summary: reply });
    }
    if (plan.kind === "revoke-permissions") {
        for (const g of activeGrants(session.policy, now))
            session.policy = revokePermission(session.policy, g.id, now);
        session.pending = undefined;
        return finish(session, heard, plan.summary, plan);
    }
    if (plan.kind === "stop") {
        session.pending = undefined;
        session.taskContext = undefined;
    }
    // Scope lock: PC-app/file/shell commands get the honest
    // next-update reply immediately — no permission card for
    // something this version will not run, nothing executed.
    const scopeBlocked = pcScopeBlockedReply(plan);
    if (scopeBlocked)
        return finish(session, heard, scopeBlocked, { ...plan, summary: scopeBlocked });
    if (!plan.scope)
        return finish(session, heard, plan.summary, plan);
    if (NO_PERMISSION_KINDS.has(plan.kind)) {
        session.approved.push(plan);
        return finish(session, heard, plan.summary, plan, { readyToRun: true });
    }
    const { policy, decision } = requestPermission(session.policy, { scope: plan.scope, reason: plan.reason ?? plan.summary, target: plan.target, taskId: "voice" }, now);
    session.policy = policy;
    // Payments are critical: an earlier/standing grant never
    // auto-allows them. Every payment command shows the
    // permission card deterministically (a prior explicit deny
    // still blocks, below). The executor also refuses to make
    // payments itself, so allow-once never moves money silently.
    if (decision.decision === "allowed" && plan.kind !== "make-payment") {
        if (decision.grantId)
            session.policy = consumeGrant(session.policy, decision.grantId, now);
        session.approved.push(plan);
        return finish(session, heard, `Okay. ${plan.summary} You already allowed this, so I will do it now.`, plan, { decision, readyToRun: true });
    }
    if (decision.decision === "denied") {
        return finish(session, heard, `I cannot do that. ${decision.prompt}`, plan, { decision });
    }
    session.pending = plan;
    const reply = `${plan.summary} Before I use your PC, I need your permission. ${SCOPE_LABEL[plan.scope]}${plan.target ? `, only for ${plan.target}` : ""}. Say yes to allow this once only, or no. Kelik asks again next time.`;
    return finish(session, heard, reply, plan, { decision, needsPermission: true });
}
/** Resolve the pending permission question (voice or button). */
export function answerVoicePermission(sessionIn, answer, duration = "once", now = Date.now(), heard = answer === "allow" ? "yes" : "no") {
    const session = cloneSession(sessionIn);
    const plan = session.pending;
    if (!plan || !plan.scope) {
        const idle = { kind: "status", request: heard, summary: "There is nothing waiting for permission." };
        return finish(session, heard, idle.summary, idle);
    }
    session.pending = undefined;
    if (answer === "deny") {
        // No means no: denial blocks this scope, repeats included.
        session.policy = denyPermission(session.policy, plan.scope, now);
        if (session.taskContext?.lastPlan === plan)
            session.taskContext = undefined;
        return finish(session, heard, `Okay, I will not do that. I have not touched your PC.`, plan);
    }
    // Once only, whatever duration was asked for.
    const granted = grantPermission(session.policy, plan.scope, { duration: "once", target: plan.target, taskId: "voice", now });
    // Spend the once grant immediately: the approved action runs
    // now, and the next action asks permission again.
    session.policy = consumeGrant(granted.policy, granted.grant.id, now);
    session.approved.push(plan);
    void duration;
    return finish(session, heard, `Thank you. Allowed this once only. ${plan.summary} I will do it now, and ask again next time.`, plan, { readyToRun: true });
}
/** The permission card text for the pending action, if any. */
export function pendingPermissionCard(session) {
    const plan = session.pending;
    if (!plan || !plan.scope)
        return null;
    return permissionPrompt({ scope: plan.scope, reason: plan.reason ?? plan.summary, target: plan.target, taskId: "voice" });
}
/**
 * The voice interface page: one microphone button, English speech
 * in and out, transcript, typed fallback, and a permission card
 * with Allow once / Deny only — permission is once only, Kelik asks again next time. It talks to the
 * local Kelik server (`POST /api/voice`); opened as a plain file it
 * still listens and speaks, and says plainly that PC actions need
 * the local Kelik app running.
 */
export function voiceInterfaceHtml(version = "") {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kelik Voice${version ? ` ${version}` : ""}</title>
<style>
  *{box-sizing:border-box} body{margin:0;flex:none;font-family:ui-rounded,system-ui,-apple-system,"Segoe UI",sans-serif;background:#fff6ea;color:#17352b;height:100vh;overflow-y:auto;display:flex;flex-direction:column;align-items:center;padding:24px 16px 96px}
  h1{font-size:28px;margin:8px 0 4px} .sub{color:#6f7d72;margin:0 0 24px;text-align:center}
  #mic{width:52px;height:52px;flex:0 0 52px;padding:0;border-radius:50%;border:0;background:#ff7a59;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(255,122,89,.35)}
  #mic svg{width:26px;height:26px;display:block} #mic:focus-visible{outline:3px solid #e85d3d;outline-offset:3px} #mic.listening svg{transform:rotate(135deg)} #mic.listening{background:#d92d20;box-shadow:0 4px 14px rgba(217,45,32,.4)} #micLabel{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  /* Thinking/working status: compact ticker fixed at the
     bottom, just above the message bar — never in the hero. */
  #status{pointer-events:none;position:fixed;left:16px;right:calc(var(--kelik-panel-w,0px) + 16px);bottom:74px;z-index:21;margin:0 auto;max-width:560px;padding:7px 14px;border-radius:999px;background:rgba(23,53,43,.92);color:#fff6ea;font-size:13.5px;font-weight:600;min-height:0;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 6px 20px rgba(23,53,43,.28)}
  #stepLog{pointer-events:none;position:fixed;left:16px;right:calc(var(--kelik-panel-w,0px) + 16px);bottom:112px;z-index:21;margin:0 auto;max-width:560px;padding:6px 14px;border-radius:999px;background:rgba(255,253,248,.95);border:1px solid #f0ddc2;color:#52665a;font-size:12.5px;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 4px 14px rgba(23,53,43,.16)}
  #stateLine{display:none}
  #stopTaskStack{display:none;position:fixed;right:calc(var(--kelik-panel-w,0px) + 16px);bottom:150px;z-index:22;flex-direction:column;gap:8px;align-items:flex-end}.stopTaskBtn{padding:9px 16px;border-radius:999px;border:0;background:#c2410c;color:#fff;font-weight:700;font-size:13.5px;cursor:pointer;box-shadow:0 6px 20px rgba(194,65,12,.4);max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  @media(min-width:900px){body.sidebar-open #status,body.sidebar-open #stepLog{left:336px}}
  #heard{color:#6f7d72;min-height:22px;text-align:center}
  #card,#secureCard{display:none;position:fixed;left:16px;right:auto;width:min(420px,calc(100vw - var(--kelik-panel-w,0px) - 32px));bottom:76px;z-index:30;margin:0;box-shadow:0 18px 50px rgba(0,0,0,.55);background:#fffdf8;border:1px solid #f0ddc2;border-radius:16px;padding:14px 16px;max-width:560px;max-height:calc(100vh - 96px);overflow-y:auto}
  body.card-open{padding-bottom:360px} body.card-open #log{margin-bottom:340px} .bubble{scroll-margin-bottom:380px} @media(max-width:480px){#card,#secureCard{left:8px;width:calc(100vw - var(--kelik-panel-w,0px) - 16px);bottom:68px;padding:12px}body.card-open{padding-bottom:380px}}
  #card h2{margin:0 0 8px;font-size:19px} #card p{white-space:pre-line;color:#52665a;margin:0 0 14px}
  .row{display:flex;gap:10px;flex-wrap:wrap} button.act{flex:1;min-width:110px;padding:13px;border-radius:12px;border:0;font-size:15px;font-weight:600;cursor:pointer;background:#ff7a59;color:#fff}
  button.act.alt{background:#ffedd6;color:#17352b} button.act.deny{background:#c2410c}
  .termPanel{align-self:flex-start;width:min(560px,100%);background:#12261e;color:#d8f3e3;border:1px solid #2b4a3c;border-radius:12px;overflow:hidden;font-size:13px}
  .termPanel summary{cursor:pointer;padding:9px 12px;font-weight:700;display:flex;gap:8px;align-items:center;list-style:none}
  .termPanel summary::-webkit-details-marker{display:none}
  .termPanel .termState{margin-left:auto;font-size:11px;padding:2px 8px;border-radius:999px;background:#2b4a3c}
  .termPanel .termState.running{background:#b45309;color:#fff}
  .termPanel .termState.done{background:#15803d;color:#fff}
  .termPanel .termState.failed{background:#b91c1c;color:#fff}
  .termPanel pre{margin:0;padding:10px 12px;background:#0b1a13;color:#a7f3c9;font-family:ui-monospace,Consolas,monospace;font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto}
  #log{width:100%;max-width:560px;flex:none;margin-top:18px;margin-bottom:24px;padding-bottom:110px;display:flex;flex-direction:column;gap:8px}
  /* Chat bubbles: Kelik (agent) left, user right — Zain 2026-12-15 */
  .bubble{max-width:82%;padding:10px 14px 11px;border-radius:18px;line-height:1.45;font-size:15.5px;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 2px 8px rgba(0,0,0,.25)}
  .bubble .who{display:block;font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;opacity:.72;margin-bottom:3px}
  .bubble.agent{align-self:flex-start;background:#fffdf8;border:1px solid #f0ddc2;color:#17352b;border-bottom-left-radius:6px}
  .bubble.agent .who{color:#e85d3d}
  .bubble.user{align-self:flex-end;background:#17352b;color:#fff6ea;border-bottom-right-radius:6px}
  @media (max-width:480px){.bubble{max-width:88%}}
  .pointWrap{position:relative;display:block;max-width:420px;margin:4px 0 6px}.pointWrap img{display:block;width:100%;border-radius:12px}.pointCursor{position:absolute;width:34px;height:34px;pointer-events:none;transition:left 1.1s ease,top 1.1s ease;filter:drop-shadow(0 2px 4px rgba(0,0,0,.45))}.bubble img.attached{display:block;max-width:min(320px,100%);max-height:320px;object-fit:contain;width:auto;height:auto;border-radius:12px;margin:4px 0 6px;cursor:zoom-in}
  .bubble .fileChip{display:block;margin:2px 0 6px;padding:8px 10px;border:1px solid var(--line,#333);border-radius:10px}.bubble .dl{display:inline-block;margin:2px 0 6px;font-size:12.5px;font-weight:700;color:#c2410c}.bubble.user .dl{color:#ffd9a8}.bubble .attachedName{display:block;font-size:12px;line-height:1.3;opacity:.75;margin:0 0 4px;overflow-wrap:anywhere}
.bubble .md{white-space:normal}.bubble .md h1,.bubble .md h2,.bubble .md h3,.bubble .md h4{margin:.45em 0 .25em;line-height:1.25}.bubble .md h1{font-size:1.35em}.bubble .md h2{font-size:1.22em}.bubble .md h3{font-size:1.1em}.bubble .md p{margin:.35em 0}.bubble .md ul,.bubble .md ol{margin:.35em 0;padding-left:1.35em}.bubble .md li{margin:.18em 0}.bubble .md a{color:#c2410c;text-decoration:underline;overflow-wrap:anywhere}.bubble.user .md a{color:#ffd9a8}.bubble .md code{font-family:ui-monospace,Consolas,monospace;font-size:.92em;background:rgba(23,53,43,.1);padding:.08em .32em;border-radius:5px}.bubble .md pre{background:#17352b;color:#fff6ea;padding:10px;border-radius:10px;overflow:auto;white-space:pre}.bubble .md pre code{background:none;padding:0;color:inherit}.bubble .md blockquote{margin:.4em 0;padding-left:.8em;border-left:3px solid #ff7a59;opacity:.9}.bubble .md hr{border:0;border-top:1px solid rgba(23,53,43,.25);margin:.6em 0}.bubble .md .tableWrap{overflow-x:auto;margin:.45em 0}.bubble .md table{border-collapse:collapse;min-width:100%}.bubble .md th,.bubble .md td{border:1px solid rgba(23,53,43,.25);padding:5px 8px;text-align:left;vertical-align:top}.bubble .md th{background:rgba(255,122,89,.16)}
  #attachPreview{pointer-events:none;display:none;position:fixed;left:0;right:0;bottom:76px;z-index:19;padding:0 16px}
  #attachPreview .chip{pointer-events:auto;display:flex;flex-direction:column;gap:6px;align-items:flex-start;width:fit-content;max-width:min(360px,100%);margin:0 auto;background:#fffdf8;border:1px solid #f0ddc2;border-radius:14px;padding:10px;text-align:left;box-shadow:0 14px 40px rgba(23,53,43,.25)}
  #attachPreview img{width:auto;height:auto;max-width:min(320px,100%);max-height:min(320px,50vh);object-fit:contain;border-radius:10px;display:block;cursor:zoom-in}
  #attachPreview .attachMeta{display:flex;gap:8px;align-items:center;width:100%;min-width:0}
  #attachPreview .fname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:#52665a}
  #imageLightbox{display:none;position:fixed;inset:0;z-index:80;background:rgba(10,25,19,.88);align-items:center;justify-content:center;padding:24px;cursor:zoom-out}
  #imageLightbox img{display:block;max-width:100%;max-height:100%;object-fit:contain;border-radius:12px}
  #imageLightboxClose{position:absolute;top:16px;right:16px;width:40px;height:40px;border-radius:50%;border:0;background:#fffdf8;color:#17352b;font-size:20px;cursor:pointer;line-height:1}
  #attachRemove{flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:0;background:#c2410c;color:#fff;font-size:17px;cursor:pointer;line-height:1}
  #attachBtn{flex:0 0 52px;width:52px;height:52px;padding:0;border-radius:50%;border:1px solid #f0ddc2;background:#fffdf8;color:#e85d3d;cursor:pointer;display:flex;align-items:center;justify-content:center}
  #attachBtn svg{width:24px;height:24px;display:block}
  #attachBtn:focus-visible{outline:3px solid #e85d3d;outline-offset:3px}
  form{position:fixed;left:0;right:var(--kelik-panel-w,0px);bottom:0;z-index:20;display:flex;gap:10px;align-items:center;padding:12px 16px;background:rgba(255,246,234,.97);border-top:1px solid #f0ddc2} form input{min-width:0}
  input{flex:1;padding:13px;border-radius:12px;border:1px solid #f0ddc2;background:#fff6ea;color:#17352b;font-size:16px}
  form button{padding:13px 20px;border-radius:999px;border:0;background:#17352b;color:#fff;font-weight:600;cursor:pointer}
  /* Mobile message bar: compact 44px icon buttons, input keeps room */
  #typeForm{gap:6px;padding:10px}
  #typeForm button{flex:0 0 auto;min-height:44px;padding:10px 12px}
  #mic,#attachBtn{width:44px;height:44px;padding:0;display:flex;align-items:center;justify-content:center}
  #mic svg,#attachBtn svg{width:22px;height:22px;flex:0 0 auto}
  #micLabel{display:none}
  #typeBox{flex:1 1 auto;min-width:72px}
  @media(max-width:480px){#typeForm{gap:5px;padding:8px}#typeForm button[type=submit]{padding:10px 12px}}
  .hint{color:#6f7d72;font-size:13px;margin-top:16px;text-align:center;max-width:560px}
  .topbar{width:100%;max-width:560px;display:flex;justify-content:flex-end}
  #sidebarSettings{display:flex;align-items:center;gap:10px;margin-top:16px;padding:12px;border-top:1px solid #f0ddc2;color:#17352b;font-weight:700;text-decoration:none;border-radius:0 0 12px 12px}
  #sidebarSettings svg{width:22px;height:22px;color:#e85d3d}
  #sidebarRobot{display:flex;align-items:center;gap:10px;padding:12px;color:#17352b;font-weight:700;text-decoration:none}
  #engineLine{color:#e85d3d;font-size:14px;font-weight:600;text-align:center;margin:0 0 14px;max-width:560px}
  #testMic,#testMouse,#openBrowser,#testVoice{margin-top:14px;padding:11px 18px;border-radius:12px;border:1px solid #f0ddc2;background:#fffdf8;color:#17352b;font-weight:600;cursor:pointer}
  #levelWrap{display:none;width:100%;max-width:560px;height:14px;background:#fffdf8;border-radius:8px;overflow:hidden;margin-top:10px}
  #levelBar{height:100%;width:0%;background:#ff7a59;transition:width .08s}

  /* Kelik mascot — Option C headphones, Zain final pick 2026-12-15 */
  #mascot{width:min(228px,62vw);height:auto;aspect-ratio:1;margin:2px auto 0;display:block;flex:0 0 auto}
  .card-mascot{width:92px;height:92px;flex:0 0 auto;display:block}
  .card-mascot .rings,.card-mascot .think-dots,.card-mascot .mouth-bars{opacity:0}
  .card-head{display:flex;gap:14px;align-items:center;margin-bottom:8px}.card-head h2{margin:0}
  #mascot .bob{animation:kBob 3.2s ease-in-out infinite;transform-origin:100px 110px}
  #mascot .eye{transform-origin:center;transform-box:fill-box;animation:kBlink 4.6s infinite}
  #mascot .mouth-bars{opacity:0} #mascot .smile{opacity:1} #mascot .think-dots{opacity:0} #mascot .rings{opacity:0}
  #mascot .ant-ball{fill:#ff7a59}
  #mascot[data-state="listening"] .rings{opacity:1}
  #mascot[data-state="listening"] .ring{transform-origin:100px 100px;animation:kRing 1.6s ease-out infinite}
  #mascot[data-state="listening"] .ring2{animation-delay:.55s}
  #mascot[data-state="listening"] .ant-ball{animation:kPulse 1s ease-in-out infinite}
  #mascot[data-state="thinking"] .think-dots{opacity:1}
  #mascot[data-state="thinking"] .tdot{animation:kThink 1.1s ease-in-out infinite}
  #mascot[data-state="thinking"] .tdot2{animation-delay:.18s} #mascot[data-state="thinking"] .tdot3{animation-delay:.36s}
  #mascot[data-state="thinking"] .ant-ball{fill:#ffb020}
  #mascot[data-state="thinking"] .eyes{transform:translateY(-4px)}
  #mascot[data-state="speaking"] .smile{opacity:0} #mascot[data-state="speaking"] .mouth-bars{opacity:1}
  #mascot[data-state="speaking"] .bar{transform-origin:center;transform-box:fill-box;animation:kSpeak .55s ease-in-out infinite}
  #mascot[data-state="speaking"] .bar2{animation-delay:.12s} #mascot[data-state="speaking"] .bar3{animation-delay:.24s} #mascot[data-state="speaking"] .bar4{animation-delay:.36s}
  #mascot[data-state="speaking"] .bob{animation:kNod .8s ease-in-out infinite}
  @keyframes kBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
  @keyframes kNod{0%,100%{transform:translateY(0) rotate(-1deg)}50%{transform:translateY(-3px) rotate(1deg)}}
  @keyframes kBlink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.12)}}
  @keyframes kRing{0%{transform:scale(.82);opacity:.75}100%{transform:scale(1.12);opacity:0}}
  @keyframes kPulse{0%,100%{opacity:1}50%{opacity:.35}}
  @keyframes kThink{0%,100%{transform:translateY(0);opacity:.45}50%{transform:translateY(-5px);opacity:1}}
  @keyframes kSpeak{0%,100%{transform:scaleY(.45)}50%{transform:scaleY(1.15)}}
  /* Emotions (Zain): mascot face follows the user's mood */
  #mascot[data-mood="happy"] .bob,#mascot[data-mood="excited"] .bob{animation:kNod .7s ease-in-out infinite}
  #mascot[data-mood="excited"] .ant-ball{fill:#ffb020}
  #mascot[data-mood="sad"] .bob{animation:kBob 5s ease-in-out infinite}
  #mascot[data-mood="sad"] .eyes{transform:translateY(3px)}
  #mascot[data-mood="sad"] .smile{transform:translateY(3px) scaleY(-.55);transform-origin:100px 136px}
  #mascot[data-mood="tired"] .eye{animation-duration:2.2s}
  #mascot[data-mood="stressed"] .ant-ball{fill:#ffb020}
  @media (prefers-reduced-motion:reduce){#mascot *{animation:none!important}}

  /* Chat history sidebar — hamburger opens it (Zain 2026-12-15) */
  #chatsBtn{width:44px;height:44px;padding:0;border-radius:12px;border:1px solid #f0ddc2;background:#fffdf8;color:#e85d3d;cursor:pointer;display:flex;align-items:center;justify-content:center}
  #chatsBtn svg{width:24px;height:24px;display:block}
  #chatsBtn:focus-visible{outline:3px solid #e85d3d;outline-offset:2px}
  #chatSidebar{position:fixed;top:0;left:0;bottom:0;width:min(320px,86vw);z-index:70;background:#ffedd6;border-right:1px solid #f0ddc2;padding:16px 14px;text-align:left;transform:translateX(-105%);transition:transform .25s ease;overflow-y:auto;box-shadow:18px 0 50px rgba(0,0,0,.45)}
  body.sidebar-open #chatSidebar{transform:translateX(0)}
  #sidebarScrim{display:none;position:fixed;inset:0;z-index:65;background:rgba(23,53,43,.45)}
  body.sidebar-open #sidebarScrim{display:block}
  #chatSidebar h2{font-size:18px;margin:0}
  #chatSidebar .side-note{color:#6f7d72;font-size:13px;margin:6px 0 12px}
  #newChat{width:100%;padding:12px;border-radius:12px;border:0;background:#ff7a59;color:#fff;font-weight:700;cursor:pointer;margin-bottom:10px}
  #closeSidebar{width:38px;height:38px;border-radius:10px;border:1px solid #f0ddc2;background:#fffdf8;color:#17352b;font-size:18px;cursor:pointer;line-height:1}
  .chat-row{display:flex;gap:6px;align-items:center;padding:4px;border-radius:12px}
  .chat-row.current{background:#ffedd6;outline:1px solid #ff7a59}
  .chat-open{flex:1;min-width:0;text-align:left;background:none;border:0;color:#17352b;cursor:pointer;font-size:15px;padding:9px 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:9px}
  .chat-row.current .chat-open{color:#e85d3d;font-weight:700}
  .chat-del{flex:0 0 auto;background:#c2410c;border:0;color:#fff;border-radius:8px;padding:7px 10px;cursor:pointer}
  @media (min-width:900px){
    body{transition:padding-left .25s ease}
    body.sidebar-open{padding-left:336px}
    body.sidebar-open #sidebarScrim{display:none}
    body.sidebar-open form{left:320px}
    form{transition:left .25s ease}
  }
  @media (prefers-reduced-motion:reduce){#chatSidebar,body,form{transition:none}}
  .paintCard{align-self:stretch;width:100%;max-width:560px;background:#fffdf8;border:1px solid #f0ddc2;border-radius:18px;padding:12px;box-shadow:0 2px 8px rgba(0,0,0,.18)}
  .paintHead{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
  .paintTitle{flex:1;min-width:140px;font-weight:700;color:#17352b;text-align:left}
  .paintBtn{padding:9px 14px;border-radius:999px;border:0;background:#17352b;color:#fff;font-weight:700;cursor:pointer}
  .paintBtn.alt{background:#ffedd6;color:#17352b}.paintBtn.paintStop{background:#c2410c}
  .paintBtn:disabled{opacity:.45;cursor:default}
  .paintWrap{position:relative;width:100%;aspect-ratio:8/5;border-radius:12px;overflow:hidden;background:#fdf6ec}
  .paintCanvas{display:block;width:100%;height:100%}
  .paintBrush{position:absolute;width:34px;height:34px;margin:-2px 0 0 -3px;pointer-events:none;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4));z-index:2}

  /* Design D dark (Zain approved 2026-12-17): black, dark cards, white user bubble, pill composer, no chips */
  body{background:#000;color:#f5f5f5;padding:14px 14px 150px}
  h1,.sub,#engineLine,.hint{display:none}
  .topbar{max-width:760px;display:grid;grid-template-columns:1fr auto 1fr;align-items:start;margin:0 auto}
  .topbar>#chatsBtn{justify-self:start}.topbar .topActions{justify-self:end}
  #chatsBtn,#callTopBtn,#giftBtn{width:52px;height:52px;border-radius:50%;border:0;background:#26262a;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
  #chatsBtn svg,#callTopBtn svg,#giftBtn svg{width:24px;height:24px}
  .topActions{display:flex;gap:10px}
  #kelikPill{background:#26262a;border-radius:26px;padding:34px 34px 14px;text-align:center;margin-top:48px;position:relative;min-width:190px}
  #kelikPill .pillName{font-size:21px;font-weight:800;color:#fff}
  #kelikPill .pillState{color:#a8a8ad;font-size:14px;margin-top:2px}
  #mascot{width:84px;height:84px;border-radius:50%;background:#26262a;position:absolute;left:50%;top:-42px;transform:translateX(-50%);margin:0;padding:14px;box-sizing:border-box}
  #brainLine{color:#a8a8ad!important;margin-top:12px}
  #modelBar{max-width:760px;margin:14px auto 0;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;text-align:center}
  #loyalHeading{display:block;text-decoration:none;color:#7dd3a8;background:#1d1d20;border:1px solid #2a2a2c;border-radius:999px;padding:10px 18px;cursor:pointer}
  #loyalHeading h2{font-size:16px;margin:0;font-weight:800;color:#7dd3a8}
  #loyalHeading span{font-size:12px;color:#a8a8ad}
  #loyalHeading:hover{border-color:#22c55e}
  body.light #loyalHeading{background:#fffdf8;border-color:#f0ddc2}
  body.light #loyalHeading h2{color:#0b6b4f}
  #chatModelWrap{display:flex;gap:8px;align-items:center;color:#a8a8ad;font-size:14px;font-weight:700}
  #chatModelSelect{background:#26262a;color:#fff;border:1px solid #3a3a3e;border-radius:999px;padding:10px 14px;font-size:14px;font-weight:700;cursor:pointer;max-width:100%}
  body.light #chatModelSelect{background:#fffdf8;color:#17352b;border-color:#f0ddc2}
  #log{max-width:760px}
  .bubble{border-radius:26px;padding:16px 18px;font-size:16px;box-shadow:none}
  .bubble.agent{align-self:stretch;max-width:100%;background:#1d1d20;border:0;color:#f5f5f5;border-bottom-left-radius:26px}
  .bubble.agent .who{display:none}
  .bubble.user{background:#fff;color:#111;border-bottom-right-radius:26px;max-width:82%}
  .bubble .md a{color:#7dd3a8}.bubble.user .md a{color:#0b6b4f}
  .bubble .md code{background:rgba(255,255,255,.12)} .bubble.user .md code{background:rgba(0,0,0,.08)}
  .bubble .md pre{background:#000;color:#d8f3e3}
  .bubble .optBtn{display:block;width:100%;text-align:left;margin-top:10px;padding:15px 16px;border-radius:16px;border:1.5px dashed #55555c;background:transparent;color:#f5f5f5;font-size:16px;cursor:pointer}
  .bubble .optBtn:active{background:#26262a}
  #status{background:#26262a;color:#fff;bottom:132px}
  #stepLog{background:#1d1d20;border-color:#333;color:#c9c9ce;bottom:170px}
  #card,#secureCard{background:#1d1d20;border-color:#333;color:#f5f5f5}
  #card p,#secureCard p{color:#c9c9ce!important}
  button.act{background:#fff;color:#111} button.act.alt{background:#ffedd6;color:#17352b} button.act.deny{background:#3a3a3e;color:#fff}
  .paintCard{background:#1d1d20;border-color:#333}.paintTitle{color:#f5f5f5}.paintBtn{background:#fff;color:#111}.paintBtn.alt{background:#26262a;color:#fff}
  #attachPreview .chip{background:#1d1d20;border-color:#333}#attachPreview .fname{color:#c9c9ce}
  form{background:#000;border-top:0;padding:10px 14px 66px}
  #typeForm{background:#000}
  #typeForm .composerPill{display:flex;gap:6px;align-items:center;background:#26262a;border-radius:999px;padding:6px;width:100%;max-width:760px;margin:0 auto}
  #typeBox{background:transparent;border:0;color:#fff;font-size:16px;padding:10px 6px;outline:none}
  #typeBox::placeholder{color:#8e8e93}
  #attachBtn{background:transparent;border:0;color:#fff;width:44px;height:44px}
  #mic{background:transparent;color:#fff;box-shadow:none;width:44px;height:44px}
  #mic.listening{background:#d92d20}
  #typeForm button[type=submit]{background:#fff;color:#111;border-radius:999px;padding:10px 16px}
  #bottomNav{position:fixed;left:0;right:var(--kelik-panel-w,0px);bottom:0;z-index:21;display:flex;justify-content:space-around;align-items:center;background:#000;padding:8px 10px 14px}
  #bottomNav button{background:none;border:0;color:#c9c9ce;cursor:pointer;padding:8px 14px;border-radius:14px}
  #bottomNav button.active{color:#fff}
  #bottomNav svg{width:26px;height:26px;display:block}
  @media(min-width:900px){#bottomNav{display:none}form{padding-bottom:16px}body{padding-bottom:110px}#status{bottom:84px}#stepLog{bottom:122px}body.sidebar-open #bottomNav{left:320px}}
  /* Sidebar Design D */
  #chatSidebar{background:#000;border-right:1px solid #26262a;color:#f5f5f5;width:min(330px,88vw)}
  #chatSidebar h2{font-size:30px;color:#fff}
  #chatSidebar .side-note{color:#8e8e93}
  .sideLabel{color:#8e8e93;font-size:12px;font-weight:700;letter-spacing:.08em;margin:20px 4px 8px;text-transform:uppercase}
  .sideTab{display:flex;align-items:center;gap:14px;width:100%;padding:13px 14px;border:0;border-radius:14px;background:none;color:#f5f5f5;font-size:17px;cursor:pointer;text-align:left;text-decoration:none}
  .sideTab svg{width:24px;height:24px;flex:0 0 auto}
  .sideTab.active{background:#26262a;font-weight:700}
  .sideTab:active{background:#26262a}
  #newChat{background:#26262a;color:#fff;border-radius:14px}
  #closeSidebar{background:#26262a;border:0;color:#fff;border-radius:50%}
  .chat-open{color:#e8e8ea}.chat-row.current{background:#26262a;outline:0}.chat-row.current .chat-open{color:#fff}
  #sidebarSettings,#sidebarRobot{color:#f5f5f5;border-top:0;padding:13px 14px}
  #sidebarSettings svg{color:#fff}
  .sideFoot{display:flex;gap:10px;align-items:center;margin-top:18px}
  .sideFoot .footBtn{width:52px;height:52px;border-radius:50%;border:0;background:#26262a;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;flex:0 0 auto;text-decoration:none}
  .sideFoot .footBtn svg{width:24px;height:24px}
  #chatSearch{flex:1;min-width:0;background:#26262a;border:0;border-radius:999px;color:#fff;padding:14px 16px;font-size:15px}
  #chatSearch::placeholder{color:#8e8e93}
  #giftPanel{display:none;position:fixed;left:50%;transform:translateX(-50%);top:110px;z-index:75;width:min(420px,calc(100vw - 32px));background:#1d1d20;border:1px solid #333;border-radius:24px;padding:20px;color:#f5f5f5;box-shadow:0 24px 60px rgba(0,0,0,.7)}
  #giftPanel h2{margin:0 0 8px;font-size:20px}#giftPanel p{color:#c9c9ce;line-height:1.5}
  #giftPanel .row button{flex:1;padding:13px;border-radius:14px;border:0;font-weight:700;cursor:pointer}
  #giftCopy{background:#fff;color:#111}#giftClose{background:#26262a;color:#fff}
  #testMic,#testMouse,#openBrowser,#testVoice{background:#26262a;border:0;color:#f5f5f5;border-radius:999px}
  #heard{color:#8e8e93}

  /* Light view (toggle, persisted) */
  body.light{background:#fff6ea;color:#17352b}
  body.light #kelikPill,body.light header>div{background:#ffedd6}
  body.light #mascot{background:#ffedd6}
  body.light #kelikPill .pillName,body.light h1{color:#17352b}
  body.light #kelikPill .pillState,body.light .mut{color:#6f7d72}
  body.light #chatsBtn,body.light #callTopBtn,body.light #giftBtn,body.light #themeBtn{background:#fffdf8;color:#17352b;border:1px solid #f0ddc2}
  body.light .bubble.agent{background:#fffdf8;border:1px solid #f0ddc2;color:#17352b}
  body.light .bubble.user{background:#17352b;color:#fff6ea}
  body.light .bubble .optBtn{border-color:#d8b98f;color:#17352b}
  body.light #chat{background:transparent}
  body.light form,body.light .bar{background:#fff6ea}
  body.light #typeForm .composerPill,body.light .bar-in{background:#fffdf8;border:1px solid #f0ddc2}
  body.light #typeBox,body.light .bar textarea{color:#17352b}
  body.light #attachBtn,body.light #mic,body.light #callBtn{color:#17352b;background:transparent}
  body.light #typeForm button[type=submit],body.light #send{background:#17352b;color:#fff}
  body.light #bottomNav{background:#fff6ea}body.light #bottomNav button{color:#52665a}body.light #bottomNav button.active{color:#17352b}
  body.light #chatSidebar{background:#ffedd6;border-right-color:#f0ddc2;color:#17352b}
  body.light #chatSidebar h2{color:#17352b}
  body.light .sideTab{color:#17352b}body.light .sideTab.active{background:#fffdf8}
  body.light #newChat,body.light #sidebarNew{background:#ff7a59;color:#fff}
  body.light .chat-open{color:#17352b}body.light .chat-row.current{background:#fffdf8}body.light .chat-row.current .chat-open{color:#e85d3d}
  body.light #sidebarSettings,body.light #sidebarRobot{color:#17352b}
  body.light .sideFoot .footBtn{background:#fffdf8;color:#17352b;border:1px solid #f0ddc2}
  body.light #chatSearch{background:#fffdf8;color:#17352b;border:1px solid #f0ddc2}
  body.light #giftPanel{background:#fffdf8;border-color:#f0ddc2;color:#17352b}body.light #giftPanel p{color:#52665a}
  body.light #giftCopy{background:#17352b;color:#fff}body.light #giftClose{background:#ffedd6;color:#17352b}
  body.light #status{background:#17352b;color:#fff6ea}
  body.light #card,body.light #secureCard,body.light .card{background:#fffdf8;border-color:#f0ddc2;color:#17352b}
  body.light input,body.light textarea{background:#fff6ea;color:#17352b}
  #themeBtn{width:52px;height:52px;border-radius:50%;border:0;background:#26262a;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
  #themeBtn svg{width:24px;height:24px}

  @media(max-width:640px){
    .topbar,header{width:100%;gap:8px}
    #chatsBtn,#callTopBtn,#giftBtn,#themeBtn{width:44px;height:44px}
    .topActions{gap:6px}
    #kelikPill{min-width:168px;padding-left:12px;padding-right:12px}header>div{flex:1;min-width:0}
    header>div .mut{font-size:12px;line-height:1.35}
    form{bottom:58px;padding-bottom:8px}
    #status{bottom:150px}#stepLog{bottom:188px}
    #brainLine{display:none}
  }

  header>div.topActions{background:none;border-radius:0;padding:0;margin-top:0;min-width:0}
  body.light #typeForm{background:#fff6ea}
  body.light .bar{background:#fff6ea}
#chatSidebar #themeBtn,#chatSidebar #giftBtn{width:100%;height:auto;border-radius:14px;background:none;justify-content:flex-start;gap:14px;padding:13px 14px;font-size:17px}body.light #chatSidebar #themeBtn,body.light #chatSidebar #giftBtn{background:none;border:0;color:#17352b}


  /* Light/full-width fix 2026-12-17 (Zain screenshot) */
  body{padding-left:24px;padding-right:24px}
  .topbar{max-width:none;width:100%}
  #log{max-width:none;width:100%}
  #typeForm .composerPill{max-width:none}
  body.light .topbar{background:#fff6ea}
  @media(max-width:640px){body{padding-left:12px;padding-right:12px}}

  /* Final audit 2026-12-17: fixed full-width header, mascot centred
     in the pill, themed scrollbars, light-mode gaps, version bar */
  :root{color-scheme:dark}
  body.light{color-scheme:light}
  body{padding-top:178px}
  .topbar{position:fixed;top:0;left:0;right:var(--kelik-panel-w,0px);z-index:60;width:auto;max-width:none;margin:0;padding:12px 24px 10px;background:#000;border-bottom:1px solid #1d1d20}
  body.light .topbar{background:#fff6ea;border-bottom:1px solid #f0ddc2}
  #kelikPill{margin-top:44px;justify-self:center}
  /* Kelik icon = mascot head, centred (Zain 2026-12-18: robot nhi,
     kelik ka jo icon hai uski bat kar raha hun) */
  .pillVersion{color:#8e8e93;font-size:11.5px;font-weight:600;letter-spacing:.04em;margin-top:3px}
  body.light .pillVersion{color:#8a7a63}
  #log{margin-top:6px}
  #brainLine{display:none!important}
  #chatSidebar{box-shadow:none}
  body.sidebar-open #chatSidebar{box-shadow:18px 0 50px rgba(0,0,0,.45)}
  @media(min-width:900px){body.sidebar-open .topbar{left:330px}}
  @media(max-width:640px){body{padding-top:168px}.topbar{padding:10px 12px 8px}}
  *{scrollbar-width:thin;scrollbar-color:#3a3a3e #000}
  body.light *{scrollbar-color:#d8b98f #fff6ea}
  ::-webkit-scrollbar{width:10px;height:10px}
  ::-webkit-scrollbar-track{background:#000}
  ::-webkit-scrollbar-thumb{background:#3a3a3e;border-radius:999px;border:2px solid #000}
  ::-webkit-scrollbar-thumb:hover{background:#55555c}
  body.light ::-webkit-scrollbar-track{background:#fff6ea}
  body.light ::-webkit-scrollbar-thumb{background:#d8b98f;border-color:#fff6ea}
  body.light ::-webkit-scrollbar-thumb:hover{background:#c9a876}
  body.light #stepLog{background:#fffdf8;border-color:#f0ddc2;color:#52665a}
  body.light #brainLine{color:#52665a!important}
  body.light .side-note,body.light .sideLabel{color:#6f7d72}
  body.light #closeSidebar{background:#fffdf8;color:#17352b;border:1px solid #f0ddc2}
  body.light #testMic,body.light #testMouse,body.light #openBrowser,body.light #testVoice{background:#fffdf8;color:#17352b;border:1px solid #f0ddc2}
  body.light .paintCard{background:#fffdf8;border-color:#f0ddc2}body.light .paintTitle{color:#17352b}
  body.light .paintBtn{background:#17352b;color:#fff}body.light .paintBtn.alt{background:#ffedd6;color:#17352b}
  body.light #attachPreview .chip{background:#fffdf8;border-color:#f0ddc2}body.light #attachPreview .fname{color:#52665a}
  body.light .bubble .md a{color:#c2410c}body.light .bubble.user .md a{color:#ffd9a8}
  body.light .bubble .md code{background:rgba(23,53,43,.1)}body.light .bubble .md pre{background:#17352b;color:#fff6ea}
  body.light .bubble .optBtn:active{background:#ffedd6}
  body.light #heard{color:#6f7d72}
  #secureOrigin{color:inherit!important}
  body:not(.light) #secureInput{background:#26262a!important;border-color:#3a3a3e!important;color:#fff!important}
  body.light #secureInput{background:#fff6ea!important;color:#17352b!important}
  #kelikLibrary input[type=date]{color-scheme:dark}
  body.light #kelikLibrary input[type=date]{color-scheme:light}

  /* Full game screen (Zain: khelni chat mein nahi hogi) */
  #gameScreen{display:none;position:fixed;inset:0;height:100dvh;box-sizing:border-box;width:100%;z-index:90;background:#0b0b0c;color:#fff;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;padding:0 16px calc(40px + env(safe-area-inset-bottom))}
  #gameScreen.open{display:block}
  .gameHead{position:sticky;top:0;background:#0b0b0c;display:flex;align-items:center;gap:14px;padding:16px 4px;border-bottom:1px solid #2a2a2c;z-index:2}
  #gameBack{padding:11px 18px;border-radius:999px;border:1px solid #444;background:#232325;color:#fff;font-weight:700;font-size:15px;cursor:pointer}
  #gameTitle{font-size:22px;font-weight:800}
  #gameStatus{max-width:560px;margin:18px auto 14px;font-size:17px;line-height:1.45;color:#e8e8ea;text-align:center}
  #gameBoard{width:100%;max-width:560px;margin:0 auto;box-sizing:border-box}
  #gameBoard .kelik-game{width:100%}
  #sceneScreen{display:none;position:fixed;inset:0;z-index:95;background:#0b0b0c;color:#fff;flex-direction:column}
  #sceneScreen.open{display:flex}
  .sceneHead{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid #2a2a2c;flex-wrap:wrap}
  #sceneBack,#sceneDownload{padding:11px 18px;border-radius:999px;border:1px solid #444;background:#232325;color:#fff;font-weight:700;font-size:15px;cursor:pointer}
  #sceneDownload{background:#14532d;border-color:#22c55e;margin-left:auto}
  #sceneTitle{font-size:20px;font-weight:800;min-width:0;overflow-wrap:anywhere}
  #sceneFrame{flex:1;width:100%;border:0;background:#0b0b0c}
  #robotScreen{display:none;position:fixed;inset:0;z-index:96;background:#0b0b0c;color:#fff;flex-direction:column}
  #robotScreen.open{display:flex}
  #robotBack{padding:11px 18px;border-radius:999px;border:1px solid #444;background:#232325;color:#fff;font-weight:700;font-size:15px;cursor:pointer}
  #robotTitle{font-size:20px;font-weight:800}
  #robotFrame{flex:1;width:100%;border:0;background:#fdf6ec}
</style>
</head>
<body>
<div class="topbar"><button id="chatsBtn" type="button" aria-label="Open chat history" aria-expanded="false" aria-controls="chatSidebar" title="Chat history"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button><div id="kelikPill">${kelikMascotSvg('id="mascot" data-state="idle"')}<div class="pillName">Kelik</div><div class="pillState" id="pillState">Ready to help</div><div class="pillVersion" id="versionBar">${version ? `Kelik version ${version}` : ""}</div></div><div class="topActions"><button id="callTopBtn" type="button" aria-label="Call Kelik" title="Call Kelik"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg></button></div></div>
<div id="modelBar"><a id="loyalHeading" href="https://huggingface.co/LoyalAI/loyal-6gb/resolve/main/loyal-6gb.gguf" target="_blank" rel="noreferrer" title="Download Loyal 27B (6.16 GB) from Hugging Face"><h2>For better work, download Loyal 27B</h2><span>Free 6.16 GB model, runs on your own PC — click to download</span></a><label id="chatModelWrap">Model <select id="chatModelSelect" aria-label="Select model"><option value="">Kelik Mini (built in)</option><option value="loyal">Loyal 27B (local PC)</option><option value="ollama">Ollama (local PC)</option><option value="google">Google Gemini</option><option value="groq">Groq</option><option value="openai">OpenAI</option><option value="anthropic">Claude</option><option value="openrouter">OpenRouter</option><option value="azure">Azure</option><option value="other">Other</option></select></label></div>
<div id="giftPanel" role="dialog" aria-label="Share Kelik"><h2>Share Kelik</h2><p>Send Kelik to a friend. Copy the link and share it anywhere.</p><p id="giftMsg" style="min-height:20px"></p><div class="row"><button id="giftCopy" type="button">Copy link</button><button id="giftClose" type="button">Close</button></div></div>
<div id="sidebarScrim"></div>
<aside id="chatSidebar" aria-label="Chat history"><div class="row" style="justify-content:space-between;align-items:center;flex-wrap:nowrap"><h2>Kelik</h2><button id="closeSidebar" type="button" aria-label="Close chat history" title="Close">×</button></div><p class="side-note">Saved on this PC only.</p><div class="sideLabel">Tabs</div>
<button class="sideTab active" id="tabMainChat" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>Chat</button>
<button class="sideTab" id="tabTasks" type="button" aria-label="Tasks" title="Tasks"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="m8 12 3 3 5-6"/></svg>Tasks</button>
<button class="sideTab" id="tabBrowser" type="button" aria-label="Kelik Browser" title="Kelik Browser"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>Browser</button>
<button class="sideTab" id="tabCode" type="button" aria-label="Code" title="Code"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 8-5 4 5 4M16 8l5 4-5 4"/></svg>Code</button>
<button class="sideTab" id="tabChrome" type="button" aria-label="Chrome" title="Chrome"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3h8M4 16l4-7M16 16l-4 5"/></svg>Chrome</button>
<button class="sideTab" id="tabGames" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v4M5 13h4"/><circle cx="16" cy="11.5" r=".6" fill="currentColor"/><circle cx="18.5" cy="14" r=".6" fill="currentColor"/></svg>Games</button>
<a class="sideTab" id="tabRobot" href="/robot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="9" width="16" height="11" rx="2"/><path d="M12 9V5M8 5h8"/><circle cx="9" cy="14" r=".8" fill="currentColor"/><circle cx="15" cy="14" r=".8" fill="currentColor"/></svg>Robot</a>
<button class="sideTab" id="tabLibrary" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>Library</button>
<button class="sideTab" id="tabResearch" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>Research</button>
<button class="sideTab" id="tabSkills" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z"/></svg>Skills</button>
<div class="sideLabel">More</div><button class="sideTab" id="themeBtn" type="button" aria-label="Switch to light view" title="Light view"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><span>Dark / light view</span></button><button class="sideTab" id="giftBtn" type="button" aria-label="Share Kelik" title="Share Kelik"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4"/><path d="M12 8v13M5 12v9h14v-9M12 8s-4.5.2-4.5-2.2C7.5 3.6 10 3 11 4c1.2 1.2 1 4 1 4zm0 0s4.5.2 4.5-2.2C16.5 3.6 14 3 13 4c-1.2 1.2-1 4-1 4z"/></svg><span>Share Kelik</span></button><button id="newChat" type="button">+ New chat</button><div class="sideLabel">Side chats</div><div id="chatList"></div><a id="sidebarSettings" href="/settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>Settings</a><a id="sidebarRobot" href="/robot">Robot Simulator</a><div class="sideFoot"><a class="footBtn" id="footSettings" href="/settings" aria-label="Settings" title="Settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></a><input id="chatSearch" placeholder="Search chats" aria-label="Search chats"><button class="footBtn" id="footNewChat" type="button" aria-label="New chat" title="New chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/></svg></button></div></aside>
<h1>Kelik Voice</h1>
<p class="sub">Tap the coral call button to start.<br>Listening starts only when you call. Kelik only asks first for risky things.</p>
<div id="brainLine" style="color:#52665a;font-weight:600;margin-top:6px">Ready</div>
<div id="engineLine">Kelik${version ? ` ${version}` : ""} · Tap call to start listening</div>
<div id="stateLine" style="color:#e85d3d;font-weight:700">● Ready</div>
<div id="status">Tap the coral call button to start listening.</div>
<div id="heard"></div>
<div id="stepLog" aria-live="polite" style="display:none"></div>
<div id="stopTaskStack" aria-label="Running tasks"></div>
<div class="row" id="testRow" style="justify-content:center"><button id="openBrowser" type="button">Open Kelik Browser</button><button id="testMic" type="button">Test my microphone</button><button id="testMouse" type="button">Test mouse</button><button id="testVoice" type="button">Test voice</button></div>
<div id="levelWrap"><div id="levelBar"></div></div>
<section id="card" aria-live="polite">
  <div class="card-head">${kelikMascotSvg('class="card-mascot"')}<h2>Kelik needs your permission</h2></div>
  <p id="cardText"></p>
  <div class="row">
    <button class="act" data-answer="once">Allow once</button>
    <button class="act deny" data-answer="deny">Deny</button>
  </div>
</section>
<section id="secureCard" style="z-index:31" aria-live="polite">
  <div class="card-head">${kelikMascotSvg('class="card-mascot"')}<h2 style="margin:0">Secure entry — you type it yourself</h2></div>
  <p style="color:#52665a;margin:0 0 12px">Type your password here and press OK — Kelik puts it into the highlighted password field on the page and continues. It is never stored, logged or shown in chat. Login is pressed only if you asked for login.</p>
  <p id="secureOrigin" style="color:#17352b;font-weight:600;margin:0 0 12px"></p>
  <input id="secureInput" type="password" autocomplete="off" placeholder="Type password here (masked)" style="width:100%;padding:12px;border-radius:10px;border:1px solid #f0ddc2;background:#fff6ea;color:#17352b;font-size:16px;margin-bottom:10px">
  <div class="row">
    <button class="act" id="secureBrowser" type="button">OK — fill password</button>
    <button class="act deny" id="secureClose" type="button">Clear and close</button>
  </div>
</section>
<div id="attachPreview" aria-live="polite"><div class="chip"><img id="attachThumb" alt="Attached image preview" title="Click to enlarge"><div class="attachMeta"><span class="fname" id="attachName"></span><button id="attachRemove" type="button" aria-label="Remove attachment" title="Remove attachment">×</button></div></div></div>
<div id="imageLightbox" role="dialog" aria-label="Enlarged attached image"><img id="imageLightboxImg" alt="Attached image, enlarged"><button id="imageLightboxClose" type="button" aria-label="Close enlarged image" title="Close">×</button></div>
<form id="typeForm"><div class="composerPill"><button id="mic" type="button" aria-label="Call Kelik" aria-pressed="false" title="Call Kelik"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span id="micLabel">Call Kelik</span></button><button id="attachBtn" type="button" aria-label="Attach image or file" title="Attach image or file"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14"/></svg></button><input id="attachInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif,.txt,.md,.csv,.json,.log,.pdf" style="display:none"><input id="typeBox" placeholder="Message" autocomplete="off"><button type="submit">Send</button></div></form>
<div id="log"></div>
<section id="gameScreen" aria-label="Game screen">
  <div class="gameHead"><button id="gameBack" type="button">← Back to chat</button><div id="gameTitle">Games</div></div>
  <p id="gameStatus" aria-live="polite"></p>
  <div id="gameBoard"></div>
</section>
<section id="sceneScreen" aria-label="3D scene preview">
  <div class="sceneHead"><button id="sceneBack" type="button">← Back to chat</button><div id="sceneTitle">3D scene</div><button id="sceneDownload" type="button">Download HTML</button></div>
  <iframe id="sceneFrame" title="Kelik 3D scene preview"></iframe>
</section>
<section id="robotScreen" aria-label="Robot Simulator">
  <div class="sceneHead"><button id="robotBack" type="button">← Back to chat</button><div id="robotTitle">Robot Simulator</div></div>
  <iframe id="robotFrame" title="Kelik Robot Simulator"></iframe>
</section>
<section id="workTabScreen" aria-label="Work tab" style="display:none;position:fixed;inset:0;z-index:94;background:#0b0b0c;color:#f5f5f2;flex-direction:column">
  <div class="sceneHead"><button id="workTabBack" type="button">← Back to chat</button><div id="workTabTitle">Tasks</div></div>
  <p id="workTabHint" style="margin:14px 16px 4px;color:#c9c9ce;max-width:760px"></p>
  <p style="margin:4px 16px;color:#8e8e96;max-width:760px">Self-healing is on in every tab. Permission, password, code, captcha and payment always stop for you.</p>
  <div id="workTabList" aria-live="polite" style="margin:12px 16px;display:flex;flex-direction:column;gap:10px;overflow:auto;flex:1"></div>
  <div style="display:flex;gap:10px;margin:0 16px 84px"><input id="workTabInput" placeholder="Type here for this tab" autocomplete="off" style="flex:1;min-width:0;padding:13px 16px;border-radius:999px;border:1px solid #444;background:#232325;color:#fff;font-size:16px"><button id="workTabSend" type="button" style="padding:12px 20px;border-radius:999px;border:0;background:#fff;color:#111;font-weight:700;cursor:pointer">Send</button></div>
</section>

<nav id="bottomNav" aria-label="Kelik tabs">
<button id="navChat" class="active" type="button" aria-label="Main chat" title="Main chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg></button>
<button id="navTasks" type="button" aria-label="Tasks" title="Tasks"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="m8 12 3 3 5-6"/></svg></button>
<button id="navBrowser" type="button" aria-label="Kelik Browser" title="Kelik Browser"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg></button>
<button id="navCode" type="button" aria-label="Code" title="Code"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 8-5 4 5 4M16 8l5 4-5 4"/></svg></button>
<button id="navChrome" type="button" aria-label="Chrome" title="Chrome"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3h8M4 16l4-7M16 16l-4 5"/></svg></button>
<button id="navGames" type="button" aria-label="Games" title="Games"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v4M5 13h4"/><circle cx="16" cy="11.5" r=".6" fill="currentColor"/><circle cx="18.5" cy="14" r=".6" fill="currentColor"/></svg></button>
<button id="navRobot" type="button" aria-label="Robot" title="Robot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="9" width="16" height="11" rx="2"/><path d="M12 9V5M8 5h8"/><circle cx="9" cy="14" r=".8" fill="currentColor"/><circle cx="15" cy="14" r=".8" fill="currentColor"/></svg></button>
<button id="navLibrary" type="button" aria-label="Library" title="Library"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg></button>
</nav>
<script>
var statusEl=document.getElementById("status"),heardEl=document.getElementById("heard"),logEl=document.getElementById("log"),card=document.getElementById("card"),cardText=document.getElementById("cardText"),mic=document.getElementById("mic"),micLabel=document.getElementById("micLabel");
var voicePrefs={language:"${VOICE_INTERFACE_LANG}",rate:1,pitch:1,speakReplies:true,microphone:true,continuous:false};
var continuous=false,busy=false,busySince=0,awaitingPermission=false,nativeMode=null,loopRunning=false,queuedHeard=null,lastHeardKey="",lastHeardAt=0,inFlightKey="",inFlightCount=0;function refreshStopBtn(){var s=document.getElementById("stopTaskStack");if(!s)return;var list=(typeof activeRequests!=="undefined")?activeRequests:[];s.innerHTML="";s.style.display=list.length?"flex":"none";list.forEach(function(entry,i){var b=document.createElement("button");b.type="button";b.className="stopTaskBtn";b.textContent="Stop: "+(entry.label||("task "+(i+1)));b.title="Stop only this task — others keep running";b.addEventListener("click",function(){stopTaskEntry(entry)});s.appendChild(b)})}
var stepLines=[];var currentChatId=null;
function step(msg){stepLines.push(String(msg));if(stepLines.length>6)stepLines.shift();var el=document.getElementById("stepLog");if(el){el.style.display="block";el.textContent="● "+stepLines[stepLines.length-1];el.title=stepLines.join("\\n");clearTimeout(el._fade);el._fade=setTimeout(function(){el.style.display="none"},9000)}}
var activeRequests=[];var inFlightKeys={};var timedOutKeys={};
function fetchTimeout(url,opts,ms,track){var c=(typeof AbortController!=="undefined")?new AbortController():null;var o=opts||{};if(c)o.signal=c.signal;var timedOut=false;var entry=null;
  if(track&&c){var clientTaskId="ct"+Date.now()+"-"+Math.random().toString(36).slice(2,8);var label="task";try{var parsed=JSON.parse(o.body||"{}");label=String(parsed.text||parsed.question||parsed.prompt||"task").slice(0,34);parsed.clientTaskId=clientTaskId;o.body=JSON.stringify(parsed)}catch(e){}entry={controller:c,url:url,chatId:currentChatId,at:Date.now(),userStopped:false,clientTaskId:clientTaskId,label:label};activeRequests.push(entry);refreshStopBtn()}
  function done(){if(entry){var i=activeRequests.indexOf(entry);if(i>=0)activeRequests.splice(i,1);refreshStopBtn()}}
  var timer=c?setTimeout(function(){timedOut=true;c.abort()},ms):null;
  return fetch(url,o).then(function(r){if(timer)clearTimeout(timer);done();return r},function(e){if(timer)clearTimeout(timer);done();if(e){if(entry&&entry.userStopped)e.kelikStopped=true;else if(timedOut)e.kelikTimeout=true}throw e})}
// Stop means STOP: cancel speech, abort the latest in-flight
// fetch, and tell the server to cancel that task (its signal
// stops the step loop / extension queue). Other parallel
// tasks in their own tabs keep running.
function stopTaskEntry(entry){
  if(entry){entry.userStopped=true;try{entry.controller.abort()}catch(e){}}
  return fetch("/api/task/stop",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(entry?{chatId:entry.chatId,clientTaskId:entry.clientTaskId}:{chatId:currentChatId})})
    .then(function(r){return r.json()})
    .then(function(d){statusEl.textContent=(d&&d.reply)||"Stopped.";if(!entry)bubble("agent",(d&&d.reply)||"Stopped.");return d})
    .catch(function(){statusEl.textContent="Could not stop — is the app connected?";return null});
}
function stopLatestTask(){stopSpeakingNow();return stopTaskEntry(activeRequests.length?activeRequests[activeRequests.length-1]:null)}
function setMicLabel(){mic.classList.toggle("listening",continuous);mic.setAttribute("aria-pressed",continuous?"true":"false");mic.setAttribute("aria-label",continuous?"End call":"Call Kelik");mic.title=continuous?"End call":"Call Kelik";micLabel.textContent=continuous?"Listening — tap to end call":"Call Kelik";if(!continuous)setState("Ready")}
var kelikSpeaking=false;
// No-repeat guards (Zain: "har baat repeat kyun kar raha hai"):
// one bubble, one spoken reply per turn. Identical replies are
// dropped, speech is serialised so two voices never overlap,
// and Kelik's own voice echoing back into the microphone is
// recognised and ignored instead of answered again.
var lastSpokenKey="",lastSpokenText="",lastSpokenAt=0,speakChain=Promise.resolve(),speakGen=0;
var lastSpokenEndedAt=0,echoGuardUntil=0,lastSpeakError="",lastSpeakErrorAt=0;
var spokenHistory=[]; // recent TTS, for echo fragments (Anytime.)
var lastBubbleKey="",lastBubbleAt=0;
function dedupeSentences(t){
  var parts=String(t||"").match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g);
  if(!parts||parts.length<2)return t;
  var out=[],prev="";
  parts.forEach(function(part){var k=normText(part);if(k&&k===prev)return;prev=k;out.push(part.trim())});
  return out.join(" ");
}
function normText(t){return String(t||"").toLowerCase().replace(/[^a-z0-9\u0600-\u06ff ]+/g," ").replace(/\s+/g," ").trim()}
function wordClose(a,b){
  if(a===b)return true;
  if(a.length<4||b.length<4)return false;
  if(a.indexOf(b)===0||b.indexOf(a)===0)return Math.abs(a.length-b.length)<=2;
  var prev=[],i,j;
  for(j=0;j<=b.length;j++)prev[j]=j;
  for(i=1;i<=a.length;i++){var cur=[i];
    for(j=1;j<=b.length;j++)cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
    prev=cur}
  return prev[b.length]<=(a.length>=7?2:1);
}
function echoWordHits(aw,bw){
  var used={},hit=0;
  aw.forEach(function(w){
    for(var i=0;i<bw.length;i++){if(!used[i]&&wordClose(w,bw[i])){used[i]=1;hit++;break}}
  });
  return hit;
}
function isOwnEcho(text){
  var a=normText(text);if(a.length<3)return false;
  var aw=a.split(" ").filter(Boolean);
  // A lone short command word (yes/no/stop/ok) is the user,
  // never echo — permission answers must still work.
  if(aw.length===1&&(aw[0].length<5||/^(yes|no|stop|okay|haan|nahi|ruko)$/.test(aw[0])))return false;
  var now=Date.now();
  var hist=(typeof spokenHistory!=="undefined"&&spokenHistory.length)?spokenHistory:(lastSpokenText?[{text:lastSpokenText,at:lastSpokenAt}]:[]);
  for(var h=0;h<hist.length;h++){
    if(now-hist[h].at>30000)continue;
    var b=normText(hist[h].text);if(!b)continue;
    // Exact fragment, even one distinctive word: mic caught
    // only "Anytime." / "Glad that helped." of Kelik's reply.
    if((" "+b+" ").indexOf(" "+a+" ")>=0||a.indexOf(b)>=0)return true;
    // A fresh action command is the user, even if Kelik just
    // reported doing it ("Opened YouTube" vs "Open YouTube").
    if(/^(open|close|play|stop|kholo|band|chalao|search|type|likho)$/.test(aw[0]))continue;
    var bw=b.split(" "),hit=echoWordHits(aw,bw);
    if(aw.length>=2&&hit===aw.length)return true;
    if(aw.length>=3&&hit/aw.length>=0.6)return true;
  }
  return false;
}
function stripOwnEcho(text){
  // Mixed capture (Kelik echo + real interruption in one
  // utterance): drop the words Kelik just said, keep the rest.
  var hist=(typeof spokenHistory!=="undefined"?spokenHistory:[]).filter(function(x){return Date.now()-x.at<=30000});
  if(!hist.length&&lastSpokenText&&Date.now()-lastSpokenAt<=30000)hist=[{text:lastSpokenText,at:lastSpokenAt}];
  if(!hist.length)return text;
  var aw=normText(text).split(" ").filter(Boolean),bw=hist.map(function(x){return normText(x.text)}).join(" ").split(" ");
  if(aw.length<4)return text;
  var used={},rest=[],hit=0;
  aw.forEach(function(w){
    var found=-1;
    for(var i=0;i<bw.length;i++){if(!used[i]&&wordClose(w,bw[i])){found=i;break}}
    if(found>=0){used[found]=1;hit++}else rest.push(w);
  });
  if(hit/aw.length>=0.4&&rest.length>=2)return rest.join(" ");
  return text;
}

var kelikMood="neutral",kelikMoodAge=99,moodRateMul=1,moodPitchMul=1;
function readMoodClient(t){t=String(t||"").toLowerCase();
 // Recovery clears the mood at once — never sticky.
 if(/ab theek|theek hun|behtar hun|mood theek|i'?m fine|feeling better|better now|fine now|udaas nahi|gussa nahi|pareshan nahi|not sad|not tired|not angry/.test(t))return"neutral";
 if(/gussa|naraz|bakwas|bekar|useless|angry|frustrat/.test(t))return"sad";
 if(/udaas|udas|dukh|rona|lonely|sad|cry|akela|akeli/.test(t))return"sad";
 if(/thak|neend|tired|exhaust|sleepy/.test(t))return"tired";
 if(/pareshan|tension|stress|worried|anxious|ghabra/.test(t))return"stressed";
 if(/zabardast|kamal|amazing|awesome|excited|maza aa/.test(t))return"excited";
 if(/khush|happy|great|jeet|won|shukriya|thanks|mubarak/.test(t))return"happy";
 if(/bore|boring|bored/.test(t))return"excited";
 return null;}
function applyMood(t){var m=readMoodClient(t);
 // A mood colours the next follow-up, then fades: after two
 // neutral messages the mascot/voice are neutral again instead
 // of staying sad (and slow) for the rest of the chat.
 if(m){kelikMood=m;kelikMoodAge=0}else if(++kelikMoodAge>1){kelikMood="neutral"}
 var el=document.getElementById("mascot");if(el)el.setAttribute("data-mood",kelikMood);
 var pr={happy:[1.02,1.08],excited:[1.06,1.12],sad:[0.92,0.96],tired:[0.9,0.97],stressed:[0.94,0.98],neutral:[1,1]}[kelikMood]||[1,1];
 // Multipliers on the user's own Settings rate/pitch — mood
 // must never overwrite (wipe) the saved voice settings.
 moodRateMul=pr[0];moodPitchMul=pr[1];}
function setState(x){var el=document.getElementById("stateLine");if(el)el.textContent="● "+x;var m=document.getElementById("mascot");if(m){var k=String(x).toLowerCase();m.setAttribute("data-state",k.indexOf("listen")>=0?"listening":k.indexOf("think")>=0||k.indexOf("work")>=0?"thinking":k.indexOf("speak")>=0?"speaking":"idle")}}
var speakController=null;
function stopSpeakingNow(){kelikSpeaking=false;speakGen++;lastSpokenKey="";lastSpokenEndedAt=Date.now();echoGuardUntil=Date.now()+600;try{speechSynthesis.cancel()}catch(e){}if(speakController){try{speakController.abort()}catch(e){}speakController=null}fetch("/api/speak/stop",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).catch(function(){})}
function splitSpeakText(text){var clean=String(text||"").replace(/\\s+/g," ").trim();if(!clean)return[];
  var guarded=clean.replace(/(\\d)\\.(\\d)/g,"$1\\u0001$2");
  var sentences=guarded.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g)||[guarded];var out=[],cur="";
  function push(v){var t=v.replace(/\\u0001/g,".").trim();if(t)out.push(t)}
  sentences.forEach(function(raw){var sentence=raw.trim();
    while(sentence.length>(out.length?220:120)){var lim=out.length?220:120;var cut=sentence.lastIndexOf(" ",lim);var at=cut>40?cut:lim;
      if(cur){push(cur);cur=""}push(sentence.slice(0,at));sentence=sentence.slice(at).trim()}
    if(!sentence)return;
    if(cur&&cur.length+sentence.length+1>(out.length?220:120)){push(cur);cur=sentence}else cur=cur?cur+" "+sentence:sentence});
  if(cur)push(cur);return out}
function speakNative(text){
  var c=(typeof AbortController!=="undefined")?new AbortController():null;speakController=c;
  var timer=c?setTimeout(function(){c.abort()},Math.min(600000,Math.max(30000,String(text||"").length*220+20000))):null;
  return fetch("/api/speak",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({text:text}),signal:c?c.signal:undefined})
    .then(function(r){return r.json()}).then(function(d){if(timer)clearTimeout(timer);if(speakController===c)speakController=null;
      return {ok:!!(d&&d.ok),error:(d&&d.error)||"",engine:(d&&d.engine)||"",voice:(d&&d.voice)||""}})
    .catch(function(e){if(timer)clearTimeout(timer);if(speakController===c)speakController=null;
      return {ok:false,error:"Voice service did not answer ("+((e&&e.name)||"network")+")",engine:"",voice:""}});
}
function speakResultOk(r){return r===true||!!(r&&r.ok)}
function showSpeakFailure(detail){
  // A silent call must never look like a working call: keep the
  // reason on screen (status + step line) until the next reply.
  lastSpeakError=String(detail||"Windows voice could not speak.");lastSpeakErrorAt=Date.now();lastSpokenKey="";
  statusEl.textContent="I could not speak out loud. "+lastSpeakError+" The reply is on screen — check Windows sound output, then press Test voice.";
  step("Voice reply failed: "+lastSpeakError);
  setState("Ready");
}
function speak(text){
  voiceMark("first-response");text=dedupeSentences(text);
  if(!text)return Promise.resolve();
  var key=normText(text),now=Date.now();
  if(key&&key===lastSpokenKey&&now-lastSpokenAt<5000&&!lastSpeakError){step("Skipped a repeated spoken reply.");return Promise.resolve()}
  lastSpokenKey=key;lastSpokenText=String(text);lastSpokenAt=now;spokenHistory.push({text:String(text),at:now});if(spokenHistory.length>4)spokenHistory.shift();
  var gen=speakGen;
  speakChain=speakChain.then(function(){return gen===speakGen?speakOnce(text):undefined})
    .then(function(){lastSpokenAt=Date.now();if(spokenHistory.length)spokenHistory[spokenHistory.length-1].at=Date.now();lastSpokenEndedAt=Date.now();echoGuardUntil=Date.now()+600},
      function(e){lastSpokenAt=Date.now();echoGuardUntil=Date.now()+600;kelikSpeaking=false;
        showSpeakFailure("Voice reply failed: "+String((e&&e.message)||e||"unknown error"))});
  return speakChain;
}
function speakBrowserVoice(text){
  // Last-resort voice (Electron speechSynthesis): resolves true
  // only when the utterance actually started and ended.
  return new Promise(function(resolve){
    try{
      var voices=speechSynthesis.getVoices();
      if(!voices.length){resolve(false);return}
      var u=new SpeechSynthesisUtterance(text);u.lang=voicePrefs.language||"en-GB";
      u.rate=Math.min(2,Math.max(0.5,voicePrefs.rate||0.96));u.pitch=Math.min(2,Math.max(0.5,voicePrefs.pitch||1));
      var started=false,done=false;
      function fin(v){if(!done){done=true;resolve(v)}}
      u.onstart=function(){started=true;voiceMark("first-audio")};
      u.onend=function(){fin(started)};
      u.onerror=function(){fin(false)};
      setTimeout(function(){if(!started)fin(false)},2500);
      setTimeout(function(){fin(started)},Math.max(10000,String(text).length*300+8000));
      speechSynthesis.resume();speechSynthesis.speak(u);
    }catch(e){resolve(false)}
  });
}
function speakOnce(text){
  if(!text)return Promise.resolve();
  // On a call Kelik ALWAYS answers out loud (Zain 2026-12-18:
  // "call py voice main reply nhi dy raha") — a Settings toggle
  // must never silently mute a live call. The toggle only
  // silences spoken replies outside a call.
  if(voicePrefs.speakReplies===false&&!continuous){statusEl.textContent=text+" (voice replies are off in Settings)";return Promise.resolve()}
  // Desktop app: always Windows SAPI first. Electron speechSynthesis
  // can list voices yet stay silent (Zain 3.20.43: heard, no reply).
  if(window.kelikDesktop&&window.kelikDesktop.desktop){
    kelikSpeaking=true;setState("Speaking");statusEl.textContent="Speaking…";
    var chain=Promise.resolve({ok:true,error:""});
    splitSpeakText(text).forEach(function(part){chain=chain.then(function(acc){
      if(!kelikSpeaking)return acc;
      return speakNative(part).then(function(o){
        if(speakResultOk(o))return acc;
        // One retry, then the browser voice as a last resort —
        // never a silent call with no explanation.
        return speakNative(part).then(function(o2){
          if(speakResultOk(o2))return acc;
          return speakBrowserVoice(part).then(function(b){
            return b?acc:{ok:false,error:(o2&&o2.error)||(o&&o.error)||"Windows voice could not speak."};
          });
        });
      });
    })});
    return chain.then(function(acc){
      var wasSpeaking=kelikSpeaking;
      kelikSpeaking=false;lastSpokenEndedAt=Date.now();echoGuardUntil=Date.now()+600;
      if(acc&&acc.ok){lastSpeakError="";setState(continuous?"Listening":"Ready");
        if(wasSpeaking)statusEl.textContent=continuous?"Listening. Tell me what to do.":"Ready";}
      else if(wasSpeaking){showSpeakFailure(acc&&acc.error)}
    });
  }
  var voices=[];try{voices=speechSynthesis.getVoices()}catch(e){}
  if(!voices.length)return speakNative(text).then(function(r){if(!speakResultOk(r))showSpeakFailure(r&&r.error)});
  // Most natural voice first: Natural/neural and Aria/Jenny/Sonia
  // class voices before the old robotic defaults (Zain: robotic voice).
  function voiceScore(x){var n=x.name||"",sc=0;if(/natural|neural/i.test(n))sc+=100;if(/\b(aria|jenny|sonia|ryan|libby|guy|christopher|michelle|emma|neerja|uzma|asad)\b/i.test(n))sc+=60;if(/google/i.test(n))sc+=40;if(/\b(david|zira|hazel|george|helen)\b/i.test(n))sc-=50;if(x.lang&&x.lang.indexOf((voicePrefs.language||"en").slice(0,2))===0)sc+=45;if(voicePrefs.voiceName&&n===voicePrefs.voiceName)sc+=1000;return sc}
  voices=voices.slice().sort(function(a,b){return voiceScore(b)-voiceScore(a)});
  kelikSpeaking=true;setState("Speaking");
  return new Promise(function(resolve){
    var done=false,started=false,fellBack=false,keepAlive=null;
    function fin(){if(!done){done=true;if(keepAlive)clearInterval(keepAlive);kelikSpeaking=false;lastSpokenEndedAt=Date.now();echoGuardUntil=Date.now()+600;setState(continuous?"Listening":"Ready");resolve()}}
    function fallback(){if(started||fellBack){fin();return}fellBack=true;try{speechSynthesis.cancel()}catch(e){}speakNative(text).then(function(r){if(!speakResultOk(r))showSpeakFailure(r&&r.error);fin()})}
    try{
      // Sentence chunks queued one at a time: Chrome pauses one
      // long utterance after ~15s and Kelik stopped mid-speech.
      // Short chunks + resume keepalive + per-chunk watchdog
      // retry keep a long reply speaking to the end.
      var parts=splitSpeakText(text),idx=0,retries=0;
      keepAlive=setInterval(function(){try{if(speechSynthesis.speaking||speechSynthesis.paused)speechSynthesis.resume()}catch(e){}},3000);
      function next(){
        if(done||!kelikSpeaking){fin();return}
        if(idx>=parts.length){fin();return}
        var part=parts[idx];
        var u=new SpeechSynthesisUtterance(part);u.lang=voicePrefs.language||"en-GB";u.rate=Math.min(2,Math.max(0.5,(voicePrefs.rate||0.96)*moodRateMul));u.pitch=Math.min(2,Math.max(0.5,(voicePrefs.pitch||1)*moodPitchMul));
        var v=voices[0];if(v)u.voice=v;
        var settled=false;
        var watchdog=setTimeout(function(){
          if(settled||done)return;
          try{speechSynthesis.resume()}catch(e){}
          setTimeout(function(){
            if(settled||done)return;settled=true;
            try{speechSynthesis.cancel()}catch(e){}
            if(retries<1){retries++;setTimeout(next,120)}else{retries=0;idx++;setTimeout(next,120)}
          },2500);
        },Math.max(8000,part.length*220+6000));
        u.onstart=function(){started=true;voiceMark("first-audio")};
        u.onend=function(){if(settled)return;settled=true;clearTimeout(watchdog);retries=0;idx++;next()};
        u.onerror=function(){if(settled)return;settled=true;clearTimeout(watchdog);
          if(!started&&idx===0){fallback();return}
          if(retries<1){retries++;setTimeout(next,150)}else{retries=0;idx++;setTimeout(next,150)}};
        speechSynthesis.speak(u);
      }
      setTimeout(function(){if(!started&&!done)fallback()},1500);
      speechSynthesis.cancel();setTimeout(next,60);
    }catch(e){fallback()}
  });
}
function scrollChatBottom(){var go=function(){var h=Math.max(document.body.scrollHeight,document.documentElement.scrollHeight);document.body.scrollTop=h;document.documentElement.scrollTop=h;window.scrollTo(0,h);var last=logEl&&logEl.lastElementChild;if(last&&last.scrollIntoView)last.scrollIntoView({block:"end"})};requestAnimationFrame(function(){requestAnimationFrame(go)});setTimeout(go,120);setTimeout(go,700)}window.scrollChatBottom=scrollChatBottom;

function mdEsc(x){return String(x).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function mdInline(x){var codes=[];x=String(x).replace(/\\x60([^\\x60]+)\\x60/g,function(m,c){codes.push("<code>"+mdEsc(c)+"</code>");return "\\u0001"+(codes.length-1)+"\\u0002"});x=mdEsc(x);x=x.replace(/\\[([^\\]]+)\\]\\((https?:\\/\\/[^\\s)]+)\\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');x=x.replace(/(^|[\\s(])((?:https?:\\/\\/)[^\\s<)]+)/g,'$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');x=x.replace(/\\*\\*([^*]+)\\*\\*/g,"<strong>$1</strong>").replace(/__([^_]+)__/g,"<strong>$1</strong>").replace(/(^|[^*])\\*([^*\\n]+)\\*/g,"$1<em>$2</em>").replace(/~~([^~]+)~~/g,"<del>$1</del>");x=x.replace(/\\u0001(\\d+)\\u0002/g,function(m,i){return codes[+i]});return x}
function renderMarkdown(text){var lines=String(text||"").replace(/\\r\\n?/g,"\\n").split("\\n"),out=[],i=0;function cells(r){return r.trim().replace(/^\\||\\|$/g,"").split("|").map(function(c){return c.trim()})}
while(i<lines.length){var line=lines[i];if(!line.trim()){i++;continue}
if(/^\\x60\\x60\\x60/.test(line)){var buf=[];i++;while(i<lines.length&&!/^\\x60\\x60\\x60/.test(lines[i]))buf.push(lines[i++]);i++;out.push("<pre><code>"+mdEsc(buf.join("\\n"))+"</code></pre>");continue}
var h=/^(#{1,6})\\s+(.*)$/.exec(line);if(h){var n=Math.min(h[1].length,4);out.push("<h"+n+">"+mdInline(h[2])+"</h"+n+">");i++;continue}
if(/^\\s*(-{3,}|\\*{3,}|_{3,})\\s*$/.test(line)){out.push("<hr>");i++;continue}
if(line.indexOf("|")>=0&&i+1<lines.length&&/^\\s*\\|?[\\s:|-]+\\|?\\s*$/.test(lines[i+1])&&lines[i+1].indexOf("-")>=0){var head=cells(line);i+=2;var rows=[];while(i<lines.length&&lines[i].indexOf("|")>=0&&lines[i].trim())rows.push(cells(lines[i++]));out.push('<div class="tableWrap"><table><thead><tr>'+head.map(function(c){return "<th>"+mdInline(c)+"</th>"}).join("")+"</tr></thead><tbody>"+rows.map(function(r){return "<tr>"+head.map(function(_,j){return "<td>"+mdInline(r[j]||"")+"</td>"}).join("")+"</tr>"}).join("")+"</tbody></table></div>");continue}
if(/^\\s*[-*+]\\s+/.test(line)){var items=[];while(i<lines.length&&/^\\s*[-*+]\\s+/.test(lines[i]))items.push(lines[i++].replace(/^\\s*[-*+]\\s+/,""));out.push("<ul>"+items.map(function(x){return "<li>"+mdInline(x.replace(/^\\[( |x|X)\\]\\s+/,""))+"</li>"}).join("")+"</ul>");continue}
if(/^\\s*\\d+[.)]\\s+/.test(line)){var nums=[];while(i<lines.length&&/^\\s*\\d+[.)]\\s+/.test(lines[i]))nums.push(lines[i++].replace(/^\\s*\\d+[.)]\\s+/,""));out.push("<ol>"+nums.map(function(x){return "<li>"+mdInline(x)+"</li>"}).join("")+"</ol>");continue}
if(/^\\s*>\\s?/.test(line)){var q=[];while(i<lines.length&&/^\\s*>\\s?/.test(lines[i]))q.push(lines[i++].replace(/^\\s*>\\s?/,""));out.push("<blockquote>"+mdInline(q.join(" "))+"</blockquote>");continue}
var para=[line.trim()];i++;while(i<lines.length&&lines[i].trim()&&!/^(#{1,6}\\s|\\x60\\x60\\x60|\\s*[-*+]\\s|\\s*\\d+[.)]\\s|\\s*>)/.test(lines[i]))para.push(lines[i++].trim());out.push("<p>"+mdInline(para.join(" "))+"</p>")}
return out.join("")}
var renderedMsgIds={},msgSeq=0;
function bubble(role,text,imageDataUrl,force,msgId,imageName,fileDl){
  text=dedupeSentences(text);
  if(!text&&!imageDataUrl&&!fileDl)return;
  // Dedupe by message id (Zain: messages copy kyun kar raha
  // hai): the same turn rendered twice (send echo, history
  // replay, re-render) shows once. Unique messages always show.
  if(msgId&&renderedMsgIds[msgId])return;
  var bkey=role+"|"+normText(text)+"|"+(imageDataUrl?"img":"")+"|"+(fileDl?fileDl.name:""),bnow=Date.now();
  if(!force&&!msgId&&bkey===lastBubbleKey&&bnow-lastBubbleAt<5000)return;
  if(msgId)renderedMsgIds[msgId]=1;
  lastBubbleKey=bkey;lastBubbleAt=bnow;var d=document.createElement("div");d.className="bubble "+role;if(msgId)d.setAttribute("data-msg-id",msgId);var w=document.createElement("span");w.className="who";w.textContent=role==="user"?"You":"Kelik";d.appendChild(w);if(imageDataUrl){var im=document.createElement("img");im.className="attached";im.src=imageDataUrl;im.alt="Attached image";im.title="Click to enlarge";im.addEventListener("click",function(){openImageLightbox(imageDataUrl)});d.appendChild(im);if(imageName){var fn=document.createElement("span");fn.className="attachedName";fn.textContent=imageName;d.appendChild(fn)}var dl=document.createElement("a");dl.className="dl";dl.href=imageDataUrl;dl.download=imageName||"kelik-image.jpg";dl.textContent="Download image";d.appendChild(dl)}if(fileDl&&fileDl.dataUrl){var fc=document.createElement("div");fc.className="fileChip";var fn2=document.createElement("span");fn2.className="attachedName";fn2.textContent=fileDl.name||"kelik-file";fc.appendChild(fn2);var fd=document.createElement("a");fd.className="dl";fd.href=fileDl.dataUrl;fd.download=fileDl.name||"kelik-file";fd.textContent="Download file";fc.appendChild(fd);d.appendChild(fc)}if(text){var b=document.createElement("div");b.className="md";b.innerHTML=renderMarkdown(text);d.appendChild(b)}logEl.appendChild(d);if(im)im.addEventListener("load",scrollChatBottom);scrollChatBottom()}
function show(heard,reply,imageDataUrl,turnId,fileDl){bubble("user",heard,null,false,turnId?turnId+":user":null);bubble("agent",reply,imageDataUrl,false,turnId?turnId+":agent":null,null,fileDl||null);heardEl.textContent="";statusEl.textContent=continuous?"Listening. Tell me what to do.":"Ready"}

/* Reminder delivery (Zain PC: 2-minute reminder never arrived):
   poll pending notifications, show each as a chat bubble with
   a sound + browser notification, then ack so it shows once.
   Overdue reminders (app was closed) arrive on reopen. */
var reminderSeen={};
function reminderBeep(){try{var C=window.AudioContext||window.webkitAudioContext;if(!C)return;var ctx=new C();var o=ctx.createOscillator();var g=ctx.createGain();o.frequency.value=880;g.gain.value=0.12;o.connect(g);g.connect(ctx.destination);o.start();setTimeout(function(){try{o.stop();ctx.close()}catch(e){}},450)}catch(e){}}
function pollReminders(){fetch("/api/notifications").then(function(r){return r.json()}).then(function(d){var notes=(d&&d.notifications)||[];var ids=[];notes.forEach(function(n){if(reminderSeen[n.id])return;reminderSeen[n.id]=1;ids.push(n.id);bubble("agent",(n.overdue?"Reminder (overdue): ":"Reminder: ")+(n.task||n.text||""),null,false,"reminder:"+n.id);statusEl.textContent="Reminder: "+(n.task||n.text||"");reminderBeep();try{if(window.Notification&&Notification.permission==="granted")new Notification("Kelik reminder",{body:n.task||n.text||""})}catch(e){}});if(ids.length)fetch("/api/notifications/ack",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({ids:ids})}).catch(function(){})}).catch(function(){})}
setInterval(pollReminders,5000);setTimeout(pollReminders,1500);
/* Force-update notice (Zain 2026-12-18): required update shows
   in chat at once, 24h grace, then Kelik installs by itself.
   English UI; once per version per phase. */
var updateNoticeSeen={};
function pollUpdateNotice(){fetch("/api/update/status").then(function(r){return r.json()}).then(function(d){var u=d&&d.update;if(!u||!u.updateAvailable||!u.notice)return;var key=u.latestVersion+"|"+u.status;if(updateNoticeSeen[key])return;updateNoticeSeen[key]=1;bubble("agent",u.notice,null,false,"update:"+key);statusEl.textContent="Kelik "+u.latestVersion+" update required";try{if(window.Notification&&Notification.permission==="granted")new Notification("Kelik update",{body:u.notice})}catch(e){}}).catch(function(){})}
setInterval(pollUpdateNotice,30000);setTimeout(pollUpdateNotice,2500);

var termSeq=0,termPanels={},termPoll=null,termSeen={},termFetching=false;
function termPanelFor(ev){
  var p=termPanels[ev.id];
  if(p)return p;
  var d=document.createElement("details");d.className="termPanel";d.open=true;
  var sum=document.createElement("summary");
  sum.innerHTML="<span>Terminal</span><span class='termLabel'></span><span class='termState running'>running</span>";
  var pre=document.createElement("pre");
  d.appendChild(sum);d.appendChild(pre);logEl.appendChild(d);
  p={el:d,pre:pre,label:sum.querySelector(".termLabel"),state:sum.querySelector(".termState")};
  termPanels[ev.id]=p;scrollChatBottom();return p;
}
function termApply(ev){
  if(termSeen[ev.seq])return;termSeen[ev.seq]=1;
  if(ev.seq>termSeq)termSeq=ev.seq;
  var p=termPanelFor(ev);
  if(ev.label)p.label.textContent="· "+ev.label;
  if(ev.type==="output"&&ev.line){p.pre.textContent+=ev.line+"\\n";p.pre.scrollTop=p.pre.scrollHeight}
  if(ev.type==="done"||ev.type==="failed"){
    p.state.textContent=ev.type;p.state.className="termState "+ev.type;
    if(ev.line)p.pre.textContent+=ev.line+"\\n";
  }
  scrollChatBottom();
}
function termPollStart(){
  if(termPoll)return;
  var tick=function(){
    if(termFetching)return;termFetching=true;
    fetch("/api/terminal/events?since="+termSeq).then(function(r){return r.json()})
      .then(function(data){(data.events||[]).forEach(termApply)})
      .catch(function(){}).then(function(){termFetching=false});
  };
  tick();termPoll=setInterval(tick,500);
}
function termPollStopSoon(){setTimeout(function(){if(termPoll){clearInterval(termPoll);termPoll=null}},2500)}

/* Full game screen: games open here, never in chat bubbles. */
function gameTitleFor(html){if(/start:ttt/.test(html))return "Games";for(const n of["Tic-tac-toe","Chess","Dice race","Number guessing","Ludo","Connect 4","Word guess","Memory cards","Snake","Car race","Quiz","Rock paper scissors"])if(html.includes(n))return n;return "Games"}
var gameTickTimer=null;
function bindGameBoard(){var bd=document.getElementById("gameBoard");bd.querySelectorAll("[data-move]").forEach(function(btn){btn.addEventListener("click",function(){gameMove(btn.getAttribute("data-move"))})});
  if(gameTickTimer){clearInterval(gameTickTimer);gameTickTimer=null}
  var at=bd.querySelector("[data-autotick]");
  if(at){var parts=at.getAttribute("data-autotick").split(":");var move=parts.slice(0,-1).join(":");var ms=+parts[parts.length-1]||500;
    gameTickTimer=setInterval(function(){if(document.getElementById("gameScreen").classList.contains("open"))gameMove(move)},ms)}}
function showGameScreen(reply,boardHtml){var gs=document.getElementById("gameScreen");gs.classList.add("open");document.body.style.overflow="hidden";
  document.getElementById("gameStatus").textContent=reply||"";
  document.getElementById("gameTitle").textContent=gameTitleFor(boardHtml||"");
  document.getElementById("gameBoard").innerHTML=boardHtml||"";bindGameBoard();if(!/data-autotick/.test(boardHtml||""))gs.scrollTop=0}
function closeGameScreen(){if(gameTickTimer){clearInterval(gameTickTimer);gameTickTimer=null}document.getElementById("gameScreen").classList.remove("open");document.body.style.overflow=""}

/* 3D scene preview panel */
var kelikScene=null;
function showSceneScreen(scene){kelikScene=scene;var ss=document.getElementById("sceneScreen");ss.classList.add("open");document.body.style.overflow="hidden";
 document.getElementById("sceneTitle").textContent=scene.title||"3D scene";
 var fr=document.getElementById("sceneFrame");var sceneRetried=false;
 fr.onload=function(){try{var w=fr.contentWindow;
   if(w&&w.__kelikSceneReady&&w.__kelikSceneVerified){var objs=Object.keys(w.__kelikSceneObjects||{}).filter(function(k){return w.__kelikSceneObjects[k]>0});
     document.getElementById("sceneTitle").textContent=(scene.title||"3D scene")+" — verified: "+objs.join(", ")}
   else if(!sceneRetried){sceneRetried=true;
     document.getElementById("sceneTitle").textContent=(scene.title||"3D scene")+" — rebuilding to match your request";
     fr.srcdoc="";setTimeout(function(){fr.srcdoc=scene.html||""},60)}
   else document.getElementById("sceneTitle").textContent=(scene.title||"3D scene")+" — objects could not be verified, please ask again";
 }catch(e){}};
 fr.srcdoc=scene.html||""}
function closeSceneScreen(){document.getElementById("sceneScreen").classList.remove("open");document.getElementById("sceneFrame").srcdoc="";document.body.style.overflow=""}
document.getElementById("sceneBack").addEventListener("click",closeSceneScreen);
/* Robot Simulator from chat: open it here and run the action. */
function showRobotScreen(action,text){var rs=document.getElementById("robotScreen");rs.classList.add("open");document.body.style.overflow="hidden";
 document.getElementById("robotFrame").src="/robot?action="+encodeURIComponent(action||"wave")+"&text="+encodeURIComponent(text||"")}
function closeRobotScreen(){document.getElementById("robotScreen").classList.remove("open");document.getElementById("robotFrame").src="about:blank";document.body.style.overflow=""}
document.getElementById("robotBack").addEventListener("click",closeRobotScreen);
document.getElementById("sceneDownload").addEventListener("click",function(){if(!kelikScene)return;window.location.href="/api/scene3d/download?prompt="+encodeURIComponent(kelikScene.prompt||kelikScene.title)});
function gameMove(move){fetch("/api/game-move",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({move:move})})
  .then(function(r){return r.json()}).then(function(d){if(d&&d.boardHtml)showGameScreen(d.reply,d.boardHtml);else if(d&&d.reply){closeGameScreen();document.getElementById("gameStatus").textContent=d.reply}}).catch(function(){})}
document.getElementById("gameBack").addEventListener("click",closeGameScreen);
window.kelikOpenGames=function(){gameMove("start:menu")};
function send(payload,heard,typed){
  // New browser task while one is running: ask opened tab or
  // new tab (options buttons), never silently steal the tab.
  if(inFlightCount>0&&payload&&payload.text&&!payload.tabChoice&&!payload.answer
     &&/\b(open|kholo|khol do|click|search|dhundo|find|play|chalao|youtube|vercel|github|chrome|browser)\b/i.test(payload.text)
     &&!/^(stop|cancel|rok do|roko|band karo)$/i.test(String(payload.text).trim())){
    bubble("user",heard||payload.text);
    var d=document.createElement("div");d.className="bubble agent";
    var q=document.createElement("div");q.textContent="A task is already running. Where should I do this new task?";d.appendChild(q);
    [["Use the opened tab","same"],["Use a new tab (parallel)","new"]].forEach(function(pair){
      var b=document.createElement("button");b.type="button";b.className="optBtn";b.textContent=pair[0];
      b.addEventListener("click",function(){d.remove();var p2=Object.assign({},payload,{tabChoice:pair[1]});send(p2,heard,typed)});
      d.appendChild(b)});
    logEl.appendChild(d);scrollChatBottom();statusEl.textContent="Choose a tab — opened or new.";return Promise.resolve();
  }
  termPollStart();try{applyMood(payload&&payload.text||typed||"")}catch(e){}
  var skey=normText(payload.text||payload.answer||heard);
  var sentChatId=currentChatId;
  var dupKey=(sentChatId||"new")+"|"+skey;
  if(skey&&inFlightKeys[dupKey]){statusEl.textContent="That task is already running — not sending it again.";return Promise.resolve()}
  if(skey&&timedOutKeys[dupKey]&&Date.now()-timedOutKeys[dupKey]<90000){statusEl.textContent="The first step may still finish after the timeout — check the screen, then ask. I will not duplicate it.";return Promise.resolve()}
  if(skey)inFlightKeys[dupKey]=1;
  inFlightKey=skey;var turnId="t"+Date.now()+"-"+(++msgSeq);
  inFlightCount++;refreshStopBtn();
  busy=true;busySince=Date.now();statusEl.textContent=inFlightCount>1?("Working on "+inFlightCount+" tasks in separate tabs..."):"Working...";setState("Thinking / working");
  payload.chatId=sentChatId;var voiceWait=/\bcanva\b/i.test(payload.text||"")&&/\b(poster|design|banner|flyer|banao|create|make)\b/i.test(payload.text||"")?420000:180000;return fetchTimeout("/api/voice",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)},voiceWait,true)
    .then(function(r){return r.json()})
    .then(function(data){
      // Reply belongs to the chat it was sent from: if the
      // user switched chats meanwhile, do not drop it (or its
      // permission card) into the chat now on screen.
      if(currentChatId!==sentChatId){statusEl.textContent="Reply saved in the other chat.";return Promise.resolve()}
      if(data.chatId)currentChatId=data.chatId;awaitingPermission=!!(data.needsPermission&&data.card);
      if(data.scene){bubble("user",heard,null,false,turnId?turnId+":user":null);bubble("agent",data.reply,null,false,turnId?turnId+":agent":null);showSceneScreen(data.scene);heardEl.textContent="";statusEl.textContent="3D scene is ready.";return typed?Promise.resolve():speak(data.reply)}
      if(data.boardHtml){bubble("user",heard,null,false,turnId?turnId+":user":null);showGameScreen(data.reply,data.boardHtml);heardEl.textContent="";statusEl.textContent="Game screen is open — tap to play.";return typed?Promise.resolve():speak(data.reply)}
      if(data.plan&&data.plan.kind==="research"&&data.plan.action==="open"){bubble("user",heard,null,false,turnId?turnId+":user":null);bubble("agent",data.reply,null,false,turnId?turnId+":agent":null);if(window.kelikOpenResearch)window.kelikOpenResearch();heardEl.textContent="";statusEl.textContent="Research is open.";return typed?Promise.resolve():speak(data.reply)}
      if(data.plan&&data.plan.kind==="skills"&&data.plan.action==="open"){bubble("user",heard,null,false,turnId?turnId+":user":null);bubble("agent",data.reply,null,false,turnId?turnId+":agent":null);if(window.kelikOpenSkills)window.kelikOpenSkills();heardEl.textContent="";statusEl.textContent="Skills is open.";return typed?Promise.resolve():speak(data.reply)}
      if(data.plan&&data.plan.kind==="library"){bubble("user",heard,null,false,turnId?turnId+":user":null);bubble("agent",data.reply,null,false,turnId?turnId+":agent":null);if(window.kelikOpenLibrary)window.kelikOpenLibrary();heardEl.textContent="";statusEl.textContent="Library is open.";return typed?Promise.resolve():speak(data.reply)}
      if(data.plan&&data.plan.kind==="robot"){bubble("user",heard,null,false,turnId?turnId+":user":null);bubble("agent",data.reply,null,false,turnId?turnId+":agent":null);showRobotScreen(data.plan.target,heard);heardEl.textContent="";statusEl.textContent="Robot Simulator is open.";return typed?Promise.resolve():speak(data.reply)}
      if(data.plan&&data.plan.kind==="game")closeGameScreen();
      if(data.workTab&&window.kelikNoteWorkTab)window.kelikNoteWorkTab(data.workTab,heard,data.execution?(data.execution.ok?"done":"failed"):"replied");
      show(heard,data.reply,data.imageDataUrl||null,turnId,data.fileDownload||null);
      if(awaitingPermission){cardText.textContent=data.card;card.style.display="block"}else{card.style.display="none"}
      var scr=data.secureCardRequest||(data.execution&&data.execution.secureCardRequest);if(scr&&scr.nonce&&scr.origin){window.secureCardRequest=scr;var so=document.getElementById("secureOrigin");if(so)so.textContent="For: "+(scr.service?scr.service+" — ":"")+scr.origin+" ("+(scr.destination==="chrome"?"your Chrome":"Kelik Browser")+")"+(scr.submit?" — login will be pressed":" — login will not be pressed");var sc=document.getElementById("secureCard");sc.style.display="block";document.body.classList.add("card-open");setTimeout(function(){var l=document.getElementById("log");if(l&&l.lastElementChild)l.lastElementChild.scrollIntoView({behavior:"smooth",block:"end"});window.scrollTo({top:document.body.scrollHeight,behavior:"smooth"})},350);document.getElementById("secureInput").focus()}
      return typed?Promise.resolve():speak(data.reply);
    })
    .catch(function(e){
      if(e&&e.kelikStopped){var stoppedMsg="Stopped — that task is cancelled.";if(currentChatId===sentChatId){show(heard,stoppedMsg,null,turnId)}statusEl.textContent=stoppedMsg;return Promise.resolve()}
      if(e&&e.kelikTimeout&&skey)timedOutKeys[dupKey]=Date.now();
      var msg=(e&&e.kelikTimeout)
        ? "That took too long and I stopped waiting. The step may still finish on screen, so I will not run it again if you repeat it right away — check the page first, then tell me."
        : "I heard you, but the local Kelik app is not connected, so I cannot use your PC from this page alone. Start Kelik Voice on your PC and open this page from there.";
      if(currentChatId!==sentChatId){statusEl.textContent=msg;return Promise.resolve()}
      show(heard,msg,null,turnId);return typed?Promise.resolve():speak(msg);
    })
    .then(function(){termPollStopSoon();inFlightCount=Math.max(0,inFlightCount-1);refreshStopBtn();busy=inFlightCount>0;if(skey)delete inFlightKeys[dupKey];if(inFlightKey===skey)inFlightKey="";setState(busy?"Thinking / working":continuous?"Listening":"Ready");if(!busy&&continuous&&Date.now()-lastSpeakErrorAt>15000)statusEl.textContent="Listening. Tell me what to do."});
}
function sendPdf(att,question){
  if(busy){statusEl.textContent="Still working on the last thing — one moment.";return Promise.resolve()}
  busy=true;statusEl.textContent="Reading the PDF on this computer...";setState("Thinking / working");
  bubble("user",question||("Summarise "+att.name));
  var sentChatId=currentChatId;
  return fetchTimeout("/api/file-summary",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:att.name,base64:att.base64,chatId:sentChatId})},60000,true)
    .then(function(r){return r.json()})
    .then(function(data){if(currentChatId!==sentChatId){statusEl.textContent="Reply saved in the other chat.";return}if(data.chatId)currentChatId=data.chatId;bubble("agent",data.reply||"That PDF could not be read.");statusEl.textContent="Ready"})
    .catch(function(e){if(e&&e.kelikStopped){statusEl.textContent="Stopped.";return}bubble("agent","That PDF could not be read here. Start the Kelik desktop app and try again.")})
    .then(function(){busy=false;setState("Ready")});
}
${PAINTING_CLIENT_JS}
// Realtime cursor painting (Zain 2026-12-16): canvas opens in
// chat, brush cursor paints stroke by stroke, Stop + PNG download.
var paintState=null;
function stopPainting(silent){
  if(!paintState||paintState.done)return;
  paintState.stopped=true;paintState.done=true;
  if(paintState.raf)cancelAnimationFrame(paintState.raf);
  paintState.card.setAttribute("data-painting-state","stopped");
  paintState.title.textContent="Painting stopped — "+paintState.prompt;
  paintState.brush.style.display="none";
  paintState.stopBtn.disabled=true;
  if(!silent){bubble("agent","Painting stopped. You can download what was made so far.");statusEl.textContent="Painting stopped."}
}
function startPainting(prompt){
  if(paintState&&!paintState.done)stopPainting(true);
  var card=document.createElement("div");card.className="paintCard";
  card.setAttribute("data-painting-state","generating");
  card.setAttribute("data-painting-scene","pending");
  card.setAttribute("data-painting-strokes","0");
  var head=document.createElement("div");head.className="paintHead";
  var title=document.createElement("span");title.className="paintTitle";
  title.textContent="Painting: "+prompt;
  var stopBtn=document.createElement("button");stopBtn.type="button";
  stopBtn.className="paintBtn paintStop";stopBtn.textContent="Stop";
  var dlBtn=document.createElement("button");dlBtn.type="button";
  dlBtn.className="paintBtn";dlBtn.textContent="Download PNG";
  var againBtn=document.createElement("button");againBtn.type="button";
  againBtn.className="paintBtn alt";againBtn.textContent="Paint again";
  head.appendChild(title);head.appendChild(stopBtn);head.appendChild(dlBtn);head.appendChild(againBtn);
  var wrap=document.createElement("div");wrap.className="paintWrap";
  var canvas=document.createElement("canvas");canvas.width=1000;canvas.height=625;
  canvas.className="paintCanvas";canvas.setAttribute("aria-label","Kelik painting: "+prompt);
  var brush=document.createElement("div");brush.className="paintBrush";brush.setAttribute("aria-hidden","true");
  brush.innerHTML='<svg viewBox="0 0 32 32" width="34" height="34"><path d="M4 2 L26 14 L15 17 L19 28 L14 30 L10 19 L4 25 Z" fill="#17352b" stroke="#fff6ea" stroke-width="1.6"/></svg>';
  wrap.appendChild(canvas);wrap.appendChild(brush);
  card.appendChild(head);card.appendChild(wrap);
  logEl.appendChild(card);scrollChatBottom();
  var ctx=canvas.getContext("2d");
  ctx.fillStyle="#fdf6ec";ctx.fillRect(0,0,1000,625);
  ctx.lineCap="round";ctx.lineJoin="round";
  var state={card:card,title:title,brush:brush,stopBtn:stopBtn,prompt:prompt,
    done:false,stopped:false,raf:0};
  paintState=state;
  dlBtn.addEventListener("click",function(){
    var a=document.createElement("a");
    a.href=canvas.toDataURL("image/png");
    a.download="kelik-painting.png";
    document.body.appendChild(a);a.click();a.remove();
  });
  againBtn.addEventListener("click",function(){startPainting(prompt)});
  stopBtn.addEventListener("click",function(){stopPainting(false)});
  title.textContent="Painting tayyar kar raha hun: "+prompt;
  // Anything the user asks: generate the picture first through
  // the image route, then the brush paints THAT picture stroke
  // by stroke. No route / offline: honest procedural fallback.
  var paintFetch=(typeof fetchTimeout==="function")
    ? fetchTimeout("/api/paint-image",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({prompt:prompt,chatId:currentChatId})},150000,true)
    : Promise.reject(new Error("no fetch"));
  paintFetch.then(function(r){return r.json()}).then(function(data){
    if(state.stopped||state.done)return;
    if(data&&data.ok&&data.imageDataUrl){
      var img=new Image();
      img.onload=function(){
        if(state.stopped||state.done)return;
        animatePainting(state,ctx,kelikTracePlan(img),prompt);
      };
      img.onerror=function(){fallbackPainting(state,ctx,prompt)};
      img.src=data.imageDataUrl;
    }else fallbackPainting(state,ctx,prompt);
  }).catch(function(){
    if(!state.stopped&&!state.done)fallbackPainting(state,ctx,prompt);
  });
  return card;
}
function fallbackPainting(state,ctx,prompt){
  bubble("agent","Online painting is not available right now, so I am making it in offline style — it will not look like a real "+prompt+". With internet or login, I will make exactly what you ask.");
  animatePainting(state,ctx,kelikPaintPlan(prompt),prompt);
}
function animatePainting(state,ctx,plan,prompt){
  var card=state.card,title=state.title,brush=state.brush,stopBtn=state.stopBtn;
  card.setAttribute("data-painting-state","painting");
  card.setAttribute("data-painting-scene",plan.scene);
  card.setAttribute("data-painting-strokes",String(plan.strokes.length));
  title.textContent="Painting: "+prompt;
  // Flatten to segments with lengths; animate by distance so the
  // brush moves at a steady visible speed, stroke by stroke.
  var segs=[],total=0;
  plan.strokes.forEach(function(st){
    for(var i=0;i+3<st.pts.length;i+=2){
      var x1=st.pts[i],y1=st.pts[i+1],x2=st.pts[i+2],y2=st.pts[i+3];
      var len=Math.hypot(x2-x1,y2-y1);
      if(len<0.5)continue;
      segs.push({c:st.c,w:st.w,a:st.a,x1:x1,y1:y1,x2:x2,y2:y2,len:len,at:total});
      total+=len;
    }
  });
  var reduced=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var speed=reduced?total*10:Math.max(900,total/14); // ~14s a painting
  var drawn=0,idx=0,last=0;
  function drawSeg(sg,frac){
    var from=sg.drawnFrac||0;
    if(frac<=from)return;
    ctx.strokeStyle=sg.c;ctx.globalAlpha=sg.a;ctx.lineWidth=sg.w;
    ctx.beginPath();
    ctx.moveTo(sg.x1+(sg.x2-sg.x1)*from,sg.y1+(sg.y2-sg.y1)*from);
    ctx.lineTo(sg.x1+(sg.x2-sg.x1)*frac,sg.y1+(sg.y2-sg.y1)*frac);ctx.stroke();
    ctx.globalAlpha=1;sg.drawnFrac=frac;
  }
  function frame(ts){
    if(state.stopped||state.done)return;
    if(!last)last=ts;
    var budget=drawn+speed*Math.min(0.1,(ts-last)/1000);last=ts;
    var cur=null;
    while(idx<segs.length&&segs[idx].at+segs[idx].len<=budget){
      drawSeg(segs[idx],1);cur=segs[idx];idx++;
    }
    if(idx<segs.length){
      var sg=segs[idx],frac=Math.max(0,(budget-sg.at)/sg.len);
      if(frac>0)drawSeg(sg,frac);
      cur={x1:sg.x1,y1:sg.y1,x2:sg.x1+(sg.x2-sg.x1)*frac,y2:sg.y1+(sg.y2-sg.y1)*frac};
    }
    drawn=budget;
    if(cur){
      var bx=(cur.x2!==undefined?cur.x2:cur.x1),by=(cur.y2!==undefined?cur.y2:cur.y1);
      brush.style.left=(bx/10)+"%";brush.style.top=(by/6.25)+"%";
    }
    if(idx>=segs.length){
      state.done=true;brush.style.display="none";stopBtn.disabled=true;
      card.setAttribute("data-painting-state","done");
      title.textContent="Done: "+prompt;
      statusEl.textContent="Painting done. Download PNG se save kar lo.";
      bubble("agent","Painting is ready: "+prompt+". Tap Download PNG to save it.");
      scrollChatBottom();
      return;
    }
    state.raf=requestAnimationFrame(frame);
  }
  state.raf=requestAnimationFrame(frame);
  return card;
}
function handlePaintCommand(text,speakReply){
  var lower=String(text||"").toLowerCase();
  if(paintState&&!paintState.done&&
     (lower.indexOf("stop painting")>=0||lower.indexOf("painting band")>=0||lower.indexOf("painting rok")>=0)){
    bubble("user",text);stopPainting(false);return true;
  }
  var prompt=kelikParsePaint(text);
  if(!prompt)return false;
  bubble("user",text);
  var ur=false;
  var msg=ur?("Painting "+prompt+" — watch the brush, I will paint it live on the canvas.")
           :("Painting "+prompt+" — watch the brush, I will paint it live on the canvas.");
  bubble("agent",msg);statusEl.textContent=msg;setState("Painting");
  startPainting(prompt);
  if(speakReply)speak(msg);
  return true;
}
function ask(text,typed){heardEl.textContent=(typed?"You typed: ":"You said: ")+text;
  if(/^(stop|cancel|rok do|roko|band karo|rehne do)$/i.test(String(text||"").trim())&&(inFlightCount>0||activeRequests.length>0||kelikSpeaking)){bubble("user",text);return stopLatestTask()}
  if(handlePaintCommand(text,!typed))return Promise.resolve();if(handleCameraCommand(text,!typed))return Promise.resolve();return send({text:text},text,typed)}
function handleHeard(raw){
  var text=(raw||"").trim();if(!text)return Promise.resolve();
  if(isOwnEcho(text)){step("Ignored Kelik's own voice echo — not repeating it.");return Promise.resolve()}
  var stripped=stripOwnEcho(text);
  if(stripped!==text&&stripped.length>=3){step("Heard you over Kelik's voice — using your words only.");text=stripped}
  var hkey=normText(text),hnow=Date.now();
  if(hkey&&hkey===lastHeardKey&&hnow-lastHeardAt<3000){step("Ignored a duplicate hearing of the same words.");return Promise.resolve()}
  lastHeardKey=hkey;lastHeardAt=hnow;
  step("Heard: "+text);
  if(busy){step("New task started in parallel in its own tab — the earlier one keeps running in its tab.")}
  heardEl.textContent="You said: "+text;
  if(liveTalk){
    if(/\b(live baat band|live band|camera band|stop live|band karo)\b/i.test(text))return ask(text);
    return liveUtterance(text);
  }
  var lower=text.toLowerCase();
  if(awaitingPermission&&/^(yes|yeah|yep|allow|approve|okay|ok|sure|go ahead|do it|no|nope|deny|don'?t|do not|not now)\b/.test(lower)){
    card.style.display="none";
    return send({answer:/^(no|nope|deny|don|do not|not now)/.test(lower)?"deny":"once"},text);
  }
  // No wake word: listening only starts from the call button, so
  // everything heard during the call is for Kelik. A leading
  // "Kelik," is still accepted and stripped, never required.
  var command=text.replace(/^(hey |hi |hello )?(kelik|kelic|kelick|kellik|kellick|ke lick|ke leak|kalik|keelik)[\\s,.:;!-]*$/i,"").replace(/^(hey |hi |hello )?(kelik|kelic|kelick|kellik|kellick|ke lick|ke leak|kalik|keelik)[\\s,.:;!-]+/i,"").trim();
  if(!command){statusEl.textContent="Yes? Tell me what to do.";return speak("Yes?")}
  if(/^(stop listening|turn off|go to sleep)\\b/i.test(command)){stopContinuous();return Promise.resolve()}
  return ask(command);
}

document.querySelectorAll("[data-answer]").forEach(function(btn){btn.addEventListener("click",function(){var a=btn.getAttribute("data-answer");card.style.display="none";awaitingPermission=false;send({answer:a},a==="deny"?"Deny":"Allow "+a)})});
function loadChats(){fetch("/api/chats").then(function(r){return r.json()}).then(function(d){var list=document.getElementById("chatList");list.innerHTML="";(d.chats||[]).forEach(function(c){var row=document.createElement("div");row.className="chat-row"+(currentChatId===c.id?" current":"");row.setAttribute("aria-current",currentChatId===c.id?"true":"false");var open=document.createElement("button");open.type="button";open.textContent=c.title;open.className="chat-open";open.addEventListener("click",function(){openChat(c.id)});var del=document.createElement("button");del.type="button";del.textContent="Delete";del.className="chat-del";del.setAttribute("aria-label","Delete chat: "+c.title);del.addEventListener("click",function(){fetch("/api/chats/"+encodeURIComponent(c.id),{method:"DELETE"}).then(function(){if(currentChatId===c.id){currentChatId=null;logEl.innerHTML="";renderedMsgIds={}}loadChats()})});row.appendChild(open);row.appendChild(del);list.appendChild(row)});if(!(d.chats||[]).length)list.textContent="No chats yet. Say or type something and it will be saved here."}).catch(function(){})}
function openChat(id){fetch("/api/chats/"+encodeURIComponent(id)).then(function(r){return r.json()}).then(function(d){if(!d.chat)return;currentChatId=d.chat.id;awaitingPermission=false;card.style.display="none";logEl.innerHTML="";renderedMsgIds={};d.chat.turns.forEach(function(t,i){var imgName=null,txt=t.text;var m=t.image&&/^\\[Image: ([^\\]]+)\\]$/.exec(txt||"");if(m){imgName=m[1];txt=""}bubble(t.role==="user"?"user":"agent",txt,t.image?t.image.dataUrl:null,true,(d.chat.id||"chat")+":"+i+":"+(t.role||"agent"),imgName)});closeSidebar();statusEl.textContent="Chat opened. Continue talking."}).catch(function(){})}
function setSidebar(open){document.body.classList.toggle("sidebar-open",open);document.getElementById("chatsBtn").setAttribute("aria-expanded",open?"true":"false");document.getElementById("chatsBtn").setAttribute("aria-label",open?"Close chat history":"Open chat history");if(open)loadChats()}
function closeSidebar(){setSidebar(false)}
document.getElementById("chatsBtn").addEventListener("click",function(){setSidebar(!document.body.classList.contains("sidebar-open"))});
document.getElementById("closeSidebar").addEventListener("click",closeSidebar);
document.getElementById("sidebarScrim").addEventListener("click",closeSidebar);
document.addEventListener("keydown",function(e){if(e.key==="Escape")closeSidebar()});
document.getElementById("newChat").addEventListener("click",function(){fetch("/api/chats",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).then(function(r){return r.json()}).then(function(d){currentChatId=d.chat?d.chat.id:null;awaitingPermission=false;card.style.display="none";logEl.innerHTML="";renderedMsgIds={};closeSidebar();statusEl.textContent="New chat. Tell me what to do."}).catch(function(){currentChatId=null;logEl.innerHTML="";renderedMsgIds={}})});
// Attach image/file: preview chip with remove, paste and
// drag-drop too. Images are downscaled in the page (max
// 1280px) before sending, so uploads stay small and fast.
var pendingAttach=null;
function clearAttach(){pendingAttach=null;document.getElementById("attachPreview").style.display="none";document.getElementById("attachInput").value=""}
function showAttach(name,thumb){document.getElementById("attachName").textContent=name;var im=document.getElementById("attachThumb");if(thumb){im.src=thumb;im.style.display="block"}else{im.removeAttribute("src");im.style.display="none"}document.getElementById("attachPreview").style.display="block"}
// Click any attached image (preview chip or chat bubble) to see
// it full-screen; click anywhere / × / Escape closes it.
function openImageLightbox(src){if(!src)return;var box=document.getElementById("imageLightbox");document.getElementById("imageLightboxImg").src=src;box.style.display="flex"}
function closeImageLightbox(){var box=document.getElementById("imageLightbox");box.style.display="none";document.getElementById("imageLightboxImg").removeAttribute("src")}
document.getElementById("imageLightbox").addEventListener("click",closeImageLightbox);
document.getElementById("imageLightboxClose").addEventListener("click",function(e){e.stopPropagation();closeImageLightbox()});
document.addEventListener("keydown",function(e){if(e.key==="Escape")closeImageLightbox()});
document.getElementById("attachThumb").addEventListener("click",function(){var im=document.getElementById("attachThumb");if(im.getAttribute("src"))openImageLightbox(pendingAttach&&pendingAttach.dataUrl?pendingAttach.dataUrl:im.src)});
function setAttachFile(file){
  if(!file)return;
  if(file.size>6*1024*1024){statusEl.textContent="That file is too big (over 6 MB). Send a smaller one.";return}
  if(/^image[/](png|jpeg|webp|gif)$/.test(file.type)||/\.(png|jpe?g|webp|gif)$/i.test(file.name||"")){
    var url=URL.createObjectURL(file);var img=new Image();
    img.onload=function(){
      var scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));
      var c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
      c.getContext("2d").drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);
      var dataUrl=c.toDataURL("image/jpeg",0.85);
      var tc=document.createElement("canvas");var ts=Math.min(1,320/Math.max(c.width,c.height));tc.width=Math.max(1,Math.round(c.width*ts));tc.height=Math.max(1,Math.round(c.height*ts));tc.getContext("2d").drawImage(c,0,0,tc.width,tc.height);
      pendingAttach={kind:"image",name:file.name||"image.jpg",mimeType:"image/jpeg",dataUrl:dataUrl,previewDataUrl:tc.toDataURL("image/jpeg",0.8),colourPoints:colourPoints(c)};
      showAttach(pendingAttach.name,dataUrl);
      statusEl.textContent="Image attached. Write your question, or just press Send.";
    };
    img.onerror=function(){statusEl.textContent="That image could not be opened."};
    img.src=url;return;
  }
  if(/\.pdf$/i.test(file.name)||file.type==="application/pdf"){
    file.arrayBuffer().then(function(ab){
      var bytes=new Uint8Array(ab),bin="",CH=32768;
      for(var i=0;i<bytes.length;i+=CH){bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+CH))}
      pendingAttach={kind:"pdf",name:file.name,base64:btoa(bin)};
      showAttach(file.name,null);
      statusEl.textContent="PDF attached. Press Send and I will summarise it on this computer.";
    }).catch(function(){statusEl.textContent="That PDF could not be read."});
    return;
  }
  if(/[.](txt|md|csv|json|log)$/i.test(file.name)||/^text[/]/.test(file.type)){
    file.text().then(function(t){
      pendingAttach={kind:"text",name:file.name,text:t.slice(0,20000)};
      showAttach(file.name,null);
      statusEl.textContent="File attached. Write your question, or just press Send.";
    }).catch(function(){statusEl.textContent="That file could not be read."});
    return;
  }
  statusEl.textContent="Kelik can read images, text files and PDFs right now. That file type is not supported yet.";
}
document.getElementById("attachBtn").addEventListener("click",function(){document.getElementById("attachInput").click()});
document.getElementById("attachInput").addEventListener("change",function(e){setAttachFile(e.target.files&&e.target.files[0])});
document.getElementById("attachRemove").addEventListener("click",function(){clearAttach();statusEl.textContent="Attachment removed."});
document.addEventListener("paste",function(e){var items=(e.clipboardData&&e.clipboardData.files)||[];if(items.length&&/^image[/]/.test(items[0].type)){e.preventDefault();setAttachFile(items[0])}});
document.addEventListener("dragover",function(e){e.preventDefault()});
document.addEventListener("drop",function(e){e.preventDefault();var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)setAttachFile(f)});

// "Point where the red is": largest colour blob centroid per
// colour, computed here on the attach canvas (JPEG-safe).
function colourPoints(c){
  try{
    var w=c.width,h=c.height,d=c.getContext("2d").getImageData(0,0,w,h).data;
    var rules={red:function(r,g,b){return r>110&&r>g*1.55&&r>b*1.55},
      green:function(r,g,b){return g>90&&g>r*1.4&&g>b*1.25},
      blue:function(r,g,b){return b>90&&b>r*1.45&&b>g*1.2},
      yellow:function(r,g,b){return r>150&&g>140&&b<r*0.62&&b<g*0.62},
      orange:function(r,g,b){return r>170&&g>70&&g<180&&b<90&&r>g*1.35},
      purple:function(r,g,b){return r>70&&b>90&&g<r*0.75&&g<b*0.75},
      pink:function(r,g,b){return r>180&&g>90&&g<190&&b>120&&r>g*1.25},
      black:function(r,g,b){return Math.max(r,g,b)<45},
      white:function(r,g,b){return Math.min(r,g,b)>225}};
    var out={},step=Math.max(1,Math.floor(w/256));
    Object.keys(rules).forEach(function(name){
      var n=0,sx=0,sy=0;
      for(var y=0;y<h;y+=step)for(var x=0;x<w;x+=step){var i=(y*w+x)*4;
        if(d[i+3]>40&&rules[name](d[i],d[i+1],d[i+2])){n++;sx+=x;sy+=y}}
      if(n>=3)out[name]={x:(sx/n)/w,y:(sy/n)/h};
    });
    return out;
  }catch(e){return {}}
}
function bubblePoint(text,imageDataUrl,point){
  var d=document.createElement("div");d.className="bubble agent";
  var w=document.createElement("span");w.className="who";w.textContent="Kelik";d.appendChild(w);
  var wrap=document.createElement("div");wrap.className="pointWrap";
  var im=document.createElement("img");im.src=imageDataUrl;im.alt="Attached image with Kelik cursor";wrap.appendChild(im);
  var cur=document.createElement("div");cur.className="pointCursor";
  cur.innerHTML='<svg viewBox="0 0 24 24" width="34" height="34"><path d="M1 1 L17 11 L9.5 12.5 L13 20 L10 21.5 L6.5 13.5 L1 18 Z" fill="#ff7a59" stroke="#fff" stroke-width="1.5"/></svg>';
  cur.style.left="4%";cur.style.top="88%";wrap.appendChild(cur);d.appendChild(wrap);
  var b=document.createElement("div");b.className="md";b.innerHTML=renderMarkdown(text);d.appendChild(b);
  logEl.appendChild(d);im.addEventListener("load",scrollChatBottom);scrollChatBottom();
  requestAnimationFrame(function(){requestAnimationFrame(function(){
    cur.style.left="calc("+(point.x*100)+"% - 4px)";cur.style.top="calc("+(point.y*100)+"% - 3px)";
  })});
}
function sendImage(att,question,speakReply,displayText,hideImage){
  if(busy){statusEl.textContent="Still working on the last thing — one moment.";return Promise.resolve()}
  busy=true;busySince=Date.now();statusEl.textContent="Reading the image...";setState("Thinking / working");
  // Live talk: chat shows only the spoken text, never the
  // snapshot image. Manual attachments still show normally.
  // Large in-chat preview (CSS caps it at 320px; click enlarges
  // the full image). Filename rides under it in small text. The
  // vision request below still sends att.dataUrl unchanged.
  bubble("user",displayText!==undefined?displayText:(question||""),hideImage?null:(att.dataUrl||att.previewDataUrl),false,null,hideImage?null:(att.name||null));
  var sentChatId=currentChatId;
  return fetchTimeout("/api/image",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({text:question,chatId:sentChatId,image:{name:att.name,mimeType:att.mimeType,dataUrl:att.dataUrl,previewDataUrl:att.previewDataUrl,colourPoints:att.colourPoints||{}}})},120000,true)
    .then(function(r){return r.json()})
    .then(function(data){
      if(currentChatId!==sentChatId){statusEl.textContent="Reply saved in the other chat.";return}
      if(data.chatId)currentChatId=data.chatId;
      
      if(data.point&&!hideImage)bubblePoint(data.reply,att.dataUrl,data.point);else bubble("agent",data.reply);statusEl.textContent=data.ok?"Image read — the answer is below.":"Could not read the image — the reason is below.";
      if(speakReply)return speak(data.reply);
    })
    .catch(function(e){
      if(e&&e.kelikStopped){statusEl.textContent="Stopped.";return}
      var msg="I could not read that image — the local Kelik app is not connected. Start Kelik Voice on your PC and try again.";
      bubble("agent",msg);statusEl.textContent=msg;
      if(speakReply)return speak(msg);
    })
    .then(function(){busy=false;setState(continuous?"Listening":"Ready")});
}
// Camera mode: the camera turns on only when the user asks,
// a preview shows, and Kelik sends one snapshot only when the
// user presses Look or asks what it can see. No video is recorded.
var cameraStream=null,liveTalk=false,liveTimer=null,liveFrame=null;
function setCameraUi(on){ /* video call removed: no camera UI */ }
function stopCamera(quiet){
  stopLiveTalk(true);
  if(cameraStream){cameraStream.getTracks().forEach(function(t){t.stop()});cameraStream=null}
  var v=document.getElementById("cameraVideo");if(v)v.srcObject=null;
  setCameraUi(false);
  if(!quiet)statusEl.textContent="Camera is off. Kelik can no longer see anything.";
  step("Camera off.");
}
function startCamera(){ return Promise.resolve(false); /* video call removed for now */
  if(cameraStream)return Promise.resolve(true);
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){
    statusEl.textContent="The camera cannot run on this page. Press the camera button in the Kelik desktop app.";
    return Promise.resolve(false);
  }
  statusEl.textContent="Turning the camera on — choose Allow if asked for permission.";
  setCameraUi(true);
  // Desktop webcams often reject facingMode:"user" — fall back
  // to any camera instead of dead-ending (Zain: camera nahi khul raha).
  var gum=function(c){return navigator.mediaDevices.getUserMedia(c)};
  return gum({video:{facingMode:{ideal:"user"},width:{ideal:1280},height:{ideal:720}},audio:false})
    .catch(function(){return gum({video:true,audio:false})})
    .then(function(stream){
      cameraStream=stream;
      var v=document.getElementById("cameraVideo");v.srcObject=stream;
      stream.getVideoTracks().forEach(function(t){t.onended=function(){stopCamera(true);statusEl.textContent="The camera has stopped."}});
      setCameraUi(true);
      statusEl.textContent="Camera is on. Say or type: what do you see? Or press Look.";
      step("Camera on (preview only, nothing recorded).");
      return v.play().then(function(){return true}).catch(function(){return true});
    })
    .catch(function(err){
      var name=err&&err.name;
      statusEl.textContent=name==="NotAllowedError"
        ? "Camera permission was not given. In Windows Settings, Privacy and security, Camera, allow Kelik, then press the camera button."
        : name==="NotFoundError"||name==="OverconstrainedError"
        ? "No camera was found. Connect a camera and try again."
        : "The camera could not turn on. If another app is using it, close that app and try again.";
      setCameraUi(false);
      bubble("agent",statusEl.textContent);
      return false;
    });
}
function captureFrame(){
  var v=document.getElementById("cameraVideo");
  if(!cameraStream||!v||!v.videoWidth)return null;
  var scale=Math.min(1,768/Math.max(v.videoWidth,v.videoHeight));
  var c=document.createElement("canvas");c.width=Math.max(1,Math.round(v.videoWidth*scale));c.height=Math.max(1,Math.round(v.videoHeight*scale));
  var ctx=c.getContext("2d");ctx.translate(c.width,0);ctx.scale(-1,1);ctx.drawImage(v,0,0,c.width,c.height);
  var tc=document.createElement("canvas");var ts=Math.min(1,320/Math.max(c.width,c.height));tc.width=Math.max(1,Math.round(c.width*ts));tc.height=Math.max(1,Math.round(c.height*ts));tc.getContext("2d").drawImage(c,0,0,tc.width,tc.height);
  return {name:"camera.jpg",mimeType:"image/jpeg",dataUrl:c.toDataURL("image/jpeg",0.75),previewDataUrl:tc.toDataURL("image/jpeg",0.8),at:Date.now()};
}
function cameraSnapshot(question,speakReply,displayText,silent){
  var att=captureFrame()||liveFrame;
  if(!att){statusEl.textContent="The camera is not ready yet — wait a moment and press Look.";return Promise.resolve()}
  step("Camera snapshot taken — sending to vision.");
  return sendImage(att,question||"What can you see through the camera? Describe what is visible, and read any text you can see. Reply in English.",speakReply,displayText,silent||liveTalk);
}
// Live talk: camera + continuous listening. A frame is
// refreshed in memory every 4 seconds (never sent or saved);
// when the user speaks, that moment's snapshot goes with
// their words and Kelik replies naturally and briefly.
function setLiveUi(){ /* video call removed */ }
function startLiveTalk(){ return Promise.resolve(false); /* video call removed */
  return startCamera().then(function(ok){
    if(!ok)return false;
    liveTalk=true;setLiveUi();
    if(liveTimer)clearInterval(liveTimer);
    liveFrame=captureFrame();
    liveTimer=setInterval(function(){if(liveTalk){var f=captureFrame();if(f)liveFrame=f}},4000);
    if(!continuous)startContinuous();
    statusEl.textContent="Live talk started. Speak — I am listening and watching through the camera.";
    step("Live talk on: continuous voice; snapshot only for visual questions.");
    speak("I can see and hear you. What would you like to talk about?");
    return true;
  });
}
function stopLiveTalk(quiet){
  if(liveTimer){clearInterval(liveTimer);liveTimer=null}
  liveFrame=null;
  if(!liveTalk)return;
  liveTalk=false;setLiveUi();
  if(!quiet)statusEl.textContent="Live talk is off.";
  step("Live talk off.");
}
function isVisualQuestion(text){
  var t=String(text||"").toLowerCase();
  // Deictic visual questions always mean the camera, never
  // internet search (Zain: "how many fingers are these" was
  // web-searched while the camera was on).
  if(/\\b(what do you see|what can you see|what are you seeing|look at (me|this|that|my hand)|camera se dekho|dekho kya|kya dikh raha|kya dikhai de raha|ye kya hai|yeh kya hai|what is this|is mein kya|isme kya|parho ye|read this|can you see me|do you see me|how do i look|main kaisa lag|kaisa lag raha|kya pehna|what am i wearing|what am i holding|what am i doing|what is in my hand|mere haath mein|mere hath mein|haath mein kya|hath mein kya|haath mein kitni|hath mein kitni|kitni ungliyan|ungliyan kitni|mere peeche|behind me|in front of me|samne kya|saamne kya|peeche kya)\\b/.test(t))return true;
  if(/\\bhow many (fingers|hands|people|persons|objects|items|things)\\b[^?]*\\b(these|this|there|here|you see|i am showing|showing|in my hand|in the (picture|image|camera))\\b/.test(t))return true;
  if(/\\b(count (my|the|these) fingers|fingers are these|fingers do you see|what colou?r is (my|this|the)|colou?r of my|mera rang|is ka rang|ye rang|thumbs up|peace sign|what gesture|am i pointing)\\b/.test(t))return true;
  // Camera already on: counting/colour/holding questions are
  // about what is in frame, not general knowledge.
  if(typeof cameraStream!=="undefined"&&cameraStream&&/\\b(how many|count|kitne|kitni|what colou?r|konsa rang|kaun sa rang|holding|pakra|pakda|wearing|pehna|fingers|ungliyan|haath|hath|hand|gesture|pointing|background|peeche|samne|saamne)\\b/.test(t))return true;
  return false;
}
function liveUtterance(text){
  heardEl.textContent="You said: "+text;
  // Snapshot ONLY for visual questions. Knowledge/maths/general
  // ("what is psl") answer normally — no snapshot, no vision error.
  if(!isVisualQuestion(text))return ask(text,false);
  var prompt="Live camera conversation. The user just said: \\\""+text+"\\\". The attached image was taken from the camera at this moment. Reply naturally, warmly and briefly (1-3 sentences), like a friend sitting opposite. Reply in English only. Mention what is visible only when it is relevant; do not describe the image in every reply. Never identify a person by name.";
  return cameraSnapshot(prompt,true,text,true);
}
function handleCameraCommand(text,speakReply){
  // Video call removed for now (Zain: "video call hata do abhi
  // k liye just call") — voice call only. Image attach reading
  // stays. Camera/live-talk asks get a clean honest reply.
  var t=String(text||"").toLowerCase();
  if(/\\b(live baat|live talk|camera kholo|camera on|camera lagao|camera chalao|open (the )?camera|turn on (the )?camera|start (the )?camera|video call|what do you see|can you see me|kya dikh raha)\\b/.test(t)){
    var ur=false;
    var msg=ur?"Video call is off for now — voice call only. Attach an image and I'll read it."
      :"Video call is off for now — voice call only. Attach an image and I'll read it.";
    bubble("agent",msg);statusEl.textContent=msg;
    if(speakReply)speak(msg);
    return true;
  }
  return false;
}
window.addEventListener("beforeunload",function(){stopCamera(true)});
document.getElementById("typeForm").addEventListener("submit",function(e){e.preventDefault();var box=document.getElementById("typeBox");var text=box.value.trim();box.value="";
  if(pendingAttach&&pendingAttach.kind==="image"){var att=pendingAttach;clearAttach();sendImage(att,text);return}
  if(pendingAttach&&pendingAttach.kind==="pdf"){var pf=pendingAttach;clearAttach();sendPdf(pf,text);return}
  if(pendingAttach&&pendingAttach.kind==="text"){var tf=pendingAttach;clearAttach();ask((text||"Read this file and tell me what it says.")+"\\n\\n[Attached file: "+tf.name+"]\\n"+tf.text,true);return}
  if(text)ask(text,true)});
var Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
var rec=null,recRunning=false;
function browserListenOnce(){
  return new Promise(function(resolve){
    if(!Recognition){resolve({unavailable:true,error:"This browser cannot listen. Use the Kelik desktop app on Windows, Chrome or Edge, or type below."});return}
    if(!rec){
      rec=new Recognition();rec.interimResults=true;rec.continuous=false;try{rec.maxAlternatives=5}catch(e){}
    }
    rec.lang=voicePrefs.language||"${VOICE_INTERFACE_LANG}";
    var finalText="";
    rec.onresult=function(e){var text="";for(var i=0;i<e.results.length;i++){var best=e.results[i][0],bestScore=-1;for(var j=0;j<e.results[i].length;j++){var alt=e.results[i][j],score=(alt.confidence||0)+(/\b(open|close|shut|play|chrome|crome|youtube|you tube|website|search|click|mouse|type|pasoori|stop listening|kholo|band karo|chalao)\b/i.test(alt.transcript)?0.2:0);if(score>bestScore){bestScore=score;best=alt}}text+=best.transcript}heardEl.textContent="\u25cf Hearing: "+text;try{var lt=text.toLowerCase();if(/\\b(nahi|no|stop|ruko|mat karo|rehne do)\\b/.test(lt)){statusEl.textContent="Okay, stopped. Say it again when ready."}else if(/\\b(open|kholo|chalao)\\b/.test(lt)&&/\\b(youtube|google|facebook|wikipedia|2048)\\b/.test(lt)&&!/\\b(send|bhej|pay|buy|delete|post|password|otp)\\b/.test(lt)){statusEl.textContent="Got it — getting it ready…"}}catch(err){}if(e.results[e.results.length-1].isFinal)finalText=text.trim()};
    rec.onend=function(){recRunning=false;resolve(finalText?{text:finalText}:{noSpeech:true})};
    rec.onerror=function(e){
      recRunning=false;
      if(e.error==="not-allowed"||e.error==="service-not-allowed")resolve({blocked:true,error:"Microphone is blocked. Allow the microphone for Kelik, then tap the microphone — or type below."});
      else if(e.error==="audio-capture")resolve({blocked:true,error:"No microphone was found. Plug one in or check Windows sound settings, then tap the microphone."});
      else if(e.error==="network")resolve({blocked:true,error:"This browser has no speech service, so Kelik cannot hear here. Use the Kelik desktop app on Windows (it hears with Whisper offline), or kelik voice-app in Chrome or Edge — or type below."});
      else resolve({noSpeech:true});
    };
    try{if(!kelikSpeaking)speechSynthesis.cancel();rec.start();recRunning=true}catch(e){resolve({noSpeech:true})}
  });
}
function nativeListenOnce(){
  return fetch("/api/listen",{method:"POST",headers:{"content-type":"application/json"},body:"{}"})
    .then(function(r){return r.json().then(function(data){return{status:r.status,data:data}})})
    .then(function(out){
      if(out.data&&out.data.text)return{text:out.data.text};
      if(out.status===501||(out.data&&out.data.unavailable))return{unavailable:true};
      var err=(out.data&&out.data.error)||"";
      if(/did not hear/i.test(err))return{noSpeech:true};
      return{blocked:true,error:err||"Kelik could not listen on this PC. Check the microphone, or type below."};
    })
    .catch(function(){return{unavailable:true}});
}
function listenLoop(){
  if(loopRunning)return;loopRunning=true;var gen=loopGen;
  function step(){
    if(!continuous||gen!==loopGen){loopRunning=false;return}
    var next=nativeMode===false?browserListenOnce():nativeListenOnce();
    next.then(function(out){
      if(out.unavailable&&nativeMode!==false){nativeMode=false;return browserListenOnce()}
      if(out.text)nativeMode=nativeMode===null?true:nativeMode;
      return out;
    }).then(function(out){
      if(!continuous||gen!==loopGen){loopRunning=false;return}
      if(out.blocked){statusEl.textContent=out.error+" Kelik keeps trying — fix the microphone and just speak.";setTimeout(step,6000);return}
      var p=out.text?handleHeard(out.text):Promise.resolve();
      return p.then(function(){setTimeout(step,50)});
    }).catch(function(){setTimeout(step,600)});
  }
  step();
}
function startContinuous(){
  if(voicePrefs.microphone===false){statusEl.textContent="Microphone is off in Settings. Turn it on there, or type below.";return}
  continuous=true;setMicLabel();setState("Listening");
  statusEl.textContent="Listening. Tell me what to do.";
  if(whisperMode&&micStream)return;
  bootEngine();
}
function stopContinuous(){
  if(liveTalk){stopLiveTalk(true);stopCamera(true)}
  continuous=false;loopGen++;whisperMode=false;setMicLabel();
  if(!testMode)stopCapture();
  if(rec&&recRunning)try{rec.stop()}catch(e){}
  statusEl.textContent="Call ended. Tap the coral call button to start listening again.";
}
mic.addEventListener("click",function(){continuous?stopContinuous():startContinuous()});
var engineLine=document.getElementById("engineLine"),levelWrap=document.getElementById("levelWrap"),levelBar=document.getElementById("levelBar");
var loopGen=0,whisperMode=false,testMode=false,micStream=null,audioCtx=null,analyser=null,processor=null;
var speaking=false,speechChunks=[],silenceMs=0,speechMs=0,noiseFloor=0.01,transcribing=false,lastHeardText="";
var utteranceDuringSpeech=false,utterancePeakRms=0,loudMs=0,pendingDuringSpeech=false,lastLoudChunk=0,partialAt=0,transcribeQueue=[],preChunks=[],partialBusy=false,engineKnownInstalled=false;
var livePartialText="",livePartialChunk=-1,utteranceStartAt=0,speechEndAt=0,lastHearingMs=0;
var awaitingPartial=null,partialSnapChunk=-1;
// Realtime STT endpoint (Zain 2026-12-18: voice call understanding
// mein time leta hai): complete command partial sends at 400ms
// silence, punctuation 450ms, short 550ms, default 750ms, trailing
// connector (aur/and/to/ka...) still waits 1100ms so a mid-sentence
// pause never cuts the final words. Transcription starts at 150ms
// silence (pre-transcribe) so Whisper runs inside the wait.
function endpointMs(){var t=(livePartialText||"").trim().toLowerCase();if(!t)return 750;if(/\b(aur|and|to|ka|ki|ke|mein|par|phir|then|with|for|the|a|bhi|wala|wali)$/.test(t))return 1100;if(/[.!?]$/.test(t))return 450;var w=t.split(/\s+/).filter(Boolean);if(w.length>=2&&provisionalIntent(t).route==="mini")return 400;if(speechMs<1500)return 550;return 750}
function showLivePartial(text){if(!text)return;var t=String(text).trim();if(!t)return;if(livePartialText&&t.length<livePartialText.length&&livePartialText.indexOf(t)===0)return;livePartialText=t;heardEl.textContent="\u25cf Hearing: "+t;statusEl.textContent="\u25cf Hearing you\u2026"}
var voiceMetrics=window.__kelikVoiceMetrics=window.__kelikVoiceMetrics||[];
function voiceMark(name,detail){try{voiceMetrics.push({name:name,at:Date.now(),detail:detail||""});if(voiceMetrics.length>200)voiceMetrics.shift()}catch(e){}}
var provisionalIntentState=null;
function provisionalIntent(text){var t=" "+String(text||"").trim().toLowerCase()+" ";
 function make(intent,route,safe){return{intent:intent,route:route,provisional:true,execute:false,safePreparation:!!safe}}
 if(/\b(delete|send|bhej|pay|buy|password|otp|publish|post karo|install)\b/.test(t))return make("risky","guarded");
 if(/\b(stop|ruko|band karo|rehne do|cancel)\b/.test(t))return make("stop","mini",true);
 if(/\b(website|site)\b/.test(t)&&/\b(banao|create|make|build)\b/.test(t))return make("website","mini",true);
 if(/\b(open|kholo|khol do)\b/.test(t))return make("open","mini",true);
 if(/\b(play|chalao|gana|song)\b/.test(t))return make("play","mini",true);
 if(/\b(search|dhundo|find)\b/.test(t))return make("search","mini",true);
 if(/\b(mute|volume|awaz|awaaz|brightness|roshni|screenshot|wifi|wi-fi|battery|band kardo|band karo)\b/.test(t))return make("pc","mini",true);
 if(/\b(kya|kyun|kaise|what|why|how|explain|samjhao)\b/.test(t))return make("question","brain");
 return make("unknown","brain")}
function noteProvisionalIntent(text){provisionalIntentState=provisionalIntent(text);voiceMark("early-intent",provisionalIntentState.intent+":"+provisionalIntentState.route);
 // Preparation only: a partial NEVER executes, especially risky/ambiguous.
 if(provisionalIntentState.safePreparation)statusEl.textContent="Got it — getting it ready\u2026";return provisionalIntentState}
function dispatchHeardText(text,during){
  lastHearingMs=Math.max(0,Date.now()-speechEndAt);
  voiceMark("final-transcript","partial-reused");step("Transcript (live partial reused, heard in "+lastHearingMs+"ms after speech ended): "+text);
  if(during&&kelikSpeaking&&!isOwnEcho(text)){stopSpeakingNow();setState("Listening")}
  if(!isOwnEcho(text)){lastHeardText=text;heardEl.textContent="You said: "+text;if(continuous)handleHeard(text)}
  else statusEl.textContent=kelikSpeaking?"Speaking\u2026":"Listening. Tell me what to do.";
}
// One partial request at a time. If the endpoint fires while a
// partial covering all loud audio is still transcribing, the final
// WAITS for that partial instead of queueing a duplicate full
// transcription behind it (that queue was the slow understanding).
function requestPartial(rate){
  if(partialBusy||transcribing)return;
  partialAt=speechMs;partialBusy=true;
  var snap=speechChunks.slice(0,lastLoudChunk+1);var snapChunk=lastLoudChunk;partialSnapChunk=snapChunk;
  fetchTimeout("/api/transcribe",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({wavBase64:encodeWav(snap,rate),partial:true})},20000)
    .then(function(r){return r.json()})
    .then(function(d){partialBusy=false;partialSnapChunk=-1;
      if(awaitingPartial){var aw=awaitingPartial;awaitingPartial=null;
        if(d&&d.text&&snapChunk>=aw.lastLoud){dispatchHeardText(d.text,aw.during);return}
        transcribeUtterance(aw.chunks,aw.rate,aw.during);return}
      if(d&&d.text&&speaking){livePartialChunk=snapChunk;if(!livePartialText)voiceMark("first-partial");showLivePartial(d.text);noteProvisionalIntent(d.text);
        // Early barge-in: real words that are not Kelik's own
        // voice stop Kelik speaking at once, no waiting for
        // the full utterance to finish.
        if(kelikSpeaking&&d.text.trim().split(/\s+/).length>=2&&!isOwnEcho(d.text)){stopSpeakingNow();step("You interrupted — Kelik stopped speaking and is listening.");setState("Listening")};}})
    .catch(function(){partialBusy=false;partialSnapChunk=-1;
      if(awaitingPartial){var aw=awaitingPartial;awaitingPartial=null;transcribeUtterance(aw.chunks,aw.rate,aw.during)}});
}
function setEngineLine(text){if(engineLine)engineLine.textContent=text}
function versionLabel(){var m=/Kelik Voice ([0-9.]+)/.exec(document.title);return m?("Kelik "+m[1]):"Kelik"}
function encodeWav(chunks,sampleRate){
  var total=0,i;for(i=0;i<chunks.length;i++)total+=chunks[i].length;
  var ratio=sampleRate/16000,outLen=Math.floor(total/ratio),pcm=new Int16Array(outLen);
  // Anti-aliased downsample: average each output sample's input
  // window instead of nearest-neighbour picking (48k->16k picking
  // folded high frequencies into the speech band = wrong words).
  var ci=0,co=0,base=0;
  function sampleAt(idx){while(ci<chunks.length&&idx>=base+chunks[ci].length){base+=chunks[ci].length;ci++}return ci<chunks.length?(chunks[ci][idx-base]||0):0}
  for(i=0;i<outLen;i++){var a=Math.floor(i*ratio),b=Math.max(a+1,Math.floor((i+1)*ratio)),sum=0;for(var j=a;j<b;j++)sum+=sampleAt(j);var v=sum/(b-a);v=Math.max(-1,Math.min(1,v));pcm[i]=v<0?v*32768:v*32767}
  var buf=new ArrayBuffer(44+pcm.length*2),view=new DataView(buf);
  function wstr(o,t){for(var j=0;j<t.length;j++)view.setUint8(o+j,t.charCodeAt(j))}
  wstr(0,"RIFF");view.setUint32(4,36+pcm.length*2,true);wstr(8,"WAVEfmt ");view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);wstr(36,"data");view.setUint32(40,pcm.length*2,true);
  for(i=0;i<pcm.length;i++)view.setInt16(44+i*2,pcm[i],true);
  var bytes=new Uint8Array(buf),bin="";for(i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+8192));
  return btoa(bin);
}
function drainTranscribeQueue(){var n=transcribeQueue.shift();if(n)setTimeout(function(){transcribeUtterance(n[0],n[1],n[2])},10)}
function transcribeUtterance(chunks,sampleRate,duringSpeechFlag){
  if(!chunks.length)return;
  if(transcribing){transcribeQueue.push([chunks,sampleRate,duringSpeechFlag]);return}
  transcribing=true;statusEl.textContent="Heard you — understanding…";var transcribeStartedAt=Date.now();
  fetchTimeout("/api/transcribe",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({wavBase64:encodeWav(chunks,sampleRate)})},45000)
    .then(function(r){return r.json()})
    .then(function(d){
      transcribing=false;drainTranscribeQueue();
      if(d&&d.text){
        var duringSpeech=!!duringSpeechFlag;
        if(isOwnEcho(d.text)){
          // Kelik heard its own speaker voice. Never stop the
          // call or the reply for that — just keep listening.
          step("Ignored Kelik's own voice echo — still listening.");
          statusEl.textContent=kelikSpeaking?"Speaking…":"Listening. Tell me what to do.";
          return;
        }
        if(duringSpeech&&kelikSpeaking){
          // Real interruption: words Kelik did not just say.
          stopSpeakingNow();step("You interrupted — Kelik stopped speaking and is listening.");setState("Listening");
        }
        lastHeardText=d.text;heardEl.textContent="You said: "+d.text;voiceMark("final-transcript");lastHearingMs=speechEndAt?Math.max(0,Date.now()-speechEndAt):(Date.now()-transcribeStartedAt);step("Transcript ("+(d.ms||"?")+"ms, heard in "+lastHearingMs+"ms after speech ended): "+d.text);
        if(testMode){testMode=false;levelWrap.style.display="none";document.getElementById("testMic").textContent="Test my microphone";statusEl.textContent="Microphone test heard: "+d.text+" — test off, commands work again.";show(d.text,"Microphone test: I heard that clearly. Test is off now.");return}
        if(continuous)handleHeard(d.text);else step("Not dispatched: microphone is off. Tap the microphone.");
      }else if(testMode){
        statusEl.textContent="Microphone test: I did not hear words. Speak close to the microphone and try again.";
      }else if(continuous){
        statusEl.textContent="Listening. Tell me what to do.";
      }
    })
    .catch(function(){transcribing=false;drainTranscribeQueue();step("Transcription timed out or failed — speak again.");statusEl.textContent="I could not transcribe that. Speak again."});
}
function stopCapture(){
  if(processor){try{processor.disconnect()}catch(e){}processor=null}
  if(analyser){try{analyser.disconnect()}catch(e){}analyser=null}
  if(micStream){micStream.getTracks().forEach(function(t){t.stop()});micStream=null}
  if(audioCtx){try{audioCtx.close()}catch(e){}audioCtx=null}
  speaking=false;speechChunks=[];
}
function startCapture(){
  if(micStream)return Promise.resolve(true);
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return Promise.resolve(false);
  return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
    .then(function(stream){
      micStream=stream;
      audioCtx=new (window.AudioContext||window.webkitAudioContext)();
      var source=audioCtx.createMediaStreamSource(stream);
      analyser=audioCtx.createAnalyser();analyser.fftSize=512;source.connect(analyser);
      processor=audioCtx.createScriptProcessor(1024,1,1);
      source.connect(processor);processor.connect(audioCtx.destination);
      var rate=audioCtx.sampleRate;
      processor.onaudioprocess=function(e){
        var input=e.inputBuffer.getChannelData(0),sum=0,i;
        for(i=0;i<input.length;i++)sum+=input[i]*input[i];
        var rms=Math.sqrt(sum/input.length);
        if(levelBar)levelBar.style.width=Math.min(100,Math.round(rms*420))+"%";
        if(!continuous&&!testMode)return;
        var frameMs=input.length/rate*1000;
        var inEchoWindow=kelikSpeaking||Date.now()<echoGuardUntil;
        if(!speaking){
          // Freeze the noise floor while Kelik speaks: its own
          // speaker voice must not raise the bar for the user.
          if(!inEchoWindow)noiseFloor=noiseFloor*0.95+rms*0.05;
          preChunks.push(new Float32Array(input));if(preChunks.length>8)preChunks.shift();
          var startBar=inEchoWindow?Math.max(0.045,noiseFloor*5):Math.max(0.018,noiseFloor*3.2);
          if(rms>startBar){
            // Energy alone NEVER stops Kelik: native Windows
            // voice plays outside the browser audio pipeline, so
            // echoCancellation cannot remove it from the mic and
            // Kelik's own voice easily crosses any loudness bar.
            // Capture as a candidate; the transcript decides.
            speaking=true;speechChunks=preChunks.slice();preChunks=[];speechMs=frameMs;silenceMs=0;livePartialText="";livePartialChunk=-1;partialAt=0;utteranceStartAt=Date.now();
            voiceMark("speech-detected");utteranceDuringSpeech=inEchoWindow;utterancePeakRms=rms;loudMs=0;
            if(!kelikSpeaking){statusEl.textContent="● Hearing you…";setState("Listening")}
            if(liveTalk){var lf=captureFrame();if(lf)liveFrame=lf}
          }
          return;
        }
        speechChunks.push(new Float32Array(input));speechMs+=frameMs;
        if(rms>=Math.max(0.012,noiseFloor*2))lastLoudChunk=speechChunks.length-1;
        if(rms>utterancePeakRms)utterancePeakRms=rms;
        // No energy barge-in: Kelik's own speaker voice crosses
        // any loudness bar (Zain: "apni voice na sunny"). Only a
        // transcript that is NOT Kelik's own words interrupts.
        if(rms<Math.max(0.012,noiseFloor*2))silenceMs+=frameMs;else silenceMs=0;
        // Interim transcript while speaking (display + early
        // intent only, never executes). Not started once silence
        // is building — the pre-transcribe below owns that window,
        // so a stale partial never blocks the final.
        if(speechMs>250&&speechMs-partialAt>350&&silenceMs<150)requestPartial(rate);
        // Pre-transcribe: 150ms of silence and the snapshot is
        // newer than the last partial — start Whisper NOW, inside
        // the endpoint wait, so understanding is mostly done by
        // the time the endpoint fires.
        if(silenceMs>=150&&speechMs>250&&livePartialChunk<lastLoudChunk)requestPartial(rate);
        if((silenceMs>endpointMs()&&speechMs>200)||speechMs>20000){
          // Trim trailing silence chunks: Whisper gets only the
          // spoken part, so it answers sooner.
          var chunks=speechChunks.slice(0,lastLoudChunk+2);
          speechEndAt=Date.now()-(silenceMs||0);
          var reusePartial=(livePartialText&&livePartialChunk>=lastLoudChunk)?livePartialText:"";
          var endLoud=lastLoudChunk;
          speaking=false;speechChunks=[];silenceMs=0;speechMs=0;lastLoudChunk=0;partialAt=0;livePartialText="";livePartialChunk=-1;
          pendingDuringSpeech=utteranceDuringSpeech;var during=pendingDuringSpeech;utteranceDuringSpeech=false;
          if(reusePartial&&!partialBusy){
            // Partial already transcribed exactly this audio (no
            // loud chunk after its snapshot): send it now instead
            // of transcribing the whole sentence again.
            dispatchHeardText(reusePartial,during);
          }else if(partialBusy&&partialSnapChunk>=endLoud){
            // Pre-transcribe still running on exactly this audio:
            // wait for it, never queue a duplicate final behind it.
            awaitingPartial={chunks:chunks,rate:rate,during:during,lastLoud:endLoud};
            statusEl.textContent="Heard you — understanding\u2026";
          }else transcribeUtterance(chunks,rate,during);
        }
      };
      return true;
    })
    .catch(function(){return false});
}
function startWhisper(){
  return startCapture().then(function(ok){
    if(!ok){
      setEngineLine(versionLabel()+" · Listening engine: Windows fallback (microphone capture was blocked)");
      statusEl.textContent="Microphone is blocked for Kelik. Allow it in Windows Settings, Privacy and security, Microphone — Kelik keeps trying with the fallback.";
      whisperMode=false;listenLoop();return false;
    }
    whisperMode=true;
    setEngineLine(versionLabel()+" · Listening engine: Whisper base.en (offline, on this PC)");
    statusEl.textContent="Listening. Tell me what to do.";
    return true;
  });
}
function pollEngineInstall(){
  fetch("/api/engine").then(function(r){return r.json()}).then(function(d){
    if(d&&d.installed){
      loopGen++;whisperMode=false;
      if(continuous)startWhisper();
      return;
    }
    if(d&&d.installing){
      setEngineLine(versionLabel()+" · Downloading hearing engine… "+(d.percent||0)+"% · Windows fallback listening meanwhile");
      setTimeout(pollEngineInstall,1200);return;
    }
    if(d&&d.error){
      setEngineLine(versionLabel()+" · Listening engine: Windows fallback (hearing engine download failed: "+d.error+")");
      return;
    }
    setTimeout(pollEngineInstall,1200);
  }).catch(function(){setTimeout(pollEngineInstall,3000)});
}
function bootEngine(){
  if(engineKnownInstalled){if(continuous)startWhisper();return}
  fetch("/api/engine").then(function(r){return r.json()}).then(function(d){
    if(d&&d.installed){engineKnownInstalled=true;if(continuous)startWhisper();return}
    if(d&&d.available){
      setEngineLine(versionLabel()+" · Downloading hearing engine (about "+(d.downloadMb||69)+" MB, once)… Windows fallback listening meanwhile");
      fetch("/api/engine/install",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).catch(function(){});
      listenLoop();pollEngineInstall();return;
    }
    setEngineLine(versionLabel()+" · Listening engine: browser speech");
    listenLoop();
  }).catch(function(){
    setEngineLine(versionLabel()+" · Listening engine: browser speech");
    listenLoop();
  });
}
document.getElementById("secureClose").addEventListener("click",function(){var i=document.getElementById("secureInput");i.value="";document.getElementById("secureCard").style.display="none";document.body.classList.remove("card-open");var scr=window.secureCardRequest;window.secureCardRequest=null;if(scr&&scr.nonce)fetchTimeout("/api/secure-password/cancel",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({nonce:scr.nonce})},10000).catch(function(){})});
function secureOk(){var i=document.getElementById("secureInput");var pw=i.value;i.value="";document.getElementById("secureCard").style.display="none";document.body.classList.remove("card-open");var scr=window.secureCardRequest;window.secureCardRequest=null;if(!pw||!scr||!scr.nonce){pw="";bubble("agent","The secure card expired — keep the login page open and ask again for a new card. No password was filled anywhere.");return}statusEl.textContent="Working...";fetchTimeout("/api/secure-password",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:pw,nonce:scr.nonce})},70000).then(function(r){return r.json()}).then(function(d){pw="";bubble("agent",d.reply||"Done.");statusEl.textContent="Ready"}).catch(function(){pw="";bubble("agent","Could not fill the password. Please try again.");statusEl.textContent="Ready"}) }
document.getElementById("secureBrowser").addEventListener("click",secureOk);
document.getElementById("secureInput").addEventListener("keydown",function(e){if(e.key==="Enter"){e.preventDefault();secureOk()}});
document.getElementById("openBrowser").addEventListener("click",function(){ask("open browser")});
document.getElementById("testVoice").addEventListener("click",function(){
  statusEl.textContent="Testing voice…";
  speakNative("Hello, I am Kelik. I can speak.").then(function(r){
    if(speakResultOk(r)){lastSpeakError="";statusEl.textContent="Voice test spoken"+(r.voice?" with "+r.voice:"")+". If you heard nothing, check Windows sound output and volume."}
    else showSpeakFailure(r&&r.error);
  });
});
document.getElementById("testMic").addEventListener("click",function(){
  testMode=!testMode;
  levelWrap.style.display=testMode?"block":"none";
  this.textContent=testMode?"Stop microphone test":"Test my microphone";
  if(testMode){
    statusEl.textContent="Microphone test: speak now. The bar should move, then Kelik shows what it heard.";
    heardEl.textContent=lastHeardText?("Last heard: "+lastHeardText):"";
    startCapture().then(function(ok){if(!ok)statusEl.textContent="Microphone is blocked or missing. Check Windows Settings, Privacy and security, Microphone."});
  }else{
    statusEl.textContent=continuous?"Listening. Tell me what to do.":"Tap the coral call button to start listening.";
    if(!continuous)stopCapture();
  }
});
document.getElementById("testMouse").addEventListener("click",function(){
  ask("test mouse");
});
fetch("/api/settings").then(function(r){return r.json()}).then(function(s){
  var m=s&&s.model;
  document.getElementById("brainLine").textContent=m&&m.provider?"Ready for everyday commands and open-ended work.":"Ready for everyday commands. Add a free key in Settings for open-ended work.";
  var sel=document.getElementById("chatModelSelect");
  if(sel&&m){var v=(m.provider||"").toLowerCase();if(v==="gemini")v="google";if(v==="claude")v="anthropic";if(v==="loyal-6gb"||v==="loyal 6gb")v="loyal";sel.value=v;if(sel.value!==v)sel.value="";}
}).catch(function(){});
(function(){var sel=document.getElementById("chatModelSelect");if(!sel)return;
  sel.addEventListener("change",function(){
    var v=sel.value;var label=sel.options[sel.selectedIndex]?sel.options[sel.selectedIndex].textContent:v;
    statusEl.textContent="Switching model to "+label+"…";
    // Partial save: server merge keeps the saved API key and every
    // other setting. Name/base URL reset so the chosen provider's
    // defaults apply (custom values live in Settings).
    fetch("/api/settings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({model:{provider:v,name:"",baseUrl:""}})})
    .then(function(r){return r.json()}).then(function(s){
      if(s&&s.error){statusEl.textContent="Model was not changed. "+s.error;return}
      statusEl.textContent=v==="loyal"?"Model: Loyal 27B on this PC. Keep its llama-server window open, then ask me anything.":v?"Model: "+label+". Add its key in Settings if you have not yet.":"Model: Kelik Mini (built in).";
      var bl=document.getElementById("brainLine");if(bl)bl.textContent=v?"Ready for everyday commands and open-ended work.":"Ready for everyday commands. Add a free key in Settings for open-ended work.";
    }).catch(function(){statusEl.textContent="Model was not changed — Kelik settings could not be reached on this PC."});
  });})();
fetch("/api/settings").then(function(r){return r.json()}).then(function(s){
  if(s&&s.voice)voicePrefs=s.voice;
  continuous=false;setMicLabel();
  statusEl.textContent=voicePrefs.microphone===false?"Microphone is off in Settings. Turn it on there, or type below.":"Tap the coral call button to start listening.";
}).catch(function(){continuous=false;setMicLabel();statusEl.textContent="Tap the coral call button to start listening."});

var tr=document.getElementById("testRow"),sb=document.getElementById("chatSidebar");if(tr&&sb){var lab=document.createElement("div");lab.className="sideLabel";lab.textContent="Tools";sb.appendChild(lab);sb.appendChild(tr)}
  // Design D functional icons (Zain: no dead icons)
(function(){
  function $(id){return document.getElementById(id)}
  function closeSide(){document.body.classList.remove("sidebar-open");var b=$("chatsBtn");if(b)b.setAttribute("aria-expanded","false")}
  function sendText(t){var box=$("typeBox");if(!box)return;box.value=t;var f=$("typeForm");if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event("submit",{cancelable:true}))}}
  var mascot=$("mascot"),pill=$("kelikPill");if(mascot&&pill)pill.insertBefore(mascot,pill.firstChild);
  var call=$("callTopBtn");if(call)call.onclick=function(){var m=$("mic");if(m)m.click()};
  var gift=$("giftBtn"),panel=$("giftPanel");
  if(gift&&panel)gift.onclick=function(){panel.style.display=panel.style.display==="block"?"none":"block"};
  var gc=$("giftClose");if(gc)gc.onclick=function(){panel.style.display="none"};
  var copy=$("giftCopy");if(copy)copy.onclick=function(){var link="https://kelik.zee-developers.co.uk/";var msg=$("giftMsg");
    function done(){if(msg)msg.textContent="Link copied: "+link}
    if(navigator.share){navigator.share({title:"Kelik",text:"Try Kelik — chat, websites, browser and PC help.",url:link}).then(done).catch(function(){})}
    else if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(link).then(done).catch(function(){if(msg)msg.textContent=link})}
    else if(msg)msg.textContent=link;};
  function games(){closeSide();if(window.kelikOpenGames)window.kelikOpenGames()}
  function library(){var side=$("chatSidebar");if(!document.body.classList.contains("sidebar-open")){var b=$("chatsBtn");if(b)b.click()}var list=$("chatList");if(list)list.scrollIntoView({block:"start"});var q=$("chatSearch");if(q)q.focus()}
  function mainChat(){closeSide();var box=$("typeBox");if(box)box.focus();window.scrollTo(0,document.body.scrollHeight)}
  var map={tabMainChat:mainChat,navChat:mainChat,tabGames:games,navGames:games,tabLibrary:library,navLibrary:library,
    tabBrowser:function(){closeSide();ask("open browser")},navBrowser:function(){closeSide();ask("open browser")},navRobot:function(){location.href="/robot"}};
  var footNew=$("footNewChat");if(footNew)footNew.onclick=function(){var n=$("newChat");if(n)n.click()};
  var search=$("chatSearch");if(search)search.oninput=function(){var q=search.value.toLowerCase();document.querySelectorAll(".chat-row").forEach(function(r){r.style.display=r.textContent.toLowerCase().indexOf(q)>=0?"":"none"})};
  // Option buttons inside agent bubbles send that choice (dashed buttons in design)
  document.addEventListener("click",function(e){var b=e.target.closest?e.target.closest(".optBtn"):null;if(b)sendText(b.textContent.trim())});
})();

  // Dark/light toggle, persisted (Zain)
  (function(){function apply(t){document.body.classList.toggle("light",t==="light");document.documentElement.style.colorScheme=t==="light"?"light":"dark";try{if(window.kelikDesktop&&window.kelikDesktop.setTheme)window.kelikDesktop.setTheme(t)}catch(e){}var b=document.getElementById("themeBtn");if(b){b.setAttribute("aria-label",t==="light"?"Switch to dark view":"Switch to light view");b.title=t==="light"?"Dark view":"Light view"}}
    var saved="dark";try{saved=localStorage.getItem("kelik-theme")||"dark"}catch(e){}
    apply(saved);
    var btn=document.getElementById("themeBtn");if(btn)btn.onclick=function(){var next=document.body.classList.contains("light")?"dark":"light";try{localStorage.setItem("kelik-theme",next)}catch(e){}apply(next)};
  })();
</script>
<!-- kelik-library-v1 : Library tab, sent + received images gallery (Zain) -->
<style>
#kelikLibrary{position:fixed;inset:0;z-index:70;background:#0b0b0c;color:#f5f5f2;display:none;flex-direction:column;font-family:inherit}
#kelikLibrary.open{display:flex}
body.light #kelikLibrary{background:#f7f3ea;color:#17352b}
#kelikLibrary .libHead{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid rgba(140,140,140,.35);flex-wrap:wrap}
#kelikLibrary .libHead h2{margin:0;font-size:20px;flex:0 0 auto}
#kelikLibrary .libBack,#kelikLibrary .libFilter{border:1px solid rgba(140,140,140,.5);background:transparent;color:inherit;border-radius:999px;padding:8px 14px;cursor:pointer;font:inherit}
#kelikLibrary .libFilter.on{background:#1d5c43;color:#fff;border-color:#1d5c43}
#kelikLibrary input[type=search],#kelikLibrary input[type=date]{border:1px solid rgba(140,140,140,.5);background:transparent;color:inherit;border-radius:999px;padding:8px 14px;font:inherit;min-width:0}
#kelikLibrary input[type=search]{flex:1 1 160px}
#kelikLibrary .libGrid{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;padding:16px;align-content:start}
#kelikLibrary .libCard{border:1px solid rgba(140,140,140,.35);border-radius:14px;overflow:hidden;cursor:pointer;background:rgba(140,140,140,.08);padding:0;text-align:left;color:inherit;font:inherit}
#kelikLibrary .libCard img{display:block;width:100%;height:140px;object-fit:cover}
#kelikLibrary .libMeta{padding:8px 10px;font-size:12px;line-height:1.45}
#kelikLibrary .libBadge{display:inline-block;border-radius:999px;padding:1px 8px;font-weight:700;background:#1d5c43;color:#fff}
#kelikLibrary .libBadge.sent{background:#c2410c}
#kelikLibrary .libName{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:4px}
#kelikLibrary .libEmpty{grid-column:1/-1;text-align:center;opacity:.75;padding:48px 16px}
#kelikLibView{position:fixed;inset:0;z-index:90;background:rgba(5,10,8,.94);display:none;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;color:#fff}
#kelikLibView.open{display:flex}
#kelikLibView img{max-width:100%;max-height:76vh;object-fit:contain;border-radius:12px}
#kelikLibView .libViewMeta{font-size:13px;opacity:.9;text-align:center;max-width:720px;overflow-wrap:anywhere}
#kelikLibView .libViewBtns{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
#kelikLibView button,#kelikLibView a{border:1px solid rgba(255,255,255,.5);background:transparent;color:#fff;border-radius:999px;padding:9px 18px;cursor:pointer;font:inherit;text-decoration:none}
@media(max-width:520px){#kelikLibrary .libGrid{grid-template-columns:repeat(auto-fill,minmax(118px,1fr));padding:12px;gap:10px}#kelikLibrary .libCard img{height:110px}}
</style>
<div id="kelikLibrary" role="dialog" aria-label="Library">
  <div class="libHead">
    <button class="libBack" id="libBack" type="button">&#8592; Back to chat</button>
    <h2>Library</h2>
    <input type="search" id="libSearch" placeholder="Search images" aria-label="Search images">
    <input type="date" id="libDate" aria-label="Filter by date">
    <button class="libFilter on" data-libfilter="all" type="button">All</button>
    <button class="libFilter" data-libfilter="sent" type="button">Sent</button>
    <button class="libFilter" data-libfilter="received" type="button">Received</button>
  </div>
  <div class="libGrid" id="libGrid"></div>
</div>
<div id="kelikLibView" role="dialog" aria-label="Image viewer">
  <img id="libViewImg" alt="Library image, enlarged">
  <div class="libViewMeta" id="libViewMeta"></div>
  <div class="libViewBtns">
    <a id="libDownload" href="#" download="kelik-image.jpg">Download</a>
    <button id="libDelete" type="button">Delete</button>
    <button id="libViewClose" type="button">Close</button>
  </div>
</div>
<script>
(function(){
if(window.__kelikLibrary)return;window.__kelikLibrary=true;
var items={},order=[],filter="all",current=null,db=null,lastHarvestAt=0;
function deleted(){try{return JSON.parse(localStorage.getItem("kelik-library-deleted")||"{}")}catch(e){return{}}}
function hash(s){var h=0,i;var sample=s.length+":"+s.slice(0,200)+":"+s.slice(-200);for(i=0;i<sample.length;i++){h=((h<<5)-h+sample.charCodeAt(i))|0}return "img"+(h>>>0).toString(36)+s.length.toString(36)}
function openDb(cb){if(db)return cb(db);if(!window.indexedDB)return cb(null);
  var r=indexedDB.open("kelik-library",1);
  r.onupgradeneeded=function(){r.result.createObjectStore("images",{keyPath:"id"})};
  r.onsuccess=function(){db=r.result;cb(db)};r.onerror=function(){cb(null)}}
function persist(it){openDb(function(d){if(!d){try{var all=JSON.parse(localStorage.getItem("kelik-library")||"[]");all=all.filter(function(x){return x.id!==it.id});all.push(it);localStorage.setItem("kelik-library",JSON.stringify(all.slice(-60)))}catch(e){}return}
  try{d.transaction("images","readwrite").objectStore("images").put(it)}catch(e){}})}
function unpersist(id){openDb(function(d){if(d){try{d.transaction("images","readwrite").objectStore("images").delete(id)}catch(e){}}
  try{var all=JSON.parse(localStorage.getItem("kelik-library")||"[]");localStorage.setItem("kelik-library",JSON.stringify(all.filter(function(x){return x.id!==id})))}catch(e){}})}
function add(src,dir,name,caption,at){
  if(!src||typeof src!=="string")return;
  if(!(src.indexOf("data:image/")===0||src.indexOf("http://")===0||src.indexOf("https://")===0||src.indexOf("blob:")===0))return;
  if(/kelik-mascot|favicon|android-chrome|apple-touch/.test(src))return;
  var id=dir+"-"+hash(src);
  if(deleted()[id]||items[id])return;
  var it={id:id,src:src,dir:dir==="sent"?"sent":"received",name:String(name||"kelik-image.jpg").slice(0,120),
    caption:String(caption||"").slice(0,300),at:at||Date.now()};
  items[id]=it;order.push(id);if(src.indexOf("blob:")!==0)persist(it);
  if(document.getElementById("kelikLibrary").classList.contains("open"))render();
}
window.kelikLibraryAdd=add;
function load(cb){openDb(function(d){
  if(!d){try{JSON.parse(localStorage.getItem("kelik-library")||"[]").forEach(function(it){if(it&&it.src&&!items[it.id]){items[it.id]=it;order.push(it.id)}})}catch(e){}return cb()}
  try{var req=d.transaction("images","readonly").objectStore("images").getAll();
    req.onsuccess=function(){(req.result||[]).forEach(function(it){if(it&&it.src&&!items[it.id]){items[it.id]=it;order.push(it.id)}});cb()};
    req.onerror=function(){cb()}}catch(e){cb()}})}
function fmtDate(at){try{return new Date(at).toLocaleString()}catch(e){return ""}}
function dayKey(at){var d=new Date(at);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function render(){
  var grid=document.getElementById("libGrid");if(!grid)return;
  var q=(document.getElementById("libSearch").value||"").toLowerCase();
  var day=document.getElementById("libDate").value||"";
  var list=order.map(function(id){return items[id]}).filter(Boolean)
    .sort(function(a,b){return b.at-a.at})
    .filter(function(it){return filter==="all"||it.dir===filter})
    .filter(function(it){return !day||dayKey(it.at)===day})
    .filter(function(it){return !q||(it.name+" "+it.caption+" "+it.dir+" "+fmtDate(it.at)).toLowerCase().indexOf(q)>=0});
  grid.innerHTML="";
  if(!list.length){var e=document.createElement("div");e.className="libEmpty";
    e.textContent="No images yet. Images you send and images Kelik sends will appear here.";
    grid.appendChild(e);return}
  list.forEach(function(it){
    var card=document.createElement("button");card.className="libCard";card.type="button";
    card.setAttribute("data-lib-id",it.id);
    var img=document.createElement("img");img.src=it.src;img.alt=it.name;img.loading="lazy";
    var meta=document.createElement("div");meta.className="libMeta";
    var badge=document.createElement("span");badge.className="libBadge"+(it.dir==="sent"?" sent":"");
    badge.textContent=it.dir==="sent"?"Sent":"Received";
    var nm=document.createElement("span");nm.className="libName";nm.textContent=it.name;
    var dt=document.createElement("span");dt.textContent=fmtDate(it.at);
    meta.appendChild(badge);meta.appendChild(nm);meta.appendChild(dt);
    card.appendChild(img);card.appendChild(meta);
    card.onclick=function(){view(it)};
    grid.appendChild(card);
  });
}
function view(it){current=it;
  document.getElementById("libViewImg").src=it.src;
  document.getElementById("libViewMeta").textContent=
    (it.dir==="sent"?"Sent":"Received")+" · "+fmtDate(it.at)+" · "+it.name+(it.caption?" · "+it.caption:"");
  var dl=document.getElementById("libDownload");dl.href=it.src;dl.download=it.name||"kelik-image.jpg";
  document.getElementById("kelikLibView").classList.add("open");}
function closeView(){document.getElementById("kelikLibView").classList.remove("open");current=null}
function harvestDom(root){
  (root||document).querySelectorAll(".bubble img, #chat img, #log img").forEach(function(img){
    var src=img.getAttribute("src")||"";if(!src)return;
    var bubble=img.closest?img.closest(".bubble"):null;
    var dir=bubble&&bubble.classList.contains("user")?"sent":"received";
    var nameEl=bubble?bubble.querySelector(".attachedName"):null;
    add(src,dir,nameEl?nameEl.textContent:(img.alt||"kelik-image.jpg"),bubble?bubble.textContent.slice(0,200):"");
  });
}
function harvestDesktopChats(){
  if(location.protocol==="file:")return;
  if(Date.now()-lastHarvestAt<60000)return;lastHarvestAt=Date.now();
  fetch("/api/chats").then(function(r){return r.ok?r.json():null}).then(function(d){
    if(!d||!Array.isArray(d.chats))return;
    d.chats.slice(0,50).forEach(function(c){
      var id=c.id||c.chatId;if(!id)return;
      fetch("/api/chats/"+encodeURIComponent(id)).then(function(r){return r.ok?r.json():null}).then(function(dd){
        var turns=dd&&dd.chat&&dd.chat.turns;if(!Array.isArray(turns))return;
        turns.forEach(function(t){if(t&&t.image&&t.image.dataUrl)
          add(t.image.dataUrl,t.role==="user"?"sent":"received",t.image.name||"kelik-image.jpg",t.text||"",t.at||undefined)});
      }).catch(function(){});
    });
  }).catch(function(){});
}
function openLibrary(){
  document.body.classList.remove("sidebar-open");
  document.getElementById("kelikLibrary").classList.add("open");
  load(function(){harvestDom();harvestDesktopChats();render();setTimeout(render,600)});
}
window.kelikOpenLibrary=openLibrary;
["tabLibrary","navLibrary"].forEach(function(id){var el=document.getElementById(id);
  if(el)el.onclick=function(e){e.preventDefault();openLibrary()}});
document.getElementById("libBack").onclick=function(){
  document.getElementById("kelikLibrary").classList.remove("open")};
document.getElementById("libSearch").addEventListener("input",render);
document.getElementById("libDate").addEventListener("change",render);
document.querySelectorAll("[data-libfilter]").forEach(function(b){
  b.onclick=function(){filter=b.getAttribute("data-libfilter");
    document.querySelectorAll("[data-libfilter]").forEach(function(x){x.classList.toggle("on",x===b)});render()}});
document.getElementById("libViewClose").onclick=closeView;
document.getElementById("libDelete").onclick=function(){if(!current)return;
  var del=deleted();del[current.id]=Date.now();
  try{localStorage.setItem("kelik-library-deleted",JSON.stringify(del))}catch(e){}
  unpersist(current.id);delete items[current.id];
  order=order.filter(function(id){return id!==current.id});
  closeView();render()};
document.addEventListener("keydown",function(e){if(e.key==="Escape"){closeView();
  document.getElementById("kelikLibrary").classList.remove("open")}});
load(function(){harvestDom();harvestDesktopChats()});
if(window.MutationObserver){var pending=false;
  new MutationObserver(function(){if(pending)return;pending=true;
    setTimeout(function(){pending=false;harvestDom()},400)})
    .observe(document.body,{childList:true,subtree:true})}
})();
</script>

<!-- kelik-research-v1 : Mini Discovery Engine tab (Zain) -->
<style>
#kelikResearch{position:fixed;inset:0;z-index:70;background:#0b0b0c;color:#f5f5f2;display:none;flex-direction:column;font-family:inherit}
#kelikResearch.open{display:flex}
body.light #kelikResearch{background:#f7f3ea;color:#17352b}
#kelikResearch .rHead{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid rgba(140,140,140,.35);flex-wrap:wrap}
#kelikResearch h2{margin:0;font-size:20px}
#kelikResearch .rBody{flex:1;overflow:auto;padding:16px;max-width:900px;width:100%;margin:0 auto;box-sizing:border-box}
#kelikResearch button{border:1px solid rgba(140,140,140,.5);background:transparent;color:inherit;border-radius:999px;padding:8px 14px;cursor:pointer;font:inherit;margin:4px 4px 4px 0}
#kelikResearch input,#kelikResearch textarea{border:1px solid rgba(140,140,140,.5);background:transparent;color:inherit;border-radius:12px;padding:10px;font:inherit;width:100%;box-sizing:border-box;margin:6px 0}
#kelikResearch pre{white-space:pre-wrap;word-break:break-word;background:rgba(140,140,140,.1);border-radius:12px;padding:14px}
</style>
<div id="kelikResearch" role="dialog" aria-label="Research">
<div class="rHead"><button id="resBack" type="button">Back to chat</button><h2>Research</h2><span>Mini Discovery Engine — local, sources always</span></div>
<div class="rBody">
<p>Import TXT, CSV or JSON, or paste text. Patterns are observations. Hypotheses are untested, never discoveries.</p>
<input type="file" id="resFile" accept=".txt,.csv,.json,.md">
<textarea id="resPaste" rows="4" placeholder="Or paste research text here"></textarea>
<button id="resImport" type="button">Import</button>
<input id="resQ" type="search" placeholder="Search imported documents">
<button id="resSearch" type="button">Search</button>
<button id="resPatterns" type="button">Patterns</button>
<button id="resHyp" type="button">Hypotheses</button>
<button id="resGraph" type="button">Connections</button>
<button id="resReport" type="button">Report</button>
<pre id="resOut">No research documents yet.</pre>
</div></div>
<script>
(function(){
var out=document.getElementById("resOut");
function show(x){out.textContent=typeof x==="string"?x:JSON.stringify(x,null,2)}
function api(path,opts){return fetch(path,opts).then(function(r){return r.json()})}
window.kelikOpenResearch=function(){document.getElementById("kelikResearch").classList.add("open");
  api("/api/research/stats").then(function(s){show(s.documents+" documents, "+s.chunks+" chunks\\n"+(s.documents_list||[]).map(function(d){return d.filename}).join("\\\n"))}).catch(function(){show("Research engine is in the Kelik desktop app.")})};
var tab=document.getElementById("tabResearch");if(tab)tab.onclick=function(e){e.preventDefault();window.kelikOpenResearch()};
document.getElementById("resBack").onclick=function(){document.getElementById("kelikResearch").classList.remove("open")};
document.getElementById("resImport").onclick=function(){
  var f=document.getElementById("resFile").files[0],paste=document.getElementById("resPaste").value;
  function send(name,content){api("/api/research/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({filename:name,content:content})}).then(show)}
  if(f){f.text().then(function(t){send(f.name,t)})}else if(paste.trim()){send("pasted.txt",paste)}else show("Choose a file or paste text first.")};
document.getElementById("resSearch").onclick=function(){api("/api/research/search?q="+encodeURIComponent(document.getElementById("resQ").value)).then(show)};
document.getElementById("resPatterns").onclick=function(){api("/api/research/patterns").then(show)};
document.getElementById("resHyp").onclick=function(){api("/api/research/hypotheses").then(show)};
document.getElementById("resGraph").onclick=function(){api("/api/research/graph").then(function(g){show(g.nodes.length+" nodes, "+g.edges.length+" connections\\n"+g.edges.slice(0,40).map(function(e){return e.source+" -> "+e.target+" ["+e.kind+"]"}).join("\\\n"))})};
document.getElementById("resReport").onclick=function(){api("/api/research/report",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}).then(show)};
document.addEventListener("keydown",function(e){if(e.key==="Escape")document.getElementById("kelikResearch").classList.remove("open")});
})();
</script>


<!-- kelik-skills-v1 : Skill Learning tab (Zain) -->
<style>
#kelikSkills{position:fixed;inset:0;z-index:71;background:#0b0b0c;color:#f5f5f2;display:none;flex-direction:column;font-family:inherit}
#kelikSkills.open{display:flex}
body.light #kelikSkills{background:#f7f3ea;color:#17352b}
#kelikSkills .rHead{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid rgba(140,140,140,.35);flex-wrap:wrap}
#kelikSkills h2{margin:0;font-size:20px}
#kelikSkills .rBody{flex:1;overflow:auto;padding:16px;max-width:900px;width:100%;margin:0 auto;box-sizing:border-box}
#kelikSkills button{border:1px solid rgba(140,140,140,.5);background:transparent;color:inherit;border-radius:999px;padding:8px 14px;cursor:pointer;font:inherit;margin:4px 4px 4px 0}
#kelikSkills .skillCard{border:1px solid rgba(140,140,140,.35);border-radius:14px;padding:14px;margin:10px 0}
#kelikSkills pre{white-space:pre-wrap;word-break:break-word;background:rgba(140,140,140,.1);border-radius:12px;padding:14px}
</style>
<div id="kelikSkills" role="dialog" aria-label="Skills">
<div class="rHead"><button id="skillsBack" type="button">Back to chat</button><h2>Skills</h2><span>Learned from verified tasks — proof required</span></div>
<div class="rBody">
<p>When a task is verified done, Kelik saves it here as a skill. Run it again with one command: skill chalao &lt;name&gt;.</p>
<div id="skillsList">Loading skills…</div>
<pre id="skillsOut" style="display:none"></pre>
</div></div>
<script>
(function(){
var list=document.getElementById("skillsList"),out=document.getElementById("skillsOut");
function show(x){out.style.display="block";out.textContent=typeof x==="string"?x:JSON.stringify(x,null,2)}
function api(path,opts){return fetch(path,opts).then(function(r){return r.json()})}
function esc(t){return String(t||"").replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function render(skills){
  if(!skills.length){list.innerHTML="<p>No skills yet. Ask Kelik to do a task — once verified done, it will be saved here.</p>";return}
  list.innerHTML=skills.map(function(s){
    return '<div class="skillCard"><strong>'+esc(s.name)+'</strong> <span>['+esc(s.status)+']</span>'+
    '<div>'+esc((s.steps||[]).join(" → "))+'</div>'+
    '<div>Proof: '+esc(s.proof)+'</div>'+
    '<div>'+(s.successCount||0)+' ok · '+(s.failureCount||0)+' fail</div>'+
    '<button type="button" data-run="'+esc(s.id)+'">Run</button>'+
    '<button type="button" data-rename="'+esc(s.id)+'" data-name="'+esc(s.name)+'">Rename</button>'+
    '<button type="button" data-del="'+esc(s.id)+'" data-name="'+esc(s.name)+'">Delete</button></div>'}).join("");
  list.querySelectorAll("[data-run]").forEach(function(b){b.onclick=function(){
    show("Running skill…");
    api("/api/skills/run",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:b.getAttribute("data-run")})})
    .then(function(r){if(r.needsPermission){if(confirm("This skill has a risky step. Run it?")){api("/api/skills/run",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:b.getAttribute("data-run"),approved:true})}).then(function(r2){show(r2);load()})}else show("Cancelled.")}else{show(r);load()}})
    .catch(function(){show("Skills are in the Kelik desktop app.")})}});
  list.querySelectorAll("[data-rename]").forEach(function(b){b.onclick=function(){
    var n=prompt("New name for skill",b.getAttribute("data-name"));if(!n)return;
    if(!confirm('Rename skill to "'+n+'"?'))return;
    api("/api/skills/rename",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:b.getAttribute("data-rename"),newName:n,approved:true})}).then(function(r){show(r);load()})}});
  list.querySelectorAll("[data-del]").forEach(function(b){b.onclick=function(){
    if(!confirm('Delete skill "'+b.getAttribute("data-name")+'"?'))return;
    api("/api/skills/delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:b.getAttribute("data-del"),approved:true})}).then(function(r){show(r);load()})}});
}
function load(){api("/api/skills").then(function(r){render(r.skills||[])}).catch(function(){list.innerHTML="<p>Skills are in the Kelik desktop app.</p>"})}
window.kelikOpenSkills=function(){document.getElementById("kelikSkills").classList.add("open");load()};
var tab=document.getElementById("tabSkills");if(tab)tab.onclick=function(e){e.preventDefault();window.kelikOpenSkills()};
document.getElementById("skillsBack").onclick=function(){document.getElementById("kelikSkills").classList.remove("open")};
document.addEventListener("keydown",function(e){if(e.key==="Escape")document.getElementById("kelikSkills").classList.remove("open")});
})();
</script>


<script>
/* Separate work tabs (Zain 2026-12-18): Chat / Tasks / Browser /
   Code / Chrome are rooms over one shared core. Work asked in
   Chat is noted in its own tab; chat itself never gets stuck.
   Self-healing stays on in every tab. */
(function(){
  var LABELS={chat:"Chat",tasks:"Tasks",browser:"Browser",code:"Code",chrome:"Chrome"};
  var HINTS={chat:"Talk and questions only. Work you ask for here runs in its own tab.",
    tasks:"PC work: files, apps, Notepad, Windows checks. Each task has its own Stop.",
    browser:"Websites, YouTube and TikTok in Kelik Browser, with Kelik's own cursor.",
    code:"Websites and code: create, edit, terminal panel and deploy with your approval.",
    chrome:"Your real Chrome through the extension, in the one Kelik tab group."};
  var entries={chat:[],tasks:[],browser:[],code:[],chrome:[]};
  var current="chat";
  function $(id){return document.getElementById(id)}
  function render(){var list=$("workTabList");if(!list)return;list.innerHTML="";
    var rows=entries[current]||[];
    if(!rows.length){var p=document.createElement("p");p.textContent="Nothing here yet. Type below, or ask in Chat and the work will appear in this tab.";p.style.color="#8e8e96";list.appendChild(p);return}
    rows.slice().reverse().forEach(function(r){var d=document.createElement("div");
      d.style.cssText="background:#1c1c1f;border:1px solid #2a2a2c;border-radius:14px;padding:12px 14px;overflow-wrap:anywhere";
      d.textContent=r.label+" — "+r.status;list.appendChild(d)});}
  function setActive(tab){["tabMainChat","tabTasks","tabBrowser","tabCode","tabChrome"].forEach(function(id){var b=$(id);if(b)b.classList.toggle("active",id==="tab"+LABELS[tab]||(tab==="chat"&&id==="tabMainChat"))});
    ["navChat","navTasks","navBrowser","navCode","navChrome"].forEach(function(id){var b=$(id);if(b)b.classList.toggle("active",id==="nav"+LABELS[tab]||(tab==="chat"&&id==="navChat"))});}
  window.kelikNoteWorkTab=function(tab,label,status){if(!entries[tab])return;
    entries[tab].push({label:String(label||"").slice(0,120),status:status||"running"});
    if(entries[tab].length>30)entries[tab].shift();
    if(tab!=="chat"&&typeof step==="function")step("Running in the "+LABELS[tab]+" tab");
    if(current===tab)render();};
  window.kelikOpenWorkTab=function(tab){current=LABELS[tab]?tab:"chat";setActive(current);
    document.body.classList.remove("sidebar-open");
    var scr=$("workTabScreen");
    if(current==="chat"){if(scr)scr.style.display="none";var box=$("typeBox");if(box)box.focus();return}
    if(current==="browser"){if(scr)scr.style.display="none";ask("open browser");return}
    if($("workTabTitle"))$("workTabTitle").textContent=LABELS[current];
    if($("workTabHint"))$("workTabHint").textContent=HINTS[current];
    if(scr){scr.style.display="flex"}render();
    var inp=$("workTabInput");if(inp)inp.focus();};
  function bind(id,tab){var b=$(id);if(b)b.addEventListener("click",function(){window.kelikOpenWorkTab(tab)})}
  bind("tabMainChat","chat");bind("navChat","chat");
  bind("tabTasks","tasks");bind("navTasks","tasks");
  bind("tabCode","code");bind("navCode","code");
  bind("tabChrome","chrome");bind("navChrome","chrome");
  /* Browser keeps its existing open-browser behaviour. */
  var back=$("workTabBack");if(back)back.addEventListener("click",function(){window.kelikOpenWorkTab("chat")});
  function sendFromTab(){var inp=$("workTabInput");if(!inp||!inp.value.trim())return;
    var text=inp.value.trim();inp.value="";
    window.kelikNoteWorkTab(current,text,"running");
    if(current==="chrome"&&!/chrome/i.test(text))text=text+" in Chrome";
    ask(text);}
  var send=$("workTabSend");if(send)send.addEventListener("click",sendFromTab);
  var inp=$("workTabInput");if(inp)inp.addEventListener("keydown",function(e){if(e.key==="Enter")sendFromTab()});
  document.addEventListener("keydown",function(e){if(e.key==="Escape"&&current!=="chat")window.kelikOpenWorkTab("chat")});
})();
</script>
</body>
</html>`;
}
//# sourceMappingURL=voice-interface.js.map