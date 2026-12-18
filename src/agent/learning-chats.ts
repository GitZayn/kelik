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

export const CHAT_LEARNING_CONSENT_LABEL =
  "Share my chats to help train Kelik (off by default)";

export const CHAT_LEARNING_CONSENT_WORDING =
  "Only if you turn this on and are logged in: the text of your chats with Kelik is sent to Zee Developers' Cloudflare storage so Kelik Mini can be trained from it every Thursday. Before anything is sent, passwords, one-time codes, card numbers, email addresses and phone numbers are masked on this device. Images and camera pictures are never sent. Your shared chats are deleted after the Thursday training run, and never kept longer than 14 days. You can turn this off at any time to stop sharing, and press \"Delete my pending chats\" at any time to delete chats that have not been trained on yet. If this is off, your chats stay on this device and nothing is sent.";

export const LEARNING_CHATS_DEFAULT_URL = "https://kelik-accounts.pages.dev";
export const MAX_BATCH_TURNS = 50;
export const MAX_TURN_CHARS = 1000;
export const MAX_BATCH_BYTES = 32768;
export const MAX_QUEUE_TURNS = 200;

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
export function maskLearningChatText(raw: string): string {
  let text = String(raw ?? "");
  // Bearer tokens and well-known API-key shapes first.
  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [token]");
  text = text.replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}\b/g, "[token]");
  text = text.replace(/\bgh[pousr]_[A-Za-z0-9]{16,}\b/g, "[token]");
  // Labelled secrets: "password is hunter2", "otp: 482910",
  // "mera password hunter2 hai", "api key = abc123...".
  // With a separator (is/hai/:/=) the next token is the secret;
  // without one, only mask a value that looks secret-like
  // (contains a digit or symbol), so "password bhool gaya hun"
  // (I forgot my password) stays untouched.
  const label =
    "(password|passwd|pwd|passcode|one[- ]time code|verification code|otp|pin code|cvv|api[_ -]?key|secret|token)";
  // With a separator, mask to end of sentence: passphrases
  // are multi-word ("password is correct horse battery").
  text = text.replace(
    new RegExp(`\\b${label}\\s*(?:is|hai|:|=)\\s*[^.!?\\n,;]+`, "gi"),
    (_m, name: string) => `${name} [masked]`,
  );
  text = text.replace(
    new RegExp(`\\b${label}\\s+(?=[A-Za-z0-9._~+/=-]*[0-9._~+/=-])[A-Za-z0-9._~+/=-]{3,}`, "gi"),
    (_m, name: string) => `${name} [masked]`,
  );
  // Email addresses.
  text = text.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]");
  // IBANs (grouped or compact).
  text = text.replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}\b/g, "[iban]");
  // Card numbers: 13-19 digits, grouped with spaces/dashes or not.
  text = text.replace(/\b(?:\d[ -]?){12,18}\d\b/g, (m) =>
    m.replace(/\D/g, "").length >= 13 ? "[card]" : m,
  );
  // Phone numbers: international (+92 315 3289571, +44 7482 795329),
  // PK mobile (0315 3289571), UK mobile (07482 795329) and other
  // grouped 10-15 digit numbers.
  text = text.replace(/\+\d{1,3}(?:[ -]?\d{2,5}){2,4}\b/g, (m) =>
    m.replace(/\D/g, "").length >= 9 ? "[phone]" : m,
  );
  text = text.replace(/\b0\d{3,4}[ -]\d{6,7}\b/g, "[phone]");
  text = text.replace(/\b0\d{10}\b/g, "[phone]");
  // Any remaining long digit run (account numbers etc.).
  text = text.replace(/\b\d{9,}\b/g, "[number]");
  // Standalone one-time-code-shaped numbers (5-8 digits).
  // Short numbers people say in normal chat (years, counts,
  // "232 crore", prices) are untouched.
  text = text.replace(/\b\d{5,8}\b/g, "[code]");
  return text;
}

const cleanTag = (v: unknown): string =>
  typeof v === "string" && /^[a-z0-9][a-z0-9_-]{0,59}$/i.test(v.trim())
    ? v.trim().toLowerCase()
    : "";

/**
 * Build uploadable turns from raw chat turns. No consent ->
 * empty, always. Only user/assistant text turns survive;
 * system/tool/image/camera entries are dropped, never sent.
 */
export function buildLearningChatTurns(
  raw: unknown,
  consent: boolean,
): LearningChatTurn[] {
  if (!consent || !Array.isArray(raw)) return [];
  const turns: LearningChatTurn[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    if (t.role !== "user" && t.role !== "assistant") continue;
    if (typeof t.text !== "string") continue;
    const text = maskLearningChatText(t.text).trim().slice(0, MAX_TURN_CHARS);
    if (!text) continue;
    turns.push({
      role: t.role,
      text,
      intent: cleanTag(t.intent),
      outcome: cleanTag(t.outcome),
      createdAt: typeof t.createdAt === "number" && t.createdAt > 0 ? t.createdAt : Date.now(),
    });
  }
  return turns;
}

/** Append to the local queue, dropping the oldest past the cap. */
export function queueLearningChatTurns(
  queue: LearningChatTurn[],
  turns: LearningChatTurn[],
): LearningChatTurn[] {
  return [...queue, ...turns].slice(-MAX_QUEUE_TURNS);
}

/** First batch within the turn-count and byte caps. */
export function nextLearningChatBatch(queue: LearningChatTurn[]): LearningChatTurn[] {
  const batch: LearningChatTurn[] = [];
  let bytes = 2; // "{}"
  for (const turn of queue) {
    if (batch.length >= MAX_BATCH_TURNS) break;
    const size = JSON.stringify(turn).length + 1;
    if (batch.length && bytes + size > MAX_BATCH_BYTES) break;
    batch.push(turn);
    bytes += size;
  }
  return batch;
}

export function learningChatsUrl(
  env: Record<string, string | undefined> = process.env,
  settingsUrl = "",
): string {
  const pick = env.KELIK_ACCOUNTS_URL || settingsUrl || LEARNING_CHATS_DEFAULT_URL;
  // HTTPS only (loopback http for local dev): masked chats +
  // session token must never travel in clear text.
  try {
    const u = new URL(pick);
    const loop = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
    if (u.protocol === "https:" || (u.protocol === "http:" && loop))
      return pick.replace(/\/$/, "");
  } catch { /* fall through */ }
  return LEARNING_CHATS_DEFAULT_URL;
}

type FetchImpl = typeof fetch;

async function callLearning(
  path: string,
  method: string,
  token: string,
  body: unknown,
  env: Record<string, string | undefined>,
  settingsUrl: string,
  fetchImpl: FetchImpl,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  try {
    const res = await fetchImpl(learningChatsUrl(env, settingsUrl) + path, {
      method,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

/** PUT /learning/consent {chatEnabled}. Never throws. */
export async function setChatLearningConsent(
  on: boolean,
  token: string,
  env: Record<string, string | undefined> = process.env,
  settingsUrl = "",
  fetchImpl: FetchImpl = fetch,
): Promise<{ ok: boolean; status: number }> {
  if (!token) return { ok: false, status: 0 };
  const r = await callLearning("/learning/consent", "PUT", token, { chatEnabled: on }, env, settingsUrl, fetchImpl);
  return { ok: r.ok, status: r.status };
}

/** DELETE /learning/chats — pending (not yet trained) chats. Never throws. */
export async function deletePendingLearningChats(
  token: string,
  env: Record<string, string | undefined> = process.env,
  settingsUrl = "",
  fetchImpl: FetchImpl = fetch,
): Promise<{ ok: boolean; status: number }> {
  if (!token) return { ok: false, status: 0 };
  const r = await callLearning("/learning/chats", "DELETE", token, undefined, env, settingsUrl, fetchImpl);
  return { ok: r.ok, status: r.status };
}

/** GET /learning/status, or null when unavailable. Never throws. */
export async function fetchLearningChatStatus(
  token: string,
  env: Record<string, string | undefined> = process.env,
  settingsUrl = "",
  fetchImpl: FetchImpl = fetch,
): Promise<Record<string, unknown> | null> {
  if (!token) return null;
  const r = await callLearning("/learning/status", "GET", token, undefined, env, settingsUrl, fetchImpl);
  return r.ok ? r.data : null;
}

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
export async function flushLearningChatQueue(
  queue: LearningChatTurn[],
  consent: boolean,
  token: string,
  env: Record<string, string | undefined> = process.env,
  settingsUrl = "",
  fetchImpl: FetchImpl = fetch,
): Promise<FlushResult> {
  let remaining = queue.slice(-MAX_QUEUE_TURNS);
  if (!consent || !token || !remaining.length) {
    return { sent: 0, remaining, status: 0 };
  }
  let sent = 0;
  let status = 0;
  // Bounded work per flush so a big queue never stalls chat.
  for (let i = 0; i < 4 && remaining.length; i += 1) {
    const batch = nextLearningChatBatch(remaining);
    if (!batch.length) break;
    const r = await callLearning(
      "/learning/chats", "POST", token, { chats: batch }, env, settingsUrl, fetchImpl,
    );
    status = r.status;
    if (r.status === 403) {
      // Server says chat consent is off: drop the queue so
      // these turns can never upload under a later opt-in.
      remaining = [];
      break;
    }
    if (!r.ok) break;
    // Accepted AND rejected rows leave the queue: rejected
    // rows do not retry (backend contract).
    sent += typeof r.data.accepted === "number" ? r.data.accepted : batch.length;
    remaining = remaining.slice(batch.length);
  }
  return { sent, remaining, status };
}
