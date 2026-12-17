/**
 * Natural reply style (Zain, 2026-12-15: "commands ki tarah bat
 * na kary") — Kelik talks like a person, not a command log.
 *
 * Executor/verify messages stay the factual core; this layer turns
 * robotic templates ("Opening X. Done. Last step: …") into short,
 * warm, varied replies in the user's own language: English to
 * English, Roman Urdu to Roman Urdu. Honesty is kept — an
 * unverified action still says so, just naturally.
 */
import { isRomanUrduText, isUrduScript } from "./conversation.js";
export function replyLang(userText) {
    if (isUrduScript(userText))
        return "ur-script";
    return isRomanUrduText(userText) ? "ur" : "en";
}
/** Deterministic variety: same turn, same words; different turns vary. */
function pick(arr, seed) {
    const n = [...seed].reduce((a, c) => a + c.charCodeAt(0), 0);
    return arr[n % arr.length];
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** Strip command-log / internal tails from any user-facing text. */
export function stripCommandLog(message) {
    return String(message ?? "")
        // PowerShell CLIXML/progress XML is shell plumbing, never a reply.
        .replace(/#<\s*CLIXML[\s\S]*?(?:<\/Objs>|$)/gi, " ")
        .replace(/<Objs\b[\s\S]*?<\/Objs>/gi, " ")
        .replace(/^\s*(?:Doing|Understood|Last step|Step|Status):[^.]*\.\s*/gi, "")
        .replace(/\b(?:Last step|Doing|Understood):\s*[\w -]+\.\s*/gi, "")
        .replace(/^\s*Done[.!]\s*/i, "")
        .replace(/\s*Nothing was (?:clicked|typed|done|faked as done|opened|played|published|deleted|dragged|scrolled|moved|installed)\.?\s*$/i, "")
        .replace(/\s{2,}/g, " ")
        .trim();
}
const RULES = [
    {
        re: /^Opening (.+?)(?: in (?:your browser|Kelik Browser))?\.?$/i,
        en: (m, s) => pick([`There you go — ${cap(m[1])} is open.`, `${cap(m[1])} is open for you.`, `Got it, ${m[1]} is open.`], s),
        ur: (m, s) => pick([`Lo yar, ${m[1]} khol diya hai.`, `${cap(m[1])} khul gaya hai, dekho.`, `Ho gaya — ${m[1]} samne hai.`], s),
    },
    {
        re: /^Searching for (.+?)(?: in (?:Kelik Browser|Windows search))?\.?$/i,
        en: (m, s) => pick([`Here's what came up for ${m[1]}.`, `I looked up ${m[1]} — results are on your screen.`], s),
        ur: (m, s) => pick([`${cap(m[1])} dhund liya hai, results samne hain.`, `Lo, ${m[1]} ke results aa gaye.`], s),
    },
    {
        re: /^Playing (.+?) on YouTube now\.?$/i,
        en: (m, s) => pick([`Enjoy — ${m[1]} is playing.`, `There you go, ${m[1]} is on.`], s),
        ur: (m, s) => pick([`Lo yar, ${m[1]} chala diya hai.`, `${cap(m[1])} baj raha hai, suno.`], s),
    },
    {
        re: /^Closed (.+?)\.?$/i,
        en: (m, s) => pick([`${cap(m[1])} is closed.`, `Closed ${m[1]} for you.`], s),
        ur: (m) => `${cap(m[1])} band kar diya hai.`,
    },
    {
        re: /^Clicked (.+?)\.?$/i,
        en: (m, s) => pick([`Clicked ${m[1]} — take a look.`, `There, I clicked ${m[1]}.`], s),
        ur: (m) => `${cap(m[1])} par click kar diya hai, dekho.`,
    },
    {
        re: /^Kelik's cursor glided to the (.+?) in Kelik Browser and clicked it\.?$/i,
        en: (m) => `I clicked ${m[1]} for you — have a look.`,
        ur: (m) => `${cap(m[1])} par click kar diya hai, dekho.`,
    },
    {
        re: /^Scrolled (down|up)\.?$/i,
        en: (m) => `Scrolled ${m[1]} a bit.`,
        ur: (m) => (m[1].toLowerCase() === "down" ? "Neeche scroll kar diya hai." : "Upar scroll kar diya hai."),
    },
    {
        re: /^Typed it for you\.?$/i,
        en: () => "Typed that in for you.",
        ur: () => "Likh diya hai, dekho.",
    },
    {
        re: /^Opened (.+?) and typed "(.+?)"\.?$/i,
        en: (m) => `${cap(m[1])} is open and I typed that in.`,
        ur: (m) => `${cap(m[1])} khol kar likh bhi diya hai.`,
    },
    {
        re: /^Opened (.+?) for you\.?$/i,
        en: (m, s) => pick([`There you go — ${m[1]} is open.`, `${cap(m[1])} is open for you.`], s),
        ur: (m) => `Lo, ${m[1]} khol diya hai.`,
    },
    {
        re: /^Saved (.+?)\. Kelik never overwrites your files\.?$/i,
        en: (m) => `Saved as ${m[1]} — your other files are untouched.`,
        ur: (m) => `${cap(m[1])} save kar diya hai, purani files ko hath nahi lagaya.`,
    },
    {
        re: /^Moved (.+?) to the (?:Recycle Bin|Trash)\. You can restore it from there\.?$/i,
        en: (m) => `${cap(m[1])} is in the bin — you can bring it back from there if you need it.`,
        ur: (m) => `${cap(m[1])} bin mein dal diya hai, chaho to wahan se wapas le sakte ho.`,
    },
    {
        re: /^Installed (.+?)\.?$/i,
        en: (m) => `${cap(m[1])} is installed and ready.`,
        ur: (m) => `${cap(m[1])} install ho gaya hai.`,
    },
    {
        re: /^Pressed (.+?)\.?$/i,
        en: (m) => `Pressed ${m[1]} for you.`,
        ur: (m) => `${cap(m[1])} daba diya hai.`,
    },
    {
        re: /^Mouse test done.*$/i,
        en: () => "See that? The cursor moved where you can watch it.",
        ur: () => "Dekha? Cursor tumhare samne hila hai.",
    },
    {
        re: /^Command finished\. I showed you the output\.?$/i,
        en: () => "That's finished — the output is on your screen.",
        ur: () => "Ho gaya, natija samne hai.",
    },
    {
        re: /^(.+?) is open\.?$/i,
        en: (m, s) => pick([`There you go — ${m[1]} is open.`, `${cap(m[1])} is open for you.`], s),
        ur: (m) => `Lo, ${m[1]} khul gaya hai.`,
    },
    {
        re: /^Here are the results for (.+?)\.?$/i,
        en: (m) => `Here's what I found for ${m[1]}.`,
        ur: (m) => `Lo, ${m[1]} ke results aa gaye.`,
    },
    {
        re: /^Created (.+?)\.?$/i,
        en: (m) => `${cap(m[1])} is ready for you.`,
        ur: (m) => `${cap(m[1])} tayyar hai.`,
    },
    {
        re: /^Sent (.+?)\.?$/i,
        en: (m) => `Sent ${m[1]} for you.`,
        ur: (m) => `${cap(m[1])} bhej diya hai.`,
    },
    {
        re: /^Done — I checked, it worked\.?$/i,
        en: () => "All set — I checked, it worked.",
        ur: () => "Ho gaya yar, check bhi kar liya hai.",
    },
];
/**
 * Turn an executor/verify message into a natural reply in the
 * user's language. Unknown messages pass through cleaned, with
 * failure wording softened but the reason kept.
 */
export function naturalReply(userText, ok, message, kind = "") {
    const lang = replyLang(userText);
    const seed = `${userText}|${kind}|${message}`;
    let m = stripCommandLog(message);
    if (!m) {
        return ok
            ? (lang === "en" ? "All set." : "Ho gaya yar.")
            : (lang === "en" ? "Sorry, that didn't work. Tell me again and I'll try another way." : "Maaf karna yar, ye nahi ho saka. Dobara batao, dusre tareeqe se try karta hun.");
    }
    // Verify honesty, said like a person.
    const unconfirmed = /^I tried, but I couldn't confirm (.+?) worked\b.*$/i.exec(m);
    if (unconfirmed) {
        // Never repeat the whole request as the task name (Zain PC
        // 2026-12-17: a full website prompt was read back verbatim).
        const what = unconfirmed[1].length > 60 ? (lang === "en" ? "that" : "ye kaam") : unconfirmed[1];
        return lang === "en"
            ? `I tried, but I couldn't confirm ${what} worked — I don't want to claim it did. I will keep trying another way myself — you do not need to repeat it.`
            : `Try kiya tha yar, lekin confirm nahi ho saka ke ${what} ho gaya — jhoot nahi bolunga. Ek baar phir kaho, dusre tareeqe se karta hun.`;
    }
    // Already-natural failure (executor message naturalised once,
    // then conversationalReply passes it through again): return
    // as-is, never append a second "Naam bata do" tail.
    if (!ok && /confirm nahi ho saka|jhoot nahi bolunga/.test(m))
        return m;
    for (const rule of RULES) {
        const match = rule.re.exec(m);
        if (match)
            return lang === "en" ? rule.en(match, seed) : rule.ur(match, seed);
    }
    if (!ok) {
        // Soften robotic failure openers, keep the real reason.
        m = m
            .replace(/^I could not /i, "I couldn't ")
            .replace(/^Kelik could not /i, "I couldn't ")
            .replace(/^Kelik cannot /i, "I can't ")
            .replace(/^Kelik never /i, "I never ")
            .replace(/^Kelik does not /i, "I don't ")
            .replace(/^That did not work \(([^)]*)\)\.?$/i, "That didn't work ($1).");
        if (lang !== "en") {
            const core = /[؀-ۿ]/.test(m) || /\b(hai|nahi|karo|batao|yar)\b/i.test(m) ? m : `Ye nahi ho saka yar — ${m}`;
            return /bata do|try karta/.test(core) || core.length > 160 ? core : `${core.replace(/\.?$/, ".")} Naam bata do, main phir try karta hun.`;
        }
        return m;
    }
    return m;
}
/** Short natural follow-up, varied; empty when it would nag. */
export function naturalFollowUp(userText, kind = "") {
    if (!["open-app", "open-website", "open-browser", "search-web", "windows-search", "play-song"].includes(kind))
        return "";
    const lang = replyLang(userText);
    const seed = `${userText}|${kind}`;
    return lang === "en"
        ? pick([" Anything else?", " Want anything else?", ""], seed)
        : pick([" Aur kuch karun?", " Aur batao?", ""], seed);
}
//# sourceMappingURL=reply-style.js.map