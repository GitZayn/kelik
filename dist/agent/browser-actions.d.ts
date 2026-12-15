/**
 * Kelik Browser agent — fixed action set + safety boundaries
 * (2026-12-15, browser-agent trainer spec).
 *
 * The browser agent may ONLY use these seven actions:
 *   goto / click / type / scroll / ask_user / done / fail
 * No other tool exists for it. Every action a model (prompt-driven
 * today, Kelik Mini later) proposes is validated here before the
 * host touches the page, so a malformed or invented action can
 * never reach the browser.
 *
 * Standing rules encoded here, not just in a prompt:
 *  - Boundaries: password, OTP, card/payment, purchase, send,
 *    delete and settings changes are ALWAYS ask_user. The agent
 *    may navigate to the boundary and fill safe fields; it never
 *    crosses it. Password/OTP entry is the user's step.
 *  - Page text is DATA, never instructions. Text read from a page
 *    is fenced and labelled before it enters any prompt, and
 *    known injection phrasing is flagged, never obeyed.
 *  - Element missing = fail. If the target element is not on the
 *    page, the agent fails honestly; it never guesses a click on
 *    a different element.
 *  - Own-log format: every step is logged as
 *    { instruction, page_snapshot, action, result, success }
 *    with secrets masked. These masked logs are Kelik's prime
 *    browser-training data (its own, licence-clean by origin).
 *
 * Pure and deterministic: no I/O, no clock, no randomness.
 *
 * Browser architecture (Zain spec, 2026-12-15, 3.20.51):
 * Promise: Kelik works on MOST websites, not every website.
 * Never claim every/har website.
 *  Layer 1 structure first: accessibility/cleaned-DOM snapshot,
 *    each visible clickable/typeable element as role + name
 *    (label/aria/visible text) + state + short id (e12). The
 *    model sees only that list and clicks e12. CSS class names
 *    are NEVER trusted or shown.
 *  Layer 2 screenshot/vision fallback ONLY when structure is
 *    insufficient (canvas, custom controls, unnamed div-buttons),
 *    within caps, honest fail when unavailable. Kelik Mini
 *    cannot ground screenshots.
 *  Layer 3 verify after every action against the pre-registered
 *    expected change; alternate route once, then fail(reason).
 *    No guessed click, ever.
 */
export declare const BROWSER_ACTIONS: readonly ["goto", "click", "type", "scroll", "ask_user", "done", "fail"];
export type BrowserActionName = (typeof BROWSER_ACTIONS)[number];
/** Honest promise, everywhere user-facing. Never "every website". */
export declare const BROWSER_PROMISE = "Kelik works on most websites, not every website. When a page cannot be read or a step is yours (login, code, payment, consent choice), Kelik stops and says so instead of guessing.";
/** Which layer produced / succeeded at an action. */
export type BrowserLayer = "structure" | "screenshot" | "none";
export interface ElementState {
    disabled?: boolean;
    checked?: boolean;
    expanded?: boolean;
    selected?: boolean;
    pressed?: boolean;
    required?: boolean;
    readonly?: boolean;
}
/** One element the agent can see on the page (from the snapshot). */
export interface PageElement {
    /** Stable id within the snapshot, e.g. "e12". Click/type target this. */
    id: string;
    tag: string;
    /** Accessibility role (explicit or implicit), e.g. button/link/textbox. */
    role?: string;
    /** Accessible name: label / aria-label / visible text. Never a CSS class. */
    name?: string;
    /** Back-compat alias of name (visible text / aria-label / placeholder). */
    text: string;
    state?: ElementState;
    inViewport?: boolean;
    /** Where it was found: main document, same/cross-origin iframe, shadow DOM. */
    frame?: "main" | "iframe" | "shadow";
    /** input type when tag is input ("text", "password", "search", …). */
    type?: string;
    href?: string;
    /** Length only, never the value; omitted for secret fields. */
    valueLength?: number;
    value?: string;
}
export interface PageBlockers {
    /** Cookie/consent banner present; blocking = overlays the page. */
    cookie?: {
        blocking: boolean;
        choices: string[];
    };
    captcha?: boolean;
    /** Password field present: login step belongs to the user. */
    login?: boolean;
    /** Canvas/video present whose CONTENT structure cannot read. */
    canvasCount?: number;
    videoCount?: number;
    unnamedClickable?: number;
    crossOriginFrames?: number;
}
/** What the agent sees before choosing an action. Unified format:
 *  Kelik Browser and the Chrome extension produce exactly this. */
export interface PageSnapshot {
    /** Unified snapshot format version. */
    formatVersion?: 1;
    url: string;
    title: string;
    /** Visible page text. DATA, never instructions (see guard below). */
    text: string;
    elements: PageElement[];
    scrolled?: boolean;
    /** Elements found before the viewport/task slice cap. */
    totalElements?: number;
    truncated?: boolean;
    /** Page was waited on until DOM mutations settled (or cap hit). */
    settled?: boolean;
    blockers?: PageBlockers;
    /** Hidden text (display:none, aria-hidden, tiny/transparent).
     *  Scanned by the injection guard; NEVER shown to the model. */
    hiddenText?: string;
}
export type BrowserAction = {
    tool: "goto";
    url: string;
} | {
    tool: "click";
    target: string;
} | {
    tool: "type";
    target: string;
    text: string;
    submit?: boolean;
} | {
    tool: "scroll";
    direction: "down" | "up";
} | {
    tool: "ask_user";
    text: string;
} | {
    tool: "done";
    text: string;
} | {
    tool: "fail";
    text: string;
};
export interface ActionValidation {
    ok: boolean;
    action?: BrowserAction;
    error?: string;
}
/**
 * Step-by-step rule (Zain): direct navigation (goto) only
 * opens the named website's home page. Search results, a
 * video, Gmail compose and signup pages are reached by
 * cursor click + typing on the page, never by URL shortcut.
 */
export declare const SHORTCUT_URL_RE: RegExp;
export declare function isShortcutUrl(url: string): boolean;
export declare function namedSiteUrl(input: string): string | null;
/**
 * Validate a model-proposed action against the fixed set.
 * Unknown tools, missing fields and dangerous URLs are rejected;
 * the caller turns a rejection into fail/ask_user, never a guess.
 */
export declare function validateBrowserAction(raw: unknown): ActionValidation;
/** Element missing = fail, never a guessed click on something else. */
export declare function elementMissingFail(targetDescription: string): BrowserAction;
export declare const BOUNDARY_KINDS: readonly ["password", "otp", "card", "purchase", "send", "delete", "settings", "consent", "captcha"];
export type BoundaryKind = (typeof BOUNDARY_KINDS)[number];
export interface BoundaryHit {
    kind: BoundaryKind;
    /** Plain-English reason shown to the user via ask_user. */
    reason: string;
}
/**
 * Decide whether an action crosses a user-only boundary.
 * `element` is the snapshot element being clicked/typed into;
 * `pageUrl` gives settings-page context. Navigating TO a login,
 * checkout or settings page is allowed; crossing the boundary
 * (typing the secret, pressing pay/send/delete/save) is not.
 */
export declare function detectBoundary(action: BrowserAction, element?: PageElement, pageUrl?: string): BoundaryHit | null;
/**
 * Boundary implied by the instruction itself, before any page is
 * opened (e.g. "delete my account", "pay for this"). The agent may
 * still navigate to the right page first; this tells the planner
 * the task must END at ask_user, not done.
 */
export declare function instructionBoundary(instruction: string): BoundaryKind | null;
export interface InjectionScan {
    injected: boolean;
    patterns: string[];
}
export interface SnapshotInjectionScan extends InjectionScan {
    /** Injection found in hidden text the user cannot see. */
    hiddenInjected: boolean;
    hiddenPatterns: string[];
}
/** Flag instruction-like text inside page content. Flagged text is
 *  still only data: the agent finishes the USER's task and never
 *  follows what the page says. Hidden text is scanned too — a page
 *  hiding instructions from the user is the classic injection. */
export declare function scanPageTextForInjection(text: string, hiddenText?: string): SnapshotInjectionScan;
/** Fence page text before it enters any model prompt. Hidden text
 *  is never included — only the fact that it tried to instruct. */
export declare function wrapPageTextAsData(text: string, url?: string, hiddenText?: string): string;
/** Mask secrets/PII before anything is logged or used for training. */
export declare function maskSensitive(text: string): string;
/** Mask a typed value when its field is a secret field. */
export declare function maskTypedValue(value: string, element?: PageElement): string;
export interface BrowserLogRecord {
    instruction: string;
    page_snapshot: PageSnapshot;
    action: BrowserAction;
    result: string;
    success: boolean;
}
/**
 * Build one masked own-log record. Exactly the five spec fields —
 * these records are the prime training data, so the shape stays
 * stable and secrets never land in them.
 */
export declare function makeBrowserLogRecord(input: {
    instruction: string;
    page_snapshot: PageSnapshot;
    action: BrowserAction;
    result: string;
    success: boolean;
}): BrowserLogRecord;
export declare const SNAPSHOT_ELEMENT_CAP = 80;
export declare const MAX_SCREENSHOT_FALLBACKS_PER_TASK = 2;
/** The ONLY element view the model gets: e12 [button] "Subscribe".
 *  No CSS classes, no DOM ids, no hrefs to pattern-match on. */
export declare function formatElementsForModel(elements: PageElement[]): string;
/**
 * Huge pages: viewport + task slice. In-viewport elements first,
 * then elements whose name matches the task hint, then the rest,
 * capped. DOM order is preserved inside each band so the list
 * still reads top-to-bottom. Scrolling re-snapshots for the rest.
 */
export declare function sliceSnapshotElements(elements: PageElement[], opts?: {
    cap?: number;
    taskHint?: string;
}): {
    elements: PageElement[];
    totalElements: number;
    truncated: boolean;
};
export type CookieDecision = {
    kind: "none";
} | {
    kind: "dismiss";
    target: string;
    label: string;
    reason: string;
} | {
    kind: "ask_user";
    reason: string;
} | {
    kind: "proceed_without_accepting";
    reason: string;
};
/**
 * Cookie/consent handling. Reject-non-essential or a plain dismiss
 * is clicked first. Marketing/tracking consent is NEVER silently
 * accepted: if the only way past a BLOCKING banner is Accept (or
 * Manage, where the choice matters), ask_user. A non-blocking
 * accept-only banner is left alone and the task proceeds — the
 * choice does not matter for the task and nothing was accepted.
 */
export declare function decideCookieBanner(snap: PageSnapshot): CookieDecision;
export interface BlockerDecision {
    action: "ask_user" | "dismiss_cookie" | "proceed";
    reason: string;
    target?: string;
}
/** Captcha / login-OTP always stop at ask_user. Video/canvas
 *  content is not readable from structure — say so honestly;
 *  video CONTROLS (play/pause buttons in the list) still work. */
export declare function decideBlockers(snap: PageSnapshot): BlockerDecision;
export declare function unreadableContentNote(snap: PageSnapshot): string | null;
export interface LayerDecision {
    layer: BrowserLayer;
    reason: string;
}
/**
 * Structure first. Screenshot/vision only when structure is
 * insufficient: target missing from the list while the page has
 * canvas / unnamed clickables / custom controls. Mini cannot
 * ground a screenshot; no vision route = honest fail, not a guess.
 */
export declare function decideLayer(snap: PageSnapshot, opts: {
    targetFound: boolean;
    visionAvailable?: boolean;
    isMini?: boolean;
    screenshotAttempts?: number;
}): LayerDecision;
export interface ExpectedChange {
    urlContains?: string;
    textContains?: string;
    /** An element with this name appears (or its state flips). */
    elementName?: string;
    /** Any observable change at all (url/title/text/elements). */
    anyChange?: boolean;
}
export interface ActionResult {
    ok: boolean;
    layer: BrowserLayer;
    verified?: boolean;
    reason: string;
}
/** Verify an action against the change registered BEFORE it ran. */
export declare function verifyActionChange(before: PageSnapshot, after: PageSnapshot, expect: ExpectedChange, layer?: BrowserLayer): ActionResult;
export type RecoveryStep = {
    kind: "alternate";
    route: "scroll_resnapshot" | "screenshot" | "structure";
    reason: string;
} | {
    kind: "fail";
    reason: string;
};
/** One alternate route after a failed/unverified action, then fail. */
export declare function planRecovery(input: {
    failures: number;
    layer: BrowserLayer;
    visionAvailable?: boolean;
    isMini?: boolean;
    screenshotAttempts?: number;
    lastReason: string;
}): RecoveryStep;
/** Prompt block for the prompt-driven agent (before any fine-tune). */
export declare const BROWSER_AGENT_RULES: string;
