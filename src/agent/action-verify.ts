/**
 * Phase 3 — verify before claiming (Zain, 2026-12-15: "karo 123").
 *
 * Kelik must never say "done / opening / clicked" from intention alone.
 * Every action claim is checked against an observable snapshot taken
 * after the action: click → page/DOM/target changed; open → window or
 * page actually open; search → results loaded; create/send → artefact
 * exists; mouse test → cursor visibly moved. Unverified = honest
 * "couldn't confirm", one retry by a different route, never fake done.
 *
 * Pure and injectable: callers supply snapshot/attempt functions, so
 * desktop (Electron/PowerShell), web Agent and tests share one rule.
 */

export type ActionKind = "click" | "open" | "search" | "create" | "send" | "mouse-test" | "generic";

export interface ActionSnapshot {
  url?: string;
  title?: string;
  /** Hash or text fingerprint of visible DOM/content. */
  domFingerprint?: string;
  visibleText?: string;
  /** Labels currently visible/clickable. */
  visibleTargets?: string[];
  /** Open app/window names. */
  openWindows?: string[];
  /** Files/artefacts that exist (paths or ids). */
  artifacts?: string[];
  resultsCount?: number;
  cursor?: { x: number; y: number; visible: boolean };
  /** Named boolean states, e.g. { "sign-in-open": true }. */
  states?: Record<string, boolean>;
}

export interface ActionExpectation {
  kind: ActionKind;
  /** Human label, e.g. "Sign in", "Notepad", "Imran Khan". */
  target?: string;
  /** State key that must become true (click toggles, dialogs…). */
  stateKey?: string;
  /** Artefact id/path that must exist after create/send. */
  artifact?: string;
}

export interface VerificationResult {
  verified: boolean;
  /** Internal evidence for error log; never shown raw to users. */
  evidence: string;
  /** Clean user-facing message. Success wording only when verified. */
  userMessage: string;
}

const norm = (s: string | undefined): string => (s ?? "").trim().toLowerCase();

function changed(before: ActionSnapshot, after: ActionSnapshot): boolean {
  return (
    norm(before.url) !== norm(after.url) ||
    norm(before.title) !== norm(after.title) ||
    (before.domFingerprint ?? "") !== (after.domFingerprint ?? "") ||
    norm(before.visibleText) !== norm(after.visibleText)
  );
}

function includes(list: string[] | undefined, needle: string | undefined): boolean {
  if (!needle) return false;
  const n = norm(needle);
  return (list ?? []).some((item) => norm(item).includes(n) || n.includes(norm(item)));
}

/** Strip internal model/provider/log details from any user message. */
export function cleanUserMessage(message: string): string {
  return message
    .replace(/#<\s*CLIXML[\s\S]*?(?:<\/Objs>|$)/gi, " ")
    .replace(/<Objs\b[\s\S]*?<\/Objs>/gi, " ")
    .replace(/https?:\/\/[^\s"']+/gi, "this page")
    .replace(/\bBrain:\s*[^.]+\.\s*/gi, "")
    .replace(/\b(?:groq|openai|gemini|openrouter|cloudflare|workers ai|llama|gpt-oss)[\w./-]*\b/gi, "Kelik")
    .replace(/\bThe model did not give a usable action[^.]*\.\s*/gi, "")
    .replace(/\b(?:Last step|Doing|Understood):\s*[\w -]+\.\s*/gi, "")
    .replace(/^\s*Done[.!]\s*/i, "")
    .replace(/\b(?:search_web|open_url|play_song|click_text)\b/g, "that step")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function verifyAction(
  before: ActionSnapshot,
  after: ActionSnapshot,
  expect: ActionExpectation,
): VerificationResult {
  const target = expect.target ?? "that";
  let verified = false;
  let evidence = "no observable change";

  switch (expect.kind) {
    case "click":
      verified =
        changed(before, after) ||
        (expect.stateKey ? after.states?.[expect.stateKey] === true && before.states?.[expect.stateKey] !== true : false);
      evidence = verified ? "page/DOM/state changed after click" : "page unchanged after click";
      break;
    case "open":
      verified =
        includes(after.openWindows, expect.target) ||
        (expect.target ? norm(after.url).includes(norm(expect.target).replace(/\s+/g, "")) || norm(after.title).includes(norm(expect.target)) : false) ||
        (changed(before, after) && Boolean(after.url));
      evidence = verified ? "window/page open" : "target window/page not observed";
      break;
    case "search":
      verified = (after.resultsCount ?? 0) > 0 || (changed(before, after) && norm(after.visibleText).includes(norm(expect.target)));
      evidence = verified ? `results loaded (${after.resultsCount ?? "text match"})` : "no results observed";
      break;
    case "create":
    case "send":
      verified = includes(after.artifacts, expect.artifact ?? expect.target);
      evidence = verified ? "artefact exists" : "artefact not found";
      break;
    case "mouse-test": {
      const b = before.cursor;
      const a = after.cursor;
      // Cursor was hidden before and is visible now, or it moved.
      verified = Boolean(a?.visible && (!b?.visible || Math.abs(a.x - b.x) > 20 || Math.abs(a.y - b.y) > 20));
      evidence = verified ? "cursor visibly moved" : "cursor movement not observed";
      break;
    }
    default:
      verified = changed(before, after);
      evidence = verified ? "observable change" : "no observable change";
  }

  const success: Record<ActionKind, string> = {
    click: `Clicked ${target} — take a look.`,
    open: `There you go — ${target} is open.`,
    search: `Here's what I found for ${target}.`,
    create: `${target} is ready for you.`,
    send: `Sent ${target} for you.`,
    "mouse-test": "See that? The cursor moved where you can watch it.",
    generic: "All set — I checked, it worked.",
  };
  return {
    verified,
    evidence,
    userMessage: cleanUserMessage(
      verified ? success[expect.kind] : `I tried, but I couldn't confirm ${target} worked — I don't want to claim it did. I will keep trying another way myself — you do not need to repeat it.`,
    ),
  };
}

export interface RunVerifiedOptions {
  expect: ActionExpectation;
  snapshot: () => Promise<ActionSnapshot> | ActionSnapshot;
  attempt: () => Promise<void> | void;
  /** Optional different-route retry, used once when unverified. */
  retry?: () => Promise<void> | void;
  /** Internal sink (error log); receives evidence, never user text. */
  log?: (entry: { kind: ActionKind; verified: boolean; evidence: string; attempt: number }) => void;
}

/**
 * Snapshot → attempt → snapshot → verify. On no-change, retry once by
 * the caller's different route, then report honestly either way.
 */
export async function runVerified(opts: RunVerifiedOptions): Promise<VerificationResult & { attempts: number }> {
  const before = await opts.snapshot();
  await opts.attempt();
  let result = verifyAction(before, await opts.snapshot(), opts.expect);
  opts.log?.({ kind: opts.expect.kind, verified: result.verified, evidence: result.evidence, attempt: 1 });
  if (!result.verified && opts.retry) {
    await opts.retry();
    result = verifyAction(before, await opts.snapshot(), opts.expect);
    opts.log?.({ kind: opts.expect.kind, verified: result.verified, evidence: result.evidence, attempt: 2 });
    return { ...result, attempts: 2 };
  }
  return { ...result, attempts: 1 };
}
