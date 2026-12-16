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

import type { BodyNode, ProgramNode, Prop } from "../ast.js";
import { getProp, walkBody } from "../ast.js";
import { containerEffects, revealTargets } from "../effects/model.js";
import { hasDisplayProps, hasPopupProps } from "../display/model.js";

/** ONCLICK verbs (spec 3.7). TOGGLE/SHOW/HIDE/OPEN/CLOSE take an element id. */
export const CLICK_VERBS = ["TOGGLE", "SHOW", "HIDE", "OPEN", "CLOSE", "COPY", "SHARE"] as const;
export type ClickVerb = (typeof CLICK_VERBS)[number];

/** Verbs whose argument is an element id. */
export const ID_VERBS: ReadonlySet<string> = new Set(["TOGGLE", "SHOW", "HIDE", "OPEN", "CLOSE"]);

/** REVEAL animation names (spec 3.7). */
export const REVEAL_KINDS = ["fade", "slide", "zoom"] as const;

/** SHOWIF operators (spec 3.7). */
export const SHOWIF_OPS = ["EQUALS", "NOTEQUALS", "EMPTY", "NOTEMPTY"] as const;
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
export function parseClickAction(raw: string): ClickAction | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const space = trimmed.indexOf(" ");
  const verbRaw = (space < 0 ? trimmed : trimmed.slice(0, space)).toUpperCase();
  const arg = space < 0 ? "" : trimmed.slice(space + 1).trim();
  if (!(CLICK_VERBS as readonly string[]).includes(verbRaw)) return null;
  const verb = verbRaw as ClickVerb;
  if (ID_VERBS.has(verb) && !isValidId(arg)) return null;
  if (verb === "COPY" && arg === "") return null;
  return { verb, arg };
}

/** Element ids: start with a letter, then letters/digits/-/_ (spec 3.7). */
export function isValidId(id: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_-]*$/.test(id);
}

/** Serialize a click action for data attributes: "TOGGLE:details". */
export function clickActionAttr(action: ClickAction): string {
  return action.arg === "" ? action.verb : `${action.verb}:${action.arg}`;
}

/** Parse a data-attribute action back ("TOGGLE:details"). */
export function parseClickActionAttr(raw: string): ClickAction | null {
  const colon = raw.indexOf(":");
  if (colon < 0) return parseClickAction(raw);
  return parseClickAction(`${raw.slice(0, colon)} ${raw.slice(colon + 1)}`);
}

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
export function parseShowIf(raw: string): ShowIf | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const words = trimmed.split(/\s+/);
  for (let i = 1; i < words.length; i++) {
    const op = (words[i] as string).toUpperCase();
    if ((SHOWIF_OPS as readonly string[]).includes(op)) {
      const field = words.slice(0, i).join(" ");
      const value = words.slice(i + 1).join(" ");
      if ((op === "EQUALS" || op === "NOTEQUALS") && value === "") return null;
      return { field, op: op as ShowIfOp, value };
    }
  }
  return null;
}

/** Evaluate a SHOWIF condition against a field's current value. */
export function showIfMatches(cond: ShowIf, fieldValue: string): boolean {
  const v = fieldValue.trim();
  switch (cond.op) {
    case "EQUALS":
      return v.toLowerCase() === cond.value.trim().toLowerCase();
    case "NOTEQUALS":
      return v.toLowerCase() !== cond.value.trim().toLowerCase();
    case "EMPTY":
      return v === "";
    case "NOTEMPTY":
      return v !== "";
  }
}

/** Slug used to match SHOWIF field names to INPUT names in output. */
export function fieldSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/* ------------------------------------------------------------------ */
/* Countdown                                                           */
/* ------------------------------------------------------------------ */

/**
 * Parse a COUNTDOWN target: "2027-01-01", "2027-01-01T09:00" or
 * with seconds / Z / offset. Returns epoch ms or null. Naive
 * datetimes are interpreted in the visitor's local time at runtime;
 * at compile time they are parsed as local time of the build
 * machine only for validation and the static fallback text.
 */
export function parseCountdownTarget(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:?\d{2})?)?$/.test(trimmed)) {
    return null;
  }
  const ms = Date.parse(trimmed.replace(" ", "T"));
  return Number.isNaN(ms) ? null : ms;
}

export interface CountdownParts {
  done: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/** Remaining time broken into parts (done when the target passed). */
export function countdownParts(targetMs: number, nowMs: number): CountdownParts {
  const diff = targetMs - nowMs;
  if (diff <= 0) return { done: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  const totalSeconds = Math.floor(diff / 1000);
  return {
    done: false,
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Compact countdown text: "12d 04h 05m 06s" (days omitted under a day). */
export function countdownText(parts: CountdownParts): string {
  const hms = `${pad2(parts.hours)}h ${pad2(parts.minutes)}m ${pad2(parts.seconds)}s`;
  return parts.days > 0 ? `${parts.days}d ${hms}` : hms;
}

/** Screen-reader countdown text: "12 days, 4 hours, 5 minutes remaining". */
export function countdownAriaText(parts: CountdownParts): string {
  if (parts.done) return "Countdown finished";
  const bits: string[] = [];
  if (parts.days > 0) bits.push(`${parts.days} day${parts.days === 1 ? "" : "s"}`);
  if (parts.hours > 0) bits.push(`${parts.hours} hour${parts.hours === 1 ? "" : "s"}`);
  bits.push(`${parts.minutes} minute${parts.minutes === 1 ? "" : "s"}`);
  return `${bits.join(", ")} remaining`;
}

/** Long-form date for the static (no-JS / mirror) fallback. */
export function countdownFallbackDate(targetMs: number): string {
  return new Date(targetMs).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/* ------------------------------------------------------------------ */
/* Opening hours                                                       */
/* ------------------------------------------------------------------ */

/** One opening range in minutes from midnight; end may exceed 1440 (overnight). */
export interface HoursRange {
  open: number;
  close: number;
}

/** Parsed opening hours: index 0 = Sunday … 6 = Saturday (JS getDay). */
export type WeekHours = HoursRange[][];

const DAY_INDEX: Record<string, number> = {
  su: 0,
  mo: 1,
  tu: 2,
  we: 3,
  th: 4,
  fr: 5,
  sa: 6,
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parseTime(raw: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min !== 0)) return null;
  return h * 60 + min;
}

function parseDays(raw: string): number[] | null {
  const days: number[] = [];
  for (const part of raw.split(",")) {
    const p = part.trim().toLowerCase();
    const range = /^([a-z]{2})-([a-z]{2})$/.exec(p);
    if (range) {
      const from = DAY_INDEX[range[1] as string];
      const to = DAY_INDEX[range[2] as string];
      if (from === undefined || to === undefined) return null;
      // Ranges walk forward through the week (Mo-Fr, Fr-Mo wraps).
      let d = from;
      for (let i = 0; i < 7; i++) {
        days.push(d);
        if (d === to) break;
        d = (d + 1) % 7;
      }
      continue;
    }
    const single = DAY_INDEX[p];
    if (single === undefined) return null;
    days.push(single);
  }
  return days;
}

/**
 * Parse an OPENHOURS HOURS value:
 *   "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed"
 * Segments separated by ";". A segment is day(s) then either
 * "closed" or one or more "HH:MM-HH:MM" ranges separated by ",".
 * A close earlier than its open runs past midnight (22:00-02:00).
 * Returns null on any malformed segment.
 */
export function parseHours(raw: string): WeekHours | null {
  const week: WeekHours = [[], [], [], [], [], [], []];
  const segments = raw.split(";").map((s) => s.trim()).filter(Boolean);
  if (segments.length === 0) return null;
  for (const segment of segments) {
    const match = /^([A-Za-z,-]+)\s+(.+)$/.exec(segment);
    if (!match) return null;
    const days = parseDays(match[1] as string);
    if (days === null) return null;
    const rest = (match[2] as string).trim();
    if (/^closed$/i.test(rest)) continue;
    for (const rangeRaw of rest.split(",")) {
      const rm = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/.exec(rangeRaw.trim());
      if (!rm) return null;
      const open = parseTime(rm[1] as string);
      let close = parseTime(rm[2] as string);
      if (open === null || close === null) return null;
      if (close <= open) close += 1440; // overnight
      for (const d of days) (week[d] as HoursRange[]).push({ open, close });
    }
  }
  for (const day of week) day.sort((a, b) => a.open - b.open);
  return week;
}

export interface OpenStatus {
  open: boolean;
  /** When open: minutes until closing. When closed: minutes until next opening (null = never opens). */
  minutesUntilChange: number | null;
  /** "Mon 09:00" style label of the next opening, when closed. */
  nextOpening: string | null;
  /** "17:00" style label of today's closing time, when open. */
  closesAt: string | null;
}

function minutesLabel(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

/**
 * Open/closed status for `now` (local time). Handles overnight
 * ranges from the previous day.
 */
export function openStatus(week: WeekHours, now: Date): OpenStatus {
  const day = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  // Still open from yesterday's overnight range?
  const yesterday = week[(day + 6) % 7] as HoursRange[];
  for (const r of yesterday) {
    if (r.close > 1440 && mins < r.close - 1440) {
      return {
        open: true,
        minutesUntilChange: r.close - 1440 - mins,
        nextOpening: null,
        closesAt: minutesLabel(r.close),
      };
    }
  }
  const today = week[day] as HoursRange[];
  for (const r of today) {
    if (mins >= r.open && mins < r.close) {
      return {
        open: true,
        minutesUntilChange: r.close - mins,
        nextOpening: null,
        closesAt: minutesLabel(r.close),
      };
    }
  }
  // Closed: find the next opening within the coming week.
  for (let ahead = 0; ahead < 8; ahead++) {
    const d = (day + ahead) % 7;
    for (const r of week[d] as HoursRange[]) {
      const until = ahead * 1440 + r.open - mins;
      if (until > 0) {
        const dayLabel = ahead === 0 ? "today" : ahead === 1 ? "tomorrow" : (DAY_NAMES[d] as string);
        return {
          open: false,
          minutesUntilChange: until,
          nextOpening: `${dayLabel} ${minutesLabel(r.open)}`,
          closesAt: null,
        };
      }
    }
  }
  return { open: false, minutesUntilChange: null, nextOpening: null, closesAt: null };
}

/**
 * Render the OPENHOURS badge text. Templates may use {next}
 * (next opening), {closes} (closing time) and {hours} (the raw
 * HOURS text). Defaults: open "Open now", closed "Closed".
 */
export function openHoursText(
  status: OpenStatus,
  openTemplate: string,
  closedTemplate: string,
  hoursRaw: string,
): string {
  const template = status.open ? openTemplate : closedTemplate;
  return template
    .replaceAll("{next}", status.nextOpening ?? "")
    .replaceAll("{closes}", status.closesAt ?? "")
    .replaceAll("{hours}", hoursRaw)
    .replace(/\s+/g, " ")
    .trim();
}

/* ------------------------------------------------------------------ */
/* Page-level interaction inventory                                    */
/* ------------------------------------------------------------------ */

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
  // Spec 3.11 FitLab pack.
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

function propStringOf(props: Prop[] | undefined, name: string): string | undefined {
  if (!props) return undefined;
  const prop = getProp(props, name);
  return prop && typeof prop.value === "string" ? prop.value : undefined;
}

export function propTruthy(props: Prop[] | undefined, name: string): boolean {
  if (!props) return false;
  const prop = getProp(props, name);
  if (prop === undefined) return false;
  return prop.value === true || (typeof prop.value === "string" && prop.value.trim().toLowerCase() === "true");
}

/** Formatted final counter text (grouped, fixed decimals) — the no-JS value. */
export function counterFinalText(value: string, decimals: number): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return n.toLocaleString("en-GB", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Counter decimals: explicit DECIMALS, else digits after the dot in the value. */
export function counterDecimals(node: { value: string; props: Prop[] }): number {
  const dec = propStringOf(node.props, "DECIMALS");
  if (dec !== undefined && /^\d+$/.test(dec.trim())) {
    return Math.min(3, Math.max(0, Number(dec.trim())));
  }
  const dot = node.value.indexOf(".");
  return dot >= 0 ? Math.min(3, node.value.length - dot - 1) : 0;
}

function nodeProps(node: BodyNode): Prop[] {
  if (node.kind === "Container" || node.kind === "Form") return node.props ?? [];
  if (
    node.kind === "Image" ||
    node.kind === "Link" ||
    node.kind === "Button" ||
    node.kind === "Input" ||
    node.kind === "Video" ||
    node.kind === "Slide" ||
    node.kind === "Audio" ||
    node.kind === "Tabs" ||
    node.kind === "Accordion" ||
    node.kind === "Modal" ||
    node.kind === "Countdown" ||
    node.kind === "OpenHours" ||
    node.kind === "Counter" ||
    node.kind === "Steps" ||
    node.kind === "Mosaic" ||
    node.kind === "Consent" ||
    node.kind === "BackToTop"
  ) {
    return node.props;
  }
  return [];
}

/**
 * Walk a page and inventory its interactions. Used by semantic
 * validation, both code generators (runtime feature gating,
 * initial hidden state) and the proof claim — one source of truth.
 */
export function interactionInventory(ast: ProgramNode): InteractionInventory {
  const ids: IdDeclaration[] = [];
  const clicks: ClickReference[] = [];
  const inv: InteractionInventory = {
    ids,
    clicks,
    hasTabs: false,
    hasAccordion: false,
    hasModal: false,
    hasCountdown: false,
    hasOpenHours: false,
    hasReveal: false,
    hasShowIf: false,
    hasToggle: false,
    hasCopy: false,
    hasShare: false,
    hasCounter: false,
    hasWizard: false,
    hasMega: false,
    hasConsent: false,
    hasBackToTop: false,
    hasSteps: false,
    hasMosaic: false,
    hasShop: false,
    hasHoverReveal: false,
    hasVideoHero: false,
    hasVideoLightbox: false,
    hasAutoTabs: false,
    hasPeek: false,
    hasStickySplit: false,
    hasWordReveal: false,
    hasDisplay: false,
    hasPopup: false,
    initiallyHidden: new Set(),
    kinds: [],
    count: 0,
  };
  const openTrue = new Set<string>();
  const hiddenTrue = new Set<string>();
  const showTargets = new Set<string>();
  const toggleTargets = new Set<string>();

  const children = ast.page?.body?.children ?? [];
  walkBody(children, (node) => {
    const props = nodeProps(node);
    const id = propStringOf(props, "ID");
    if (node.kind === "Modal") {
      ids.push({ id: node.id, kind: "modal", span: node.idSpan ?? node.span });
      inv.hasModal = true;
      inv.count += 1;
    } else if (node.kind === "Tabs") {
      inv.hasTabs = true;
      inv.count += 1;
      if (id) ids.push({ id, kind: "tabs", span: getProp(props, "ID")?.span ?? node.span });
    } else if (node.kind === "Accordion") {
      inv.hasAccordion = true;
      inv.count += 1;
      if (id) ids.push({ id, kind: "accordion", span: getProp(props, "ID")?.span ?? node.span });
    } else if (node.kind === "Countdown") {
      inv.hasCountdown = true;
      inv.count += 1;
    } else if (node.kind === "OpenHours") {
      inv.hasOpenHours = true;
      inv.count += 1;
    } else if (node.kind === "Counter") {
      inv.hasCounter = true;
      inv.count += 1;
    } else if (node.kind === "Steps") {
      inv.hasSteps = true;
      inv.count += 1;
    } else if (node.kind === "Mosaic") {
      inv.hasMosaic = true;
      inv.count += 1;
    } else if (node.kind === "Shop") {
      inv.hasShop = true;
      inv.count += 1;
    } else if (node.kind === "Consent") {
      inv.hasConsent = true;
      inv.count += 1;
    } else if (node.kind === "BackToTop") {
      inv.hasBackToTop = true;
      inv.count += 1;
    } else if (id) {
      ids.push({ id, kind: "element", span: getProp(props, "ID")?.span ?? node.span });
    }
    if (id) {
      const openProp = getProp(props, "OPEN");
      if (openProp && (openProp.value === true || (typeof openProp.value === "string" && openProp.value.toLowerCase() === "true"))) {
        openTrue.add(id);
      }
      const hiddenProp = getProp(props, "HIDDEN");
      if (hiddenProp && (hiddenProp.value === true || (typeof hiddenProp.value === "string" && hiddenProp.value.toLowerCase() === "true"))) {
        hiddenTrue.add(id);
      }
    }
    if (propStringOf(props, "REVEAL") !== undefined) {
      inv.hasReveal = true;
      inv.count += 1;
    }
    // Spec 3.11: EFFECT REVEAL staggers a container's children
    // through the same reveal machinery — each staggered child
    // is a reveal element (children with their own REVEAL prop
    // are counted once, above).
    if (node.kind === "Container" && containerEffects(node).reveal) {
      inv.hasReveal = true;
      inv.count += revealTargets(node).length;
      if (containerEffects(node).reveal?.words) inv.hasWordReveal = true;
    }
    // Spec 3.11 FitLab pack counting (kinds-only for autotabs
    // and words: the tabs / reveal elements are already counted).
    if (node.kind === "Tabs" && propStringOf(props, "AUTO") !== undefined) {
      inv.hasAutoTabs = true;
    }
    if (node.kind === "Form" && propTruthy(props, "STEPS")) {
      inv.hasWizard = true;
      inv.count += 1;
    }
    if (node.kind === "Video" && propTruthy(props, "LIGHTBOX")) {
      inv.hasVideoLightbox = true;
      inv.count += 1;
    }
    if (node.kind === "Container") {
      if (node.tag === "NAV" && propTruthy(props, "MEGA")) {
        inv.hasMega = true;
        inv.count += 1;
      }
      if (propTruthy(props, "HOVERREVEAL")) {
        inv.hasHoverReveal = true;
        inv.count += 1;
      }
      if (node.tag === "CAROUSEL" && propTruthy(props, "PEEK")) {
        inv.hasPeek = true;
        inv.count += 1;
      }
      const stickyValue = propStringOf(props, "STICKY")?.trim().toLowerCase();
      if (node.tag === "SECTION" && (propTruthy(props, "SPLIT") || stickyValue === "split")) {
        inv.hasStickySplit = true;
        inv.count += 1;
      }
      if (propStringOf(props, "VIDEOBG") !== undefined) {
        inv.hasVideoHero = true;
        inv.count += 1;
      }
    }
    if (propStringOf(props, "SHOWIF") !== undefined) inv.hasShowIf = true;
    if (hasDisplayProps(props)) {
      inv.hasDisplay = true;
      inv.count += 1;
    }
    if (node.kind === "Modal" && hasPopupProps(props)) inv.hasPopup = true;
    const onclick = propStringOf(props, "ONCLICK");
    if (onclick !== undefined) {
      const action = parseClickAction(onclick);
      if (action) {
        clicks.push({ action, span: getProp(props, "ONCLICK")?.span ?? node.span });
        inv.count += 1;
        if (action.verb === "TOGGLE") toggleTargets.add(action.arg);
        if (action.verb === "SHOW") showTargets.add(action.arg);
        if (action.verb === "COPY") inv.hasCopy = true;
        if (action.verb === "SHARE") inv.hasShare = true;
      }
    }
  });

  for (const id of hiddenTrue) inv.initiallyHidden.add(id);
  for (const id of showTargets) inv.initiallyHidden.add(id);
  for (const id of toggleTargets) {
    if (!openTrue.has(id)) inv.initiallyHidden.add(id);
  }
  inv.hasToggle = clicks.some((c) => ID_VERBS.has(c.action.verb) && c.action.verb !== "OPEN" && c.action.verb !== "CLOSE");

  const kinds: string[] = [];
  if (inv.hasTabs) kinds.push("tabs");
  if (inv.hasAccordion) kinds.push("accordion");
  if (inv.hasModal) kinds.push("modal");
  if (inv.hasToggle) kinds.push("toggle");
  if (inv.hasReveal) kinds.push("reveal");
  if (inv.hasCountdown) kinds.push("countdown");
  if (inv.hasOpenHours) kinds.push("openhours");
  if (inv.hasCopy) kinds.push("copy");
  if (inv.hasShare) kinds.push("share");
  if (inv.hasShowIf) kinds.push("showif");
  if (inv.hasCounter) kinds.push("counter");
  if (inv.hasWizard) kinds.push("wizard");
  if (inv.hasMega) kinds.push("mega");
  if (inv.hasConsent) kinds.push("consent");
  if (inv.hasBackToTop) kinds.push("backtotop");
  if (inv.hasSteps) kinds.push("steps");
  if (inv.hasMosaic) kinds.push("mosaic");
  if (inv.hasShop) kinds.push("shop");
  if (inv.hasHoverReveal) kinds.push("hover");
  if (inv.hasVideoHero) kinds.push("videobg");
  if (inv.hasVideoLightbox) kinds.push("lightbox");
  if (inv.hasAutoTabs) kinds.push("autotabs");
  if (inv.hasPeek) kinds.push("peek");
  if (inv.hasStickySplit) kinds.push("sticky");
  if (inv.hasWordReveal) kinds.push("words");
  if (inv.hasDisplay) kinds.push("display");
  if (inv.hasPopup) kinds.push("popup");
  inv.kinds = kinds.sort();
  return inv;
}

/** Deterministic auto id for widgets without an author ID: k-tabs-1, k-acc-2… */
export function autoWidgetId(kind: "tabs" | "accordion" | "pg", index: number): string {
  return kind === "tabs" ? `k-tabs-${index}` : kind === "pg" ? `k-pg-${index}` : `k-acc-${index}`;
}

/** Proof claim payload for an inventory (spec 3.7); undefined when no interactions. */
export function proofInteractionsClaim(
  inv: InteractionInventory,
): { kinds: string[]; count: number } | undefined {
  if (inv.kinds.length === 0) return undefined;
  return { kinds: [...inv.kinds], count: inv.count };
}
