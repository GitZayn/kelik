/**
 * Display conditions + popup rules — the pure, testable core.
 *
 * Two declarative engines share one condition vocabulary:
 *
 *  - SHOWWHEN / HIDEWHEN on an element: comma-separated clauses,
 *    all of which must hold (SHOWWHEN) or any of which hides
 *    (HIDEWHEN). Inside a clause, `|` separates alternatives.
 *      SHOWWHEN "page:post, category:news|sport, device:mobile"
 *      HIDEWHEN "user:signed-in, referrer:google.com"
 *    Clause keys: page (home/page/post/single/archive/search/
 *    404/shop/product or a path slug), path, category, tag,
 *    author, user (signed-in/signed-out or a role name), device
 *    (mobile/tablet/desktop), referrer (host text or "direct"),
 *    campaign (utm_campaign value), after / before / date
 *    (ISO dates; date takes "2026-12-01..2026-12-31").
 *
 *  - MODAL popup rules: TRIGGER (load/scroll/element/idle/exit),
 *    FREQUENCY (once/session/always/cap), DEVICE, REFERRER,
 *    SCHEDULE (date-time window) and CLOSEAFTERSUBMIT. The
 *    modal's own SHOWWHEN/HIDEWHEN target where it may appear.
 *
 * Honesty contract: clauses the compiler can decide (page type,
 * path, category, author — from the compile context and HEAD
 * AUTHOR) are resolved at compile time: an element that cannot
 * show on this page is pruned from BOTH targets and the mirror,
 * so visible text and mirror text stay identical. Clauses that
 * depend on the visitor (user, device, referrer, campaign,
 * date) compile to a data attribute the fixed runtime evaluates;
 * the content stays in the HTML source and the canvas mirror
 * exactly like a closed MODAL or a HIDDEN panel, and the
 * condition itself is visible in the markup — nothing is
 * cloaked. A SHOWWHEN element starts hidden and is revealed
 * only when the runtime proves the condition (no-JS visitors do
 * not see content whose condition cannot be checked); a
 * HIDEWHEN element starts visible and is hidden only when the
 * runtime proves the exclusion.
 */
import type { ProgramNode, Prop } from "../ast.js";
/** Clause keys a SHOWWHEN/HIDEWHEN condition may use. */
export declare const DISPLAY_KEYS: readonly ["page", "path", "category", "tag", "author", "user", "device", "referrer", "campaign", "after", "before", "date"];
export type DisplayKey = (typeof DISPLAY_KEYS)[number];
/** Page types the `page:` clause recognises (a slug also works). */
export declare const PAGE_TYPES: readonly ["home", "page", "post", "single", "archive", "search", "404", "shop", "product"];
export declare const DEVICE_KINDS: readonly ["mobile", "tablet", "desktop"];
export type DeviceKind = (typeof DEVICE_KINDS)[number];
/** One `key:value|value` clause. Values are lower-cased slugs/text. */
export interface DisplayClause {
    key: DisplayKey;
    values: string[];
}
/** Facts about the page being compiled (known at build time). */
export interface DisplayContext {
    /** e.g. "home", "post", "archive", "404", "shop". */
    pageType?: string;
    /** Site-relative path, e.g. "blog/my-post.html" or "/about". */
    path?: string;
    categories?: string[];
    tags?: string[];
    author?: string;
}
/** Visitor facts, only known in the browser. */
export interface VisitorContext extends DisplayContext {
    /** "signed-in" / "signed-out", plus role names when known. */
    user?: string[];
    device?: DeviceKind;
    /** Referrer host/URL, "" for direct. */
    referrer?: string;
    campaign?: string;
    /** Epoch ms "now" for date clauses (defaults to Date.now()). */
    now?: number;
}
/**
 * Parse a SHOWWHEN/HIDEWHEN value into clauses, or null when
 * malformed (unknown key, empty value, bad device/date/user).
 */
export declare function parseDisplayCondition(raw: string): DisplayClause[] | null;
/** Slug form used for category/tag/author/user comparisons. */
export declare function displaySlug(value: string): string;
/** Normalise a page path for comparison: no leading slash, no .html. */
export declare function normalisePath(path: string): string;
/**
 * Derive a page type from a site-relative path: index → home,
 * 404 → 404, search → search, blog index → archive, a blog post
 * path → post, shop paths → shop/product, anything else → page.
 * Returns undefined when no path is known.
 */
export declare function pageTypeFromPath(path: string | undefined): string | undefined;
/** Device kind for a viewport width (the site's own breakpoints). */
export declare function deviceForWidth(width: number): DeviceKind;
type TriState = boolean | null;
/**
 * Evaluate SHOWWHEN + HIDEWHEN against a context. Returns true
 * (show), false (hide), or null when a visitor-dependent clause
 * cannot be decided yet. SHOWWHEN clauses must all hold;
 * HIDEWHEN hides when any clause holds. An undecidable
 * HIDEWHEN clause alone does not block showing (the runtime
 * re-checks); an undecidable SHOWWHEN clause blocks a
 * compile-time decision.
 */
export declare function evaluateDisplay(show: DisplayClause[] | null, hide: DisplayClause[] | null, ctx: VisitorContext): TriState;
/** Serialise clauses back to the authored syntax. */
export declare function formatDisplayCondition(clauses: DisplayClause[]): string;
/**
 * The data-attribute payload for a runtime-gated element:
 * `{"s":[["device",["mobile"]]],"h":[...]}` — or `{"never":1}`
 * for a modal the compiler proved cannot show on this page
 * (modals are kept in the document so openers keep a target;
 * the runtime refuses to open them).
 */
export declare function displayAttrValue(show: DisplayClause[] | null, hide: DisplayClause[] | null): string;
/** True when either prop is present on the element. */
export declare function hasDisplayProps(props: Prop[] | undefined): boolean;
/**
 * Resolve display conditions against the compile context,
 * mutating the AST before code generation:
 *
 *  - Decided "hide": the element is pruned (both targets and
 *    the mirror lose it together). MODALs are the exception —
 *    they stay, marked SHOWWHEN "page:__never__" internally via
 *    a `never` payload prop value, so ONCLICK openers keep a
 *    real target and the runtime simply refuses to open it.
 *  - Decided "show": the props are stripped (zero runtime cost).
 *  - Undecided: props are rewritten to the runtime remainder
 *    only, so the emitted data attribute carries just the
 *    visitor-dependent clauses.
 *
 * Returns the number of pruned elements.
 */
export declare function applyDisplayConditions(ast: ProgramNode, ctx: DisplayContext): number;
/**
 * The display context a compile can know without being told:
 * HEAD AUTHOR, plus the page path the caller supplies (project
 * builds know it; a bare source compile may not). Explicit
 * context values win over derived ones.
 */
export declare function deriveDisplayContext(ast: ProgramNode, explicit: DisplayContext | undefined, pagePath: string | undefined): DisplayContext;
/** One automatic-open trigger. `value` is seconds / percent / element id. */
export interface PopupTrigger {
    kind: "load" | "scroll" | "element" | "idle" | "exit";
    value?: number | string;
}
export interface PopupFrequency {
    kind: "once" | "session" | "always" | "cap";
    /** cap only: maximum opens. */
    cap?: number;
    /** cap only: window in days the cap applies over. */
    days?: number;
}
export interface PopupRules {
    triggers: PopupTrigger[];
    frequency: PopupFrequency;
    devices: DeviceKind[];
    referrers: string[];
    /** Schedule window, epoch ms (either end may be open). */
    scheduleFrom?: number;
    scheduleTo?: number;
    closeAfterSubmit: boolean;
}
export declare const POPUP_PROP_NAMES: readonly ["TRIGGER", "FREQUENCY", "DEVICE", "REFERRER", "SCHEDULE", "CLOSEAFTERSUBMIT"];
/**
 * Parse a TRIGGER value: comma-separated triggers, any of which
 * opens the popup. "load:5s" (delay after load; bare "load" =
 * immediate), "scroll:50%" (scroll depth), "element:pricing"
 * (that element scrolls into view), "idle:30s" (inactivity),
 * "exit" (exit intent). Null when malformed.
 */
export declare function parsePopupTriggers(raw: string): PopupTrigger[] | null;
/**
 * Parse FREQUENCY: "once" (ever, per browser), "session" (once
 * per tab session), "always" (every trigger; the default when
 * no TRIGGER is set is click-only), "cap:3" or "cap:3/7d" (at
 * most 3 opens, optionally within a rolling 7-day window).
 */
export declare function parsePopupFrequency(raw: string): PopupFrequency | null;
/** Parse DEVICE: "mobile", "mobile|tablet", "desktop", … */
export declare function parsePopupDevices(raw: string): DeviceKind[] | null;
/** Parse REFERRER: host text alternatives, "direct" for none. */
export declare function parsePopupReferrers(raw: string): string[] | null;
/**
 * Parse SCHEDULE: "2026-12-01..2026-12-31" or datetimes; either
 * end may be omitted ("2026-12-01.." / "..2026-12-31"). A bare
 * end date covers that whole day (visitor local time at runtime;
 * the epoch here is only for validation).
 */
export declare function parsePopupSchedule(raw: string): {
    from?: number;
    to?: number;
    fromRaw?: string;
    toRaw?: string;
} | null;
export declare function propBool(props: Prop[], name: string): boolean;
/** True when the MODAL carries any popup-rule prop. */
export declare function hasPopupProps(props: Prop[] | undefined): boolean;
/**
 * The popup rules declared on a MODAL, or null when it carries
 * none / a malformed value (semantic analysis reports KL3180;
 * codegen then emits no automatic behaviour).
 */
export declare function popupRulesFromProps(props: Prop[]): PopupRules | null;
/**
 * Compact JSON payload for data-kelik-popup / the canvas scene.
 * Schedule ends travel as raw strings so the runtime interprets
 * naive datetimes in the visitor's local time.
 */
export declare function popupAttrValue(props: Prop[]): string | null;
/**
 * Pure frequency decision, shared by tests and mirrored by the
 * runtimes: given the stored open timestamps for a popup and
 * the current time, may it open again? "session" is decided by
 * session storage in the runtime (one flag), so here it behaves
 * like "once" over the session's timestamps.
 */
export declare function frequencyAllows(frequency: PopupFrequency, opens: number[], now: number): boolean;
/** Every MODAL on the page that carries popup rules (inventory). */
export declare function popupModals(ast: ProgramNode): {
    id: string;
    rules: PopupRules;
}[];
export {};
