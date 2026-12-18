/**
 * Heard-command correction (3.20.42) — pure, browser-safe.
 *
 * Windows dictation mangles short commands ("clothes crome",
 * "place pasoori", "mouth centre"). This module holds the
 * known Kelik command phrases (also used to bias the Windows
 * recognizer grammar in listen.ts), the mis-hearing map, fuzzy
 * correction, and alternate picking — shared by the desktop
 * app, Chrome/Edge voice-app and tests, with no Node imports
 * so Studio's browser build stays clean.
 */
/**
 * Phrases the Windows recognizer is biased toward. Short known
 * commands are exactly what free dictation mangles ("close
 * Chrome" -> "clothes chrome"), so they get their own grammar.
 * Plain words/spaces only — they are embedded in the script.
 */
export const KELIK_COMMAND_PHRASES = [
    "kelik", "hey kelik", "hello kelik", "hi kelik", "salam kelik",
    "kelik stop listening", "stop listening", "yes", "no", "allow", "deny", "okay",
    "what can you do", "help", "are you listening", "can you hear me",
    ...["chrome", "google chrome", "edge", "firefox", "youtube", "notepad", "calculator", "spotify", "whatsapp", "settings", "terminal", "file explorer", "paint", "paint 3d", "word", "excel", "powerpoint", "gmail", "visual studio code"].flatMap(a => [`open ${a}`, `close ${a}`, `shut ${a}`, `${a} kholo`, `${a} band karo`]),
    "play a song", "play song", "play music", "play a pakistani song", "play pasoori",
    "gaana chalao", "pasoori chalao", "song chalao", "music chalao",
    "create a website", "create website", "make a website", "website banao",
    "search google", "google search karo",
    "click", "double click", "right click", "scroll down", "scroll up",
    "click subscribe", "click subscribe button", "subscribe", "click sign in",
    "click any video", "click live", "click google play", "click youtube",
    "search youtube", "facebook registration", "type in search",
    "open in kelik browser", "form fill karo", "mere chrome pe form fill karo",
    "play a song in my chrome", "chrome mein youtube search karo",
    "move the mouse to the centre", "move the mouse to the center",
    "move the mouse to the top left", "move the mouse to the top right",
    "move the mouse to the bottom left", "move the mouse to the bottom right",
    "mouse centre par le jao", "click karo", "scroll karo",
    "type hello", "hello likho", "open notepad and type hello",
    "notepad kholo hello likho", "press enter", "press tab", "press escape",
    "read my notes", "write a note", "open settings", "settings kholo",
];
/** Verbs that start a command; the rest is free dictation. */
export const KELIK_COMMAND_VERBS = [
    "kelik open", "kelik close", "kelik play", "kelik search", "kelik create",
    "kelik make", "kelik click", "kelik type", "kelik scroll", "kelik move",
    "open", "close", "shut", "quit", "exit", "launch", "start",
    "play", "put on", "listen to", "search", "search for", "google",
    "create", "make", "build", "read", "write", "delete", "publish",
    "click", "double click", "right click", "scroll", "move", "drag",
    "type", "press", "kholo", "band karo", "chalao", "likho", "banao",
];
/**
 * Fix the mis-hearings Windows dictation makes on Kelik's own
 * words, so "kelic, close crome" still works. Only well-known
 * names are touched; song titles and free text pass through.
 */
const MISHEARD = [
    [/\b(kelik|ke lick|ke leak|ke like|kelic|kelick|kellik|kellick|kalik|keelik|kelique|kaylick|kelikah)\b/gi, "Kelik"],
    [/\b(crome|krome|chrom|crhome|grome|chrome browser|google crome)\b/gi, "Chrome"],
    [/\byou tube\b/gi, "YouTube"],
    [/\bnote pad\b/gi, "Notepad"],
    [/\bwhats app\b/gi, "WhatsApp"],
    [/\bfile explore\b/gi, "File Explorer"],
    [/\b(clothes|cloze|closee|closs) (chrome|edge|firefox|youtube|notepad|spotify|whatsapp|settings|terminal|paint|word|excel)\b/gi, "close $2"],
    [/\b(o pen|opem|opn|oh pen) (chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel)\b/gi, "open $2"],
    [/\b(place|pla|pley|playe) (pasoori|a song|song|music|the song)\b/gi, "play $2"],
    [/\b(pasori|passori|pasoory|pasuri|pasauri|basoori|pasoori song)\b/gi, "Pasoori"],
    [/\b(mouth|mose|mice) (to|centre|center|left|right|click)\b/gi, "mouse $2"],
    [/\bmove the (mouth|mose)\b/gi, "move the mouse"],
    [/\b(clock|clik|cleek|klick) (karo|here|there|the|on)\b/gi, "click $2"],
    [/\bdouble (clock|clik)\b/gi, "double click"],
    [/\bright (clock|clik)\b/gi, "right click"],
    [/\b(scrol|skroll|scrolls) (down|up|karo)\b/gi, "scroll $2"],
    [/\b(church|serch|sarch|searchh|searh|serach|saerch|seach) (for|google|youtube|facebook|instagram)\b/gi, "search $2"],
    [/\b(registeration|registaration|regstration)\b/gi, "registration"],
    [/\b(subscrib|subcribe|subsribe|subscibe)\b/gi, "subscribe"],
    [/\b(google|search) (church|serch)\b/gi, "search"],
    [/\b(tipe|typ|right) hello\b/gi, "type hello"],
    [/\b(calculater|calculater app)\b/gi, "calculator"],
    [/\b(spotifi|spotifyy)\b/gi, "Spotify"],
    [/\b(whatsapp|whats app|watsapp)\b/gi, "WhatsApp"],
    [/\b(open|close|shut|quit) (the )?(google )?chrome\b/gi, "$1 Chrome"],
    // Zain's real 3.20.42 transcript: "Open Nolan" meant Notepad.
    [/\b(open|close|shut|quit|launch|start) (nolan|no land|note land|notepad app)(?!\.[a-z])\b/gi, "$1 Notepad"],
    [/\bpaint (three d|3 d|three dee)\b/gi, "Paint 3D"],
    [/\btest (the )?mouth\b/gi, "test mouse"],
    [/\bmic (test|check) karo\b/gi, "test my microphone"],
];
export function normalizeHeardText(raw) {
    let text = String(raw ?? "").trim().replace(/\s+/g, " ");
    for (const [re, rep] of MISHEARD)
        text = text.replace(re, rep);
    text = text.replace(/\b(chrome|youtube|notepad|whatsapp|spotify|pasoori)\b/gi, (m) => m.toLowerCase() === 'youtube' ? 'YouTube' : m.charAt(0).toUpperCase() + m.slice(1).toLowerCase());
    return text.trim();
}
function editDistance(a, b) {
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 0; j <= b.length; j++)
        dp[0][j] = j;
    for (let i = 1; i <= a.length; i++)
        for (let j = 1; j <= b.length; j++)
            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return dp[a.length][b.length];
}
const COMMAND_WORDS = ["open", "close", "shut", "quit", "play", "search", "create", "make", "build", "click", "scroll", "type", "press", "move", "drag", "read", "write", "delete", "publish", "stop", "help", "hello", "chrome", "edge", "firefox", "youtube", "notepad", "calculator", "spotify", "whatsapp", "settings", "terminal", "paint", "paint 3d", "word", "excel", "mouse", "pasoori", "song", "music", "website", "google", "centre", "center", "left", "right", "down", "up", "double"];
const PROTECTED = new Set(["pasoori", "youtube", "chrome", "notepad", "whatsapp", "spotify",
    // Real words that sit one edit from a command word must never
    // be "corrected" into it: pay->play turned "pay the bill" into
    // a song, enter->centre broke "enter X in the search box".
    // Negation/howto words are meaning, not mis-hearings.
    "pay", "payment", "payments", "buy", "buying", "bill", "checkout", "transfer", "enter", "put", "box", "bar",
    "never", "dont", "don't", "not", "mat", "nahi", "nahin", "how", "kaise", "kese", "kyun", "why", "explain", "tell",
    "please", "song", "music", "gaana", "gana", "chalao", "lagao", "sunao", "likho", "bharo", "bhejo", "kholo", "karo",
    // "i use chrome for work" must not fuzzy-correct work->word;
    // subscribe/live/registration are real command words.
    "work", "subscribe", "live", "registration", "facebook", "browser", "form",
    // "plan banao" must never fuzzy-correct plan->play (Zain PC
    // 2026-12-16: goal plan became a song). Goal/problem words too.
    "plan", "plans", "planning", "clients", "client", "orders", "queue", "change", "next", "banao", "chahiye", "slow", "banda", "karun",
    // Kelik language keywords are never mis-hearings of commands:
    // HEAD must not fuzzy-correct to "read", PAGE/FORM/IMAGE/SOURCE
    // questions are knowledge questions, not PC commands.
    "love", "miss", "pyar", "pyaar", "mohabbat", "udaas", "sad", "happy", "khush", "tired", "thak", "bore", "bored", "lonely", "akela", "tension", "pareshan", "page", "head", "body", "form", "image", "source", "alt", "title", "block", "style", "button", "link", "input", "video", "section", "header", "footer", "kelik", "compiler", "studio", "builder", "error", "missing", "diagnostic",
    // Business-name words are facts, not mis-hearings: "Karachi
    // Biryani House" fuzzy-corrected House -> Mouse (Zain PC).
    "house", "biryani", "karachi", "london", "dhaba", "chai", "gym", "salon", "bakery", "cafe", "restaurant", "school", "academy", "clinic", "shop", "store",
    // "mode" is one edit from "move": dark/airplane mode must
    // never fuzzy-correct into a mouse move (QA matrix 3.20.80).
    // Personal-fact words are meaning too, not mis-hearings.
    "mode", "modes", "airplane", "favourite", "favorite", "colour", "color", "window", "windows", "minimize", "maximize", "morning", "rough"]);
/**
 * Phonetic/fuzzy correction (3.20.42): a near-miss command word
 * ("cloze crome", "place pasoori", "mouth centre") becomes the
 * known command, while free text/song titles away from command
 * position are left alone. Only words within edit distance 1
 * (2 for long words) of a known command word are touched, and
 * only in the first six words where commands live.
 */
export function correctHeardCommand(raw) {
    const normalized = normalizeHeardText(raw);
    // A long typed/dictated website brief carries business facts
    // (name, phone, prices) in its first words — fuzzy command
    // correction must never rewrite them ("Biryani House" ->
    // "Biryani Mouse"). Mis-hearing map above still applies.
    if (normalized.length > 80
        && /\b(website|web site|landing page)\b/i.test(normalized)
        && /\b(banao|bana do|banado|create|build|make|design|chahiye)\b/i.test(normalized))
        return normalized;
    const words = normalized.split(" ");
    return words.map((word, i) => {
        if (i > 5)
            return word;
        const bare = word.toLowerCase().replace(/[^a-z]/g, "");
        if (!bare || COMMAND_WORDS.includes(bare) || PROTECTED.has(bare))
            return word;
        // All-caps tokens are code identifiers (PAGE, HEAD, KL3002),
        // never dictation near-misses of a command word.
        if (/^[A-Z][A-Z0-9_-]{2,}$/.test(word.replace(/[^A-Za-z0-9_-]/g, "")))
            return word;
        let best = "";
        let bestD = 99;
        for (const known of COMMAND_WORDS) {
            const d = editDistance(bare, known);
            if (d < bestD) {
                bestD = d;
                best = known;
            }
        }
        const limit = bare.length >= 7 ? 2 : 1;
        if (best && bestD <= limit && Math.abs(best.length - bare.length) <= 2) {
            return /^[A-Z]/.test(word) ? best.charAt(0).toUpperCase() + best.slice(1) : best;
        }
        return word;
    }).join(" ");
}
export const KNOWN_COMMAND_WORDS = /\b(kelik|open|close|shut|quit|play|song|music|chrome|youtube|edge|firefox|notepad|calculator|spotify|whatsapp|settings|terminal|website|search|google|create|make|build|read|write|delete|publish|stop listening|yes|no|allow|deny|help|click|scroll|mouse|type|press|move|drag|pasoori|kholo|band karo|chalao|likho|banao)\b/i;
/**
 * Pick the alternate that is most likely what was meant: the
 * recognizer's confidence, plus a bonus when the words look
 * like a Kelik command (known verb/app). This is
 * what fixes "bolo kuch sunta kuch hai" when the right words
 * were the recognizer's second guess.
 */
export function chooseBestTranscript(alternates) {
    let best = null;
    let bestScore = -Infinity;
    for (const alt of alternates) {
        const text = correctHeardCommand(alt.text);
        if (!text)
            continue;
        const lower = text.toLowerCase();
        let score = Number.isFinite(alt.confidence) ? alt.confidence : 0;
        if (/^(kelik[ ,]+)?(open|close|shut|quit|play|put on|listen to|search|google|create|make|build|read|write|delete|publish|stop|yes|no|allow|deny|help)\b/.test(lower))
            score += 0.3;
        // Addressing Kelik by name is the strongest signal this
        // alternate is the real command, and an alternate that only
        // looks like a command AFTER mis-hearing correction
        // ("clothes chrome" -> "close Chrome") must not outrank it.
        if (/^(hey |hi |hello |salam )?kelik\b/.test(lower))
            score += 0.5;
        if (text.toLowerCase() !== alt.text.trim().replace(/\s+/g, " ").toLowerCase())
            score -= 0.2;
        if (KNOWN_COMMAND_WORDS.test(lower))
            score += 0.15;
        if (KELIK_COMMAND_PHRASES.includes(lower))
            score += 0.25;
        if (score > bestScore) {
            bestScore = score;
            best = { text, confidence: alt.confidence };
        }
    }
    return best;
}
//# sourceMappingURL=heard.js.map