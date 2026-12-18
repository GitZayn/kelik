import { emotionGuidance } from "./emotion.js";
import { CAUSAL_REASONING_GUIDANCE, isCausalReasoningQuestion } from "./causal-reasoning.js";
import { adaptiveGuidance } from "./adaptive-capabilities.js";
import { transferGuidance } from "./transfer-learning.js";
import { understandMessage, understoodReply } from "./conversation-understanding.js";
export { understandMessage, understoodReply, normalizeSlang } from "./conversation-understanding.js";
export const MAX_CONTEXT_TURNS = 12;
const FOLLOW_UP = /\b(usko|usey|use|wo|woh|wahi|phir|aur|or|uske|uski|iska|iski|yeh|ye|it|that|this|them|those|same|again|more|other|next|phle|pehle wala|dusra|doosra)\b/i;
const SHORT_FOLLOW = /^(haan|han|yes|ok|okay|theek|acha|accha|phir|aur|or|kyun|kyu|why|how|kaise|kese|kab|when|kahan|where|kitna|kitne|really|sach|acha\?|phir\?)[\s.!?]*$/i;
export function isFollowUp(text) {
    const t = String(text ?? "").trim();
    if (!t)
        return false;
    if (SHORT_FOLLOW.test(t))
        return true;
    return t.split(/\s+/).length <= 8 && FOLLOW_UP.test(t);
}
/** Last turns as plain context for the brain / web answer. */
export function conversationContext(turns, max = MAX_CONTEXT_TURNS) {
    if (!turns?.length)
        return "";
    return turns.slice(-max)
        .map((t) => `${t.role === "user" ? "User" : "Kelik"}: ${t.text.slice(0, 300)}`)
        .join("\n");
}
/** Goal for the brain: current message + earlier conversation. */
export function goalWithContext(text, turns) {
    const ctx = conversationContext(turns);
    const mood = emotionGuidance(turns, text);
    const reasoning = isCausalReasoningQuestion(text) ? `\n\n${CAUSAL_REASONING_GUIDANCE}` : "";
    const adaptive = adaptiveGuidance(text);
    const transfer = transferGuidance(text);
    const understanding = understandMessage(text, turns).guidance;
    const adaptiveBlock = `\n\n${understanding}${adaptive ? `\n\n${adaptive}` : ""}${transfer ? `\n\n${transfer}` : ""}`;
    if (!ctx)
        return `${text}\n\n${mood}${reasoning}${adaptiveBlock}`;
    return `${text}\n\n${mood}${reasoning}${adaptiveBlock}\n\nEarlier in this same conversation (continue it, do not start over; resolve follow-ups like "usko/wo/it/that" from here):\n${ctx}`;
}
/** Search query for a follow-up question: last topic + current ask. */
export function queryWithContext(text, turns) {
    if (!isFollowUp(text) || !turns?.length)
        return text;
    const lastUser = [...turns].reverse().find((t) => t.role === "user");
    return lastUser ? `${lastUser.text} ${text}` : text;
}
/** Last thing Kelik said, for natural continuation replies. */
export function lastTopic(turns) {
    if (!turns?.length)
        return "";
    const lastUser = [...turns].reverse().find((t) => t.role === "user");
    return lastUser ? lastUser.text.slice(0, 80) : "";
}
/** Urdu script (not Roman Urdu) detection. */
export function isUrduScript(text) {
    return false; // English-only replies (Zain 2026-12-18)
}
export function isRomanUrduText(text) {
    return false; // English-only replies (Zain 2026-12-18)
}
/**
 * Small-talk / personal-memory asks that must NEVER become a web
 * search or a saved skill (Zain PC 3.20.76: "How song you're
 * going" — speech garble of "how's it going" — and "whats my
 * name?" both got web answers and were saved as skills).
 * Includes the no-apostrophe spellings people actually type and
 * common speech-to-text garbles of "how's it going".
 */
export const SMALL_TALK_RE = /\b(how are you|how'?re you|how you doing|how'?s it going|hows it going|how is it going|how'?s going|how song (?:you'?re |you )?going|how'?s song going|how are things|what'?s up|whats up|wassup|how'?s your day|how was your day)\b/i;
export const PERSONAL_MEMORY_RE = /\b(what'?s my name|whats my name|what is my name|do you (?:know|remember) my name|tell me my name|mera naam kya hai|what'?s my business|whats my business|what is my business|mera business kya hai|what do you remember(?: about me)?|kya yaad hai|what(?:'s| is|s)? my (?:dog|cat|pet)(?:'s name| called| name)?|what is my (?:dog|cat|pet) called|mere (?:dog|cat|pet) ka naam kya hai|what(?:'s| is|s)? my favou?rite\b[^?]*|mera favou?rite\b[^?]*\bkya hai|forget (?:what i told you about|everything about) my\b|my favou?rite\b[^.]*\bis\b|mera favou?rite\b[^.]*\bhai\b)\b/i;
const JOKES_UR = [
    "Ek aadmi doctor ke paas gaya: 'Doctor sahab, mujhe bhoolne ki bimari hai.' Doctor: 'Kab se hai?' Aadmi: 'Kya kab se hai?' Aur sunaoon?",
    "Teacher: 'Agar tumhare paas 10 aam hon aur main 3 le loon to kya bachega?' Bachcha: 'Larai bachegi sir, mere aam koi nahi leta!'",
    "Ek cheenti haathi ke upar bethi thi, pul hilne laga. Cheenti boli: 'Dekha, hum dono ka wazan!'",
];
const JOKES_EN = [
    "Why did the computer go to the doctor? It had a virus. Want another one?",
    "Why do programmers prefer dark mode? Because light attracts bugs.",
];
/**
 * Natural conversation reply (not one canned line for everything):
 * feelings, thanks, bye, joke, opinion and personal questions get
 * their own warm reply in the user's language mix. Deterministic.
 * This is the offline reply; a configured brain answers richer.
 */
export function conversationReply(text, turns) {
    const understood = understoodReply(text, turns);
    if (understood)
        return understood;
    const t = String(text ?? "").trim();
    const low = t.toLowerCase();
    const ur = false;
    const script = isUrduScript(t);
    const pick = (arr) => arr[[...low].reduce((a, c) => a + c.charCodeAt(0), 0) % arr.length];
    if (script) {
        // English-only replies, whatever language the user writes in.
        if (/شکریہ|مہربانی/.test(t))
            return "Anytime! Glad that helped. Anything else?";
        if (/اداس|تھک|پریشان|بور/.test(t))
            return "I'm sorry you're feeling low. Rest a bit — I'm here. Tell me what happened.";
        if (/خوش|مزہ|بہت اچھا/.test(t))
            return "That's lovely to hear! What made today good?";
        if (/لطیفہ|مذاق/.test(t))
            return pick(JOKES_EN);
        return "I'm listening — tell me more. How has your day been?";
    }
    if (/\b(kahan se aye|kahan sy aye|kahan se ho|kidhar se aye|where are you from|tumhari umar|how old are you|kahan rehte ho|where do you live|insan ho|are you human|kis ne banaya|who made you)\b/i.test(low))
        return ur ? "Main Kelik AI hun, mujhe Zee Developers ne banaya hai. Main kisi sheher se nahi aya, main software hun — tumhare PC par desktop app mein rehta hun aur Kelik Mini par chalta hun." : "I'm Kelik AI, created by Zee Developers. I'm software, living in the desktop app on your PC, running on Kelik Mini.";
    if (/^(assalam ?o ?alaikum|assalamualaikum|salam|aoa)\b/i.test(low))
        return "Hello! What would you like to do?";
    if (/^(hi|hello|hey)\b/i.test(low) && low.length < 40)
        return ur ? "Hello yar! Bolo, kya karna hai?" : "Hello! What would you like to do?";
    const greet = /^good (morning|afternoon|evening|night)\b/i.exec(low);
    if (greet && !/\b(open|kholo|play|chalao|search|make|create|banao)\b/i.test(low))
        return `Good ${greet[1]}! What would you like to do?`;
    if (/\b(rough|bad|tough|hard|long) day\b/i.test(low))
        return "Sorry you had a rough day. Want to talk about what happened? I'm listening — and rest a bit if you can.";
    const favStmt = /\bmy favou?rite ([a-z][a-z ]{0,30}?) is ([a-z0-9][^,.!?]*)/i.exec(t)
        ?? /\bmera favou?rite (colour|color|rang) ([a-z]+) hai\b/i.exec(t);
    if (favStmt)
        return `Noted — your favourite ${favStmt[1].trim()} is ${favStmt[2].trim()}.`;
    const petAsk = /\bwhat(?:'s| is|s)? my (dog|cat|pet)(?:'s name| called| name)?\b/i.exec(low)
        ?? /\bmere (dog|cat|pet) ka naam kya hai\b/i.exec(low);
    if (petAsk) {
        const pet = petAsk[1];
        const said = [...(turns ?? [])].reverse()
            .map((turn) => new RegExp(`\\bmy ${pet} is called\\s+([a-z][a-z .'-]{0,40}?)(?:,|\\.|$)`, "i").exec(turn.text)?.[1]?.trim())
            .find(Boolean);
        return said ? `Your ${pet} is called ${said}.`
            : `You have not told me your ${pet}'s name yet. Tell me and I will remember it.`;
    }
    if (/\b(tum kon ho|tum kaun ho|who are you|tumhara naam)\b/i.test(low))
        return ur ? "Main Kelik AI hun, mujhe Zee Developers ne banaya hai. Main Kelik Mini par chalta hun." : "I'm Kelik AI, created by Zee Developers. I run on Kelik Mini.";
    if (/\b(love you|i love you|pyar|pyaar|mohabbat|miss you|yaad aa rahi|dil karta hai tumse baat)/i.test(low))
        return ur ? "Ye sun kar dil khush ho gaya yar. Main bhi tumhare sath hun, bolo kya chal raha hai?" : "That means a lot. I'm right here with you — tell me what's on your mind.";
    if (/\b(gussa|naraz|bakwas|bekar|useless|angry|frustrat)/i.test(low))
        return ur ? "Sorry yar, meri galti hai. Batao kahan ghalat hua, abhi theek karke dikhata hun." : "You're right, sorry — my mistake. Tell me where it went wrong and I'll put it right now.";
    if (/\b(zabardast|kamal|amazing|awesome|excited|jeet gaya|jeet gayi)/i.test(low))
        return ur ? "Zabardast! Kamal kar diya yar. Batao, ab agla step kya hai?" : "Yes! Brilliant. What's our next move?";
    if (/\b(joke|funny|hasao|mazay ki baat|mazaq|latifa)\b/i.test(low))
        return ur ? pick(JOKES_UR) : pick(JOKES_EN);
    if (/^(anytime|glad (that|it) helped|anything else|want anything else|you'?re welcome|no problem|my pleasure|happy to help|koi baat nahi|khushi hui madad|aur kuch)[\s.!?]*$/i.test(low))
        return ur ? "Bolo yar, aur kya karun?" : "Tell me, what next?";
    if (/\b(shukriya|thanks|thank you|meherbani|jazakallah)\b/i.test(low))
        return ur ? "Koi baat nahi yar, khushi hui madad karke. Aur kuch karun?" : "Anytime! Glad that helped. Anything else?";
    if (/\b(bye|chalta hun|chalti hun|allah hafiz|khuda hafiz|see you|good night|shab bakhair)\b/i.test(low))
        return ur ? "Allah Hafiz yar, apna khayal rakhna. Jab zaroorat ho, bula lena." : "Goodbye, take care. Call me whenever you need me.";
    if (/\b(udaas|sad|low feel|dil nahi lag|rona|depressed|lonely|akela)\b/i.test(low))
        return ur ? "Oho yar, dil udaas hai to baat kar lete hain. Kya hua, batao mujhe — main sun raha hun." : "I'm sorry you're feeling low. Want to talk about what happened? I'm listening.";
    if (/\b(thak gaya|thak gayi|tired|exhausted|neend aa rahi|sleepy)\b/i.test(low))
        return ur ? "Thak gaye ho to thoda araam kar lo yar. Paani piyo, main yahin hun — kaam baad mein bhi ho jayega." : "Sounds like a long day. Rest a bit — I'm here when you're ready.";
    if (/\b(bore|bored|boriyat|maza nahi aa raha)\b/i.test(low))
        return ur ? "Bore ho rahe ho? Chalo kuch mazay ki baat karte hain, ya gaana chala dun?" : "Bored? We can chat, or I can put a song on for you.";
    if (/\b(tension|pareshan|stress|exam|fikar)\b/i.test(low))
        return ur ? "Tension na lo yar, ek ek karke ho jayega. Batao sab se pehle kya karna hai, mil kar karte hain." : "Don't stress — we'll take it one step at a time. What's first?";
    if (/\b(khush|happy|great day|maza aa gaya|bohat acha din|good news)\b/i.test(low))
        return ur ? "Wah yar, ye sun kar khushi hui! Batao, aaj kya khaas hua?" : "That's lovely to hear! What made today good?";
    if (PERSONAL_MEMORY_RE.test(low) && /\b(name|naam)\b/i.test(low)) {
        // Name stated earlier in this same chat still counts here;
        // the desktop path answers from long-term memory first.
        const said = [...(turns ?? [])].reverse()
            .map((turn) => /\b(?:my name is|mera naam)\s+([a-z][a-z .'-]{0,40}?)(?:\s+hai\b|,|\.|$)/i.exec(turn.text)?.[1]?.trim())
            .find(Boolean);
        return said ? `Your name is ${said}.` : "You have not told me your name yet. Tell me and I will remember it.";
    }
    if (SMALL_TALK_RE.test(low) || /\b(tumhara din|your day|tum kese ho|tum kaise ho|how are you|kese ho|kaise ho)\b/i.test(low))
        return ur ? "Main theek hun yar, tum sunao — tumhara din kaisa guzra?" : "I'm doing well, thanks. How has your day been?";
    if (/\b(kya sochte ho|kya kehte ho|your opinion|what do you think|tumhari raaye)\b/i.test(low))
        return ur ? "Meri raaye ye hai ke jo cheez dil ko sahi lage aur nuqsan na de, wahi behtar hoti hai. Tum kya soch rahe ho is bare mein?" : "My honest take: go with what feels right and does no harm. What are you leaning towards?";
    if (/^(phir kya hua|aur phir|uske baad|acha phir|aur batao|hmm|acha|sahi keh rahe|bilkul theek)/i.test(low))
        return ur ? "Haan yar, phir wahi hua jo hona tha. Tum batao, tumhare saath kya chal raha hai?" : "And then it carried on from there. Tell me, what's happening at your end?";
    if (/\b(baat karni|just talk|talk to me|baat karte hain|gup shap)\b/i.test(low))
        return ur ? "Bilkul yar, baat karte hain. Bolo, aaj kal kya chal raha hai zindagi mein?" : "Of course, let's talk. What's been going on with you lately?";
    return ur
        ? "Haan yar, bolo — main sun raha hun. Aur batao, kya chal raha hai?"
        : "I'm listening — tell me more. How has your day been?";
}
/** Strong conversation signals (feelings/social), never a PC command. */
export function isConversationTalk(text) {
    const act = understandMessage(text).act;
    if (act === "example" || act === "correction" || act === "teasing" || act === "venting")
        return true;
    const low = String(text ?? "").toLowerCase();
    // Explicit remember command wins over personal-statement
    // talk: "mera favourite colour green hai, yaad rakho" is a
    // consent-gated memory save, not small talk.
    if (/\b(yaad rakho|yaad rakhna|remember that|remember this)\b/i.test(low))
        return false;
    if (/\b(kholo|band karo|chalao|search karo|website banao|click|likho)\b/i.test(low))
        return false;
    // Action wins over small talk: "hello, open calculator",
    // "thanks, make a website", "hi play pasoori" are commands
    // with a greeting attached, never a greeting reply. Past-tense
    // thanks ("thanks for opening it") has no bare action verb.
    if (/\b(open|launch|start|close|quit|play|search|google|make|create|build|send|write|type|click|download|install|delete|remove|show me|find|check|banao|bana do|bhej|bhejo|dhundo|dekho|lagao|sunao|chalao|kholo|band karo)\b/i.test(low)
        && !/\b(thanks?|thank you|shukriya) for\b/i.test(low)
        && !/\b(joke|latifa|mazay ki baat)\b/i.test(low))
        return false;
    // Chrome named with a real action is a command with Chrome
    // as destination ("mere chrome pe form fill karo"), not talk.
    if (/\bchrome\b/i.test(low) && /\b(play|search|click|fill|bhar|chalao|subscribe|type|form)\b/i.test(low))
        return false;
    if (SMALL_TALK_RE.test(low) || PERSONAL_MEMORY_RE.test(low))
        return true;
    // Time-of-day greetings, stated feelings and rough-day talk
    // are conversation, never a web search / unknown (QA matrix
    // 3.20.80). Action-with-greeting already returned false above.
    if (/^good (morning|afternoon|evening|night)\b/i.test(low))
        return true;
    if (/\b(feeling|feel|i am|i'm|im|bohat|bahut)\s+(?:very\s+|really\s+|so\s+)?(tired|sad|low|lonely|bored|happy|stressed|exhausted|sleepy)\b/i.test(low))
        return true;
    if (/\b(rough|bad|tough|hard|long) day\b/i.test(low))
        return true;
    return /^(hi|hello|hey|salam|assalam|aoa)\b/i.test(low) || /\b(kahan se aye|kahan sy aye|kahan se ho|tumhari umar|how old are you|kahan rehte ho|insan ho|kis ne banaya|who made you|kese ho|kaise ho|kaisay ho|kya haal|tum kon ho|who are you|shukriya|thank you|thanks|allah hafiz|khuda hafiz|chalta hun|bye|joke sunao|koi joke|hasao|thak gaya|thak gayi|dil udaas|udaas hun|bore ho raha|maza nahi aa raha|neend aa rahi|tension hai|pareshan hun|bohat khush|khush hun|tumhara din|tum kese ho|tum kaise ho|how are you|kya sochte ho|what do you think|baat karni thi|just talk|talk to me|phir kya hua|aur batao|feel sad|feel tired|feel lonely|love you|i love you|pyar hai|mohabbat hai|miss you|yaad aa rahi|anytime|glad that helped|glad it helped|anything else|you're welcome|no problem|my pleasure|happy to help|koi baat nahi|khushi hui madad|i am happy|i'm happy|good news)\b/i.test(low)
        || /شکریہ|اداس|تھک گیا|خوش ہوں|لطیفہ/.test(String(text ?? ""));
}
//# sourceMappingURL=conversation.js.map