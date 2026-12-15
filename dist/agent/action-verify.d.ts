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
    cursor?: {
        x: number;
        y: number;
        visible: boolean;
    };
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
/** Strip internal model/provider/log details from any user message. */
export declare function cleanUserMessage(message: string): string;
export declare function verifyAction(before: ActionSnapshot, after: ActionSnapshot, expect: ActionExpectation): VerificationResult;
export interface RunVerifiedOptions {
    expect: ActionExpectation;
    snapshot: () => Promise<ActionSnapshot> | ActionSnapshot;
    attempt: () => Promise<void> | void;
    /** Optional different-route retry, used once when unverified. */
    retry?: () => Promise<void> | void;
    /** Internal sink (error log); receives evidence, never user text. */
    log?: (entry: {
        kind: ActionKind;
        verified: boolean;
        evidence: string;
        attempt: number;
    }) => void;
}
/**
 * Snapshot → attempt → snapshot → verify. On no-change, retry once by
 * the caller's different route, then report honestly either way.
 */
export declare function runVerified(opts: RunVerifiedOptions): Promise<VerificationResult & {
    attempts: number;
}>;
