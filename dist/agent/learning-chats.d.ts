/**
 * Central chat learning — CLIENT consent + masking + upload
 * (Zain, 2026-12-15). Users' chats may be saved in Cloudflare
 * so the Thursday agent can train Kelik Mini from them, then
 * they are deleted. PRIVACY GUARDRAIL, non-negotiable:
 *
 * - Opt-in only, default OFF. The existing promise stands:
 *   with the toggle off, chats stay on the user's device and
 *   nothing is uploaded, ever.
 * - Upload only when the toggle is ON *and* the user is
 *   logged in. No consent or no login = no upload.
 * - Passwords, one-time codes, card numbers, email addresses
 *   and phone numbers are masked on the device BEFORE upload
 *   (and before local queueing — the queue file/localStorage
 *   only ever holds masked text).
 * - Secrets, images and camera pictures are never uploaded:
 *   only {role, text, intent, outcome} text turns leave.
 * - Backend contract (built in parallel): on
 *   https://kelik-accounts.pages.dev with the existing
 *   session token — POST /learning/chats
 *   {chats:[{role,text,intent,outcome,createdAt}]} (max 50,
 *   returns {accepted,rejected,deleteAfterDays:14}; rejected
 *   rows never retry), PUT /learning/consent
 *   {chatEnabled:boolean} (separate chat opt-in; signals
 *   consent never enables chats; turning it off server-
 *   deletes pending chats), DELETE /learning/chats
 *   {deleted}, GET /learning/status
 *   {enabled,chatEnabled,pendingChats,nextDeleteAfter}.
 *   403 when chat consent is off — the local queue is then
 *   dropped, never retried into a later opt-in.
 * - Defensive: a 404/5xx/network failure never blocks chat.
 *   Masked turns queue locally (capped) and retry later.
 *
 * The web agent (agent.html) carries an identical inline copy
 * of maskLearningChatText + the consent wording — keep the
 * two in sync.
 */
export declare const CHAT_LEARNING_CONSENT_LABEL = "Share my chats to help train Kelik (off by default)";
export declare const CHAT_LEARNING_CONSENT_WORDING = "Only if you turn this on and are logged in: the text of your chats with Kelik is sent to Zee Developers' Cloudflare storage so Kelik Mini can be trained from it every Thursday. Before anything is sent, passwords, one-time codes, card numbers, email addresses and phone numbers are masked on this device. Images and camera pictures are never sent. Your shared chats are deleted after the Thursday training run, and never kept longer than 14 days. You can turn this off at any time to stop sharing, and press \"Delete my pending chats\" at any time to delete chats that have not been trained on yet. If this is off, your chats stay on this device and nothing is sent.";
export declare const LEARNING_CHATS_DEFAULT_URL = "https://kelik-accounts.pages.dev";
export declare const MAX_BATCH_TURNS = 50;
export declare const MAX_TURN_CHARS = 1000;
export declare const MAX_BATCH_BYTES = 32768;
export declare const MAX_QUEUE_TURNS = 200;
export interface LearningChatTurn {
    role: "user" | "assistant";
    text: string;
    intent: string;
    outcome: string;
    createdAt: number;
}
/**
 * Mask secrets/PII in one chat text. Normal conversation —
 * including Roman Urdu — passes through untouched; only
 * recognisable secrets and contact/payment details change.
 */
export declare function maskLearningChatText(raw: string): string;
/**
 * Build uploadable turns from raw chat turns. No consent ->
 * empty, always. Only user/assistant text turns survive;
 * system/tool/image/camera entries are dropped, never sent.
 */
export declare function buildLearningChatTurns(raw: unknown, consent: boolean): LearningChatTurn[];
/** Append to the local queue, dropping the oldest past the cap. */
export declare function queueLearningChatTurns(queue: LearningChatTurn[], turns: LearningChatTurn[]): LearningChatTurn[];
/** First batch within the turn-count and byte caps. */
export declare function nextLearningChatBatch(queue: LearningChatTurn[]): LearningChatTurn[];
export declare function learningChatsUrl(env?: Record<string, string | undefined>, settingsUrl?: string): string;
type FetchImpl = typeof fetch;
/** PUT /learning/consent {chatEnabled}. Never throws. */
export declare function setChatLearningConsent(on: boolean, token: string, env?: Record<string, string | undefined>, settingsUrl?: string, fetchImpl?: FetchImpl): Promise<{
    ok: boolean;
    status: number;
}>;
/** DELETE /learning/chats — pending (not yet trained) chats. Never throws. */
export declare function deletePendingLearningChats(token: string, env?: Record<string, string | undefined>, settingsUrl?: string, fetchImpl?: FetchImpl): Promise<{
    ok: boolean;
    status: number;
}>;
/** GET /learning/status, or null when unavailable. Never throws. */
export declare function fetchLearningChatStatus(token: string, env?: Record<string, string | undefined>, settingsUrl?: string, fetchImpl?: FetchImpl): Promise<Record<string, unknown> | null>;
export interface FlushResult {
    sent: number;
    remaining: LearningChatTurn[];
    /** HTTP status of the last attempt (0 = network/no attempt). */
    status: number;
}
/**
 * Upload queued turns in capped batches. Only with consent
 * AND a login token — otherwise nothing is sent and the queue
 * is returned untouched. Any failure (404 while the backend
 * is still being built, 401/403, 5xx, offline) keeps the
 * unsent turns queued for a later retry; chat never blocks.
 * A 403 (consent off server-side) drops the queue instead.
 */
export declare function flushLearningChatQueue(queue: LearningChatTurn[], consent: boolean, token: string, env?: Record<string, string | undefined>, settingsUrl?: string, fetchImpl?: FetchImpl): Promise<FlushResult>;
export {};
