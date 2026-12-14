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
export interface HeardAlternate {
    text: string;
    confidence: number;
}
/**
 * Phrases the Windows recognizer is biased toward. Short known
 * commands are exactly what free dictation mangles ("close
 * Chrome" -> "clothes chrome"), so they get their own grammar.
 * Plain words/spaces only — they are embedded in the script.
 */
export declare const KELIK_COMMAND_PHRASES: readonly string[];
/** Verbs that start a command; the rest is free dictation. */
export declare const KELIK_COMMAND_VERBS: readonly string[];
export declare function normalizeHeardText(raw: string): string;
/**
 * Phonetic/fuzzy correction (3.20.42): a near-miss command word
 * ("cloze crome", "place pasoori", "mouth centre") becomes the
 * known command, while free text/song titles away from command
 * position are left alone. Only words within edit distance 1
 * (2 for long words) of a known command word are touched, and
 * only in the first six words where commands live.
 */
export declare function correctHeardCommand(raw: string): string;
export declare const KNOWN_COMMAND_WORDS: RegExp;
/**
 * Pick the alternate that is most likely what was meant: the
 * recognizer's confidence, plus a bonus when the words look
 * like a Kelik command (wake word, known verb/app). This is
 * what fixes "bolo kuch sunta kuch hai" when the right words
 * were the recognizer's second guess.
 */
export declare function chooseBestTranscript(alternates: HeardAlternate[]): HeardAlternate | null;
