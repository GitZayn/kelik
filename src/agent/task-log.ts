/**
 * Kelik task outcome/step log (Zain, 2026-12-16: "mere logs
 * dekho, mane permission di thi k sb share kary" — but the
 * day's PC failures were logic failures, and only crash-type
 * errors were logged, so nothing showed). Now every browser
 * task records its outcome and each step's success/failure
 * with a reason, so a fail like "search bar mein 'be and play
 * odnogo song'", "Unknown command: fill-form" or "cursor
 * nahi aaya" is visible in the log with the step it died on.
 *
 * Privacy: same rules as error-log.ts. Local file on this PC
 * always (userData/kelik-tasks.log); the central copy is sent
 * only with the user's sharing consent + login, and the
 * server re-checks consent and re-redacts. The raw command,
 * typed text, emails, passwords, tokens, full URLs (host
 * only), page content and images are NEVER logged — only
 * the plan kind, target host, step actions, verified flags
 * and a redacted reason.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { accountsUrl } from "./cloud-account.js";
import { redactErrorText } from "./error-log.js";

export interface TaskStepLog {
  action: string;
  ok: boolean;
  /** Redacted short detail (never typed text / page content). */
  detail?: string;
}

export interface TaskLogEvent {
  at: string;
  /** Plan kind, e.g. play-song, fill-form, open-website. */
  kind: string;
  /** chrome | kelik-browser | desktop */
  surface: string;
  ok: boolean;
  /** True when Kelik stopped to ask the user (not a failure). */
  askUser?: boolean;
  /** Machine reason: done, captcha, pairing, secure-card,
   * permission, user-control, not-found, timeout, network,
   * unverified, refused, unknown. */
  reason: string;
  /** Target host only, e.g. youtube.com. Never a full URL. */
  host?: string;
  steps: TaskStepLog[];
  durationMs?: number;
  appVersion?: string;
  platform?: string;
}

const cleanField = (v: unknown, max: number) =>
  redactErrorText(v, max).replace(/[^a-zA-Z0-9 ._\/:-]/g, "").slice(0, max);

/** Host only from a target/URL; "" when there is none. */
export function targetHost(target: unknown): string {
  const t = String(target ?? "").trim();
  if (!t) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) ? u.hostname.replace(/^www\./, "") : "";
  } catch { return ""; }
}

/** Classify why a task ended the way it did. */
export function taskReason(result: {
  ok?: boolean; askUser?: boolean; pairingCard?: boolean;
  message?: string; verification?: { verified?: boolean; evidence?: string };
}): string {
  if (result.ok) return "done";
  const stepText = Array.isArray((result as { steps?: unknown }).steps)
    ? ((result as { steps: Array<Record<string, unknown>> }).steps)
        .filter((s) => s && s.ok === false).map((s) => String(s.detail ?? s.message ?? "")).join(" ")
    : "";
  const m = `${result.message ?? ""} ${result.verification?.evidence ?? ""} ${stepText}`;
  if (result.pairingCard || /pair(ing)? (the )?(chrome )?extension|not (paired|connected)/i.test(m)) return "pairing";
  if (/captcha|verify you are human|picture puzzle/i.test(m)) return "captcha";
  if (/secure card|password|one-time code|\botp\b|sign in yourself|log in first/i.test(m)) return "secure-card";
  if (/you have control|take control|paused/i.test(m)) return "user-control";
  if (/permission|allow once|denied|not allowed/i.test(m)) return "permission";
  if (/couldn'?t confirm|could not confirm|not verified|unverified/i.test(m)) return "unverified";
  if (/timed out|timeout|too long/i.test(m)) return "timeout";
  if (/failed to fetch|network|econn|enotfound|offline|internet/i.test(m)) return "network";
  if (/not found|couldn'?t find|could not find|no (results|match)|missing/i.test(m)) return "not-found";
  if (/never|will not|won'?t work yet|next update|refus/i.test(m)) return "refused";
  if (result.askUser) return "ask-user";
  return "unknown";
}

const MAX_STEPS = 40;

/** Sanitise raw steps (result.steps / narration) for the log. */
export function sanitizeSteps(raw: unknown): TaskStepLog[] {
  if (!Array.isArray(raw)) return [];
  const out: TaskStepLog[] = [];
  for (const s of raw.slice(0, MAX_STEPS)) {
    if (typeof s === "string") {
      if (s.trim()) out.push({ action: "narrate", ok: true, detail: redactErrorText(s, 140) });
      continue;
    }
    if (!s || typeof s !== "object") continue;
    const o = s as Record<string, unknown>;
    const action = cleanField(o.action ?? o.step ?? o.name ?? "step", 40) || "step";
    const ok = o.ok !== false && o.verified !== false && o.done !== false;
    const detailRaw = o.detail ?? o.evidence ?? o.message ?? o.target ?? "";
    // Quoted spans are usually typed text, a search query or a
    // subject line — private text never rides in a task report.
    const detail = detailRaw
      ? redactErrorText(String(detailRaw).replace(/"[^"]{2,}"/g, '"[text]"').replace(/'[^']{2,}'/g, "'[text]'"), 140)
      : "";
    out.push({ action, ok, ...(detail ? { detail } : {}) });
  }
  return out;
}

export function buildTaskEvent(input: {
  kind: string;
  surface?: string;
  target?: unknown;
  result: {
    ok?: boolean; askUser?: boolean; pairingCard?: boolean; message?: string;
    steps?: unknown; verification?: { verified?: boolean; evidence?: string };
  };
  narratedSteps?: string[];
  durationMs?: number;
  appVersion?: string;
  platform?: string;
}): TaskLogEvent {
  const steps = sanitizeSteps(input.result.steps);
  if (!steps.length && input.narratedSteps?.length)
    steps.push(...sanitizeSteps(input.narratedSteps));
  // A failed task with no step detail still names its reason
  // step, so the log never shows a bare unexplained fail.
  if (!input.result.ok && !steps.some((s) => !s.ok)) {
    steps.push({
      action: "outcome", ok: false,
      detail: redactErrorText(input.result.message ?? "task did not complete", 200),
    });
  }
  const host = targetHost(input.target);
  return {
    at: new Date().toISOString(),
    kind: cleanField(input.kind || "unknown", 60) || "unknown",
    surface: cleanField(input.surface || "desktop", 24) || "desktop",
    ok: Boolean(input.result.ok),
    ...(input.result.askUser ? { askUser: true } : {}),
    reason: taskReason(input.result),
    ...(host ? { host } : {}),
    steps,
    ...(typeof input.durationMs === "number" && input.durationMs >= 0
      ? { durationMs: Math.round(input.durationMs) } : {}),
    ...(input.appVersion ? { appVersion: cleanField(input.appVersion, 24) } : {}),
    ...(input.platform ? { platform: cleanField(input.platform, 40) } : {}),
  };
}

const MAX_BYTES = 512 * 1024;

/** Append one JSON line; rotate by keeping the newest half. */
export function appendTaskLog(file: string, event: TaskLogEvent): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    if (existsSync(file) && statSync(file).size > MAX_BYTES) {
      const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
      writeFileSync(file, lines.slice(-Math.floor(lines.length / 2)).join("\n") + "\n");
    }
    appendFileSync(file, JSON.stringify(event) + "\n");
  } catch { /* logging must never break Kelik */ }
}

export function readTaskLog(file: string, limit = 100): TaskLogEvent[] {
  try {
    return readFileSync(file, "utf8").split("\n").filter(Boolean)
      .slice(-limit).map((l) => JSON.parse(l) as TaskLogEvent);
  } catch { return []; }
}

/**
 * Central copy: only with explicit sharing consent + login.
 * Server re-checks consent and re-redacts. Fire-and-forget.
 */
export async function reportTaskCentral(
  events: TaskLogEvent[], token: string, consent: boolean,
  env: Record<string, string | undefined> = process.env, settingsUrl = "",
): Promise<boolean> {
  if (!consent || !token || !events.length) return false;
  try {
    const res = await fetch(accountsUrl(env, settingsUrl) + "/tasks/report", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ tasks: events.slice(0, 20) }),
    });
    return res.ok;
  } catch { return false; }
}
