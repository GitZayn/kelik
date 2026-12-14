/**
 * Safe Interactions model (spec 3.7) — the pure, testable core of
 * Kelik's declarative interaction system.
 *
 * Kelik never executes author-supplied JavaScript. Authors declare
 * interactions from a closed vocabulary (ONCLICK verbs, TABS,
 * ACCORDION, MODAL, REVEAL, COUNTDOWN, OPENHOURS, SHOWIF) and the
 * compiler emits a small fixed runtime that interprets them. This
 * module parses and validates those declarations and computes the
 * time-based behaviours (countdown, open/closed status) as pure
 * functions of an explicit `now`, so tests never depend on the
 * wall clock. The HTML runtime (runtime.ts) embeds equivalent
 * JavaScript; the canvas scene builder uses these functions for
 * the initial (server-rendered) text.
 */
import type { ProgramNode, Prop } from "../ast.js";
/** ONCLICK verbs (spec 3.7). TOGGLE/SHOW/HIDE/OPEN/CLOSE take an element id. */
export declare const CLICK_VERBS: readonly ["TOGGLE", "SHOW", "HIDE", "OPEN", "CLOSE", "COPY", "SHARE"];
export type ClickVerb = (typeof CLICK_VERBS)[number];
/** Verbs whose argument is an element id. */
export declare const ID_VERBS: ReadonlySet<string>;
/** REVEAL animation names (spec 3.7). */
export declare const REVEAL_KINDS: readonly ["fade", "slide", "zoom"];
/** SHOWIF operators (spec 3.7). */
export declare const SHOWIF_OPS: readonly ["EQUALS", "NOTEQUALS", "EMPTY", "NOTEMPTY"];
export type ShowIfOp = (typeof SHOWIF_OPS)[number];
export interface ClickAction {
    verb: ClickVerb;
    /** Element id (ID_VERBS), text to copy (COPY), share title (SHARE, may be ""). */
    arg: string;
}
/**
 * Parse an ONCLICK value such as "TOGGLE details" or
 * "COPY +44 7700 900123". Returns null when the verb is unknown or
 * a required argument is missing. The verb is case-insensitive;
 * the argument keeps its case (ids are case-sensitive).
 */
export declare function parseClickAction(raw: string): ClickAction | null;
/** Element ids: start with a letter, then letters/digits/-/_ (spec 3.7). */
export declare function isValidId(id: string): boolean;
/** Serialize a click action for data attributes: "TOGGLE:details". */
export declare function clickActionAttr(action: ClickAction): string;
/** Parse a data-attribute action back ("TOGGLE:details"). */
export declare function parseClickActionAttr(raw: string): ClickAction | null;
export interface ShowIf {
    /** INPUT NAME the condition watches (as written). */
    field: string;
    op: ShowIfOp;
    /** Comparison value for EQUALS/NOTEQUALS ("" for EMPTY/NOTEMPTY). */
    value: string;
}
/**
 * Parse a SHOWIF value: "experience EQUALS Yes", "notes NOTEMPTY".
 * The field name may contain spaces (it is an INPUT NAME label);
 * the operator is the first recognised operator word.
 */
export declare function parseShowIf(raw: string): ShowIf | null;
/** Evaluate a SHOWIF condition against a field's current value. */
export declare function showIfMatches(cond: ShowIf, fieldValue: string): boolean;
/** Slug used to match SHOWIF field names to INPUT names in output. */
export declare function fieldSlug(name: string): string;
/**
 * Parse a COUNTDOWN target: "2027-01-01", "2027-01-01T09:00" or
 * with seconds / Z / offset. Returns epoch ms or null. Naive
 * datetimes are interpreted in the visitor's local time at runtime;
 * at compile time they are parsed as local time of the build
 * machine only for validation and the static fallback text.
 */
export declare function parseCountdownTarget(raw: string): number | null;
export interface CountdownParts {
    done: boolean;
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
}
/** Remaining time broken into parts (done when the target passed). */
export declare function countdownParts(targetMs: number, nowMs: number): CountdownParts;
/** Compact countdown text: "12d 04h 05m 06s" (days omitted under a day). */
export declare function countdownText(parts: CountdownParts): string;
/** Screen-reader countdown text: "12 days, 4 hours, 5 minutes remaining". */
export declare function countdownAriaText(parts: CountdownParts): string;
/** Long-form date for the static (no-JS / mirror) fallback. */
export declare function countdownFallbackDate(targetMs: number): string;
/** One opening range in minutes from midnight; end may exceed 1440 (overnight). */
export interface HoursRange {
    open: number;
    close: number;
}
/** Parsed opening hours: index 0 = Sunday … 6 = Saturday (JS getDay). */
export type WeekHours = HoursRange[][];
/**
 * Parse an OPENHOURS HOURS value:
 *   "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed"
 * Segments separated by ";". A segment is day(s) then either
 * "closed" or one or more "HH:MM-HH:MM" ranges separated by ",".
 * A close earlier than its open runs past midnight (22:00-02:00).
 * Returns null on any malformed segment.
 */
export declare function parseHours(raw: string): WeekHours | null;
export interface OpenStatus {
    open: boolean;
    /** When open: minutes until closing. When closed: minutes until next opening (null = never opens). */
    minutesUntilChange: number | null;
    /** "Mon 09:00" style label of the next opening, when closed. */
    nextOpening: string | null;
    /** "17:00" style label of today's closing time, when open. */
    closesAt: string | null;
}
/**
 * Open/closed status for `now` (local time). Handles overnight
 * ranges from the previous day.
 */
export declare function openStatus(week: WeekHours, now: Date): OpenStatus;
/**
 * Render the OPENHOURS badge text. Templates may use {next}
 * (next opening), {closes} (closing time) and {hours} (the raw
 * HOURS text). Defaults: open "Open now", closed "Closed".
 */
export declare function openHoursText(status: OpenStatus, openTemplate: string, closedTemplate: string, hoursRaw: string): string;
/** One element id declared on the page and where it came from. */
export interface IdDeclaration {
    id: string;
    /** "modal" | "tabs" | "accordion" | "element" */
    kind: string;
    span: Prop["span"];
}
/** One ONCLICK reference found on the page. */
export interface ClickReference {
    action: ClickAction;
    span: Prop["span"];
}
/** Everything the compiler needs to know about a page's interactions. */
export interface InteractionInventory {
    ids: IdDeclaration[];
    clicks: ClickReference[];
    hasTabs: boolean;
    hasAccordion: boolean;
    hasModal: boolean;
    hasCountdown: boolean;
    hasOpenHours: boolean;
    hasReveal: boolean;
    hasShowIf: boolean;
    hasToggle: boolean;
    hasCopy: boolean;
    hasShare: boolean;
    hasCounter: boolean;
    hasWizard: boolean;
    hasMega: boolean;
    hasConsent: boolean;
    hasBackToTop: boolean;
    hasSteps: boolean;
    hasMosaic: boolean;
    hasShop: boolean;
    hasHoverReveal: boolean;
    hasVideoHero: boolean;
    hasVideoLightbox: boolean;
    hasAutoTabs: boolean;
    hasPeek: boolean;
    hasStickySplit: boolean;
    hasWordReveal: boolean;
    /** Elements carrying a runtime SHOWWHEN/HIDEWHEN condition. */
    hasDisplay: boolean;
    /** MODALs carrying popup trigger/rules. */
    hasPopup: boolean;
    /** Ids that start hidden (SHOW/TOGGLE targets without OPEN TRUE, or HIDDEN TRUE). */
    initiallyHidden: Set<string>;
    /** Sorted unique interaction kind names for the proof claim. */
    kinds: string[];
    /** Total interactive elements (controllers + widgets). */
    count: number;
}
export declare function propTruthy(props: Prop[] | undefined, name: string): boolean;
/** Formatted final counter text (grouped, fixed decimals) — the no-JS value. */
export declare function counterFinalText(value: string, decimals: number): string;
/** Counter decimals: explicit DECIMALS, else digits after the dot in the value. */
export declare function counterDecimals(node: {
    value: string;
    props: Prop[];
}): number;
/**
 * Walk a page and inventory its interactions. Used by semantic
 * validation, both code generators (runtime feature gating,
 * initial hidden state) and the proof claim — one source of truth.
 */
export declare function interactionInventory(ast: ProgramNode): InteractionInventory;
/** Deterministic auto id for widgets without an author ID: k-tabs-1, k-acc-2… */
export declare function autoWidgetId(kind: "tabs" | "accordion" | "pg", index: number): string;
/** Proof claim payload for an inventory (spec 3.7); undefined when no interactions. */
export declare function proofInteractionsClaim(inv: InteractionInventory): {
    kinds: string[];
    count: number;
} | undefined;
