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
export interface MoodRead {
    mood: Mood;
    intensity: number;
}
export interface MoodMemory {
    mood: Mood;
    intensity: number;
    turnsAgo: number;
}
export declare function moodRecovered(text: string): boolean;
export declare function readMood(text: string): MoodRead;
/**
 * Mood memory: the latest mood carries into the next couple of
 * follow-ups, fading fast — never sticky. A recovery ("ab theek
 * hun") clears it at once, and after two neutral user turns (or
 * once intensity decays under 0.25) Kelik is neutral again
 * instead of treating the user as sad/angry for the whole chat.
 */
export declare function moodMemory(turns: ChatTurn[] | undefined, current: string): MoodMemory;
export interface ToneGuide {
    voiceRate: number;
    voicePitch: number;
    mascot: Mood;
    guidance: string;
    openerUr: string[];
    openerEn: string[];
    followUr: string;
    followEn: string;
}
export declare function toneFor(mood: Mood): ToneGuide;
/** Brain guidance block: mood + conversation behaviour. */
export declare function emotionGuidance(turns: ChatTurn[] | undefined, current: string): string;
