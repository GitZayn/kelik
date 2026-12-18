/**
 * Conversation context (Zain): Kelik continues the conversation —
 * it remembers what was said earlier in this chat, understands
 * follow-ups ("usko kholo", "phir kya hua", "and the other one"),
 * and never resets to zero on every message. Context lives in the
 * chat history on the user's own PC only.
 */
import type { ChatTurn } from "./chat-history.js";
export { understandMessage, understoodReply, normalizeSlang, type UnderstoodMessage, type SpeechAct } from "./conversation-understanding.js";
export declare const MAX_CONTEXT_TURNS = 12;
export declare function isFollowUp(text: string): boolean;
/** Last turns as plain context for the brain / web answer. */
export declare function conversationContext(turns: ChatTurn[] | undefined, max?: number): string;
/** Goal for the brain: current message + earlier conversation. */
export declare function goalWithContext(text: string, turns: ChatTurn[] | undefined): string;
/** Search query for a follow-up question: last topic + current ask. */
export declare function queryWithContext(text: string, turns: ChatTurn[] | undefined): string;
/** Last thing Kelik said, for natural continuation replies. */
export declare function lastTopic(turns: ChatTurn[] | undefined): string;
/** Urdu script (not Roman Urdu) detection. */
export declare function isUrduScript(text: string): boolean;
export declare function isRomanUrduText(text: string): boolean;
/**
 * Small-talk / personal-memory asks that must NEVER become a web
 * search or a saved skill (Zain PC 3.20.76: "How song you're
 * going" — speech garble of "how's it going" — and "whats my
 * name?" both got web answers and were saved as skills).
 * Includes the no-apostrophe spellings people actually type and
 * common speech-to-text garbles of "how's it going".
 */
export declare const SMALL_TALK_RE: RegExp;
export declare const PERSONAL_MEMORY_RE: RegExp;
/**
 * Natural conversation reply (not one canned line for everything):
 * feelings, thanks, bye, joke, opinion and personal questions get
 * their own warm reply in the user's language mix. Deterministic.
 * This is the offline reply; a configured brain answers richer.
 */
export declare function conversationReply(text: string, turns?: ChatTurn[]): string;
/** Strong conversation signals (feelings/social), never a PC command. */
export declare function isConversationTalk(text: string): boolean;
