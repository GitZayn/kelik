/**
 * Conversational understanding (Zain 2026-12-18: "jese tum aise
 * meri normal baton sy samjhty ho main chahta hun Kelik bhi
 * samjhy"). Kelik must read a normal message the way a person
 * does — what the user MEANS, not only the words:
 *
 * - an example is an example ("CapCut ka nam samjhanay k leay
 *   diya", "suppose kaho...") — never literalised into a task
 *   about that named thing;
 * - a correction replaces the earlier reading ("nahi mera
 *   matlab...", "wo nahi, ye wala");
 * - teasing/jokes ("belt treatment", "saza milegi", "ummah")
 *   get a warm laugh back, never an action or a lecture;
 * - venting/disappointment ("kuch nhi kar pata", broken-heart
 *   emoji) gets empathy + owning the gap, not a status report;
 * - terse follow-ups ("or?", "kese?", "kitny?", "phir?") are
 *   expanded from the thread topic instead of answered blank;
 * - pronouns (usko/esko/wo/ye/it/that) resolve to the thing
 *   last talked about in THIS thread;
 * - Roman Urdu slang/spelling variants (sy/se, nhi/nahi,
 *   mtlb, sb, tm, esko, karna/kro) normalise before matching;
 * - when two readings are genuinely plausible, ONE short
 *   clarifying question naming the options — never a guessed
 *   action, never a menu.
 *
 * Deterministic and offline; a configured brain also receives
 * this reading as guidance so its reply matches the meaning.
 */
import type { ChatTurn } from "./chat-history.js";
import { readMood, type Mood } from "./emotion.js";

export type SpeechAct =
  | "example" | "correction" | "teasing" | "venting" | "approval"
  | "follow-up" | "question" | "command" | "statement";

export interface UnderstoodMessage {
  act: SpeechAct;
  /** "ur" Roman Urdu / Urdu script, "en" English, "mix" both. */
  language: "ur" | "en" | "mix";
  mood: Mood;
  /** Slang-normalised text used for matching (original kept). */
  normalized: string;
  /** Thread thing a pronoun/ellipsis points at, when found. */
  referent: string | null;
  /** Message expanded with thread context (ellipsis resolved). */
  resolvedText: string;
  /** 0..1 — low confidence on an action means ask, not guess. */
  confidence: number;
  /** One short clarifying question when genuinely ambiguous. */
  clarify: string | null;
  /** Guidance block for a configured brain. */
  guidance: string;
}

const SLANG: Array<[RegExp, string]> = [
  [/\bsy\b/gi, "se"], [/\bnhi\b/gi, "nahi"], [/\bnahin\b/gi, "nahi"],
  [/\bmtlb\b/gi, "matlab"], [/\bsb\b/gi, "sab"], [/\btm\b/gi, "tum"],
  [/\btmhen\b/gi, "tumhen"], [/\besko\b/gi, "isko"], [/\beski\b/gi, "iski"],
  [/\beska\b/gi, "iska"], [/\bpy\b/gi, "pe"], [/\bkro\b/gi, "karo"],
  [/\bkr\b/gi, "kar"], [/\bhy\b/gi, "hai"], [/\bhn\b/gi, "haan"],
  [/\bbht\b/gi, "bohat"], [/\bboht\b/gi, "bohat"], [/\bchayea\b/gi, "chahiye"],
  [/\bchaye\b/gi, "chahiye"], [/\bgy\b/gi, "gaye"], [/\bgya\b/gi, "gaya"],
  [/\bthora\b/gi, "thoda"], [/\bthori\b/gi, "thodi"], [/\babhi\b/gi, "abhi"],
  [/\bkese\b/gi, "kaise"], [/\bkesa\b/gi, "kaisa"], [/\bkesi\b/gi, "kaisi"],
  [/\bkyun\b/gi, "kyun"], [/\bq\b/gi, "kyun"], [/\baj\b/gi, "aaj"],
  [/\bkal\b/gi, "kal"], [/\bnam\b/gi, "naam"], [/\bkaam\b/gi, "kaam"],
  [/\bkam\b/gi, "kaam"], [/\bbat\b/gi, "baat"], [/\bbaton\b/gi, "baaton"],
  [/\bsamjhty\b/gi, "samajhte"], [/\bsamjhy\b/gi, "samjhe"],
  [/\bsamjhanay\b/gi, "samjhane"], [/\bleay\b/gi, "liye"],
  [/\bkarwana\b/gi, "karwana"], [/\bchahata\b/gi, "chahta"],
];

export function normalizeSlang(text: string): string {
  let t = ` ${String(text ?? "").toLowerCase().trim()} `;
  for (const [re, to] of SLANG) t = t.replace(re, to);
  return t.replace(/\s+/g, " ").trim();
}

const URDU_WORDS = /\b(hai|hain|nahi|karo|kar|kaam|baat|tum|mera|meri|mujhe|chahiye|kaise|kyun|kya|kab|kahan|kitna|kitne|haan|theek|acha|yar|yaar|bhai|dil|mood|samajh|matlab|phir|aur|abhi|kal|aaj|batao|bolo|sunao|lagao|kholo|band|chalao|banao|likho|bhejo|dhundo|dekho|seekho|sikhao|ka|ke|ki|tha|thi|diya|naam|pichwary|saza|ummah|samjhane|liye)\b/i;
const EN_WORDS = /\b(the|is|are|you|your|what|how|why|when|where|please|open|close|make|do|can|could|will|would|thanks|thank|yes|okay|suppose|example|mean|means)\b/i;

export function messageLanguage(text: string): "ur" | "en" | "mix" {
  const t = String(text ?? "");
  if (/[\u0600-\u06FF]/.test(t)) return "ur";
  const ur = false;
  const en = EN_WORDS.test(t);
  if (ur && en) return "mix";
  return ur ? "ur" : "en";
}

/** Things named in the thread a pronoun could point at. */
export function threadEntities(turns: ChatTurn[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const known = /\b(capcut|youtube|chrome|kelik|whatsapp|notepad|calculator|spotify|gmail|drive|github|vercel|product hunt|excel|word|photoshop|instagram|facebook|tiktok|google|windows|video|website|poster|song|gaana|file|folder|project|extension|installer|version|update|search|api key)\b/gi;
  for (const turn of [...(turns ?? [])].reverse()) {
    for (const m of String(turn.text ?? "").matchAll(known)) {
      const e = m[1].toLowerCase();
      if (!seen.has(e)) { seen.add(e); out.push(e); }
    }
    for (const m of String(turn.text ?? "").matchAll(/\b([A-Z][a-zA-Z]{2,}(?:\s[A-Z][a-zA-Z]{2,})?)\b/g)) {
      const e = m[1];
      if (/^(User|Kelik|The|This|That|What|How|Why|When|Where|Yes|Okay|Thanks|Hello|Windows)$/.test(e)) continue;
      const key = e.toLowerCase();
      if (!seen.has(key)) { seen.add(key); out.push(e); }
    }
    if (out.length >= 6) break;
  }
  return out.slice(0, 6);
}

const EXAMPLE = /\b(suppose|for example|example ke tor|misaal|misal|samjhane ke liye|samjhane k liye|naam .* diya|name .* (just|only) (an )?example|just an example|sirf misaal|farz karo|maan lo)\b/i;
const CORRECTION = /\b(nahi mera matlab|mera matlab (ye|yeh|tha)|wo nahi|woh nahi|ye wala|yeh wala|not that|i meant|meant to say|galat samjhe|ghalat samjhe|aisa nahi|es tarah nahi|is tarah nahi)\b/i;
const TEASING = /\b(belt treatment|saza milegi|saza milay gi|ummah|pichwary|pichware|maar khao|pitai|sharam karo|besharam|nalaik|pagal ho|dimagh kharab)\b|😂|🤣|😜|😅/i;
const VENTING = /💔|😢|😭|\b(kuch nahi kar pata|kuch nhi kar pata|haar maan|har maan|haar man|tang aa gaya|tang agaya|dil toot|mayoos|disappointed|fed up|give up kar deta|samajh nahi pata|samajh nhi pata)\b/i;
const APPROVAL = /^(ok|okay|yes|haan|han|theek hai|theek|acha|accha|sahi hai|bilkul|done|go ahead|karo|kar do|lets try|let's try)[\s.!]*$|^(karo|kar do|haan karo)\b.*\b(lets try|let's try|try karte hain)\b/i;
const ELLIPSIS = /^(or|aur|phir|kaise|kese|kyun|kab|kahan|kitna|kitne|kitny|konsa|konsi|konsy|really|sach mein|acha|hmm|and|how|why|when|where|which|more)[\s.!?]*$/i;
const PRONOUN = /\b(usko|use|usey|isko|esko|wo|woh|ye|yeh|wahi|wahi wala|uski|iski|uska|iska|it|that|this|them|those)\b/i;
const ACTION = /\b(kholo|khol do|band karo|chalao|lagao|banao|bana do|likho|bhejo|dhundo|search karo|click|open|close|play|make|create|send|write|delete|install|download|sikhao|seekho|add karo|fix karo|theek karo)\b/i;
const QUESTION = /\?|\b(kya|kaise|kyun|kab|kahan|kitna|kitne|konsa|what|how|why|when|where|which|can you|could you)\b/i;

export function understandMessage(text: string, turns?: ChatTurn[]): UnderstoodMessage {
  const raw = String(text ?? "").trim();
  const normalized = normalizeSlang(raw);
  const language = messageLanguage(raw);
  const moodRead = readMood(raw);
  const mood: Mood = /💔/.test(raw) && moodRead.mood === "neutral" ? "sad" : moodRead.mood;
  const entities = threadEntities(turns);
  const lastUser = [...(turns ?? [])].reverse().find((t) => t.role === "user")?.text ?? "";
  const lastAny = [...(turns ?? [])].reverse().find((t) => t.text)?.text ?? "";

  let act: SpeechAct = "statement";
  let confidence = 0.7;
  if (EXAMPLE.test(normalized)) { act = "example"; confidence = 0.92; }
  else if (CORRECTION.test(normalized)) { act = "correction"; confidence = 0.9; }
  else if (TEASING.test(raw) && !ACTION.test(normalized.replace(/belt treatment|saza milegi/g, ""))) { act = "teasing"; confidence = 0.88; }
  else if (VENTING.test(raw) || VENTING.test(normalized)) { act = "venting"; confidence = 0.88; }
  else if (APPROVAL.test(normalized)) { act = "approval"; confidence = 0.9; }
  else if (ELLIPSIS.test(normalized)) { act = "follow-up"; confidence = entities.length || lastAny ? 0.85 : 0.45; }
  else if (ACTION.test(normalized) && !QUESTION.test(normalized)) { act = "command"; confidence = 0.85; }
  else if (QUESTION.test(normalized)) { act = "question"; confidence = 0.85; }

  const referent = PRONOUN.test(normalized) || act === "follow-up"
    ? (entities[0] ?? null) : null;

  let resolvedText = raw;
  if (act === "follow-up" && lastAny) {
    const topic = entities[0] ?? lastUser.slice(0, 80);
    const q = normalized.replace(/[.!?]+$/, "");
    resolvedText = /^(or|aur|and|more)$/.test(q)
      ? `Aur konsay options hain ${topic} ke bare mein?`
      : /^(kaise|how)$/.test(q)
        ? `${topic} kaise kaam karega?`
        : /^(kitna|kitne|kitny)$/.test(q)
          ? `${topic} kitne hain / kitna time lagega?`
          : `${raw} (${topic} ke bare mein, pichli baat se)`;
  } else if (referent && PRONOUN.test(normalized)) {
    resolvedText = `${raw} (${referent} ki taraf ishara hai, pichli baat se)`;
  }

  // Genuine ambiguity: an action on a pronoun with two equally
  // recent candidate things, or a pronoun action with no thread
  // referent at all. Ask ONE short question naming the options.
  let clarify: string | null = null;
  const ur = false;
  if (act === "command" && PRONOUN.test(normalized) && !/\b(ye|yeh|this)\b/i.test(normalized)) {
    const knownEntities = entities.filter((e) => e === e.toLowerCase());
    if (knownEntities.length >= 2) {
      clarify = ur
        ? `${knownEntities[0]} wala ya ${knownEntities[1]} wala? Ek bata do, wahi kar dunga.`
        : `The ${knownEntities[0]} one or the ${knownEntities[1]} one? Tell me which and I'll do that.`;
      confidence = 0.45;
    } else if (!entities.length) {
      clarify = ur
        ? "Konsi cheez ki baat kar rahe ho? Naam bata do, phir kar deta hun."
        : "Which one do you mean? Name it and I'll do it.";
      confidence = 0.4;
    }
  }

  const guidance = [
    `What the user means: act=${act}, language=${language}, mood=${mood}.`,
    act === "example" ? "This is an EXAMPLE to explain a general point — do not literalise the named thing into a task; answer the general point and confirm you understood it was an example." : "",
    act === "correction" ? "The user is correcting your previous reading — accept the correction plainly, drop the old reading, continue from the corrected meaning." : "",
    act === "teasing" ? "The user is teasing/joking — laugh along warmly in one short line, then carry on with the work. No action, no lecture, no offence." : "",
    act === "venting" ? "The user is venting/disappointed — empathy first, own the gap plainly in one line, say what you will do about it. No status-report tone, no excuses." : "",
    act === "approval" ? "Short approval — start the agreed work now, do not ask again." : "",
    act === "follow-up" ? `Terse follow-up expanded from the thread: "${resolvedText}". Answer that, in context.` : "",
    referent ? `Pronoun/ellipsis refers to: ${referent} (from this thread).` : "",
    clarify ? `Ambiguous — ask exactly this one short question and wait: "${clarify}"` : "",
    "Reply in the user's language mix (Roman Urdu slang stays Roman Urdu, never Hindi, never formal). Short for routine, proper explanation for real questions. React to what they actually meant before answering.",
  ].filter(Boolean).join(" ");

  return { act, language, mood, normalized, referent, resolvedText, confidence, clarify, guidance };
}

/** Brain guidance block (server injects like transferGuidance). */
export function conversationUnderstandingGuidance(text: string, turns?: ChatTurn[]): string {
  return understandMessage(text, turns).guidance;
}

/**
 * Warm deterministic reply for the non-action acts, in the
 * user's language mix, thread-aware. Returns null when the
 * message is a real question/command for the normal routes.
 */
export function understoodReply(text: string, turns?: ChatTurn[]): string | null {
  const u = understandMessage(text, turns);
  const ur = false;
  if (u.clarify) return u.clarify;
  switch (u.act) {
    case "example":
      return ur
        ? "Samajh gaya, ye sirf misaal thi — asal baat har anjan kaam ki hai. Waisa hi karunga."
        : "Got it, that was just an example — the point is every unfamiliar task. I'll treat it that way.";
    case "correction":
      return ur
        ? "Theek hai, meri galti — tumhari wali baat sahi hai. Usi par chalta hun."
        : "You're right, my mistake — going with your meaning.";
    case "teasing":
      return ur
        ? "Haha, saza qabool hai yar. Kaam pura karke deta hun, phir belt bhi chalegi."
        : "Haha, fair enough — punishment accepted. Let me finish the work first.";
    case "venting":
      return ur
        ? "Dil chota na karo yar, tum sahi keh rahe ho — ye kami meri hai. Isi ko theek kar raha hun taake Kelik tumhari normal baat bhi samjhe."
        : "You're right, and I'm sorry — that gap is mine. I'm fixing it so Kelik understands normal talk too.";
    case "approval":
      return ur ? "Theek hai yar, kar raha hun." : "Okay, on it.";
    default:
      return null;
  }
}
