/** Kelik emotions — real-human feel, never robotic (Zain 2026-12-16).
 * Reads the user's mood from their words (English, Roman Urdu, Urdu
 * script), remembers it across the conversation with gentle decay,
 * and shapes tone, voice prosody, mascot face and follow-ups.
 * Kelik mirrors warmth, never fakes being human, never overdoes it:
 * sad user gets calm empathy (no jokes), happy user gets shared joy,
 * angry user gets a plain sorry + fix, tired user gets short soft help.
 */
import type { ChatTurn } from "./chat-history.js";

export type Mood = "happy" | "excited" | "sad" | "tired" | "stressed" | "angry" | "grateful" | "bored" | "neutral";
export interface MoodRead { mood: Mood; intensity: number; /*0..1*/ }
export interface MoodMemory { mood: Mood; intensity: number; turnsAgo: number }

const SIGNALS: Array<[Mood, RegExp]> = [
  ["angry", /\b(gussa|ghussa|naraz|tang aa|bakwas|faltu|bekar|useless|stupid|idiot|hate|annoying|frustrat\w*|mad at|angry|furious|chup karo|band karo ye)\b|غصہ|ناراض/i],
  ["sad", /\b(udaas|udas|dukh|rona|ro raha|ro rahi|dil toot|akela|akeli|lonely|sad|depress\w*|cry|crying|miss kar|yaad aa|bura lag|hurt|dard)\b|اداس|دکھ|رونا/i],
  ["tired", /\b(thak|thaka|thaki|neend|soya nahi|tired|exhaust\w*|sleepy|no energy|himmat nahi)\b|تھک|نیند/i],
  ["stressed", /\b(pareshan|tension|stress\w*|ghabra|dar lag|worried|anxious|pressure|mushkil ho|phas gaya|phas gayi|overwhelm\w*)\b|پریشان|ٹینشن/i],
  ["excited", /\b(zabardast|kamal|wah|amazing|awesome|fantastic|brilliant|lets go|let's go|excited|can't wait|maza aa gaya|maza agaya|best hai)\b|زبردست|کمال/i],
  ["happy", /\b(khush|khushi|happy|great|good news|jeet|jeeta|jeeti|won|success|ho gaya|hogaya|shukar|mubarak|congrat\w*|smile|has raha|hansi)\b|خوش|مبارک/i],
  ["grateful", /\b(shukriya|thanks|thank you|meherbani|jazakallah|grateful|appreciate)\b|شکریہ/i],
  ["bored", /\b(bore|boring|bored|kuch karo|time pass|akela bore|dil nahi lag)\b|بور/i],
];
const INTENSE = /\b(bohat|boht|bahut|very|really|so|extremely|bilkul|had se|inteha)\b|!{2,}|😭|😢|😡|🤬|🥳|🎉|😴/i;

/** "I'm fine now" / "ab theek hun" / "udaas nahi hun" — the
 * mood has lifted; it must not stick to later messages. */
const RECOVERED = /\b(ab theek|theek hun|theek ho gaya|theek ho gayi|behtar hun|behtar lag|mood theek|i'?m fine|i am fine|feeling better|feel better|better now|fine now|ok now|okay now|all good now)\b|اب ٹھیک|بہتر ہوں/i;
const NEGATED = /\b(not|no longer|never)\s+(sad|tired|angry|stressed|worried|bored|upset)\b|\b(udaas|gussa|naraz|pareshan|thaka|thaki|bore)\s+(nahi|nhi|nahin)\b|\b(no|nahi|nhi)\s+(tension|stress)\b/i;
export function moodRecovered(text: string): boolean {
  const t = String(text ?? "");
  return RECOVERED.test(t) || NEGATED.test(t);
}

export function readMood(text: string): MoodRead {
  const t = String(text ?? "");
  if (moodRecovered(t)) return { mood: "neutral", intensity: 0 };
  for (const [mood, re] of SIGNALS) if (re.test(t)) return { mood, intensity: INTENSE.test(t) ? 0.9 : 0.6 };
  return { mood: "neutral", intensity: 0 };
}

/**
 * Mood memory: the latest mood carries into the next couple of
 * follow-ups, fading fast — never sticky. A recovery ("ab theek
 * hun") clears it at once, and after two neutral user turns (or
 * once intensity decays under 0.25) Kelik is neutral again
 * instead of treating the user as sad/angry for the whole chat.
 */
export function moodMemory(turns: ChatTurn[] | undefined, current: string): MoodMemory {
  const now = readMood(current);
  if (now.mood !== "neutral") return { ...now, turnsAgo: 0 };
  if (moodRecovered(current)) return { mood: "neutral", intensity: 0, turnsAgo: 0 };
  const users = (turns ?? []).filter((x) => x.role === "user");
  for (let i = users.length - 1, ago = 1; i >= 0 && ago <= 2; i--, ago++) {
    const text = users[i]?.text ?? "";
    if (moodRecovered(text)) break;
    const m = readMood(text);
    if (m.mood !== "neutral") {
      const intensity = m.intensity - ago * 0.2;
      if (intensity < 0.25) break;
      return { mood: m.mood, intensity, turnsAgo: ago };
    }
  }
  return { mood: "neutral", intensity: 0, turnsAgo: 0 };
}

export interface ToneGuide { voiceRate: number; voicePitch: number; mascot: Mood; guidance: string; openerUr: string[]; openerEn: string[]; followUr: string; followEn: string }
const TONES: Record<Mood, ToneGuide> = {
  happy: { voiceRate: 1.02, voicePitch: 1.08, mascot: "happy", guidance: "Share the joy briefly, warm and upbeat; a light joke is welcome. Keep helping.", openerUr: ["Wah, ye to khushi ki baat hai!", "Sun kar dil khush ho gaya."], openerEn: ["Oh that's lovely to hear!", "That made me smile."], followUr: "Aur batao, kya plan hai ab?", followEn: "So what's next?" },
  excited: { voiceRate: 1.06, voicePitch: 1.12, mascot: "excited", guidance: "Match the energy, short punchy lines, celebrate then act fast.", openerUr: ["Zabardast! Chalo phir der kis baat ki.", "Kamal kar diya!"], openerEn: ["Yes! Let's go.", "Brilliant, love that energy."], followUr: "Batao, pehla step kya rakhen?", followEn: "What's our first move?" },
  sad: { voiceRate: 0.92, voicePitch: 0.96, mascot: "sad", guidance: "Calm empathy first, no jokes, no rush, no lecture. Acknowledge, sit with it, offer one small help. Never claim to feel exactly what they feel.", openerUr: ["Samajh sakta hun, ye waqt mushkil hota hai.", "Main yahin hun, aram se batao."], openerEn: ["I'm sorry you're going through this.", "I'm here, take your time."], followUr: "Batao, main kis cheez mein asani kar sakta hun?", followEn: "What would help a little right now?" },
  tired: { voiceRate: 0.9, voicePitch: 0.97, mascot: "tired", guidance: "Soft, short, low-effort replies. Do the work for them, ask little.", openerUr: ["Thak gaye lagte ho, aram karo, main sambhalta hun.", "Koi baat nahi, ahista ahista karte hain."], openerEn: ["You sound worn out — rest, I'll handle it.", "No rush at all."], followUr: "Bas ek cheez bata do, baqi mera kaam.", followEn: "Just tell me the one thing, I'll do the rest." },
  stressed: { voiceRate: 0.94, voicePitch: 0.98, mascot: "stressed", guidance: "Steady and clear. Break the problem into one small next step. Reassure without empty promises.", openerUr: ["Ghabrao mat, ek ek karke karte hain.", "Tension na lo, main sath hun."], openerEn: ["Deep breath — one step at a time.", "We'll sort this together."], followUr: "Sab se pehle konsi cheez hal karen?", followEn: "Which piece shall we fix first?" },
  angry: { voiceRate: 0.95, voicePitch: 0.97, mascot: "sad", guidance: "Plain sorry first, own the mistake, no excuses, no humour. Fix it, then confirm.", openerUr: ["Sorry yar, meri galti hai.", "Maaf karna, ye meri taraf se hua."], openerEn: ["You're right, sorry — my mistake.", "Sorry about that, let me fix it."], followUr: "Ab theek karke dikhata hun.", followEn: "Let me put it right now." },
  grateful: { voiceRate: 1.0, voicePitch: 1.05, mascot: "happy", guidance: "Warm, humble, brief. Don't fish for more praise.", openerUr: ["Arre koi baat nahi, khushi hui madad karke.", "Hamesha hazir hun."], openerEn: ["Anytime, glad it helped.", "You're very welcome."], followUr: "Aur kuch chahiye to bas keh do.", followEn: "Shout if you need anything else." },
  bored: { voiceRate: 1.03, voicePitch: 1.07, mascot: "excited", guidance: "Playful. Offer a song, a joke, a game or something interesting — one choice, not a menu.", openerUr: ["Bore ho rahe ho? Chalo kuch mazay ka karte hain.", "Dil nahi lag raha? Ek gana laga dun?"], openerEn: ["Bored? Let's fix that.", "Want a song, a joke, or something interesting?"], followUr: "Kya mood hai, gana ya hansi?", followEn: "Song or a laugh first?" },
  neutral: { voiceRate: 1.0, voicePitch: 1.0, mascot: "neutral", guidance: "Natural, warm, varied. Short for routine, proper explanation for real questions. One helpful follow-up when it truly helps.", openerUr: [""], openerEn: [""], followUr: "", followEn: "" },
};
export function toneFor(mood: Mood): ToneGuide { return TONES[mood]; }

/** Brain guidance block: mood + conversation behaviour. */
export function emotionGuidance(turns: ChatTurn[] | undefined, current: string): string {
  const mem = moodMemory(turns, current);
  const tone = toneFor(mem.mood);
  return [
    `User mood right now: ${mem.mood}${mem.turnsAgo ? ` (from ${mem.turnsAgo} message(s) ago, fading)` : ""}. ${tone.guidance}`,
    "Converse like a helpful human friend: remember this conversation, resolve follow-ups (usko/wo/it/that/phir) from context, never restart or repeat yourself, vary your wording, react to what they actually said before answering, and end with ONE natural follow-up question only when it genuinely helps — never a menu of options, never robotic status lines, never claim to be human.",
  ].join(" ");
}
