/**
 * Intent understanding (Zain 2026-12-18): "commands nhi intent
 * sekhy kehna kya chahta hai or kelik kese karega" — the user
 * will say the same outcome a hundred ways, in Roman Urdu,
 * English or mixed, sometimes only as a complaint ("awaz bohat
 * tez hai", "sunai nahi de raha"). Kelik must infer the
 * INTENDED OUTCOME and HOW to achieve it, not match one exact
 * command string.
 *
 * This layer is concept-based, not phrase-list based:
 *  - normalize spelling variants (kardo/kar do, awaz/awaaz,
 *    bandh/band, chalao/chlao, gaana/gana…)
 *  - detect the OBJECT (youtube/song/video/tab/chrome/pc/volume/
 *    app/file/wifi/battery…) and the DESIRED STATE (silence,
 *    quieter, louder, stopped, closed, open, playing, checked…)
 *    from direct verbs AND indirect complaints
 *  - score candidate outcomes; a clear winner becomes a
 *    canonical request the existing executor already knows how
 *    to run and verify; a tie / missing object becomes ONE
 *    short question instead of a guess or a generic failure.
 *
 * Safety: negated ("mat band karo") and how-to ("kaise band
 * karte hain") requests never become actions here — the
 * caller checks those first and this module double-checks.
 */

export type IntentOutcome =
  | "silence" | "unsilence" | "quieter" | "louder"
  | "stop-playback" | "resume-playback" | "close" | "open"
  | "play" | "check" | "unknown";

export interface UnderstoodIntent {
  outcome: IntentOutcome;
  /** What it applies to: youtube|song|video|tab|chrome|pc|volume|app name… */
  object: string;
  /** How Kelik will do it, plain words for the reply/log. */
  how: string;
  /** Canonical request for the existing parser/executor. */
  canonical: string;
  confidence: number; // 0..1
  /** True when truly ambiguous — ask, never guess. */
  ask: boolean;
  question?: string;
  reason: string;
}

/** Spelling/typo variants collapse to one form so meaning,
 *  not orthography, decides. */
export function normalizeIntentText(raw: string): string {
  let t = ` ${String(raw ?? "").toLowerCase().replace(/[.!?,;]+/g, " ").replace(/\s+/g, " ").trim()} `;
  const swaps: [RegExp, string][] = [
    [/\bkar ?do\b/g, "kardo"], [/\bkar ?de\b/g, "kardo"],
    [/\bkaro\b/g, "kardo"], [/\bkro\b/g, "kardo"], [/\bkrdo\b/g, "kardo"],
    [/\bawaaz\b/g, "awaz"], [/\bavaaz\b/g, "awaz"], [/\bsound\b/g, "awaz"],
    [/\bbandh\b/g, "band"], [/\bbnd\b/g, "band"],
    [/\bchlao\b/g, "chalao"], [/\bchala do\b/g, "chalao"], [/\bchalado\b/g, "chalao"],
    [/\bgaana\b/g, "gana"], [/\bgaane\b/g, "gane"], [/\bsongs\b/g, "song"],
    [/\byou ?tube\b/g, "youtube"], [/\byt\b/g, "youtube"],
    [/\bkholo\b/g, "kholo"], [/\bkhol do\b/g, "kholo"], [/\bkholdo\b/g, "kholo"],
    [/\bzyada\b/g, "zyada"], [/\bziyada\b/g, "zyada"], [/\bjada\b/g, "zyada"],
    [/\bthoda\b/g, "thora"], [/\bthodi\b/g, "thora"], [/\bthori\b/g, "thora"],
    [/\bbohat\b/g, "bohat"], [/\bbahut\b/g, "bohat"], [/\bbht\b/g, "bohat"],
    [/\bnahi\b/g, "nahi"], [/\bnahin\b/g, "nahi"], [/\bnai\b/g, "nahi"],
    [/\bmein\b/g, "mein"], [/\bmain\b/g, "mein"], [/\bme\b/g, "mein"],
    [/\bmera\b/g, "mera"], [/\bmeri\b/g, "mera"], [/\bmere\b/g, "mera"],
    [/\bsunai\b/g, "sunai"], [/\bsunayi\b/g, "sunai"],
    [/\bvolume\b/g, "volume"], [/\bvol\b/g, "volume"],
  ];
  for (const [re, to] of swaps) t = t.replace(re, to);
  return t.replace(/\s+/g, " ").trim();
}

const has = (t: string, re: RegExp) => re.test(` ${t} `);

/** Objects the user can mean, longest/most specific first. */
function detectObject(t: string): string {
  if (has(t, /\byoutube\b/)) return "youtube";
  if (has(t, /\b(gana|gane|song|music|video|film|movie)\b/)) return "song";
  if (has(t, /\b(game|khel)\b/)) return "game";
  if (has(t, /\btab\b/)) return "tab";
  if (has(t, /\bchrome\b/)) return "chrome";
  if (has(t, /\b(pc|computer|laptop|windows|system)\b/)) return "pc";
  if (has(t, /\b(notepad|calculator|paint|word|excel|powerpoint|settings|explorer|terminal|powershell|spotify|whatsapp)\b/))
    return (t.match(/\b(notepad|calculator|paint|word|excel|powerpoint|settings|explorer|terminal|powershell|spotify|whatsapp)\b/) || [])[1];
  if (has(t, /\b(wi-?fi|internet|net)\b/)) return "wifi";
  if (has(t, /\bbattery\b/)) return "battery";
  if (has(t, /\b(file|files|folder|downloads|tasveer|photo)\b/)) return "files";
  if (has(t, /\b(volume|awaz)\b/)) return "volume";
  return "";
}

interface Candidate { outcome: IntentOutcome; score: number; why: string }

/** Desired-state signals: direct verbs + indirect complaints.
 *  A complaint about a state IS a request to change that state
 *  ("awaz bohat tez hai" = quieter, "sunai nahi de raha" = louder). */
function candidates(t: string, object: string): Candidate[] {
  const out: Candidate[] = [];
  const add = (outcome: IntentOutcome, score: number, why: string) => out.push({ outcome, score, why });
  const media = ["youtube", "song", "tab", "chrome"].includes(object);
  const sound = has(t, /\b(awaz|volume)\b/);

  // Silence: mute words, or sound + off/band, or "chup karao".
  if (has(t, /\b(mute|chup)\b/)) add("silence", 0.95, "mute/chup named");
  if (sound && has(t, /\b(band|off|khatam)\b/)) add("silence", 0.92, "sound + band/off");
  if (has(t, /\b(awaz|volume)\s+(bilkul\s+)?(band|off)\b/)) add("silence", 0.95, "awaz band");
  // Unsilence.
  if (has(t, /\bunmute\b/) || (sound && has(t, /\b(on|wapis|wapas)\b/)))
    add("unsilence", 0.92, "unmute / awaz wapis");
  // Quieter: kam/ghatao/down, or complaint too loud.
  // "awaz kam hai" is a STATE (too quiet -> louder), "awaz kam
  // karo" is a command (quieter). The verb decides.
  if ((sound || media) && (has(t, /\b(ghatao|ghata|halki kardo|halka kardo)\b/) || has(t, /\b(volume|awaz)\s+down\b/)
      || has(t, /\b(kam|halki|halka)\s+(kardo|kar)\b/) || has(t, /\bvolume\s+(down|kam)\b/)))
    add("quieter", 0.9, "awaz kam/down");
  if (has(t, /\b(awaz|volume)\b[^.]*\b(bohat|zyada)\s+(tez|oonchi|uncha|high|loud)\b/)
      || has(t, /\b(tez|oonchi)\s+(awaz|volume)\b/)
      || has(t, /\b(sar dard|bacha so raha|so raha hai|neend)\b/) && (sound || media || has(t, /\b(chal raha|chal rahi|baj raha)\b/)))
    add("quieter", 0.85, "complaint: too loud");
  if (has(t, /\bthora\s+(kam|halka|halki)\b/)) add("quieter", 0.85, "thora kam");
  // Louder: barhao/up/full, or complaint can't hear.
  if ((sound || media) && has(t, /\b(barhao|badhao|zyada kardo|up|full|ooncha|oonchi kardo)\b/))
    add("louder", 0.9, "awaz barhao/up");
  if (has(t, /\bsunai nahi\b/) || has(t, /\b(awaz|volume)\b[^.]*\b(bohat\s+)?(kam|halki|low)\s+(hai|ha)\b/)
      || has(t, /\b(kuch|awaz)\s+sunai nahi\b/))
    add("louder", 0.88, "complaint: cannot hear");
  if (has(t, /\bthora\s+(zyada|ooncha|oonchi|tez)\b/)) add("louder", 0.85, "thora zyada");
  // Stop playback: rok/pause, or "gana band" (song itself, not sound).
  if (has(t, /\b(pause|rok|roko|rukwao|ruk jao)\b/) && (media || sound || has(t, /\b(chal raha|chal rahi)\b/)))
    add("stop-playback", 0.9, "rok/pause the playing thing");
  if (has(t, /\b(gana|gane|song|music|video)\s+band\b/)) add("stop-playback", 0.88, "gana band = stop it");
  // Resume.
  if (has(t, /\b(resume|wapis chalao|phir chalao|dobara chalao|play kardo)\b/) && media)
    add("resume-playback", 0.88, "resume/wapis chalao");
  // Hypothetical consequence question is NOT an order:
  // "unko band karne se PC tez hoga ya nahi" (Zain PC
  // 3.20.76 unused-apps prompt) asks what WOULD happen —
  // reading it as close-app killed the whole task. It is a
  // check/advice ask about this PC.
  const hypothetical = has(t, /\b(karne se|karne par|hatane se|hataane se|band karne|uninstall karne|removing|disabling)\b/)
    && has(t, /\b(hoga|ya nahi|tez|faster|speed|will|would)\b/);
  if (hypothetical && has(t, /\b(apps?|programs?|software|pc|computer)\b/))
    add("check", 0.92, "hypothetical band/uninstall karne se kya hoga = advice check, not a close order");
  // Close: object + band/close/khatam (sound handled above).
  if (!hypothetical && object && has(t, /\b(band|close|khatam|hatao)\b/)
      && !has(t, /\b(gana|gane|song|music|video)\s+band\b/)
      && (!sound || has(t, /\b(youtube|chrome|tab|notepad|calculator|paint|word|excel|spotify|whatsapp)\s+(band|close)\b/)))
    add("close", 0.9, "object + band/close");
  if (has(t, /\b(close|band)\s+(kardo\s+)?(youtube|chrome|tab|notepad|calculator|paint|word|excel|spotify|whatsapp)\b/))
    add("close", 0.92, "close + named object");
  // Open.
  if (object && has(t, /\b(kholo|open|launch|start kardo)\b/) && !has(t, /\b(band|close)\b/))
    add("open", 0.88, "object + kholo/open");
  // Play something new (named song handled by existing parser;
  // here only the bare outcome so it is not read as close/stop).
  if (has(t, /\b(chalao|lagao|sunao|play)\b/) && !has(t, /\b(band|rok|pause|wapis|phir|dobara)\b/))
    add("play", 0.8, "chalao/lagao/play");
  // Check a PC fact. Bare "hai" is only a state word, never a
  // check request by itself: "tasveer ka source ghaib hai,
  // galti thek karo" is a Kelik IMAGE/SOURCE docs error, not a
  // PC-files check. Require an actual check/quantity/location
  // or complaint signal.
  if (["wifi", "battery", "files"].includes(object)
      && has(t, /\b(check|dekho|batao|kitna|kitni|kitne|konsa|konsi|kahan|kidhar|slow|kamzor|weak|strong)\b/))
    add("check", 0.85, "check this PC fact");
  const byOutcome = new Map<IntentOutcome, Candidate>();
  for (const c of out) if (!byOutcome.has(c.outcome) || byOutcome.get(c.outcome)!.score < c.score) byOutcome.set(c.outcome, c);
  return [...byOutcome.values()].sort((a, b) => b.score - a.score);
}

function canonicalFor(outcome: IntentOutcome, object: string, t: string): { canonical: string; how: string } {
  const mediaObj = object === "youtube" ? "youtube" : object === "song" ? "youtube song" : object;
  switch (outcome) {
    case "silence":
      return object === "pc" || object === "volume" || !object
        ? { canonical: "pc ka volume mute kardo", how: "PC volume mute karke level verify karunga" }
        : { canonical: `mere chrome mein ${mediaObj} chal raha hai wo mute kardo`, how: "chal rahe tab ko mute karke muted state verify karunga" };
    case "unsilence":
      return object === "pc" || object === "volume" || !object
        ? { canonical: "pc ka volume unmute kardo", how: "PC volume unmute karke verify karunga" }
        : { canonical: `mere chrome mein ${mediaObj} unmute kardo`, how: "tab unmute karke verify karunga" };
    case "quieter":
      return mediaObj && ["youtube", "song", "tab", "chrome"].includes(object) && has(t, /\b(youtube|gana|song|video|tab)\b/)
        ? { canonical: "pc ka volume down kardo", how: "PC volume kam karke naya level verify karunga" }
        : { canonical: "pc ka volume down kardo", how: "PC volume kam karke naya level verify karunga" };
    case "louder":
      return { canonical: "pc ka volume up kardo", how: "PC volume barha karke naya level verify karunga" };
    case "stop-playback":
      return { canonical: `mere chrome mein ${mediaObj || "youtube"} pause kardo`, how: "chal rahi video/song pause karke paused state verify karunga" };
    case "resume-playback":
      return { canonical: `mere chrome mein ${mediaObj || "youtube"} play kardo`, how: "wahi tab dobara play karke verify karunga" };
    case "close":
      return { canonical: `${object} band kardo`, how: `sirf ${object} band karke verify karunga, baqi kuch nahi chhedoonga` };
    case "open":
      return { canonical: `${object} kholo`, how: `${object} khol karke verify karunga` };
    case "check":
      return object === "wifi"
        ? { canonical: "mera wifi signal aur channel check karke batao", how: "PC par wifi check karke asal signal/channel bataunga" }
        : object === "battery"
          ? { canonical: "meri battery health capacity check karke batao", how: "PC par battery report chala karke capacity bataunga" }
          : { canonical: t, how: "PC par dekh karke asal jawab dunga" };
    default:
      return { canonical: t, how: "" };
  }
}

const NEGATED = /\b(mat|nahi|nahin|dont|don't|do not|never)\s+(band|kardo|chalao|kholo|rok|mute|close|open|play)\b|\b(band|mute|close)\s+mat\b/;
const HOWTO = /\b(kaise|kese|how to|how do|how can)\b/;

/**
 * Understand the intended outcome. Returns null when there is
 * no clear action outcome (talk/question — caller keeps its
 * normal route). Ambiguous action words with no object return
 * ask=true with one short question.
 */
export function understandIntent(raw: string): UnderstoodIntent | null {
  const t = normalizeIntentText(raw);
  if (!t) return null;
  if (NEGATED.test(t) || HOWTO.test(t)) return null;
  const object = detectObject(t);
  const cands = candidates(t, object);

  // Bare action with no object: "band karo", "kam karo",
  // "ye wala band karo" — outcome words exist but WHAT is
  // missing. Ask one question, never guess a target.
  if (!cands.length) {
    if (/^(band|close|kam|zyada|rok|roko|kholo|open|mute|pause)(\s+kardo)?$/.test(t)
        || /^(ye|yeh|is|isko|usko|wo|woh)\s+(wala\s+)?(band|close|rok|kam|zyada)(\s+kardo)?$/.test(t)) {
      return { outcome: "unknown", object: "", how: "", canonical: t, confidence: 0.3,
        ask: true, reason: "action word with no object named",
        question: "Kya band karun Zain — YouTube tab, gana, ya PC ki awaz? / What shall I close — the YouTube tab, the song, or the PC sound?" };
    }
    return null;
  }

  const [best, second] = cands;
  // Genuine tie between different outcomes (e.g. "youtube band
  // karo ya awaz band karo" style, or close vs silence both
  // strong): ask which outcome, do not pick silently.
  if (second && second.outcome !== best.outcome && best.score - second.score < 0.12
      && has(t, /\b(ya|or)\b/)) {
    return { outcome: "unknown", object, how: "", canonical: t, confidence: 0.45,
      ask: true, reason: `two outcomes tied: ${best.outcome} vs ${second.outcome}`,
      question: "Zain, pura band karun ya sirf awaz band karun? / Close it fully, or only mute the sound?" };
  }
  const { canonical, how } = canonicalFor(best.outcome, object, t);
  return { outcome: best.outcome, object, how, canonical,
    confidence: best.score, ask: false,
    reason: `intended outcome=${best.outcome} object=${object || "(sound)"} via ${best.why}; how: ${how}` };
}
